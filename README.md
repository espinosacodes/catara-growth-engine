# Zolvo Growth Engine — LATAM Launch Pack (Mexico)

A closed-loop AI SDR built for the Makers Fellowship 2026-2 Coding Challenge.
It ingests Mexican SME leads, enriches them with CFDI/SAT context via pgvector
RAG, drafts a hyper-personalized Mexican-Spanish outbound email referencing
Zolvo's reconciliation ROI (pagos incompletos, referencias equivocadas, pagos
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
Anthropic + Cal.com + Supabase calls when the corresponding keys are set.

## Repository map

```
supabase/   schema migrations, seed data (10 MX SMEs, 8 SAT/CFDI chunks)
src/        TS edge worker + agent core (Anthropic tool-use loop)
n8n/        importable workflow (visual mirror of the TS code path)
scripts/    demo runner, knowledge-corpus embedder
tests/      vitest suite + committed snapshot of a generated email
```

See `ARCHITECTURE.md` for the full system diagram, multi-tenancy model,
rate-limit strategy, observability, and cost-per-lead math.
See `DEMO_SCRIPT.md` for the minute-by-minute video runbook.

## What's deliberately NOT here

- LinkedIn Sales Navigator scraping — gated behind a typed adapter that
  returns fixtures unless `UNIPILE_API_KEY` is set. LinkedIn API approval
  takes weeks; the adapter pattern preserves the demo while documenting
  the integration shape.
- A CRM sync UI — `communications_log` is the system of record;
  Salesforce/HubSpot export is a 30-line repository method documented in
  ARCHITECTURE.md but not built tonight.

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
