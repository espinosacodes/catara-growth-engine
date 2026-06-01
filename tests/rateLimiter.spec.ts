import { describe, it, expect } from "vitest";
import { isWithinSendWindow, jitteredNextSendTime } from "../src/lib/rateLimiter.js";

const TZ = "America/Mexico_City";

function ts(iso: string): Date {
  return new Date(iso);
}

describe("isWithinSendWindow", () => {
  it("accepts a time inside the window (CDMX 12:00 → in 09:30-18:00)", () => {
    // 12:00 CDMX in May (CDT, UTC-5) = 17:00 UTC
    expect(isWithinSendWindow(ts("2026-05-25T17:00:00Z"), TZ, "09:30", "18:00")).toBe(true);
  });

  it("rejects a time before the window opens", () => {
    // 06:00 CDMX = 11:00 UTC, before 09:30
    expect(isWithinSendWindow(ts("2026-05-25T11:00:00Z"), TZ, "09:30", "18:00")).toBe(false);
  });

  it("rejects a time after the window closes", () => {
    // 23:00 CDMX = 04:00 UTC next day, after 18:00
    expect(isWithinSendWindow(ts("2026-05-26T04:00:00Z"), TZ, "09:30", "18:00")).toBe(false);
  });
});

describe("jitteredNextSendTime", () => {
  it("returns now when remaining sends is zero", () => {
    const now = ts("2026-05-25T17:00:00Z");
    const end = ts("2026-05-25T23:00:00Z");
    const next = jitteredNextSendTime(now, end, 0);
    expect(next.getTime()).toBe(now.getTime());
  });

  it("schedules inside the remaining window", () => {
    const now = ts("2026-05-25T17:00:00Z");
    const end = ts("2026-05-25T23:00:00Z");
    const next = jitteredNextSendTime(now, end, 30, () => 0.5);
    expect(next.getTime()).toBeGreaterThanOrEqual(now.getTime());
    expect(next.getTime()).toBeLessThanOrEqual(end.getTime());
  });

  it("respects the 30-second floor between sends", () => {
    const now = ts("2026-05-25T17:00:00Z");
    const end = ts("2026-05-25T23:00:00Z");
    // very high random → exponential sample is near 0
    const next = jitteredNextSendTime(now, end, 30, () => 0.999_999);
    expect(next.getTime() - now.getTime()).toBeGreaterThanOrEqual(30_000);
  });

  it("is deterministic when seeded with a fixed RNG", () => {
    const now = ts("2026-05-25T17:00:00Z");
    const end = ts("2026-05-25T23:00:00Z");
    const a = jitteredNextSendTime(now, end, 30, () => 0.42);
    const b = jitteredNextSendTime(now, end, 30, () => 0.42);
    expect(a.getTime()).toBe(b.getTime());
  });
});
