// deno-lint-ignore-file no-explicit-any
/**
 * Supabase Edge Function — Postmark/SendGrid inbound webhook handler.
 * Runtime: Deno (not Node). This file is excluded from the Node tsconfig
 * and uses URL specifier imports.
 *
 * Deploy:
 *   supabase functions deploy webhook-inbound-reply --no-verify-jwt
 *
 * Configure your provider's inbound webhook to POST here with header:
 *   X-Webhook-Signature: <hex HMAC-SHA256 of raw body using POSTMARK_INBOUND_HMAC_SECRET>
 *
 * Flow:
 *   1. Verify HMAC signature (constant-time comparison).
 *   2. Parse provider payload → from address + body text.
 *   3. Look up the lead by decision_maker_email (case-insensitive).
 *   4. Classify the reply via gpt-4o-mini (raw fetch, JSON mode).
 *   5. Insert inbound communications_log row.
 *   6. Update lead.pipeline_stage based on intent.
 *   7. Return 200 with the classified intent.
 */

// @ts-expect-error — Deno URL-import; resolved at deploy time, not in Node tsc.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
// @ts-expect-error — Deno serve API.
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";

// --- env (Deno) -----------------------------------------------------------
// @ts-expect-error — Deno global.
const env = (k: string): string | undefined => Deno.env.get(k);

const SUPABASE_URL = env("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const HMAC_SECRET = env("POSTMARK_INBOUND_HMAC_SECRET");
const OPENAI_API_KEY = env("OPENAI_API_KEY");
const OPENAI_MODEL_ROUTER = env("OPENAI_MODEL_ROUTER") ?? "gpt-4o-mini";

if (SUPABASE_URL === undefined || SUPABASE_SERVICE_ROLE_KEY === undefined) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

// --- HMAC verification ----------------------------------------------------

async function verifyHmac(rawBody: string, signature: string | null): Promise<boolean> {
  if (HMAC_SECRET === undefined) {
    // No secret configured → development mode, log loudly and accept.
    console.warn("[edge] POSTMARK_INBOUND_HMAC_SECRET unset — accepting unsigned webhook");
    return true;
  }
  if (signature === null || signature.length === 0) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(HMAC_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBytes = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const expected = Array.from(new Uint8Array(sigBytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  // Constant-time compare
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return diff === 0;
}

// --- payload normalization (Postmark + SendGrid) --------------------------

interface InboundReply {
  fromEmail: string;
  subject: string;
  textBody: string;
  providerMessageId: string | null;
  inReplyTo: string | null;
}

function normalize(payload: any): InboundReply {
  // Postmark inbound shape
  if (typeof payload.From === "string") {
    return {
      fromEmail: payload.FromFull?.Email ?? payload.From,
      subject: payload.Subject ?? "",
      textBody: payload.TextBody ?? payload.StrippedTextReply ?? "",
      providerMessageId: payload.MessageID ?? null,
      inReplyTo: payload.InReplyTo ?? null
    };
  }
  // SendGrid inbound parse shape (form-encoded converted to object)
  if (typeof payload.from === "string") {
    const match = /<([^>]+)>/.exec(payload.from);
    return {
      fromEmail: match?.[1] ?? payload.from,
      subject: payload.subject ?? "",
      textBody: payload.text ?? "",
      providerMessageId: payload["message-id"] ?? null,
      inReplyTo: payload["in-reply-to"] ?? null
    };
  }
  throw new Error("Unrecognised inbound webhook payload shape");
}

// --- classifier (raw fetch, no LangChain in Deno) -------------------------

const CLASSIFIER_PROMPT = `Eres un clasificador de respuestas de prospectos B2B mexicanos a correos de prospección. Recibes el cuerpo de una respuesta entrante y devuelves UNA de estas intenciones:

- interested            → muestra interés, pide más info, sugiere fecha
- objection_pricing     → cuestiona precio, descuento, presupuesto
- objection_timing      → no es buen momento, en Q próximo, ahora no
- objection_authority   → "debo consultarlo con...", "esto lo ve el CFO"
- not_interested        → rechaza, pide no contactar, unsubscribe
- ooo                   → out of office, ausencia automática
- other                 → cualquier otro caso ambiguo

Devuelves SOLO el identificador en minúsculas, sin explicación.`;

const VALID_INTENTS = new Set([
  "interested",
  "objection_pricing",
  "objection_timing",
  "objection_authority",
  "not_interested",
  "ooo",
  "other"
]);

async function classify(text: string): Promise<string> {
  if (OPENAI_API_KEY === undefined) return "other";
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: OPENAI_MODEL_ROUTER,
      temperature: 0,
      max_tokens: 8,
      messages: [
        { role: "system", content: CLASSIFIER_PROMPT },
        { role: "user", content: text.slice(0, 4_000) }
      ]
    })
  });
  if (!response.ok) {
    console.error(`[edge] classifier failed: ${response.status}`);
    return "other";
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content ?? "";
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z_]/gu, "");
  return VALID_INTENTS.has(cleaned) ? cleaned : "other";
}

// --- intent → pipeline stage mapping --------------------------------------

function nextStageForIntent(intent: string): string | null {
  if (intent === "interested") return "replied";
  if (intent === "not_interested") return "lost";
  if (intent === "objection_pricing" || intent === "objection_timing" || intent === "objection_authority") {
    return "replied";
  }
  return null;
}

// --- handler --------------------------------------------------------------

serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-webhook-signature");
  const verified = await verifyHmac(rawBody, signature);
  if (!verified) {
    console.warn("[edge] HMAC verification failed");
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  let reply: InboundReply;
  try {
    reply = normalize(payload);
  } catch (err) {
    console.error("[edge] normalize failed:", err);
    return new Response("Unrecognised payload", { status: 422 });
  }

  // Look up lead by decision maker email (case-insensitive).
  const { data: leads, error: leadErr } = await supabase
    .from("leads")
    .select("id, org_id, pipeline_stage")
    .ilike("decision_maker_email", reply.fromEmail)
    .limit(1);

  if (leadErr !== null) {
    console.error("[edge] lead lookup failed:", leadErr.message);
    return new Response("Lookup failed", { status: 500 });
  }
  const lead = leads?.[0];
  if (lead === undefined) {
    console.warn("[edge] no lead matched for", reply.fromEmail);
    return new Response(JSON.stringify({ ignored: true, reason: "no_matching_lead" }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }

  const intent = await classify(reply.textBody);

  // Find the most recent outbound to thread on.
  const { data: parent } = await supabase
    .from("communications_log")
    .select("id")
    .eq("lead_id", lead.id)
    .eq("direction", "outbound")
    .order("generated_at", { ascending: false })
    .limit(1);
  const parentMessageId = parent?.[0]?.id ?? null;

  const { error: insErr } = await supabase.from("communications_log").insert({
    lead_id: lead.id,
    org_id: lead.org_id,
    parent_message_id: parentMessageId,
    channel: "email",
    direction: "inbound",
    subject: reply.subject,
    body: reply.textBody,
    reply_intent: intent,
    provider_message_id: reply.providerMessageId,
    status: "replied",
    metadata: { in_reply_to: reply.inReplyTo }
  });
  if (insErr !== null) {
    console.error("[edge] communications_log insert failed:", insErr.message);
    return new Response("Insert failed", { status: 500 });
  }

  const nextStage = nextStageForIntent(intent);
  if (nextStage !== null) {
    const { error: upErr } = await supabase
      .from("leads")
      .update({ pipeline_stage: nextStage })
      .eq("id", lead.id);
    if (upErr !== null) {
      console.error("[edge] lead stage update failed:", upErr.message);
    }
  }

  return new Response(
    JSON.stringify({ ok: true, lead_id: lead.id, intent, next_stage: nextStage }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
});
