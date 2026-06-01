import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { addDays, addMinutes, setHours, setMinutes, setSeconds, setMilliseconds } from "date-fns";
import { getSupabase } from "../../db/client.js";
import { loadConfig } from "../../config.js";
import { withRetry } from "../../lib/retry.js";
import { FatalError } from "../../lib/errors.js";
import { logger } from "../../logger.js";

const BookMeetingSchema = z.object({
  proposed_slots_iso: z
    .array(z.string().datetime())
    .min(1)
    .max(5)
    .describe(
      "Hasta 5 horarios candidatos en ISO 8601 (con TZ), en orden de preferencia. Catara confirma el primero disponible."
    ),
  attendee_name: z.string().min(1),
  attendee_email: z.string().email(),
  notes: z.string().max(500).optional()
});

interface BookMeetingContext {
  leadId: string;
  orgId: string;
}

interface CalcomBooking {
  id: string;
  uid: string;
  status: string;
  startTime: string;
  meetingUrl?: string;
}

async function createCalcomBooking(args: {
  startIso: string;
  attendeeName: string;
  attendeeEmail: string;
  notes: string | undefined;
}): Promise<CalcomBooking> {
  const cfg = loadConfig();
  if (cfg.CALCOM_API_KEY === undefined || cfg.CALCOM_EVENT_TYPE_ID === undefined) {
    throw new FatalError("Cal.com creds missing — caller should have used MOCK path");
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
      },
      ...(args.notes !== undefined ? { metadata: { notes: args.notes } } : {})
    })
  });

  if (!response.ok) {
    const body = await response.text();
    const err = Object.assign(new Error(`Cal.com ${response.status}: ${body}`), {
      status: response.status
    });
    throw err;
  }

  const json = (await response.json()) as { data?: CalcomBooking } & CalcomBooking;
  const data = json.data ?? json;
  if (typeof data.id !== "string" && typeof data.id !== "number") {
    throw new FatalError(`Cal.com response missing id: ${JSON.stringify(json).slice(0, 200)}`);
  }
  return {
    id: String(data.id),
    uid: data.uid ?? String(data.id),
    status: data.status,
    startTime: data.startTime,
    ...(data.meetingUrl !== undefined ? { meetingUrl: data.meetingUrl } : {})
  };
}

function nextBusinessDayAt10(now: Date): Date {
  // Mock: next business day, 10:00:00 local.
  let candidate = addDays(now, 1);
  const day = candidate.getDay();
  if (day === 6) candidate = addDays(candidate, 2); // Sat → Mon
  if (day === 0) candidate = addDays(candidate, 1); // Sun → Mon
  candidate = setHours(candidate, 10);
  candidate = setMinutes(candidate, 0);
  candidate = setSeconds(candidate, 0);
  candidate = setMilliseconds(candidate, 0);
  return candidate;
}

export function buildBookMeetingTool(ctx: BookMeetingContext) {
  return tool(
    async (input) => {
      const cfg = loadConfig();
      const useMock =
        cfg.MOCK_EXTERNAL ||
        cfg.CALCOM_API_KEY === undefined ||
        cfg.CALCOM_EVENT_TYPE_ID === undefined;

      const firstSlot = input.proposed_slots_iso[0];
      if (firstSlot === undefined) {
        throw new FatalError("bookMeeting: proposed_slots_iso empty");
      }

      let booking: CalcomBooking;
      if (useMock) {
        const scheduledAt = nextBusinessDayAt10(new Date());
        booking = {
          id: `mock-${ctx.leadId.slice(0, 8)}-${scheduledAt.getTime()}`,
          uid: `mock-uid-${ctx.leadId.slice(0, 8)}`,
          status: "ACCEPTED",
          startTime: scheduledAt.toISOString(),
          meetingUrl: `https://cal.com/catara/discovery?lead=${ctx.leadId.slice(0, 8)}`
        };
        logger.info(
          { tool: "bookMeeting", mode: "mock", scheduledAt: booking.startTime, leadId: ctx.leadId },
          "Meeting booked (mock)"
        );
      } else {
        booking = await withRetry(
          () =>
            createCalcomBooking({
              startIso: firstSlot,
              attendeeName: input.attendee_name,
              attendeeEmail: input.attendee_email,
              notes: input.notes
            }),
          { context: "calcom.createBooking" }
        );
        logger.info(
          { tool: "bookMeeting", mode: "live", bookingId: booking.id, leadId: ctx.leadId },
          "Meeting booked (live)"
        );
      }

      const { error } = await getSupabase().from("meetings").insert({
        lead_id: ctx.leadId,
        org_id: ctx.orgId,
        cal_booking_id: booking.id,
        scheduled_at: booking.startTime,
        duration_min: 30,
        status: booking.status === "ACCEPTED" || booking.status === "confirmed" ? "confirmed" : "pending",
        booking_url: booking.meetingUrl ?? null,
        notes: input.notes ?? null
      });
      if (error !== null) {
        throw new FatalError(`meetings.insert: ${error.message}`, { cause: error });
      }

      return JSON.stringify({
        booking_id: booking.id,
        scheduled_at: booking.startTime,
        status: booking.status,
        meeting_url: booking.meetingUrl ?? null,
        // 30-minute end time so the model can refer to duration in the email
        ends_at: addMinutes(new Date(booking.startTime), 30).toISOString()
      });
    },
    {
      name: "bookMeeting",
      description:
        "Reserva una reunión de discovery de 30 minutos en el calendario de Catara a través de Cal.com. Devuelve booking_id, scheduled_at y meeting_url. Úsala SOLO si el prospecto ya mostró intención clara de reunirse.",
      schema: BookMeetingSchema
    }
  );
}
