import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { communicationsRepo } from "../../db/repositories/communications.repo.js";
import { logger } from "../../logger.js";

const LogInteractionSchema = z.object({
  subject: z
    .string()
    .min(4)
    .max(80)
    .describe("Asunto del correo. 4 a 7 palabras, en minúsculas excepto nombres propios, sin punto final."),
  body: z
    .string()
    .min(40)
    .max(800)
    .describe("Cuerpo del correo en texto plano. Máximo 90 palabras. Sin firma corporativa."),
  channel: z.enum(["email", "linkedin", "whatsapp"]).default("email")
});

export interface LogInteractionResult {
  communication_id: string;
  subject: string;
  body: string;
  channel: "email" | "linkedin" | "whatsapp";
}

export interface LogInteractionContext {
  leadId: string;
  orgId: string;
  llmModel: string;
  inputTokens: number;
  outputTokens: number;
  llmCostUsd: number;
}

/**
 * The agent calls this to commit its drafted outbound. Receives subject+body
 * via the model's tool call; lead_id, org_id, and the running token/cost
 * tally are injected via closure so the model cannot misroute writes.
 */
export function buildLogInteractionTool(ctxFactory: () => LogInteractionContext) {
  return tool(
    async (input): Promise<string> => {
      const ctx = ctxFactory();
      const row = await communicationsRepo.logDraft({
        leadId: ctx.leadId,
        orgId: ctx.orgId,
        channel: input.channel,
        direction: "outbound",
        subject: input.subject,
        body: input.body,
        llmModel: ctx.llmModel,
        llmInputTokens: ctx.inputTokens,
        llmOutputTokens: ctx.outputTokens,
        llmCostUsd: ctx.llmCostUsd,
        status: "drafted"
      });
      logger.info(
        {
          tool: "logInteraction",
          communicationId: row.id,
          leadId: ctx.leadId,
          subject: input.subject,
          bodyWords: input.body.split(/\s+/).filter(Boolean).length
        },
        "Outbound draft persisted"
      );
      const result: LogInteractionResult = {
        communication_id: row.id,
        subject: input.subject,
        body: input.body,
        channel: input.channel
      };
      return JSON.stringify(result);
    },
    {
      name: "logInteraction",
      description:
        "Registra el correo de prospección redactado. Inserta una fila en communications_log con status='drafted' y devuelve communication_id. Esta es la herramienta CON LA QUE TERMINAS tu turno: una vez invocada, el sistema se encarga del envío.",
      schema: LogInteractionSchema
    }
  );
}
