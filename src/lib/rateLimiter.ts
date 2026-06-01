import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { loadConfig } from "../config.js";
import { getSupabase } from "../db/client.js";
import { FatalError } from "./errors.js";
import type { CommChannel } from "../db/types.js";
import { logger } from "../logger.js";

export interface CanSendResult {
  ok: boolean;
  reason?: "outside_window" | "daily_limit" | "fatal";
  remaining?: number;
  retryAt?: Date;
}

interface BucketRow {
  org_id: string;
  channel: CommChannel;
  bucket_date: string;
  sent_count: number;
  daily_limit: number;
  last_sent_at: string | null;
}

function dateInTz(d: Date, tz: string): string {
  return formatInTimeZone(d, tz, "yyyy-MM-dd");
}

function todayInTz(tz: string): string {
  return dateInTz(new Date(), tz);
}

/**
 * Compute the send window bounds for the calendar day that `now` falls in
 * within `tz`. Pure function — same inputs always produce the same output —
 * so unit tests can pass a fixed `now` and not depend on the system clock.
 */
function windowBoundsFor(now: Date, tz: string, startHHmm: string, endHHmm: string): { start: Date; end: Date } {
  const date = dateInTz(now, tz);
  const start = fromZonedTime(`${date}T${startHHmm}:00`, tz);
  const end = fromZonedTime(`${date}T${endHHmm}:00`, tz);
  return { start, end };
}

export function isWithinSendWindow(now: Date, tz: string, startHHmm: string, endHHmm: string): boolean {
  const { start, end } = windowBoundsFor(now, tz, startHHmm, endHHmm);
  return now >= start && now <= end;
}

/**
 * Pure helper — given the remaining budget for the day and the time
 * left in the window, return a poisson-jittered next send time.
 * Exposed so unit tests can drive deterministic clocks.
 */
export function jitteredNextSendTime(
  now: Date,
  windowEnd: Date,
  remainingSends: number,
  rand: () => number = Math.random
): Date {
  const remainingMs = Math.max(0, windowEnd.getTime() - now.getTime());
  if (remainingSends <= 0 || remainingMs === 0) return now;

  // Mean spacing between sends across the rest of the day.
  const meanGapMs = remainingMs / remainingSends;
  // Exponential sample with cap so we don't park a send right at window end.
  const u = Math.max(rand(), 1e-6);
  const sampleMs = Math.min(remainingMs - 30_000, -Math.log(u) * meanGapMs);
  const offset = Math.max(30_000, sampleMs); // floor at 30s for visible cadence
  return new Date(now.getTime() + offset);
}

function dailyLimitFor(channel: CommChannel): number {
  const cfg = loadConfig();
  switch (channel) {
    case "email":
      return cfg.RATE_LIMIT_EMAIL_PER_DAY;
    case "linkedin":
      return cfg.RATE_LIMIT_LINKEDIN_PER_DAY;
    case "whatsapp":
      return Math.max(20, Math.floor(cfg.RATE_LIMIT_EMAIL_PER_DAY / 2));
  }
}

async function readBucket(orgId: string, channel: CommChannel, date: string): Promise<BucketRow | null> {
  const { data, error } = await getSupabase()
    .from("rate_limit_buckets")
    .select("org_id, channel, bucket_date, sent_count, daily_limit, last_sent_at")
    .eq("org_id", orgId)
    .eq("channel", channel)
    .eq("bucket_date", date)
    .maybeSingle<BucketRow>();

  if (error !== null) {
    throw new FatalError(`rateLimiter.readBucket: ${error.message}`, { cause: error });
  }
  return data;
}

async function upsertNewBucket(
  orgId: string,
  channel: CommChannel,
  date: string,
  dailyLimit: number
): Promise<BucketRow> {
  const { data, error } = await getSupabase()
    .from("rate_limit_buckets")
    .upsert(
      {
        org_id: orgId,
        channel,
        bucket_date: date,
        sent_count: 0,
        daily_limit: dailyLimit,
        last_sent_at: null
      },
      { onConflict: "org_id,channel,bucket_date", ignoreDuplicates: true }
    )
    .select()
    .single<BucketRow>();

  if (error !== null || data === null) {
    throw new FatalError(
      `rateLimiter.upsertNewBucket: ${error?.message ?? "no row returned"}`,
      { cause: error }
    );
  }
  return data;
}

export const rateLimiter = {
  /**
   * Check if a send is allowed RIGHT NOW for (org, channel). Does not
   * mutate state — callers must invoke `recordSent` after a successful
   * delivery. Two-step pattern keeps the rate counter honest even when
   * the provider call fails between check and increment.
   */
  async canSend(orgId: string, channel: CommChannel): Promise<CanSendResult> {
    const cfg = loadConfig();
    const now = new Date();

    if (!isWithinSendWindow(now, cfg.SEND_WINDOW_TZ, cfg.SEND_WINDOW_START, cfg.SEND_WINDOW_END)) {
      const { start, end } = windowBoundsFor(
        now,
        cfg.SEND_WINDOW_TZ,
        cfg.SEND_WINDOW_START,
        cfg.SEND_WINDOW_END
      );
      const retryAt = now < start ? start : new Date(start.getTime() + 24 * 60 * 60 * 1000);
      logger.info(
        { orgId, channel, now: now.toISOString(), windowStart: start.toISOString(), windowEnd: end.toISOString() },
        "rateLimiter.canSend → outside_window"
      );
      return { ok: false, reason: "outside_window", retryAt };
    }

    const date = todayInTz(cfg.SEND_WINDOW_TZ);
    const limit = dailyLimitFor(channel);
    let bucket = await readBucket(orgId, channel, date);
    if (bucket === null) {
      bucket = await upsertNewBucket(orgId, channel, date, limit);
    }

    if (bucket.sent_count >= bucket.daily_limit) {
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      return { ok: false, reason: "daily_limit", remaining: 0, retryAt: tomorrow };
    }
    return { ok: true, remaining: bucket.daily_limit - bucket.sent_count };
  },

  async recordSent(orgId: string, channel: CommChannel): Promise<void> {
    const cfg = loadConfig();
    const date = todayInTz(cfg.SEND_WINDOW_TZ);
    const supabase = getSupabase();

    // Read-then-write isn't strictly atomic without a transaction. For
    // typical SDR throughput (<1/sec per channel) the race is benign;
    // we under-send by at most a few in a hot window. Wrap in an RPC
    // when contention becomes real.
    const bucket = await readBucket(orgId, channel, date);
    if (bucket === null) {
      const fresh = await upsertNewBucket(orgId, channel, date, dailyLimitFor(channel));
      const { error } = await supabase
        .from("rate_limit_buckets")
        .update({ sent_count: 1, last_sent_at: new Date().toISOString() })
        .eq("org_id", fresh.org_id)
        .eq("channel", fresh.channel)
        .eq("bucket_date", fresh.bucket_date);
      if (error !== null) {
        throw new FatalError(`rateLimiter.recordSent: ${error.message}`, { cause: error });
      }
      return;
    }
    const { error } = await supabase
      .from("rate_limit_buckets")
      .update({ sent_count: bucket.sent_count + 1, last_sent_at: new Date().toISOString() })
      .eq("org_id", orgId)
      .eq("channel", channel)
      .eq("bucket_date", date);
    if (error !== null) {
      throw new FatalError(`rateLimiter.recordSent: ${error.message}`, { cause: error });
    }
  },

  /**
   * When the next send should fire, jittered inside the remaining window.
   * Callers can `setTimeout(diff)` or hand off to p-queue.
   */
  async nextSendTime(orgId: string, channel: CommChannel): Promise<Date> {
    const cfg = loadConfig();
    const now = new Date();
    const { end } = windowBoundsFor(now, cfg.SEND_WINDOW_TZ, cfg.SEND_WINDOW_START, cfg.SEND_WINDOW_END);
    const date = todayInTz(cfg.SEND_WINDOW_TZ);
    const bucket = (await readBucket(orgId, channel, date)) ?? {
      org_id: orgId,
      channel,
      bucket_date: date,
      sent_count: 0,
      daily_limit: dailyLimitFor(channel),
      last_sent_at: null
    };
    const remaining = Math.max(0, bucket.daily_limit - bucket.sent_count);
    return jitteredNextSendTime(now, end, remaining);
  }
};
