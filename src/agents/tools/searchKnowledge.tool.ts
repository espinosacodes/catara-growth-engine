import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { embeddingsRepo } from "../../db/repositories/embeddings.repo.js";
import { logger } from "../../logger.js";

const SearchKnowledgeSchema = z.object({
  query: z.string().min(3).max(500).describe(
    "Consulta libre en español. Mejor si incluye términos como 'complemento de pago', 'CFDI 4.0', 'cancelación', 'carta porte'."
  ),
  scope: z
    .enum(["regulation", "industry_insight", "case_study", "objection_handler"])
    .optional()
    .describe(
      "Si lo conoces, restringe el alcance: 'regulation' para SAT/CFDI, 'industry_insight' para datos de mercado, 'objection_handler' para manejo de objeciones."
    ),
  top_k: z.number().int().min(1).max(8).default(4)
});

export function buildSearchKnowledgeTool() {
  return tool(
    async (input) => {
      const opts: { topK: number; scope?: z.infer<typeof SearchKnowledgeSchema>["scope"] } = {
        topK: input.top_k
      };
      if (input.scope !== undefined) opts.scope = input.scope;

      const results = await embeddingsRepo.searchByQuery(input.query, opts);
      logger.info(
        {
          tool: "searchKnowledge",
          query: input.query,
          hits: results.length,
          topSimilarity: results[0]?.similarity ?? null
        },
        "RAG search executed"
      );
      // Return shape the model can reason over directly.
      return JSON.stringify(
        results.map((r) => ({
          id: r.id,
          scope: r.scope,
          title: r.title,
          content: r.content,
          source_url: r.source_url,
          similarity: Number(r.similarity.toFixed(3))
        }))
      );
    },
    {
      name: "searchKnowledge",
      description:
        "Búsqueda semántica sobre el corpus regulatorio (CFDI 4.0, complemento de pago, carta porte, cancelación), insights de industria y manejadores de objeciones. Devuelve hasta top_k chunks ordenados por similitud coseno. Úsala SOLO si necesitas verificar un dato regulatorio antes de redactar.",
      schema: SearchKnowledgeSchema
    }
  );
}
