import { getSupabase } from "../client.js";
import { FatalError } from "../../lib/errors.js";
import { embed, toPgVector } from "../../lib/embeddings.js";
import type { EmbeddingScope, KnowledgeChunk } from "../types.js";

export interface SearchOptions {
  scope?: EmbeddingScope;
  topK?: number;
  threshold?: number;
  locale?: string;
}

export const embeddingsRepo = {
  /**
   * Semantic search over the regulatory + insight corpus. Returns chunks
   * above `threshold` cosine similarity, ranked. Pass `scope` to constrain
   * to e.g. just "regulation" or "objection_handler".
   */
  async searchByQuery(query: string, opts: SearchOptions = {}): Promise<KnowledgeChunk[]> {
    const { vector } = await embed(query);
    const supabase = getSupabase();
    const { data, error } = await supabase.rpc("match_lead_context", {
      query_embedding: toPgVector(vector),
      match_threshold: opts.threshold ?? 0.5,
      match_count: opts.topK ?? 4,
      scope_filter: opts.scope ?? null,
      locale_filter: opts.locale ?? "es-MX"
    });

    if (error !== null) {
      throw new FatalError(`embeddings.searchByQuery: ${error.message}`, { cause: error });
    }
    return (data ?? []) as KnowledgeChunk[];
  }
};
