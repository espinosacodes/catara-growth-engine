/**
 * scripts/simulate-reply.ts — fire the inbound-reply path from the
 * terminal, without needing the Supabase Edge Function deployed.
 *
 * What it does (identical to src/edge/webhook-inbound-reply.ts):
 *   1. Picks the most recent outbound comm (or a specific lead via --lead).
 *   2. Inserts an inbound communications_log row with the reply body.
 *   3. Classifies the reply with gpt-4o-mini.
 *   4. If intent === "interested", calls Cal.com v2 /bookings to create
 *      a real meeting, inserts meetings row, advances pipeline_stage.
 *
 * Usage:
 *   pnpm tsx scripts/simulate-reply.ts                        # interested reply, latest lead
 *   pnpm tsx scripts/simulate-reply.ts --lead <uuid>          # specific lead
 *   pnpm tsx scripts/simulate-reply.ts --body "ahora no"      # custom reply
 *   pnpm tsx scripts/simulate-reply.ts --intent objection_pricing  # force intent
 */

import { addDays } from "date-fns";
import { loadConfig } from "../src/config.js";
import { logger } from "../src/logger.js";
import { getSupabase } from "../src/db/client.js";
import { leadsRepo } from "../src/db/repositories/leads.repo.js";
import { communicationsRepo } from "../src/db/repositories/communications.repo.js";
import { classifyReply } from "../src/workers/replyClassifier.js";
import { withRetry } from "../src/lib/retry.js";
import { FatalError } from "../src/lib/errors.js";
import type { ReplyIntent } from "../src/db/types.js";

interface CliArgs {
  leadId: string | undefined;
  body: string;
  intentOverride: ReplyIntent | undefined;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const out: CliArgs = {
    leadId: undefined,
    body: "Sí, me interesa. Esta semana me viene bien — ¿jueves o viernes?",
    intentOverride: undefined
  };
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    const value = args[i + 1];
    if (flag === "--lead" && value !== undefined) {
      out.leadId = value;
      i += 1;
    } else if (flag === "--body" && value !== undefined) {
      out.body = value;
      i += 1;
    } else if (flag === "--intent" && value !== undefined) {
      out.intentOverride = value as ReplyIntent;
      i += 1;
    }
  }
  return out;
}

function banner(title: string): void {
  process.stdout.write(`\n${"=".repeat(70)}\n  ${title}\n${"=".repeat(70)}\n\n`);
}
function section(title: string): void {
  process.stdout.write(`\n--- ${title} ---\n\n`);
}

interface CalcomBookingResponse {
  id: string | number;
  uid?: string;
  status?: string;
  start?: string;
  startTime?: string;
  end?: string;
  meetingUrl?: string;
}

async function callCalcom(args: {
  startIso: string;
  attendeeName: string;
  attendeeEmail: string;
}): Promise<CalcomBookingResponse> {
  const cfg = loadConfig();
  if (cfg.CALCOM_API_KEY === undefined || cfg.CALCOM_EVENT_TYPE_ID === undefined) {
    throw new FatalError("Cal.com creds missing (CALCOM_API_KEY / CALCOM_EVENT_TYPE_ID)");
  }

  const response = await fetch("https://api.cal.com/v2/bookings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.CALCOM_API_KEY}`,
      "cal-api-version": "2024-08-13"
    },
    body: JSON.stringify({
      eventTypeId: Number(cfg.CALCOM_EVENT_TYPE_ID),
      start: args.startIso,
      attendee: {
        name: args.attendeeName,
        email: args.attendeeEmail,
        timeZone: cfg.SEND_WINDOW_TZ,
        language: "es"
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    const err = Object.assign(new Error(`Cal.com ${response.status}: ${errText}`), {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries())
    });
    throw err;
  }

  const json = (await response.json()) as { data?: CalcomBookingResponse } & CalcomBookingResponse;
  return json.data ?? json;
}

interface CalcomSlotsResponse {
  data: {
    slots: Record<string, Array<{ time: string }>>;
  };
}

/**
 * Query Cal.com /v2/slots/available and return the first free slot in the
 * next `daysAhead` days. The API already filters out booked slots and
 * times outside the host's schedule, so the first result is always safe
 * to book against (modulo a race between query and POST /bookings).
 */
async function findFirstAvailableSlot(daysAhead = 7): Promise<string> {
  const cfg = loadConfig();
  if (cfg.CALCOM_API_KEY === undefined || cfg.CALCOM_EVENT_TYPE_ID === undefined) {
    throw new FatalError("Cal.com creds missing (CALCOM_API_KEY / CALCOM_EVENT_TYPE_ID)");
  }
  const start = new Date();
  const end = addDays(start, daysAhead);
  const url = new URL("https://api.cal.com/v2/slots/available");
  url.searchParams.set("eventTypeId", cfg.CALCOM_EVENT_TYPE_ID);
  url.searchParams.set("startTime", start.toISOString());
  url.searchParams.set("endTime", end.toISOString());

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${cfg.CALCOM_API_KEY}`,
      "cal-api-version": "2024-08-13"
    }
  });

  if (!response.ok) {
    throw new FatalError(`Cal.com slots query ${response.status}: ${await response.text()}`);
  }

  const json = (await response.json()) as CalcomSlotsResponse;
  const days = Object.keys(json.data?.slots ?? {}).sort();
  for (const day of days) {
    const slots = json.data.slots[day] ?? [];
    const first = slots[0];
    if (first !== undefined) return first.time;
  }
  throw new FatalError(`No available Cal.com slots in the next ${daysAhead} days`);
}

async function findLatestContactedLeadId(): Promise<string | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("communications_log")
    .select("lead_id, generated_at")
    .eq("direction", "outbound")
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ lead_id: string; generated_at: string }>();
  if (error !== null) throw new FatalError(`finding latest comm: ${error.message}`);
  return data?.lead_id ?? null;
}

async function findParentOutbound(leadId: string): Promise<string | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("communications_log")
    .select("id")
    .eq("lead_id", leadId)
    .eq("direction", "outbound")
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string }>();
  if (error !== null) throw new FatalError(`finding parent outbound: ${error.message}`);
  return data?.id ?? null;
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  const args = parseArgs();

  banner("Simulate inbound reply");

  const leadId = args.leadId ?? (await findLatestContactedLeadId());
  if (leadId === null) {
    process.stderr.write("No outbound communications found — run `pnpm demo` first.\n");
    process.exitCode = 1;
    return;
  }

  const lead = await leadsRepo.getById(leadId);
  if (lead === null) {
    process.stderr.write(`Lead ${leadId} not found.\n`);
    process.exitCode = 1;
    return;
  }

  section("Step 1 — Inbound reply received");
  process.stdout.write(
    `from   : ${lead.decision_maker_name} <${lead.decision_maker_email}>\n` +
      `lead   : ${lead.company_name} (${lead.industry})\n` +
      `body   : ${args.body}\n`
  );

  section("Step 2 — Persisting inbound row");
  const parentId = await findParentOutbound(leadId);
  const inboundRow = await communicationsRepo.logDraft({
    leadId,
    orgId: lead.org_id,
    channel: "email",
    direction: "inbound",
    subject: "Re: prospección Catara",
    body: args.body,
    llmModel: null,
    llmInputTokens: null,
    llmOutputTokens: null,
    llmCostUsd: null,
    parentMessageId: parentId,
    status: "replied"
  });
  process.stdout.write(
    `communication_id  : ${inboundRow.id}\n` +
      `parent_message_id : ${parentId ?? "(none)"}\n`
  );

  section("Step 3 — Classifying intent (gpt-4o-mini)");
  let intent: ReplyIntent;
  let modelRaw = "(forced)";
  if (args.intentOverride !== undefined) {
    intent = args.intentOverride;
  } else {
    const result = await classifyReply(args.body);
    intent = result.intent;
    modelRaw = result.modelRaw;
  }
  process.stdout.write(
    `intent          : ${intent}\n` +
      `model raw       : "${modelRaw}"\n` +
      `router model    : ${cfg.OPENAI_MODEL_ROUTER}\n`
  );

  // Persist the classified intent on the inbound row.
  await communicationsRepo.setReplyIntent(inboundRow.id, intent);

  section("Step 4 — Pipeline stage transition");
  let nextStage: "replied" | "booked" | "lost" | null = null;
  if (intent === "interested") {
    nextStage = "booked"; // we'll advance only after Cal.com confirms below
  } else if (intent === "not_interested") {
    nextStage = "lost";
  } else if (intent.startsWith("objection_")) {
    nextStage = "replied";
  }

  if (intent !== "interested") {
    if (nextStage !== null) {
      await leadsRepo.updateStage(leadId, nextStage);
      process.stdout.write(`Stage advanced → ${nextStage}\n`);
    } else {
      process.stdout.write(`No stage change for intent=${intent}\n`);
    }
    banner("Done — no booking (intent != interested)");
    return;
  }

  section("Step 5 — Cal.com bookMeeting");
  let startIso: string;
  try {
    startIso = await findFirstAvailableSlot(7);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Could not find an available slot: ${message}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    `attendee  : ${lead.decision_maker_name} <${lead.decision_maker_email}>\n` +
      `slot      : ${startIso} (first available)\n` +
      `event_id  : ${cfg.CALCOM_EVENT_TYPE_ID ?? "(missing)"}\n`
  );

  let booking: CalcomBookingResponse;
  try {
    booking = await withRetry(
      () =>
        callCalcom({
          startIso,
          attendeeName: lead.decision_maker_name,
          attendeeEmail: lead.decision_maker_email
        }),
      { context: "calcom.bookings.create", retries: 2 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Cal.com call failed: ${message}\n`);
    process.exitCode = 1;
    return;
  }

  const bookingId = String(booking.id);
  const scheduledAt = booking.startTime ?? booking.start ?? startIso;
  const meetingUrl = booking.meetingUrl ?? null;

  const supabase = getSupabase();
  const { error: insErr } = await supabase.from("meetings").insert({
    lead_id: leadId,
    org_id: lead.org_id,
    cal_booking_id: bookingId,
    scheduled_at: scheduledAt,
    duration_min: 30,
    status: "confirmed",
    booking_url: meetingUrl,
    notes: "Triggered by inbound 'interested' reply"
  });
  if (insErr !== null) {
    process.stderr.write(`meetings.insert failed: ${insErr.message}\n`);
    process.exitCode = 1;
    return;
  }

  await leadsRepo.updateStage(leadId, "booked");

  process.stdout.write(
    `\nbooking_id     : ${bookingId}\n` +
      `scheduled_at   : ${scheduledAt}\n` +
      `meeting_url    : ${meetingUrl ?? "(none)"}\n` +
      `status         : confirmed\n`
  );

  banner("Done — Cal.com event created, lead advanced to 'booked'");
  process.stdout.write(`Check https://app.cal.com/bookings — the event is there.\n`);
}

main().catch((err: unknown) => {
  logger.error(
    { err: err instanceof Error ? { message: err.message, name: err.name } : err },
    "simulate-reply failed"
  );
  process.exitCode = 1;
});
