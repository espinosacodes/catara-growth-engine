# Demo Script — 5-minute video runbook

> Reviewer is Isabela Rodriguez, Colombian co-founder. The presentation
> language is English with Spanish examples shown in the terminal and
> in the generated email. Tone: senior, observed, not pitchy.

---

## Pre-flight checklist (run 5 minutes before recording)

```bash
cd /Users/santiagoespinosa/Documents/makerschallenge

# 1. Environment
cat .env                       # confirm OPENAI_API_KEY, SUPABASE_URL,
                               # SUPABASE_SERVICE_ROLE_KEY are populated

# 2. Database state
supabase status                # or `psql "$SUPABASE_DB_URL" -c "select 1"`
psql "$SUPABASE_DB_URL" -c "select count(*) from leads where pipeline_stage='new';"
# → expect 10

# 3. Embeddings populated
psql "$SUPABASE_DB_URL" -c "select count(*) from lead_context_embeddings where embedding is not null;"
# → expect 8. If 0, run `pnpm embed` first.

# 4. Test suite green
pnpm test                      # → 47 tests, all pass

# 5. n8n up
docker compose up -d n8n
open http://localhost:5678     # confirm the workflow is imported

# 6. Reset Bocaza Foods to 'new' so the live demo starts clean
psql "$SUPABASE_DB_URL" -c "update leads set pipeline_stage='new', last_contacted_at=null where id='11111111-0000-0000-0000-000000000001';"

# 7. Clear terminal, set 130-col window, dark theme
clear
```

---

## 0:00 → 0:30 — Hook (30s)

> "Zolvo's product is a real-time reconciliation engine — it matches
> messy bank transfers to CFDIs in Mexican SMEs. The challenge said:
> automate 80% of sales and marketing with clear ROI. Tonight I built
> the engine that sells Zolvo itself. In Mexican Spanish. With
> CFDI-aware retrieval. End-to-end in under five minutes."

Open the repo in a split: editor on the left, terminal on the right.
File visible: `ARCHITECTURE.md`.

---

## 0:30 → 1:30 — Architecture walkthrough (60s)

Scroll to the ASCII diagram in `ARCHITECTURE.md` § 1. Talk while
scrolling:

> "Three trust zones — left to right. Lead sources feed Supabase, which
> stores leads + the CFDI corpus as 1536-dim vectors with pgvector.
> The agent runs as a LangGraph state machine: load lead, retrieve
> context, draft, tool-call loop, persist. It writes to Postmark for
> email, Cal.com for booking. Inbound replies hit a Supabase Edge
> Function that HMAC-verifies and classifies."

Scroll to § 8 — *Why this storage split*:

> "Important architectural call: the SDR engine — what we're building
> tonight — runs on Postgres+pgvector. Zolvo's reconciliation core,
> which is the actual product, should be on DynamoDB + OpenSearch.
> Different workloads. The two systems talk via outbox events, not a
> shared database. The repository pattern in `src/db/repositories/`
> keeps the storage choice swappable behind a port."

---

## 1:30 → 3:00 — Live demo, code path (90s)

Switch fully to the terminal.

```bash
pnpm demo
```

Things to point out as the output streams:

### "Step 1 — Picking a fresh lead"
> "Bocaza Foods, e-commerce, María Fernanda is the CFO. 820 invoices
> a month. Her pain points are pagos consolidados from marketplaces
> and referencias equivocadas — both real Mexican SME pains."

### "Step 2 — Running the LangGraph agent (streaming)"
Tokens stream live. Point at the screen:
> "That's the model writing the email in real time. gpt-4o. You can
> see it considering the structure. It's calling our `logInteraction`
> tool — that's how the agent commits the draft."

### "Step 3 — Retrieved CFDI/SAT context"
Three or four chunks print with similarity scores:
> "Pgvector retrieved the Complemento de Pago chunk at high similarity.
> Because the lead has 'pagos consolidados' in her pain points, the
> RAG search pulled in the industry-insight chunk too. The system
> prompt requires the model to cite naturally if similarity is above
> 0.82 — it does."

### "Step 4 — Generated email"
Read the subject and first sentence aloud (in Spanish if comfortable,
else paraphrase):
> "Subject: 'pagos consolidados de marketplaces'. Body opens by
> naming the marketplaces pain, references CFDI 4.0 and complemento
> de pago, anchors ROI to ~6 hours per month — that number is
> calculated, not invented. One question. One soft CTA. 90 words
> max. **Quality: PASS** — the validator just confirmed no banned
> tokens, no em-dashes, no exclamation marks, valid subject length."

### "Step 5 — Cost & ops"
> "About one and a half cents per lead. Iterated twice — once to call
> logInteraction. Compare that to a $4 cost-per-cold-email for a
> human SDR in CDMX."

Open Supabase Studio in a browser tab (already preloaded). Show:
- The new row in `communications_log` with `subject`, `body`, `llm_cost_usd`.
- The `leads` row now at `pipeline_stage = 'contacted'`.

---

## 3:00 → 4:00 — Same flow, visual (n8n) path (60s)

Switch to the n8n tab at `localhost:5678`.

> "Same business logic, visual graph. The TS worker and this n8n flow
> share the conceptual nodes and the system prompt. The IF node
> branches on whether the model called bookMeeting; either path lands
> in Supabase the same way."

Click **Execute Workflow** on the imported `zolvo_outbound.workflow.json`.
Watch nodes light up green. Open the *Draft Email* node's output panel:
show the `choices[0].message.tool_calls` JSON with the `logInteraction`
arguments.

> "This proves the code path and the visual path are running the same
> agent. The reviewer can audit either."

---

## 4:00 → 4:40 — ROI + scale (40s)

Cut back to the editor. Open `STRATEGY.md` § "Per-Zolvo SDR replacement":

> "A human SDR in CDMX is $2,500 per month for ~600 personalized
> emails. Daniela costs about $50 per month for 1,500. That's 125
> times cheaper per email, and every one is CFDI-aware Spanish — the
> differentiator isn't 'AI does cold email,' Apollo does cold email.
> The differentiator is that this survives the CFO's spam filter
> AND their ego filter."

Open `ARCHITECTURE.md` § 7 — *Cost-to-customer ROI math*:

> "On the customer side: Bocaza Foods would save 6 to 12 hours a
> month in finance team time, plus the SAT exposure on missed
> complementos de pago. At MXN $320/h loaded cost for a finance
> analyst, the value is $76 to $228 USD/month. Pricing tier 1 at
> MXN $4,900 puts net value at 3-4x the price point on day one."

---

## 4:40 → 5:00 — Close (20s)

> "What you've seen is M0 through M6 from a single overnight build.
> The repo runs end-to-end on a clean clone with `pnpm demo`. The
> n8n workflow imports as JSON. The CFDI corpus is real regulation.
> The cost model is at production sanity. The ROI math is honest.
>
> If this hire happens, week one I ship the calculator landing page,
> the partner integrations, and the monthly Reconciliation Savings
> Report. That's in `STRATEGY.md`.
>
> The repo is at <github URL>. Let's launch Mexico."

(Stop screen recording at 5:00 sharp.)

---

## Recovery script — if something fails on stage

| Failure                            | Recovery                                                  |
|------------------------------------|-----------------------------------------------------------|
| `pnpm demo` errors on OpenAI rate  | Show the cached snapshot in `tests/__snapshots__/`, narrate over it. Already passed in tests this morning. |
| Supabase connection drops          | Switch to `pnpm test` — 47 green tests prove the contract. Run n8n part instead. |
| n8n workflow needs credentials     | Skip the n8n section, extend the code-path narration by 30s with the diagram. |
| Live model produces a banned token | `validateEmail()` flags it on screen — that's the story: the quality gate caught it. Re-run; second attempt is clean. |
| Demo terminal output truncated     | Open Supabase Studio, narrate from the persisted row. |

---

## Talking points for the Q&A (just in case)

- **Why LangGraph?** Explicit state, deterministic edges, native streaming,
  and the same primitives n8n's LangChain nodes use under the hood — so the
  visual and code paths share a mental model.
- **Why Postgres for the SDR, not DynamoDB?** Workload is relational +
  vector + fuzzy. DDB+OpenSearch is the right call for the reconciliation
  core (which is the actual product). Detailed comparison in
  `ARCHITECTURE.md` § 8.
- **Why gpt-4o for drafting, gpt-4o-mini for routing?** Drafting is the
  one place where output quality dominates cost; routing is the one
  place where cost dominates output. Tiering models follows the work.
- **Spanish quality**: every email goes through `validateEmail()` before
  it's marked sendable. The banned-token list lives in
  `src/lib/qualityCheck.ts:BANNED_TOKENS` and is testable.
- **Multi-tenancy**: every tenant table has RLS on `org_id`. Service
  role bypasses for the worker; future customer dashboard speaks via
  per-org JWTs. Documented in `ARCHITECTURE.md` § 2.
- **What about LinkedIn?** The `comm_channel` enum already includes
  `linkedin` and `whatsapp`. Adapter for Unipile is a one-day task —
  intentionally cut from tonight to ship the email path end-to-end.
- **Where's the eval set?** The committed RAG spec (`tests/rag.spec.ts`)
  is the eval for retrieval. The committed quality spec
  (`tests/qualityCheck.spec.ts`) is the eval for output. We'd expand
  both with real customer emails as we onboard them.
