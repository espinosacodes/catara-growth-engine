# Catara Outbound Workflow — node-by-node walkthrough

Import `catara_outbound.workflow.json` into n8n (Workflows → Import from File).
Then create three credentials by the names referenced in the JSON:

| Credential name in n8n        | Type                | Used by                                 |
|-------------------------------|---------------------|-----------------------------------------|
| `Supabase (service role)`     | Supabase API        | every Supabase node                     |
| `OpenAI`                      | OpenAI API          | Embed Query · Draft Email               |
| `Cal.com Bearer`              | Header Auth         | `Authorization: Bearer $CALCOM_API_KEY` |

Environment variables read at runtime (n8n → Settings → Variables):

```
ORG_ID                   00000000-0000-0000-0000-000000000001
OPENAI_MODEL_DRAFT       gpt-4o
POSTMARK_SERVER_TOKEN    <postmark token>
POSTMARK_FROM_ADDRESS    daniela@catara.mx
CALCOM_EVENT_TYPE_ID     <numeric event type id>
```

The workflow mirrors the TypeScript agent in `src/agents/outboundAgent.ts`
node-for-node so the demo can show "this is the same business logic running
two ways."

---

## 1. Every 15 min · *scheduleTrigger*

Fires every 15 minutes. No parameters beyond the interval.
For one-shot demo runs, click **Execute Workflow** instead of waiting.

## 2. Get Fresh Leads · *supabase: getAll*

```
table  : leads
filter : org_id   eq  {{$env.ORG_ID}}
         pipeline_stage  eq  new
limit  : 5
```

Returns up to 5 rows. Each row continues independently down the graph
(n8n's default "main" connection is item-by-item).

## 3. Build Enrichment Query · *code (JS)*

Pure function. For each lead, computes:

- `ragQuery = [industry, ...pain_points].join('. ')`
- `estimated_hours_saved_per_month = monthly_invoice_volume × 0.08 × 6 / 60`

Mirrors `estimateHoursSavedPerMonth()` exactly. Output:

```json
{ "lead": {...}, "ragQuery": "...", "estimated_hours_saved_per_month": 6.6 }
```

## 4. Embed Query (OpenAI) · *httpRequest*

```
POST https://api.openai.com/v1/embeddings
body { model: "text-embedding-3-small", dimensions: 1536, input: $json.ragQuery }
```

Authenticates via the **OpenAI** credential. Returns `{ data: [{ embedding: [..1536..] }] }`.

## 5. Search SAT Corpus · *supabase: rpc*

Calls the `match_lead_context` Postgres function (defined in
`supabase/migrations/0001_init.sql`):

```sql
match_lead_context(
  query_embedding = '[..1536..]'::vector(1536),
  match_threshold = 0.5,
  match_count     = 4,
  locale_filter   = 'es-MX'
)
```

Output: array of `{ id, scope, title, content, source_url, similarity }`.

## 6. Build Chat Payload · *code (JS)*

Assembles the OpenAI Chat Completions request body:

- **System message** = `DANIELA_SYSTEM_PROMPT` (kept condensed inline; the
  canonical source-of-truth is `src/agents/systemPrompts.ts`).
- **User message** = JSON payload with `lead`, `estimated_hours_saved_per_month`,
  and `retrieved_context` (the chunks from node 5).
- **Tools** = `logInteraction`, `bookMeeting` with JSON schemas matching
  the LangChain tool schemas in `src/agents/tools/*`.
- **Model** = `$env.OPENAI_MODEL_DRAFT` (defaults to `gpt-4o`).
- `tool_choice: "auto"`, `temperature: 0.7`.

## 7. Draft Email (OpenAI) · *httpRequest*

```
POST https://api.openai.com/v1/chat/completions
body  $json.body   (assembled in node 6)
```

Returns `{ choices: [{ message: { tool_calls: [...] }, finish_reason } ], usage }`.

## 8. Parse Tool Call · *code (JS)*

Reads `choices[0].message.tool_calls`. If any call is `bookMeeting`, picks
that one (booking takes precedence). Otherwise picks the first tool call
(expected `logInteraction`). Surfaces `tool_name`, `tool_args` (parsed
JSON), and `usage` for downstream nodes.

## 9. Tool == bookMeeting? · *if*

Single-condition: `$json.tool_name == "bookMeeting"`. Branches **true** to
the Cal.com path, **false** to the email path.

### Branch A — true (bookMeeting)

#### 10. Cal.com createBooking · *httpRequest*

```
POST https://api.cal.com/v2/bookings
headers Authorization: Bearer <CALCOM_API_KEY>   ← Header Auth credential
        cal-api-version: 2024-08-13
body    { eventTypeId, start, attendee }
```

#### 11. Insert Meeting · *supabase: insert*

Persists the booking to the `meetings` table with `status = 'confirmed'`.

### Branch B — false (logInteraction)

#### 12. Log Draft · *supabase: insert*

Inserts a row in `communications_log` with `direction='outbound'`,
`status='drafted'`, plus token telemetry from `usage`.

#### 13. Send via Postmark · *httpRequest*

```
POST https://api.postmarkapp.com/email
header X-Postmark-Server-Token: $POSTMARK_SERVER_TOKEN
body   { From, To, Subject, TextBody, MessageStream: "outbound" }
```

#### 14. Mark Sent · *supabase: update*

Patches the row inserted in node 12: `status='sent'`, `sent_at=now`,
`provider_message_id=$json.MessageID`.

#### 15. Advance Lead Stage · *supabase: update*

Promotes the lead `pipeline_stage` from `new` → `contacted` and stamps
`last_contacted_at`. Mirrors the `persist` node in the TS agent.

---

## What's intentionally NOT in the workflow

- **searchKnowledge tool loop** — n8n doesn't naturally do conditional
  multi-turn tool use. If the model wants to call `searchKnowledge` first,
  it does so via the embeddings already fetched in node 4-5 (we eagerly
  retrieve before drafting, so the model rarely needs an extra round-trip).
  The TS agent supports the loop for robustness; n8n trades that for
  simpler flow.
- **Rate limiting & poisson jitter** — the schedule trigger at 15 min
  with `limit: 5` keeps throughput well under daily limits. The
  `rate_limit_buckets` table is still respected by the TS worker; n8n
  inherits the limit by virtue of its trigger cadence.
- **Inbound reply classifier** — that's the Edge Function in
  `src/edge/webhook-inbound-reply.ts`, deployed via Supabase. Not an n8n
  concern.

## Error handling

Set an **Error Workflow** in n8n Settings (the JSON references the slot
but leaves it empty). A 2-node error workflow that posts to Slack
and inserts a row into `pipeline_errors` covers the operational story.
