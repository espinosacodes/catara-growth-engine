# Supabase — schema, seed, embeddings

This directory contains the SQL the SDR system runs on.

## What's here

```
migrations/
  0001_init.sql              # extensions, enums, tables, triggers, RLS, RPC
seed/
  leads.sql                  # demo org + 10 Mexican SME prospects
  sat_cfdi_knowledge.sql     # 8 SAT/CFDI chunks (embeddings populated later)
```

## Run locally

Two supported paths.

### Path A — Supabase CLI (recommended)

```bash
# one-time
brew install supabase/tap/supabase

# inside the repo root
supabase init                           # only if .supabase/ doesn't exist
supabase start                          # boots Postgres + Studio + auth
supabase db reset                       # applies migrations/ then seed/
pnpm embed                              # populate vector embeddings
```

The CLI auto-applies `migrations/0001_init.sql` and any files under `seed/`.

### Path B — direct psql (Supabase Cloud or bare Postgres)

```bash
psql "$SUPABASE_DB_URL" -f supabase/migrations/0001_init.sql
psql "$SUPABASE_DB_URL" -f supabase/seed/leads.sql
psql "$SUPABASE_DB_URL" -f supabase/seed/sat_cfdi_knowledge.sql
pnpm embed                              # populate vector embeddings
```

Bare Postgres needs the `auth` schema for the RLS policies to compile. The
migration uses `auth.jwt() ->> 'org_id'`, which Supabase provides out of the
box. If you're on raw Postgres for testing only, either (a) deploy on
Supabase Cloud, or (b) create a stub:

```sql
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(current_setting('request.jwt.claims', true)::jsonb, '{}'::jsonb) $$;
```

## Multi-tenancy model

- Every row in tenant tables carries `org_id`. RLS isolates by
  `auth.jwt() ->> 'org_id'`.
- The backend worker uses the **service role** which bypasses RLS by design
  (Supabase contract). End-user-facing surfaces will mint a per-org JWT and
  use the anon key, at which point RLS is the enforcement edge.
- `lead_context_embeddings` is globally readable (the RAG corpus is
  regulatory data, not tenant data). Writes still require service role.

## Why pgvector (and not OpenSearch)

The SDR engine's vector workload is small (~10² chunks growing to ~10⁴),
read-mostly, and benefits from joining against `leads` and `communications_log`
in a single query. pgvector with an ivfflat index handles that natively
and avoids running a second data store. The reconciliation core's
ingestion workload is different — see `ARCHITECTURE.md` for the
DynamoDB + OpenSearch decision there.
