-- ============================================================================
-- Catara Growth Engine — initial schema (Postgres 15 + pgvector + pg_trgm)
--
-- Multi-tenant by `organizations(id)`. Service-role bypasses RLS for the
-- backend worker; the `org_isolation` policy is in place for the day a
-- customer-facing dashboard speaks to this DB directly with a per-org JWT.
--
-- All mutable tables carry `updated_at` maintained by a single trigger
-- function. Reconciliation core (DynamoDB + OpenSearch) lives elsewhere
-- and integrates via an outbox event-bus, not by sharing this database.
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "vector";
create extension if not exists "pg_trgm";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'pipeline_stage') then
    create type pipeline_stage as enum (
      'new', 'enriched', 'contacted', 'replied',
      'booked', 'won', 'lost', 'unsubscribed'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'comm_channel') then
    create type comm_channel as enum ('email', 'linkedin', 'whatsapp');
  end if;

  if not exists (select 1 from pg_type where typname = 'comm_direction') then
    create type comm_direction as enum ('outbound', 'inbound');
  end if;

  if not exists (select 1 from pg_type where typname = 'comm_status') then
    create type comm_status as enum (
      'drafted', 'sent', 'bounced',
      'replied', 'meeting_booked', 'failed'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'embedding_scope') then
    create type embedding_scope as enum (
      'regulation', 'industry_insight', 'case_study', 'objection_handler'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'meeting_status') then
    create type meeting_status as enum (
      'pending', 'confirmed', 'cancelled', 'completed', 'no_show'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'reply_intent') then
    create type reply_intent as enum (
      'interested', 'objection_pricing', 'objection_timing',
      'objection_authority', 'not_interested', 'ooo', 'other'
    );
  end if;
end$$;

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- organizations (multi-tenant root)
-- ---------------------------------------------------------------------------
create table if not exists organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger trg_organizations_updated_at
  before update on organizations
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- leads
-- ---------------------------------------------------------------------------
create table if not exists leads (
  id                      uuid primary key default gen_random_uuid(),
  org_id                  uuid not null references organizations(id) on delete cascade,
  company_name            text not null,
  company_domain          text not null,
  industry                text not null,
  employee_count_range    text not null check (
                            employee_count_range in (
                              '1-10','11-50','51-200','201-500','501-1000','1000+'
                            )
                          ),
  country                 text not null default 'MX' check (length(country) = 2),
  city                    text,
  decision_maker_name     text not null,
  decision_maker_role     text not null,
  decision_maker_email    text not null check (
                            decision_maker_email ~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
                          ),
  linkedin_url            text,
  monthly_invoice_volume  integer not null check (monthly_invoice_volume >= 0),
  pain_points             jsonb not null default '[]'::jsonb,
  pipeline_stage          pipeline_stage not null default 'new',
  last_contacted_at       timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  unique (org_id, company_domain)
);

create index if not exists leads_org_stage_idx on leads (org_id, pipeline_stage);
create index if not exists leads_org_last_contacted_idx on leads (org_id, last_contacted_at desc nulls last);
create index if not exists leads_company_name_trgm_idx on leads using gin (company_name gin_trgm_ops);

create trigger trg_leads_updated_at
  before update on leads
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- lead_context_embeddings — RAG corpus (CFDI/SAT, industry, case studies)
-- 1536 dims = OpenAI text-embedding-3-small native output.
-- ---------------------------------------------------------------------------
create table if not exists lead_context_embeddings (
  id           uuid primary key default gen_random_uuid(),
  scope        embedding_scope not null,
  locale       text not null default 'es-MX' check (length(locale) between 2 and 10),
  title        text not null,
  content      text not null,
  embedding    vector(1536),
  source_url   text,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists lec_scope_locale_idx on lead_context_embeddings (scope, locale);
create index if not exists lec_embedding_ivfflat_idx
  on lead_context_embeddings
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- ---------------------------------------------------------------------------
-- communications_log — every outbound + inbound interaction
-- ---------------------------------------------------------------------------
create table if not exists communications_log (
  id                   uuid primary key default gen_random_uuid(),
  lead_id              uuid not null references leads(id) on delete cascade,
  org_id               uuid not null references organizations(id) on delete cascade,
  parent_message_id    uuid references communications_log(id) on delete set null,
  channel              comm_channel not null,
  direction            comm_direction not null,
  subject              text,
  body                 text not null,
  llm_model            text,
  llm_input_tokens     integer check (llm_input_tokens is null or llm_input_tokens >= 0),
  llm_output_tokens    integer check (llm_output_tokens is null or llm_output_tokens >= 0),
  llm_cost_usd         numeric(10,6) check (llm_cost_usd is null or llm_cost_usd >= 0),
  reply_intent         reply_intent,
  generated_at         timestamptz not null default now(),
  sent_at              timestamptz,
  provider_message_id  text,
  status               comm_status not null default 'drafted',
  metadata             jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists cl_lead_sent_idx on communications_log (lead_id, sent_at desc nulls last);
create index if not exists cl_org_status_idx on communications_log (org_id, status);
create index if not exists cl_provider_msg_idx on communications_log (provider_message_id) where provider_message_id is not null;

create trigger trg_communications_log_updated_at
  before update on communications_log
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- meetings — Cal.com bookings
-- ---------------------------------------------------------------------------
create table if not exists meetings (
  id              uuid primary key default gen_random_uuid(),
  lead_id         uuid not null references leads(id) on delete cascade,
  org_id          uuid not null references organizations(id) on delete cascade,
  cal_booking_id  text not null unique,
  scheduled_at    timestamptz not null,
  duration_min    integer not null default 30 check (duration_min > 0 and duration_min <= 240),
  status          meeting_status not null default 'pending',
  booking_url     text,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists meetings_lead_idx on meetings (lead_id, scheduled_at);
create index if not exists meetings_org_status_idx on meetings (org_id, status);

create trigger trg_meetings_updated_at
  before update on meetings
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- rate_limit_buckets — token bucket per (org_id, channel)
-- One row per (org_id, channel, bucket_date). Day-level granularity is
-- enough; sub-second jitter happens in app code (p-queue + poisson delay).
-- ---------------------------------------------------------------------------
create table if not exists rate_limit_buckets (
  org_id         uuid not null references organizations(id) on delete cascade,
  channel        comm_channel not null,
  bucket_date    date not null,
  sent_count     integer not null default 0 check (sent_count >= 0),
  daily_limit    integer not null check (daily_limit > 0),
  last_sent_at   timestamptz,
  updated_at     timestamptz not null default now(),
  primary key (org_id, channel, bucket_date)
);

create trigger trg_rate_limit_buckets_updated_at
  before update on rate_limit_buckets
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- match_lead_context — pgvector similarity RPC for the agent tool
-- ---------------------------------------------------------------------------
create or replace function match_lead_context(
  query_embedding   vector(1536),
  match_threshold   float default 0.78,
  match_count       int default 4,
  scope_filter      embedding_scope default null,
  locale_filter     text default 'es-MX'
)
returns table (
  id          uuid,
  scope       embedding_scope,
  title       text,
  content     text,
  source_url  text,
  similarity  float
)
language sql
stable
as $$
  select
    lec.id,
    lec.scope,
    lec.title,
    lec.content,
    lec.source_url,
    1 - (lec.embedding <=> query_embedding) as similarity
  from lead_context_embeddings lec
  where lec.embedding is not null
    and (scope_filter is null or lec.scope = scope_filter)
    and lec.locale = locale_filter
    and (1 - (lec.embedding <=> query_embedding)) >= match_threshold
  order by lec.embedding <=> query_embedding
  limit match_count;
$$;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- All tenant tables enforce org_isolation via auth.jwt() ->> 'org_id'.
-- Service role bypasses RLS (Supabase default — see ARCHITECTURE.md "Why
-- the worker uses the service role").
-- ---------------------------------------------------------------------------
alter table organizations          enable row level security;
alter table leads                  enable row level security;
alter table lead_context_embeddings enable row level security;
alter table communications_log     enable row level security;
alter table meetings               enable row level security;
alter table rate_limit_buckets     enable row level security;

-- organizations is the only table not keyed by org_id (it IS the org).
-- A user may only see their own organization row.
drop policy if exists org_self on organizations;
create policy org_self on organizations
  for all
  using (id::text = coalesce(auth.jwt() ->> 'org_id', ''))
  with check (id::text = coalesce(auth.jwt() ->> 'org_id', ''));

drop policy if exists org_isolation on leads;
create policy org_isolation on leads
  for all
  using (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''))
  with check (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''));

-- RAG corpus is globally readable (locale-tagged regulations are not tenant data),
-- but writes require service role.
drop policy if exists lec_read_all on lead_context_embeddings;
create policy lec_read_all on lead_context_embeddings
  for select
  using (true);

drop policy if exists org_isolation on communications_log;
create policy org_isolation on communications_log
  for all
  using (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''))
  with check (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''));

drop policy if exists org_isolation on meetings;
create policy org_isolation on meetings
  for all
  using (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''))
  with check (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''));

drop policy if exists org_isolation on rate_limit_buckets;
create policy org_isolation on rate_limit_buckets
  for all
  using (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''))
  with check (org_id::text = coalesce(auth.jwt() ->> 'org_id', ''));
