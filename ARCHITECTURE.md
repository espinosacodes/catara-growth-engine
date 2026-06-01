# Catara Growth Engine — Architecture

The Growth Engine is the **sales-side counterpart** to Catara's
reconciliation core. Where the core ingests messy bank transfers and
matches them to CFDIs in real time, the Growth Engine ingests messy
prospect signals (CSV, LinkedIn export, manual entry) and produces
hyper-personalized Mexican-Spanish outbound that books discovery calls
without human intervention. Both systems are multi-tenant, both run on
event-driven pipelines, and both treat the customer's CFO as the actual
end user.

This document is the system map. The implementation lives in this repo
(`src/`, `supabase/`, `n8n/`); the reconciliation core is a separate
service and is included here only at the interface seam.

---

## 1. System diagram

```
                                                                          
   ┌──────────────────────┐    ┌──────────────────────┐                   
   │  Lead sources        │    │  Manual ingest       │                   
   │  Apollo · Apify ·    │    │  CSV uploads ·       │                   
   │  LinkedIn export     │    │  Hand entry          │                   
   └─────────┬────────────┘    └──────────┬───────────┘                   
             │                            │                               
             └──────────┬─────────────────┘                               
                        ▼                                                 
            ┌─────────────────────────┐                                   
            │  Ingestion              │                                   
            │  n8n trigger / TS       │                                   
            │  workers/enrichLead     │                                   
            └────────────┬────────────┘                                   
                         ▼                                                
   ┌─────────────────────────────────────────────────────────────┐        
   │  Supabase (Postgres 15 + pgvector + pg_trgm)                │        
   │  ───────────────────────────────────────────                │        
   │  organizations · leads · lead_context_embeddings (1536d)    │        
   │  communications_log · meetings · rate_limit_buckets         │        
   │  RLS by org_id  ·  match_lead_context() RPC                 │        
   └─────────────────────────────────────────────────────────────┘        
                         ▲                                                
        ┌────────────────┼─────────────────┐                              
        │                │                 │                              
        ▼                ▼                 ▼                              
   ┌──────────┐    ┌──────────────┐   ┌─────────────────┐                 
   │ retrieve │    │ persist log  │   │  rate_limit     │                 
   │ RAG ctx  │    │ + meetings   │   │  token bucket   │                 
   └────┬─────┘    └──────────────┘   └─────────────────┘                 
        │                                                                 
        ▼                                                                 
   ┌─────────────────────────────────────────────────────────────┐        
   │  Agentic reasoning stack                                    │        
   │  ───────────────────────────                                │        
   │  LangGraph StateGraph                                       │        
   │   loadLead → retrieveContext → callModel ⇄ executeTools     │        
   │                                  → persist                  │        
   │                                                             │        
   │  ChatOpenAI gpt-4o (streaming)  + tools:                    │        
   │    searchKnowledge · bookMeeting · logInteraction           │        
   │  ChatOpenAI gpt-4o-mini  → reply classifier (7 intents)     │        
   └─────────────────────────────────────────────────────────────┘        
                         │                                                
        ┌────────────────┼─────────────────┐                              
        ▼                ▼                 ▼                              
   ┌──────────┐    ┌──────────────┐   ┌─────────────────┐                 
   │ Postmark │    │ Unipile      │   │ WhatsApp Cloud  │                 
   │ outbound │    │ LinkedIn DM  │   │ API             │                 
   └────┬─────┘    └──────┬───────┘   └────────┬────────┘                 
        │                 │                    │                          
        └─────────────────┼────────────────────┘                          
                          ▼                                               
            ┌─────────────────────────────┐                               
            │  Inbound webhooks           │                               
            │  ┌───────────────────────┐  │                               
            │  │ Supabase Edge Fn      │  │                               
            │  │ HMAC-SHA256 verify    │  │                               
            │  │ → classify (haiku-    │  │                               
            │  │   class gpt-4o-mini)  │  │                               
            │  │ → upsert comm + lead  │  │                               
            │  └───────────────────────┘  │                               
            └────────────┬────────────────┘                               
                         ▼                                                
              ┌─────────────────────┐                                     
              │  Cal.com v2         │                                     
              │  createBooking      │                                     
              └─────────────────────┘                                     
                                                                          
   ─── seam ─── outbox events ───────────────────────────────────────     
                                                                          
   ┌─────────────────────────────────────────────────────────────┐        
   │  Catara Reconciliation Core (separate service, prod target)  │        
   │  ─────────────────────────────────────────────────────────  │        
   │  DynamoDB (transactions, payments, match-state)             │        
   │  OpenSearch (fuzzy reference matching, BM25)                │        
   │  Lambda workers (PDF/email/banking-API ingest)              │        
   │                                                             │        
   │  Growth Engine writes outbox events here:                   │        
   │   ▸ MEETING_BOOKED → CRM webhook                            │        
   │   ▸ LEAD_WON       → onboarding pipeline                    │        
   └─────────────────────────────────────────────────────────────┘        

   Cross-cutting:                                                         
   • pino structured logs → Axiom/Datadog (PII + body redaction)          
   • p-retry + classified errors (RateLimit / Auth / Transient / Fatal)   
   • secrets via Supabase Vault + .env (no plaintext in repo)             
```

---

## 2. Multi-tenancy model

Every tenant-owned table carries `org_id` and has an RLS policy
`org_isolation` using `auth.jwt() ->> 'org_id'`. There are exactly three
trust boundaries:

| Caller                          | Auth                          | Sees                                |
|---------------------------------|-------------------------------|-------------------------------------|
| Backend worker / agent          | `SUPABASE_SERVICE_ROLE_KEY`   | Everything (RLS bypassed by design) |
| Future customer dashboard       | Per-org JWT, anon key         | Only rows where `org_id = jwt.org_id` |
| Public webhooks (HMAC-verified) | No DB access — Edge Fn only   | N/A                                 |

The Edge Function uses the service role internally **after** HMAC
verification on the inbound signature. The function never trusts the
caller's claim about which `org_id` to write to; it derives it from the
matched lead.

The RAG corpus (`lead_context_embeddings`) is intentionally NOT tenant-keyed
— SAT/CFDI regulation is identical across tenants. It carries a `lecREAD ALL`
policy and is service-role-write only.

---

## 3. Rate limiting & deliverability

### Per-org daily caps

```
rate_limit_buckets primary key (org_id, channel, bucket_date)
default daily limits:  email 50/mailbox  ·  LinkedIn 80  ·  whatsapp 25
```

Two-phase counter pattern:
1. `canSend(orgId, channel)` reads the bucket — returns `{ ok, reason, retryAt }`.
2. After provider returns success, `recordSent(orgId, channel)` increments.

The 2-phase approach keeps the counter honest when sends fail between
check and increment.

### Poisson jitter

`jitteredNextSendTime(now, windowEnd, remaining)` samples an exponential
delay with mean `remainingWindowMs / remainingSends` and a 30-second
floor. The send window is `09:30-18:00 America/Mexico_City` so messages
land in CFO inboxes during working hours regardless of where n8n is
hosted. Outside the window, sends are deferred to next-day start.

### Deliverability hygiene

- SPF + DKIM on `catara.mx` via Postmark.
- BIMI when the brand mark is ready.
- One sending domain per org once we hit ~3 orgs (avoids cross-tenant
  reputation contamination).
- Soft bounces → `status='bounced'` + remove from queue; hard bounces
  → suppression list + `pipeline_stage='lost'`.

---

## 4. Webhook security

Inbound replies hit `/functions/v1/webhook-inbound-reply` (Supabase Edge).
Verification:

1. Read raw body before JSON parse (signature is over the raw bytes).
2. Compute `HMAC-SHA256(rawBody, POSTMARK_INBOUND_HMAC_SECRET)`.
3. Constant-time compare against `X-Webhook-Signature` header.
4. Reject `401` if mismatch.

For Postmark specifically (which uses Basic Auth by default), we run an
edge-side proxy that re-signs with our HMAC before invoking the
function. This keeps the trust boundary uniform: every inbound that hits
the Edge Function is HMAC-verified, regardless of provider.

The function logs but does not crash on bad signatures — silent 401s
are easier to abuse than 200s. Real attacks would be visible in the
Edge logs as a spike of 401s on the same IP.

---

## 5. Observability

- **Logs**: pino JSON in prod, pino-pretty in dev. Every log carries
  `service: catara-growth-engine` + `env`. Redaction paths cover API
  keys, `decision_maker_email`, and full message bodies (production
  log level surfaces only `body[..60]` snippets via the agent's
  metadata field).
- **Traces**: every agent node logs a `node` field + run-id (LangGraph
  thread_id when checkpointing is enabled). Stitching is `traceId =
  communicationId` once `logInteraction` has run.
- **Metrics**: `llm_input_tokens`, `llm_output_tokens`, `llm_cost_usd`
  are persisted PER ROW in `communications_log`. The cost dashboard
  is `select sum(llm_cost_usd), count(*) from communications_log
  where generated_at > now() - interval '7 days' group by org_id`.
- **Alerts**: error rate > 2% on the agent loop, retry budget exhausted,
  daily-limit hit before noon (probable misconfiguration).

---

## 6. Cost model

### LLM cost per lead (target < $0.04)

Typical run for one lead:

| Step                  | Model            | Input tokens | Output tokens | USD    |
|-----------------------|------------------|--------------|---------------|--------|
| Embed RAG query       | text-emb-3-small | 30           | —             | $0.0000006 |
| Draft email           | gpt-4o           | ~1,200       | ~280          | $0.0058    |
| Reply classification  | gpt-4o-mini      | ~250         | ~5            | $0.0000405 |
| (optional 2nd draft)  | gpt-4o           | ~1,500       | ~250          | $0.0063    |
| **Total per lead**    |                  |              |               | **~$0.012–$0.018** |

Well below the $0.04 target. Where the budget actually goes at scale:

- 1,000 leads/day × $0.015 = **$15/day** = ~$450/mo per org at peak.
- Embeddings ingest is one-time ($0.0002 per chunk × ~500 chunks = $0.10).
- Reply classification is the cheapest hop and runs on every inbound.

### Infrastructure cost

- Supabase Pro: $25/mo per org (auth, DB, edge, vault). Free tier covers
  the demo + first paying customer.
- n8n self-hosted: $0 (single $5/mo VPS handles dozens of orgs).
- Postmark: $15/mo for 10k emails (covers ~3 orgs at 50/day).
- Cal.com: free tier (paid only when we need round-robin teams).

At 5 active customers paying ~$1,500/mo each, infra is <5% of revenue.

---

## 7. Cost-to-customer ROI math

### Per-customer savings

A typical mid-market Mexican SME (Bocaza Foods profile):

```
monthly_invoice_volume        = 500–1,500
reconciliation_error_rate     = ~8%
manual_resolution_per_error   = 6 min (avg, includes CFDI complement)
hours_lost_per_month          = volume × 0.08 × 6 / 60
                              = ~4 to ~12 hours/month
```

Loaded cost of a finance analyst in CDMX: ~$320/h MXN ≈ $19 USD.
→ Direct savings: **$76–$228 USD/month** per customer in recovered hours.

Plus indirect: fewer late complementos de pago = fewer SAT fines
(typically 1,500 MXN per omitted complement, accruing fast).

### Per-Catara SDR replacement

A human SDR in CDMX costs ~$2,500 USD/mo (salary + tools + commissions).
A human SDR sends ~30 personalized cold emails/day. Daniela (this
system) sends 50/day per mailbox at ~$0.015 each = $22/mo in LLM cost,
plus $25/mo Supabase and proportional Postmark.

```
Human SDR     : $2,500/mo, ~600 emails/mo, $4.16 per email
Daniela       : ~$50/mo,   1,500 emails/mo, $0.033 per email   (125× cheaper)
```

And every email is in Mexican Spanish, CFDI-aware, and structurally
identical to a senior SDR's. The differentiator is not "AI does cold
email" (cf. Apollo, Outreach) — it's **CFDI-aware Spanish that survives
the CFO's spam filter and ego-filter**.

---

## 8. Why this storage split (the question that came up in design)

The Growth Engine runs on **Postgres + pgvector + pg_trgm**. The
reconciliation core that Catara already sells should run on **DynamoDB +
OpenSearch**. Both are right calls for their workloads:

| | Growth Engine (SDR) | Reconciliation Core |
|---|---|---|
| Volume | ~10² writes/sec peak | ~10⁴ writes/sec ingest |
| Access pattern | Joins, aggregations, RAG | Key-based + fuzzy match |
| Read shape | "Show me all leads + last comm + RAG retrieval" | "Get by invoice_id, find by reference~" |
| Vector workload | RAG over SAT corpus (10²–10³ chunks) | None natively |
| ACID needs | "1 payment closes 3 invoices" — N/A here | Yes — TransactWrite (DDB) or composite payment_application doc |
| Right tool | Postgres + pgvector + pg_trgm | DynamoDB + OpenSearch |

The two systems integrate by **outbox events** (postgres → SNS/EventBridge
→ reconciliation core), not a shared DB. This means:

- The Growth Engine can ship today on Supabase free tier.
- The reconciliation core can scale independently.
- We never have a deploy where one system blocks the other.
- Either side can be replaced without re-architecting the other.

The repository pattern in `src/db/repositories/` is the seam. The day a
customer says "we want everything in DynamoDB" we swap the repo
implementations behind the same interface and the agent/worker code
doesn't change.

---

## 9. Failure modes we've thought about

| Failure                                    | Detection                                | Response                                |
|--------------------------------------------|------------------------------------------|------------------------------------------|
| OpenAI rate limit                          | `RateLimitError` thrown by classifier    | p-retry with `Retry-After` header        |
| OpenAI down                                | Repeated `TransientError` past budget    | n8n error workflow → Slack + pause       |
| Supabase down                              | `FatalError` from any repo               | Worker exits non-zero; n8n retries on next interval |
| Quality check fails (model regression)     | `validateEmail()` returns `ok: false`    | `status='failed'`, no send, alert        |
| Lead has no `decision_maker_email`         | Insert fails CHECK constraint            | Surface to operator, skip lead           |
| Webhook signature mismatch                 | HMAC compare returns false               | 401, log IP, no DB write                 |
| Cal.com booking conflict                   | Cal.com returns 409                      | Re-propose next slot from `proposed_slots_iso` |
| RAG misses (no chunk above threshold)      | Empty `retrievedContext`                 | Agent drafts without citation; quality check still applies |
