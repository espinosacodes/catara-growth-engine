/**
 * One-shot script: populate `lead_context_embeddings.embedding` for every
 * row where it is currently NULL. Idempotent — re-running is a no-op
 * unless new rows have been inserted.
 *
 * Usage:
 *   pnpm embed
 *
 * Behaviour:
 *   - With OPENAI_API_KEY set: calls text-embedding-3-small (1536 dims).
 *   - Without a key: deterministic hashed embeddings so demos still
 *     retrieve coherently. The `embeddings.source` column distinguishes.
 */

import { getSupabase } from "../src/db/client.js";
import { embedBatch, toPgVector } from "../src/lib/embeddings.js";
import { logger } from "../src/logger.js";
import { loadConfig } from "../src/config.js";

interface PendingRow {
  id: string;
  title: string;
  content: string;
  scope: string;
}

async function fetchPending(): Promise<PendingRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("lead_context_embeddings")
    .select("id, title, content, scope")
    .is("embedding", null);

  if (error !== null) {
    throw new Error(`Failed to fetch pending embeddings: ${error.message}`);
  }
  return (data ?? []) as PendingRow[];
}

async function updateRow(id: string, vector: readonly number[]): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from("lead_context_embeddings")
    .update({ embedding: toPgVector(vector) })
    .eq("id", id);

  if (error !== null) {
    throw new Error(`Failed to update embedding for ${id}: ${error.message}`);
  }
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  logger.info(
    {
      model: cfg.OPENAI_EMBEDDING_MODEL,
      dims: cfg.OPENAI_EMBEDDING_DIMENSIONS,
      hasOpenAIKey: cfg.OPENAI_API_KEY !== undefined && cfg.OPENAI_API_KEY.length > 0
    },
    "embed-knowledge starting"
  );

  const pending = await fetchPending();
  if (pending.length === 0) {
    logger.info("No rows pending embedding — nothing to do.");
    return;
  }

  logger.info({ count: pending.length }, "Rows to embed");

  // Embed titles + content together so the vector reflects both.
  const inputs = pending.map((r) => `${r.title}\n\n${r.content}`);
  const results = await embedBatch(inputs);

  let processed = 0;
  for (let i = 0; i < pending.length; i += 1) {
    const row = pending[i];
    const result = results[i];
    if (row === undefined || result === undefined) continue;
    await updateRow(row.id, result.vector);
    processed += 1;
    logger.info(
      { id: row.id, scope: row.scope, title: row.title, source: result.source },
      "Embedded"
    );
  }

  logger.info({ processed }, "embed-knowledge complete");
}

main().catch((err: unknown) => {
  logger.error({ err }, "embed-knowledge failed");
  process.exitCode = 1;
});
