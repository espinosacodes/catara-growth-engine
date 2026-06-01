# Demo Script — Zolvo Growth Engine (5-min video)

> **Reviewer:** Isabela Rodriguez, co-founder of Zolvo (Bogotá, Colombia).
> **Submission:** strategic + technical proposal to **launch Zolvo in a
> new market — Mexico**, with AI automating **80% of the sales and
> marketing process** and a clear ROI.
> **Format:** 5-minute video, face + voice visible and audible.
> **Language:** English narration, with Mexican Spanish examples on
> screen and read aloud (the *target market* is MX even though Isabela
> is Colombian).

This file is the operator manual: what to open, what to reset, what to
click, what to say, and what to do if something fails on camera.

## Mapping to the three evaluation pillars

Isabela's brief grades three pillars. This demo addresses each
explicitly so she can check them off:

| Pillar | Demonstrated by | Where in this script |
|---|---|---|
| **Growth Marketing** — viral/organic demand | one-line mention in strategy snapshot + `STRATEGY.md` § Pillar 1 for the reviewer's deep-dive | 2:25–2:45 |
| **Finance & Sales** — pricing, LTV/CAC, churn | `STRATEGY.md` § Pillar 2 callout (Month-18 forecast) on screen | 2:25–2:45 |
| **Automation** — pipeline + agents indistinguishable from human | live `pnpm demo` → email → `simulate-reply` → Cal.com → Google Calendar → n8n | 0:40–2:25 |

---

## What this demo actually proves

> "Hi Isabela. Zolvo's reconciliation engine matches messy bank
> transfers to CFDIs — that's the product. The Makers brief asked me
> to launch Zolvo in a new market and automate 80% of sales and
> marketing with a clear ROI. I picked Mexico because the CFDI 4.0,
> Complemento de Pago, and pagos consolidados pains map one-to-one
> onto Zolvo's core capability — so the marketing message is the same
> sentence as the product value prop.
>
> What I'm about to show is the engine that sells Zolvo itself, in
> Mexican Spanish, with CFDI-aware retrieval. It ships **two execution
> paths from one system prompt** — a production-grade LangGraph +
> OpenAI TypeScript worker, and an n8n visual workflow ops can edit.
> Both write to the same Supabase, both deliver through Postmark, both
> book through Cal.com. End to end in five minutes."

## 80% automation — what's automated vs. human

| Phase | Today (manual SDR) | With Zolvo Growth Engine | Automated? |
|---|---|---|---|
| Lead ingest | Manual CSV import | n8n trigger / TS worker | ✓ |
| Enrichment | Hand-research | Adapter (Apollo/Apify/MOCK) | ✓ |
| RAG context retrieval | N/A (humans guess) | pgvector + `match_lead_context` | ✓ |
| Drafting cold email | 15-30 min/email | gpt-4o + bullet-proof prompt | ✓ |
| Quality review | Manager spot-checks | `validateEmail()` gate before send | ✓ |
| Send + log | Manual hit Send | Postmark + `communications_log` | ✓ |
| Reply intent classification | Human reads | gpt-4o-mini in Edge Function | ✓ |
| Discovery call booking | Human emails back | Cal.com `bookMeeting` tool | ✓ |
| **Discovery call itself** | Human AE | Human AE | ✗ (the 20%) |
| **Pricing negotiation** | Human AE | Human AE | ✗ (the 20%) |

That's **8 of 10** steps automated end to end. The 20% that stays
human is exactly where humans should be — high-stakes pricing
conversations on Tier 2/3 deals.

---

## Pre-flight (do 10 min before hitting record)

### 1. Reset DB state — every lead at `new`, every recipient = your gmail, no prior comms

Paste into terminal:

```bash
cd /Users/santiagoespinosa/Documents/makerschallenge
SUPABASE_URL="https://gjqelfxzhpuwlxjhfiff.supabase.co"
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' .env | cut -d= -f2-)
ORG="00000000-0000-0000-0000-000000000001"

curl -s -X DELETE "$SUPABASE_URL/rest/v1/communications_log?org_id=eq.$ORG" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Prefer: return=minimal" -o /dev/null

curl -s -X PATCH "$SUPABASE_URL/rest/v1/leads?org_id=eq.$ORG" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Content-Type: application/json" -H "Prefer: return=minimal" \
  -d '{"pipeline_stage":"new","last_contacted_at":null,"decision_maker_email":"santiagoespinosagiraldo1@gmail.com"}' \
  -o /dev/null

echo "✓ DB reset. All 10 leads → new, all emails → santiagoespinosagiraldo1@gmail.com"
```

### 2. Empty gmail inbox so the demo emails are obviously the run output

Open https://mail.google.com → search `from:santiago@plada.ai` → select all → delete (or label "Zolvo demo previous").

### 3. Make sure services are up

```bash
docker ps --filter name=zolvo-n8n --format '{{.Names}}  {{.Status}}'   # → zolvo-n8n  Up
curl -fsS http://localhost:5678 >/dev/null && echo "n8n ready"          # → n8n ready
```

If n8n isn't up: `docker compose up -d n8n` and wait ~10s.

### 4. Fix `SUPABASE_URL` if you want `pnpm demo` to run

Open `.env` line 12 and confirm:
```
SUPABASE_URL=https://gjqelfxzhpuwlxjhfiff.supabase.co
```
(If it still says `127.0.0.1`, change it. `pnpm demo` reads this; n8n doesn't.)

### 5. Tests should be green

```bash
pnpm test            # → 47 passed
```

### 6. Arrange browser tabs in this order (left-to-right):

| Tab | URL | What it shows during the demo |
|---|---|---|
| 1 | Your code editor (VS Code / Cursor) | `ARCHITECTURE.md` open at the ASCII diagram |
| 2 | `http://localhost:5678` | n8n canvas with `Zolvo Outbound — LATAM (MX)` open |
| 3 | `https://supabase.com/dashboard/project/gjqelfxzhpuwlxjhfiff` | Supabase Studio · Table editor → `communications_log` (sorted by `generated_at desc`) |
| 4 | Your `santiago@plada.ai` inbox | Outbound emails arriving from Daniela |
| 5 | `https://app.cal.com/bookings` | Cal.com booking appears after simulate-reply |
| 6 | `https://calendar.google.com` | Google Calendar — same event lands here via Cal.com sync |
| 7 | `https://account.postmarkapp.com/servers/19350738/streams/outbound/activity` | Postmark delivery log (optional, shows `Delivered` status) |

### 7. Terminal — 130-col wide, dark theme, in the repo dir

```bash
clear
cd /Users/santiagoespinosa/Documents/makerschallenge
```

You're ready.

---

## Recording setup — face + voice

The brief requires your face visible and voice audible.

- **OBS / QuickTime / Loom / Screen Studio** — whatever you use, set up
  a webcam overlay in the bottom-right corner (200-300px wide). Keep
  it visible the entire 5 min, *but* go full-face on camera at 0:00–0:30
  (hook) and 4:55–5:00 (close). Screen-share dominates 0:30–4:55.
- **Mic check** — 30 seconds of test audio before you start. Watch for
  fan noise, mouse clicks, room echo.
- **Lighting** — face the window or have a lamp in front of you.
- **Tabs hidden** that aren't part of the demo (close Slack, Discord,
  personal email, anything with notifications).
- **Set system to Do Not Disturb / Focus mode** so no banners appear.

## Recording sequence (3:00 total)

Pacing assumes ~110 words/minute — sentences are short on purpose so you
can breathe between them. **Practice once with a stopwatch before recording.**

Each segment below has three things:
- **SHOW** — exactly what should be on the screen
- **DO** — any action you take (type / click / scroll / switch tab)
- **SAY** — verbatim narration. Read it out loud once before recording so
  the cadence feels natural.

---

### 0:00 → 0:15 · Hook (15s) · ON CAMERA

**SHOW:** Your face, centered, well-lit.
**DO:** Nothing. Just talk.
**SAY:**

> "Hola Isabela. The brief was: launch Zolvo in a new market with AI doing eighty percent of sales.
>
> I picked Mexico — the CFDI pain maps directly onto Zolvo's product.
>
> Here is the agent. End to end. Watch."

*(~35 words, ~15s slow)*

---

### 0:15 → 0:40 · Architecture (25s) · SCREEN

**SHOW:** `ARCHITECTURE.md` open at section 1 (the ASCII diagram).
**DO:** Slowly scroll the diagram top-to-bottom once. Don't read it aloud.
**SAY:**

> "Lead sources feed Supabase. Postgres plus pgvector holds the CFDI regulatory corpus as embeddings.
>
> A LangGraph agent drafts in Mexican Spanish, sends via Postmark, books via Cal.com.
>
> One architectural call worth flagging: the SDR runs on Postgres. The reconciliation product runs on DynamoDB plus OpenSearch. Two workloads, two stores, integrated by events."

*(~55 words, ~25s slow)*

---

### 0:40 → 1:30 · Outbound: `pnpm demo` (50s) · TERMINAL → INBOX

**SHOW:** Terminal, wide window, dark theme, `cd` already in the repo.
**DO:** Type `pnpm demo` and press Enter. Let it run.
**SAY** *(as the output streams, in this order — pause where needed):*

When **Step 1** prints the lead:
> "First lead. Mexican SME. Real pain points. Real CFO name."

When **Step 2** starts streaming tokens:
> "That is gpt-4o drafting through the LangGraph state machine. Streaming, live."

When **Step 3** prints similarity scores:
> "Pgvector returned the relevant CFDI chunks. Cosine similarity on screen."

When **Step 4** prints the email + "Quality PASS":
> "Quality validator passed. Subject. Body. Ninety-word ceiling. CFDI cited naturally."

When **Step 5** prints "SENT via Postmark":
> "Sent. Real Postmark. Real provider message ID."

**DO:** Switch to **Tab 4** — your `santiago@plada.ai` inbox. Open the most recent email.
**SAY:**

> "And there it is. About seven thousandths of a dollar."

*(~70 words narration + watch time, ~50s)*

---

### 1:30 → 2:10 · Inbound + Cal.com (40s) · TERMINAL → CAL.COM → GOOGLE CALENDAR

**SHOW:** Switch back to the terminal.
**DO:** Type `pnpm tsx scripts/simulate-reply.ts` and press Enter.
**SAY** *(as it runs):*

When the inbound body prints:
> "The prospect replies: yes, interested, this week."

When `intent: interested` prints:
> "Gpt-4o-mini routed the reply. Interested. Pennies."

When `booking_id` and `meeting_url` print:
> "Cal.com booking created."

**DO:** Switch to **Tab 5** — https://app.cal.com/bookings. The new event is at the top of the list.
**SAY:**

> "There is the booking."

**DO:** Switch to **Tab 6** — https://calendar.google.com. The same event lives there too.
**SAY:**

> "And here is the Google Calendar invite. End to end. Three seconds. Indistinguishable from a human SDR's flow."

*(~50 words, ~40s slow)*

---

### 2:10 → 2:30 · The n8n mirror (20s) · BROWSER

**SHOW:** **Tab 2** — n8n canvas at `http://localhost:5678` with `Zolvo Outbound — LATAM (MX)` open. Whole workflow visible.
**DO:** Briefly drag your cursor along the chain from left to right.
**SAY:**

> "Same business logic, visual graph. Same Daniela prompt. Same three tools.
>
> The TypeScript path runs in production. The n8n path is what ops can edit without redeploying."

*(~35 words, ~18s slow)*

---

### 2:30 → 2:50 · The numbers (20s) · STRATEGY.md

**SHOW:** `STRATEGY.md` open at **Pillar 2 → Month-18 forecast at a glance** callout (the 8-row table).
**DO:** Hover your cursor over the table so the eight numbers are obviously visible.
**SAY:**

> "On the business side. ACV thirteen-point-eight thousand dollars. CAC two thousand. LTV-to-CAC five-point-six. Three-month payback. Gross margin eighty-four percent.
>
> Growth is organic — public CFDI calculator, open-source corpus, partner integrations with Conta and Alegra. Anti-churn is a monthly Savings Report. Numbers and plan are in `STRATEGY.md`."

*(~55 words, ~22s slow)*

---

### 2:50 → 3:00 · Close (10s) · ON CAMERA

**SHOW:** Switch back to your face.
**DO:** Look at camera. Smile.
**SAY:**

> "Three pillars addressed. One runnable repo. Real CFDI Spanish in your inbox. Real bookings in your calendar.
>
> Launch Mexico, Isabela. Gracias."

*(~25 words, ~10s slow)*

(Stop recording at 3:00 sharp.)

---

## Pacing cheat sheet — print this before recording

```
0:00 ─┬─ 0:15  HOOK · face, 1 sentence each line
      │
0:15 ─┼─ 0:40  ARCH · scroll ARCHITECTURE.md once
      │
0:40 ─┼─ 1:30  pnpm demo · 5 narrated beats + show inbox
      │
1:30 ─┼─ 2:10  simulate-reply · 3 narrated beats + Cal.com + Google Cal
      │                                                       ◆ climax
2:10 ─┼─ 2:30  n8n · drag cursor along the chain
      │
2:30 ─┼─ 2:50  numbers · hover Pillar 2 callout
      │
2:50 ─┴─ 3:00  CLOSE · face, gracias
```

## Mantras

- One sentence, one breath, one beat.
- Don't read the screen. Point at it, summarize.
- If you stumble, keep going. The visuals carry it.
- The Google Calendar invite is the climax. Land it cleanly.

## URLs cheat sheet

```
Code editor      file:///Users/santiagoespinosa/Documents/makerschallenge/ARCHITECTURE.md
n8n canvas       http://localhost:5678
Supabase Studio  https://supabase.com/dashboard/project/gjqelfxzhpuwlxjhfiff
Gmail            https://mail.google.com
Postmark         https://account.postmarkapp.com
Cal.com          https://app.cal.com/bookings
```

## Terminal commands cheat sheet

```bash
# reset state (paste between takes)
SUPABASE_URL="https://gjqelfxzhpuwlxjhfiff.supabase.co"
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' .env | cut -d= -f2-)
ORG="00000000-0000-0000-0000-000000000001"
curl -s -X DELETE "$SUPABASE_URL/rest/v1/communications_log?org_id=eq.$ORG" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Prefer: return=minimal" -o /dev/null
curl -s -X DELETE "$SUPABASE_URL/rest/v1/meetings?org_id=eq.$ORG" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Prefer: return=minimal" -o /dev/null
curl -s -X PATCH "$SUPABASE_URL/rest/v1/leads?org_id=eq.$ORG" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Content-Type: application/json" -H "Prefer: return=minimal" -d '{"pipeline_stage":"new","last_contacted_at":null,"decision_maker_email":"santiago@plada.ai"}' -o /dev/null

# code-path demo — outbound
pnpm demo

# simulate the prospect replying "interested" — inbound + Cal.com booking
pnpm tsx scripts/simulate-reply.ts

# n8n (if not running)
docker compose up -d n8n
open http://localhost:5678
```

## Recovery script — what to do if something fails on camera

| Failure | Recovery |
|---|---|
| `pnpm demo` fails on OpenAI rate limit | Switch immediately to n8n tab. Narrate: *"OpenAI rate-limited; production has p-retry with classified errors. Let me show the same flow in n8n."* |
| `pnpm demo` fails on Supabase | Open Supabase Studio tab, show the rows from earlier runs. Skip Step 5; continue with n8n. |
| n8n workflow fails on a node | Click the red node, screenshot the error message, narrate: *"This is exactly the kind of fault the production retry layer catches. The TS path I just showed handles it via the `classifyError` mapper at `src/lib/errors.ts:55`. Let me show that."* Pivot to code. |
| Quality validator blocks the draft | This is actually the story — say *"The validator just refused to ship slop. The model can regress but the gate doesn't."* Reset DB, rerun. |
| n8n produces emails but they don't land in gmail | Postmark Activity tab — show "accepted" status. *"Postmark accepted the SMTP handoff. Delivery latency varies; in production we don't block on delivery confirmation."* |
| Browser tab loses position / wrong tab | Just keep talking. Don't apologize. The narrative carries it. |

## Post-demo cleanup (after camera stops)

```bash
# Stop n8n
docker compose stop n8n

# Confirm the run wrote what we expected
SUPABASE_URL="https://gjqelfxzhpuwlxjhfiff.supabase.co"
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' .env | cut -d= -f2-)
curl -s "$SUPABASE_URL/rest/v1/communications_log?select=lead_id,subject,status,llm_cost_usd&order=generated_at.desc&limit=10" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" | python3 -m json.tool

# Total spend on this demo
curl -s "$SUPABASE_URL/rest/v1/communications_log?select=llm_cost_usd" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" | python3 -c "import json,sys; r=json.load(sys.stdin); print(f'total: ${sum(x[\"llm_cost_usd\"] or 0 for x in r):.4f}')"
```

## Talking points for Q&A (just in case)

- **Why LangGraph?** Explicit state, deterministic edges, native streaming,
  and a clean isomorphism with n8n's visual graph. Same mental model, two
  runtimes.
- **Why Postgres for the SDR, not DynamoDB?** SDR workload is relational +
  vector + fuzzy. DDB+OpenSearch is the right call for the reconciliation
  core (the actual product). Detailed comparison in `ARCHITECTURE.md` § 8.
- **Why gpt-4o for drafting, gpt-4o-mini for routing?** Drafting is the one
  place where output quality dominates cost; routing is the one place where
  cost dominates. Tier models, not tasks.
- **How "indistinguishable" is the Spanish?** Every email passes
  `validateEmail()` in `src/lib/qualityCheck.ts` — no banned tokens, no
  em-dashes, no exclamations, 1 question max, body 25-90 words, CFDI/SAT
  citation gated by similarity, ROI anchor required.
- **Multi-tenancy?** Every tenant table has RLS on `org_id`. Backend uses
  service role (bypasses RLS by design); future customer dashboard speaks
  via per-org JWTs.
- **What about LinkedIn?** Schema's `comm_channel` enum already includes
  `linkedin` and `whatsapp`. Adapter for Unipile is a one-day task —
  intentionally cut from tonight to ship the email path end-to-end.
- **Where's the eval set?** `tests/rag.spec.ts` is the retrieval eval —
  five canonical Spanish queries, asserts the right SAT chunk in top-2.
  `tests/qualityCheck.spec.ts` is the output eval — 11 structural rules.
  We expand both as real customer emails come in.
- **Inbound replies?** `src/edge/webhook-inbound-reply.ts` is a Supabase
  Edge Function: HMAC-SHA256 verify → classify with gpt-4o-mini into 7
  intents → update lead `pipeline_stage` → enqueue bookMeeting if
  `interested`. Deployed via `supabase functions deploy`.
- **What's the total bill at scale?** 1,000 leads/day × $0.015 ≈ $15/day
  ≈ $450/month per org for LLM. Plus $25/month Supabase, $15/month
  Postmark. Less than 5% of revenue at 5 paying customers.

---

## What to say if you only have 90 seconds

If for some reason the video gets cut to 90 seconds:

> "Hi Isabela. I'm proposing Zolvo's launch into Mexico. CFDI 4.0 and
> pagos consolidados pains map directly onto Zolvo's reconciliation
> product — same sentence, different audience.
>
> Watch the agent run."
>
> `pnpm demo` →
>
> "One lead loaded. RAG retrieved the right CFDI chunk. gpt-4o drafted
> a 65-word email referencing pagos consolidados and complemento de
> pago. Quality validator passed. Persisted to Supabase. 0.7 cents.
> 125 times cheaper than a human SDR. Three pillars addressed in
> STRATEGY.md. Repo runs `pnpm demo` on a clean clone. Done."

That's the minimum viable narration. Everything else is supporting
detail.

---

## Submission checklist before you upload to Google Drive

- [ ] Video is **3 minutes or under** (never over — submission rule)
- [ ] Face visible at 0:00–0:15 and 2:50–3:00 minimum
- [ ] Voice audible throughout, no background noise
- [ ] Mexican Spanish examples shown on screen + read aloud
- [ ] Three pillars explicitly addressed in narration (Growth /
      Finance / Automation)
- [ ] "80% automation" claim made explicitly with the 8-of-10 breakdown
- [ ] One real generated email shown landing in inbox
- [ ] Architecture diagram shown (ARCHITECTURE.md § 1 ASCII)
- [ ] Storage decision discussed (Postgres for SDR, DDB+OS for
      reconciliation core — Pillar of architectural maturity)
- [ ] Cost numbers shown (~$0.007/lead, 125× cheaper than human SDR)
- [ ] Repo URL ready to share (drop in the Google Drive folder
      alongside the MP4)
- [ ] Both `STRATEGY.md` and `ARCHITECTURE.md` skimmable in <2 min if
      Isabela opens them after watching

## Files Isabela should also see (drop in the same Drive folder)

```
makerschallenge.zip               or  github repo url
├── README.md                      — pitch + how to run
├── ARCHITECTURE.md                — system map + storage decision + ROI math
├── STRATEGY.md                    — three pillars addressed
├── DEMO_SCRIPT.md                 — this file (so she can verify the demo
│                                    was scripted, not stitched)
├── n8n/zolvo_outbound.workflow.json   — importable workflow
└── tests/__snapshots__/bocaza-foods.expected.md   — golden email exemplar
```
