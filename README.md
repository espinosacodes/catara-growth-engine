# Catara Growth Engine — LATAM Launch Pack (Mexico)

A closed-loop AI sales agent for a fictional B2B reconciliation product
("Catara") launching into Mexico. Built in ~20 hours as a portfolio
piece to demonstrate end-to-end agentic-system engineering — from
streaming LLM tool calls, through Postgres+pgvector RAG, to real Cal.com
bookings, with a quality gate that refuses to ship slop.

It ingests Mexican SME leads, enriches them with CFDI/SAT context via pgvector
RAG, drafts a hyper-personalized Mexican-Spanish outbound email referencing
Catara's reconciliation ROI (pagos incompletos, referencias equivocadas, pagos
consolidados), logs every interaction, and books discovery calls through
Cal.com — all exposed both as a TypeScript edge worker and as an importable
n8n workflow so the same business logic runs on the visual and code paths.

## Quick start

```bash
pnpm install
cp .env.example .env          # fill in keys, or leave MOCK_EXTERNAL=true
pnpm typecheck                # strict TS, noUncheckedIndexedAccess
pnpm test                     # vitest suite (agent snapshot + RAG)
pnpm demo                     # runs the full happy path end-to-end
```

The demo runs deterministically with `MOCK_EXTERNAL=true` and switches to live
OpenAI + Cal.com + Supabase + Postmark calls when the corresponding keys are set.

## Repository map

```
supabase/   schema migrations, seed data (10 MX SMEs, 8 SAT/CFDI chunks)
src/        TS worker + LangGraph agent + Deno Edge Function (inbound webhook)
n8n/        importable workflow (visual mirror of the TS code path)
scripts/    demo runner, knowledge-corpus embedder, inbound-reply simulator
tests/      vitest suite + committed snapshot of a generated email
```

See `ARCHITECTURE.md` for the full system diagram, multi-tenancy model,
rate-limit strategy, observability, and cost-per-lead math.
See `STRATEGY.md` for the three-pillar business case (Growth · Finance · Automation).
See `DEMO_SCRIPT.md` for the 3-minute video runbook.

## Setup from scratch

For a reviewer who just cloned the repo. Total time ≈ 10 minutes.

### Prerequisites

- Node 20+
- pnpm 9 (`corepack enable` or `npm i -g pnpm`)
- A Supabase project (free tier is fine — sign up at supabase.com)
- An OpenAI API key
- Optional: Docker (only for the n8n visual workflow segment)

### Steps

```bash
# 1. Install
pnpm install

# 2. Configure
cp .env.example .env
# Edit .env: fill in OPENAI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
# SUPABASE_DB_URL (the postgres connection string from Supabase). Leave the
# other keys blank for the offline demo (MOCK_EXTERNAL defaults to true).

# 3. Initialize the database
#    Open Supabase Dashboard → SQL Editor, paste-and-run in this order:
#      supabase/migrations/0001_init.sql
#      supabase/seed/leads.sql
#      supabase/seed/sat_cfdi_knowledge.sql
#    (Alternatively: `supabase db reset` if you use the Supabase CLI.)

# 4. Populate the vector embeddings
pnpm embed     # one-shot; idempotent

# 5. Verify
pnpm typecheck && pnpm lint && pnpm test    # → 48 tests should pass

# 6. Run the demo
pnpm demo
```

After step 6, check `communications_log` in Supabase Studio — one row will
be there with a generated Spanish email. If you set `POSTMARK_*` and flip
`MOCK_EXTERNAL=false`, the email is actually delivered.

### Optional — bring up the visual (n8n) workflow

```bash
docker compose up -d n8n
open http://localhost:5678
# Import n8n/catara_outbound.workflow.json (Workflows → Import from File)
# Add three credentials (names must match exactly):
#   Supabase (service role) · OpenAI · Cal.com Bearer
```

### Optional — fire the inbound reply / Cal.com booking flow

```bash
pnpm tsx scripts/simulate-reply.ts
# Picks the most recent outbound, classifies a default "interested" reply
# with gpt-4o-mini, books the next available Cal.com slot. Real meeting URL,
# real Google Calendar invite if your Cal.com → Google Calendar sync is on.
```

## Stack

Node 20 · TypeScript 5 strict · Supabase (Postgres 15 + pgvector + pg_trgm) ·
**LangGraph** state machine · OpenAI (`gpt-4o` drafting, `gpt-4o-mini`
routing, `text-embedding-3-small` for RAG) · n8n 1.66 · Cal.com v2 ·
Postmark · pino · zod · p-retry · p-queue.

## Storage decision (multi-tier)

The SDR system runs on **Postgres+pgvector** (this repo). The reconciliation
core is modelled in `ARCHITECTURE.md` on **DynamoDB + OpenSearch** —
appropriate for the high-write, key-based, fuzzy-match-heavy invoice
ingestion workload. The two systems integrate via an outbox/event-bus
pattern, not a shared database. The repository layer in `src/db/repositories/`
keeps storage swappable behind a port.

## What I'd do differently next time

This was built in ~20 hours for a coding challenge. Things I'd revisit
given more time:

- **The agent's `searchKnowledge` tool loop is implemented but rarely
  exercised** because I eager-fetch RAG context before the model call. In
  a v2 I'd lazy-fetch, tighten the system prompt to ask for context only
  when uncertain, and let the model drive the retrieval cadence. Saves
  ~30% on input tokens and produces more focused emails.
- **The Edge Function for inbound replies is written but not deployed.**
  `scripts/simulate-reply.ts` stands in for the live webhook during the
  demo. Production would deploy via `supabase functions deploy
  webhook-inbound-reply` and set the Postmark inbound hook URL — both
  documented but not exercised against real Postmark inbound during
  the build window.
- **n8n workflow is hand-authored JSON** to avoid the friction of
  exporting from a running n8n. It imports cleanly (verified locally)
  but credential setup is manual. A `scripts/n8n-bootstrap.ts` that
  POSTs credentials + workflow via the n8n API would close the loop.
- **The RAG corpus is intentionally tiny (8 chunks).** Real production
  would carry 200-500 chunks across regulation, case studies, and
  industry insights. The retrieval contract (`match_lead_context` RPC
  with similarity threshold) doesn't change.
- **Quality validator is regex-based.** Catches the obvious banned
  tokens and structural rules. A v2 would add an LLM-as-judge on a
  small eval set per week and surface drift before users notice.
- **No prompt-eval harness yet.** The system prompt is brittle to model
  upgrades; switching from `gpt-4o` to `gpt-5` (or back to Anthropic)
  would require manual re-validation. Next step: a golden-eval set of
  20 leads × expected anchor pain × expected RAG citation, run as part
  of CI.
- **Cost telemetry rolls up via the database only.** Sufficient for
  five customers; an OpenTelemetry exporter to Honeycomb/Datadog would
  be the move at scale.
- **The LinkedIn and WhatsApp channels exist in the schema enum but the
  adapters aren't built.** Email is the only live channel. Unipile is
  the one-day add for LinkedIn.

## License

MIT — see `LICENSE`.
