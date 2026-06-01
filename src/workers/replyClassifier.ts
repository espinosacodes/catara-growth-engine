import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { z } from "zod";
import { loadConfig } from "../config.js";
import { REPLY_CLASSIFIER_PROMPT } from "../agents/systemPrompts.js";
import { withRetry } from "../lib/retry.js";
import { logger } from "../logger.js";
import type { ReplyIntent } from "../db/types.js";

const ReplyIntentSchema = z.enum([
  "interested",
  "objection_pricing",
  "objection_timing",
  "objection_authority",
  "not_interested",
  "ooo",
  "other"
]);

/** Map raw model output → canonical intent, defaulting to "other". */
function parseIntent(raw: string): ReplyIntent {
  const trimmed = raw.trim().toLowerCase().replace(/[^a-z_]/gu, "");
  const result = ReplyIntentSchema.safeParse(trimmed);
  return result.success ? result.data : "other";
}

export async function classifyReply(body: string): Promise<{ intent: ReplyIntent; modelRaw: string }> {
  const cfg = loadConfig();
  const model = new ChatOpenAI({
    model: cfg.OPENAI_MODEL_ROUTER,
    temperature: 0,
    maxTokens: 8,
    apiKey: cfg.OPENAI_API_KEY
  });

  const response = await withRetry(
    () =>
      model.invoke([
        new SystemMessage(REPLY_CLASSIFIER_PROMPT),
        new HumanMessage(body.slice(0, 4_000))
      ]),
    { context: "openai.chat.replyClassifier" }
  );

  const text = typeof response.content === "string"
    ? response.content
    : Array.isArray(response.content)
      ? response.content.map((c) => ("text" in c ? c.text : "")).join("")
      : "";

  const intent = parseIntent(text);
  logger.info({ intent, raw: text, model: cfg.OPENAI_MODEL_ROUTER }, "Reply classified");
  return { intent, modelRaw: text };
}

/** Exposed for unit tests that don't want to hit the live model. */
export const __test = { parseIntent };
