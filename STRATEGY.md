# Zolvo Growth Strategy — the three pillars

The Makers Fellowship challenge frames three problems explicitly. This doc
addresses each with concrete moves, not slideware.

---

## Pillar 1 — Growth Marketing: organic & viral demand

The goal: become the **#1 default choice** for "I have a reconciliation
mess" in the Mexican startup ecosystem, without paying for it.

### Move 1 — The free CFDI Reconciliation Calculator (top-of-funnel)

A public, no-login web tool at `zolvo.mx/calculadora`. CFO uploads (or
pastes) their last month's bank statement + last month's CFDI emitidos
(both common exports). The tool runs the reconciliation match in-browser
(or with a free-tier API call) and shows:

- "You have **47 unmatched payments** worth **MXN $2.4M**"
- "You issued **132 facturas** that never got a Complemento de Pago"
- "Estimated SAT exposure: **MXN $198,000**"

That output is the lead magnet. The CFO sees the cost of inaction
quantified in their own data. Email gate at the bottom: "Want the
detailed report? We'll send the matching engine results to your inbox."

**Why this works**: it gives away the *diagnosis* (which any CFO recognizes
immediately) while keeping the *cure* (Zolvo's running system) as the
upsell. It's the same playbook Hubspot ran with Website Grader.

### Move 2 — Open-source the SAT/CFDI regulatory corpus

The 8 chunks in `supabase/seed/sat_cfdi_knowledge.sql` plus another ~200
we'll author over the next month go on GitHub as `zolvo/cfdi-corpus`
under CC-BY. MIT-licensed embeddings included.

This becomes the canonical reference any LATAM AI builder embeds when
they need CFDI-aware retrieval. Every project that imports it carries
attribution. We get inbound from every developer-led fintech in the
region, and from SAT-adjacent compliance consultancies.

**Why this works**: developer-adjacent compliance content has zero good
sources today. Owning the corpus means owning the citation graph.

### Move 3 — Daniela-as-content-engine

The same agent that drafts cold outbound also drafts LinkedIn carousels
in Spanish, weekly, from a curated thread of "CFDI horror stories"
submitted via a public form. Each carousel ends with the calculator URL.

The cost is the LLM bill we're already paying. The output is 4-8
LinkedIn posts/month per active rep, ranking for `complemento de pago`,
`pagos consolidados`, `CFDI 4.0` queries in es-MX.

### Move 4 — Integration partnerships, not features

Don't build "CFDI generator" — partner with Facturama, Bind ERP, Conta,
Alegra. Each partnership earns a co-marketing post and a one-click
"import from <partner>" button in Zolvo. The partner gets retention
(their tool now talks to a reconciliation engine); we get distribution.

### Move 5 — Referral mechanics embedded in Cal.com confirmation

After every booked discovery call (the `meetings` table), the Cal.com
confirmation email closes with: *"¿Conoces otro CFO mexicano con este
mismo dolor? Comparte zolvo.mx/calc y los dos reciben 1 mes gratis cuando
firmen."* — referral codes are tracked per `meetings.id`.

CAC drops as the network grows. The viral coefficient k = (referrals
sent per meeting × conversion rate) needs to clear 0.4 to be meaningful.
With a real, painful problem and a working calculator, we estimate k =
0.5–0.7 in the first 6 months.

### What we are NOT doing

- No paid LinkedIn ads in month 1. Cold outbound from Daniela hits the
  same audience for ~0% of the cost.
- No content mill posts. Every piece ties back to a regulatory or
  reconciliation primitive.
- No "AI" in the marketing copy. The CFO doesn't care; the CFO cares
  that their team got Friday afternoons back.

---

## Pillar 2 — Finance & Sales: LTV ↑, churn ↓

### Pricing model — three tiers, usage-aligned

| Tier        | Monthly fee (MXN) | Reconciled invoices/mo | Channels |
|-------------|-------------------|------------------------|----------|
| **Arranque**| $4,900            | ≤ 500                  | 1 bank account |
| **Crecimiento** | $14,900       | ≤ 2,500                | 3 bank accounts + email ingest |
| **Escala**  | $39,900           | ≤ 10,000               | Unlimited + LMS + custom rules |

Above-tier overflow billed at $4 MXN per invoice. Aligned with the
customer's growth: more business → more invoices → more value to them
→ more revenue to us. No "seats" pricing — there are no seats. The
buyer is one CFO.

**Why three tiers and not five**: forces a real decision per customer.
Three is the minimum for a "small / medium / I'm serious" frame and the
maximum before the sales call becomes a feature comparison instead of
a problem conversation.

### Expansion revenue — multiply by *channels*, not seats

Net retention >120% comes from these moves, each net-new MRR with zero
new sales activity:

- **+ Bank account**: +$1,500/mo per added bank connection (BBVA, Banorte,
  Santander, HSBC, etc.).
- **+ Email ingest mailbox**: +$800/mo (catch invoices that come as PDF
  attachments).
- **+ Carta Porte module**: +$2,500/mo for logistics customers (the
  Carta Porte 3.0 chunk in the corpus directly maps to this upsell).
- **+ Multi-currency / USD invoices**: +$1,800/mo for AgroVerde-class
  customers.

### Anti-churn — make the value monthly-visible

The single biggest predictor of B2B SaaS churn is "the buyer can no
longer articulate why they pay you." Daniela ships a monthly
**Reconciliation Savings Report** to each customer's CFO:

```
Mayo 2026 · Bocaza Foods
─────────────────────────────────────────
  847 pagos conciliados automáticamente
  37 pagos consolidados resueltos sin escalación
  12 complementos de pago emitidos a tiempo
  6.4 horas-CFO recuperadas (estimado)
  $128 USD ahorrados en costo de retrabajo
─────────────────────────────────────────
```

Numbers come from `communications_log` + the reconciliation core's
outbox events. The report is the renewal conversation we never have
to schedule.

### Sales motion — PLG-assisted high-touch

- **Tier 1 (Arranque)**: self-service from the calculator landing page,
  Stripe checkout, no sales call. Onboarding by Daniela (the agent)
  walks the customer through connecting their bank.
- **Tier 2 (Crecimiento)**: triggered by the calculator output crossing
  500 invoices/mo. Daniela emails a 30-min Cal.com slot. AE closes.
- **Tier 3 (Escala)**: triggered by either invoice volume or a specific
  signal (Carta Porte usage, multi-bank). Founder/sales-led, 2-call
  process, custom-rule scoping during the pilot.

Forecasted unit economics at month 18:
```
ACV (blended)        : $235,000 MXN ≈ $13,800 USD
CAC                  : $35,000 MXN ≈ $2,050 USD  (mostly Daniela's cost)
Gross margin         : ~84%  (LLM + infra ≈ 16% of revenue)
LTV / CAC            : 5.6×    (assuming 30-month median tenure)
Payback              : 3.0 months
```

---

## Pillar 3 — Automation: indistinguishable from a human

This is the engineering pillar — fully expressed in this repo. Quick map:

- **LangGraph state machine** (`src/agents/outboundAgent.ts`) — explicit
  nodes, conditional edges, max-iteration cap. No reasoning happens
  outside the graph; every step is loggable.
- **Bullet-proof system prompt** (`src/agents/systemPrompts.ts`) — 400+
  words of structural rules, banned tokens, ROI anchor, output protocol.
  Versioned alongside code.
- **Production-side quality gate** (`src/lib/qualityCheck.ts`) — drafts
  that fail `validateEmail()` are NOT marked sendable. The model can't
  ship slop even if the prompt fails. The same validator is the test
  oracle.
- **CFDI-aware RAG** — 1536-dim pgvector index over real SAT/CFDI
  regulatory content, threshold-gated server-side via the
  `match_lead_context` RPC.
- **Tool isolation** — `leadId`/`orgId` injected via closure; the model
  never gets to choose which lead it's writing to.
- **Single business-logic source** — TS worker and n8n workflow both
  invoke the same conceptual graph; n8n is the demo's visual proof
  that the code path is real, not a one-off script.
- **Inbound classifier** — gpt-4o-mini reads replies and routes
  `interested` → bookMeeting, `objection_*` → re-engagement queue,
  `not_interested` → suppression. HMAC-verified Edge Function.

The test for "indistinguishable" is honest: print three real cold
emails next to Daniela's for the same lead profile, hand to a Mexican
CFO, ask which one is human. We're aiming for 50/50 — actual statistical
indistinguishability, not "good for AI."

---

## What we'd build in week 1 if hired

1. **Calculator landing page** (2 days) — already 80% mapped above.
2. **5 more partner integrations** (Facturama, Conta, Alegra, Bind ERP,
   Aspel) — 1 each.
3. **Reconciliation Savings Report cron** (1 day) — straight join over
   `communications_log` × outbox events from the reconciliation core.
4. **Spanish LinkedIn content workflow** (1 day) — same agent, different
   tool surface.
5. **Carta Porte module pricing experiment** (2 days) — feature-flagged
   upsell prompt fired by `industry='logística'` leads.

That's a Monday-to-Friday plan for first-week impact, not a roadmap doc.
