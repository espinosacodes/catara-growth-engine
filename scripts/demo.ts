/**
 * `pnpm demo` — the canonical 5-minute happy path.
 *
 * Picks the first lead with pipeline_stage='new', runs the LangGraph
 * outbound agent with streaming, prints the retrieved RAG context, shows
 * the generated email, and reports cost + decision.
 *
 * Prereqs:
 *   - .env with SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY
 *   - `supabase db reset` (or psql) has applied migrations + seed
 *   - `pnpm embed` has populated lead_context_embeddings.embedding
 */

import { loadConfig } from "../src/config.js";
import { logger } from "../src/logger.js";
import { draftAndSend } from "../src/workers/draftAndSend.js";
import { leadsRepo } from "../src/db/repositories/leads.repo.js";

function banner(title: string): void {
  const bar = "=".repeat(70);
  process.stdout.write(`\n${bar}\n  ${title}\n${bar}\n\n`);
}

function section(title: string): void {
  process.stdout.write(`\n--- ${title} ---\n\n`);
}

function fmtUsd(n: number): string {
  return `$${n.toFixed(6)}`;
}

async function main(): Promise<void> {
  const cfg = loadConfig();

  banner("Catara Growth Engine — Demo");
  process.stdout.write(`org_id        : ${cfg.ORG_ID}\n`);
  process.stdout.write(`draft model   : ${cfg.OPENAI_MODEL_DRAFT}\n`);
  process.stdout.write(`router model  : ${cfg.OPENAI_MODEL_ROUTER}\n`);
  process.stdout.write(`embed model   : ${cfg.OPENAI_EMBEDDING_MODEL} (${cfg.OPENAI_EMBEDDING_DIMENSIONS} dims)\n`);
  process.stdout.write(`mock external : ${cfg.MOCK_EXTERNAL}\n`);

  section("Step 1 — Picking a fresh lead");
  const candidates = await leadsRepo.listByStage(cfg.ORG_ID, "new", 1);
  const lead = candidates[0];
  if (lead === undefined) {
    process.stderr.write(
      "No 'new' leads in DB. Did you run `supabase db reset` and `pnpm embed`?\n"
    );
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    `${lead.company_name} (${lead.industry}, ${lead.city ?? "MX"})\n` +
      `  decision maker : ${lead.decision_maker_name} — ${lead.decision_maker_role}\n` +
      `  invoice volume : ${lead.monthly_invoice_volume}/mo\n` +
      `  pain points    : ${lead.pain_points.join(" | ")}\n`
  );

  section("Step 2 — Running the LangGraph agent (streaming)");
  process.stdout.write("Daniela is drafting...\n\n");
  const result = await draftAndSend({ leadId: lead.id, orgId: cfg.ORG_ID, stream: true });

  section("Step 3 — Retrieved CFDI/SAT context");
  if (result.retrievedContext.length === 0) {
    process.stdout.write("(no chunks above threshold)\n");
  } else {
    for (const chunk of result.retrievedContext) {
      process.stdout.write(
        `  [${chunk.similarity.toFixed(3)}] ${chunk.scope} — ${chunk.title}\n`
      );
    }
  }

  section("Step 4 — Generated email");
  if (result.subject === null || result.body === null) {
    process.stdout.write(`(no draft committed — decision: ${result.decision})\n`);
  } else {
    process.stdout.write(`Asunto: ${result.subject}\n\n${result.body}\n\n`);
    process.stdout.write(
      `communication_id : ${result.communicationId ?? "<none>"}\n` +
        `quality          : ${result.qualityOk ? "PASS" : "FAIL"}\n`
    );
    if (!result.qualityOk) {
      for (const v of result.qualityViolations) {
        process.stdout.write(`  ✗ ${v}\n`);
      }
    }
  }

  section("Step 5 — Delivery");
  if (result.delivery.sent) {
    process.stdout.write(
      `status              : SENT via Postmark\n` +
        `provider message id : ${result.delivery.providerMessageId}\n` +
        `to                  : ${result.delivery.to}\n` +
        `submitted at        : ${result.delivery.submittedAt}\n`
    );
  } else {
    process.stdout.write(`status : NOT SENT (${result.delivery.reason})\n`);
  }

  section("Step 6 — Cost & ops");
  process.stdout.write(
    `iterations      : ${result.iterations}\n` +
      `input tokens    : ${result.cost.inputTokens}\n` +
      `output tokens   : ${result.cost.outputTokens}\n` +
      `usd this lead   : ${fmtUsd(result.cost.usd)}\n` +
      `decision        : ${result.decision}\n`
  );

  banner("Demo complete");
}

main().catch((err: unknown) => {
  logger.error(
    { err: err instanceof Error ? { message: err.message, name: err.name } : err },
    "demo failed"
  );
  process.exitCode = 1;
});
