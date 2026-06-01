import { getSupabase } from "../client.js";
import { FatalError } from "../../lib/errors.js";
import type {
  CommChannel,
  CommDirection,
  CommStatus,
  CommunicationRow,
  ReplyIntent
} from "../types.js";

const COLS =
  "id, lead_id, org_id, parent_message_id, channel, direction, subject, body, llm_model, llm_input_tokens, llm_output_tokens, llm_cost_usd, reply_intent, generated_at, sent_at, provider_message_id, status, metadata, created_at, updated_at";

export interface LogDraftInput {
  leadId: string;
  orgId: string;
  channel: CommChannel;
  direction: CommDirection;
  subject: string | null;
  body: string;
  llmModel: string | null;
  llmInputTokens: number | null;
  llmOutputTokens: number | null;
  llmCostUsd: number | null;
  parentMessageId?: string | null;
  metadata?: Record<string, unknown>;
  status?: CommStatus;
}

export const communicationsRepo = {
  async logDraft(input: LogDraftInput): Promise<CommunicationRow> {
    const { data, error } = await getSupabase()
      .from("communications_log")
      .insert({
        lead_id: input.leadId,
        org_id: input.orgId,
        channel: input.channel,
        direction: input.direction,
        subject: input.subject,
        body: input.body,
        llm_model: input.llmModel,
        llm_input_tokens: input.llmInputTokens,
        llm_output_tokens: input.llmOutputTokens,
        llm_cost_usd: input.llmCostUsd,
        parent_message_id: input.parentMessageId ?? null,
        metadata: input.metadata ?? {},
        status: input.status ?? "drafted"
      })
      .select(COLS)
      .single<CommunicationRow>();

    if (error !== null || data === null) {
      throw new FatalError(
        `communications.logDraft: ${error?.message ?? "no row returned"}`,
        { cause: error }
      );
    }
    return data;
  },

  async getRecentByLead(leadId: string, limit = 10): Promise<CommunicationRow[]> {
    const { data, error } = await getSupabase()
      .from("communications_log")
      .select(COLS)
      .eq("lead_id", leadId)
      .order("generated_at", { ascending: false })
      .limit(limit)
      .returns<CommunicationRow[]>();

    if (error !== null) {
      throw new FatalError(`communications.getRecentByLead: ${error.message}`, { cause: error });
    }
    return data ?? [];
  },

  async markSent(id: string, providerMessageId: string): Promise<void> {
    const { error } = await getSupabase()
      .from("communications_log")
      .update({
        status: "sent",
        sent_at: new Date().toISOString(),
        provider_message_id: providerMessageId
      })
      .eq("id", id);

    if (error !== null) {
      throw new FatalError(`communications.markSent(${id}): ${error.message}`, { cause: error });
    }
  },

  async setReplyIntent(id: string, intent: ReplyIntent): Promise<void> {
    const { error } = await getSupabase()
      .from("communications_log")
      .update({ reply_intent: intent })
      .eq("id", id);

    if (error !== null) {
      throw new FatalError(`communications.setReplyIntent(${id}): ${error.message}`, { cause: error });
    }
  }
};
