import {
  Annotation,
  END,
  START,
  StateGraph
} from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import {
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type AIMessage,
  type BaseMessage,
  isAIMessage
} from "@langchain/core/messages";

import { loadConfig } from "../config.js";
import { logger } from "../logger.js";
import { withRetry } from "../lib/retry.js";
import { FatalError } from "../lib/errors.js";

import { leadsRepo } from "../db/repositories/leads.repo.js";
import { embeddingsRepo } from "../db/repositories/embeddings.repo.js";
import { communicationsRepo } from "../db/repositories/communications.repo.js";

import { buildSearchKnowledgeTool } from "./tools/searchKnowledge.tool.js";
import { buildBookMeetingTool } from "./tools/bookMeeting.tool.js";
import { buildLogInteractionTool } from "./tools/logInteraction.tool.js";

import { DANIELA_SYSTEM_PROMPT } from "./systemPrompts.js";
import type { KnowledgeChunk, Lead, CommunicationRow } from "../db/types.js";

const MAX_AGENT_ITERATIONS = 6;

// OpenAI list pricing snapshot — keep aligned with production billing.
// Updates here propagate into llm_cost_usd telemetry and the cost dashboard.
const MODEL_PRICING: Record<string, { inPer1M: number; outPer1M: number }> = {
  "gpt-4o": { inPer1M: 2.5, outPer1M: 10.0 },
  "gpt-4o-mini": { inPer1M: 0.15, outPer1M: 0.6 },
  "gpt-4.1": { inPer1M: 2.0, outPer1M: 8.0 },
  "gpt-4.1-mini": { inPer1M: 0.4, outPer1M: 1.6 }
};

function priceUsd(model: string, inputTokens: number, outputTokens: number): number {
  const pricing = MODEL_PRICING[model];
  if (pricing === undefined) return 0;
  return (
    (inputTokens / 1_000_000) * pricing.inPer1M +
    (outputTokens / 1_000_000) * pricing.outPer1M
  );
}

interface AgentCost {
  inputTokens: number;
  outputTokens: number;
  usd: number;
}

const StateAnnotation = Annotation.Root({
  leadId: Annotation<string>({
    reducer: (_, b) => b,
    default: () => ""
  }),
  orgId: Annotation<string>({
    reducer: (_, b) => b,
    default: () => ""
  }),
  lead: Annotation<Lead | null>({
    reducer: (_, b) => b,
    default: () => null
  }),
  history: Annotation<CommunicationRow[]>({
    reducer: (_, b) => b,
    default: () => []
  }),
  retrievedContext: Annotation<KnowledgeChunk[]>({
    reducer: (_, b) => b,
    default: () => []
  }),
  estimatedHoursSaved: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 0
  }),
  messages: Annotation<BaseMessage[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => []
  }),
  iterations: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 0
  }),
  draftedSubject: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null
  }),
  draftedBody: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null
  }),
  communicationId: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null
  }),
  cost: Annotation<AgentCost>({
    reducer: (a, b) => ({
      inputTokens: a.inputTokens + b.inputTokens,
      outputTokens: a.outputTokens + b.outputTokens,
      usd: a.usd + b.usd
    }),
    default: () => ({ inputTokens: 0, outputTokens: 0, usd: 0 })
  }),
  stream: Annotation<boolean>({
    reducer: (_, b) => b,
    default: () => false
  }),
  decision: Annotation<"persisted" | "needs_input" | "failed" | null>({
    reducer: (_, b) => b,
    default: () => null
  })
});

type AgentState = typeof StateAnnotation.State;

// --- helpers ---------------------------------------------------------------

/** ROI estimate — 8% reconciliation error rate × 6 min manual resolution. */
function estimateHoursSavedPerMonth(monthlyInvoiceVolume: number): number {
  const minutes = monthlyInvoiceVolume * 0.08 * 6;
  return Number((minutes / 60).toFixed(1));
}

function buildInitialUserMessage(state: AgentState): HumanMessage {
  const lead = state.lead;
  if (lead === null) throw new FatalError("buildInitialUserMessage: lead is null");

  const retrieved = state.retrievedContext.map((c) => ({
    scope: c.scope,
    title: c.title,
    similarity: Number(c.similarity.toFixed(3)),
    content: c.content
  }));

  const historyDigest = state.history.slice(0, 5).map((row) => ({
    direction: row.direction,
    channel: row.channel,
    subject: row.subject,
    sent_at: row.sent_at,
    body_snippet: row.body.slice(0, 200)
  }));

  const payload = {
    lead: {
      lead_id: lead.id,
      company_name: lead.company_name,
      industry: lead.industry,
      city: lead.city,
      employee_count_range: lead.employee_count_range,
      decision_maker_name: lead.decision_maker_name,
      decision_maker_role: lead.decision_maker_role,
      decision_maker_email: lead.decision_maker_email,
      monthly_invoice_volume: lead.monthly_invoice_volume,
      pain_points: lead.pain_points
    },
    estimated_hours_saved_per_month: state.estimatedHoursSaved,
    retrieved_context: retrieved,
    prior_communications: historyDigest,
    instructions:
      "Redacta el correo de prospección y registra el draft llamando logInteraction. Si necesitas verificar un dato regulatorio antes de redactar, usa searchKnowledge primero."
  };

  return new HumanMessage(JSON.stringify(payload, null, 2));
}

// --- nodes -----------------------------------------------------------------

async function loadLeadNode(state: AgentState): Promise<Partial<AgentState>> {
  const lead = await leadsRepo.getById(state.leadId);
  if (lead === null) {
    throw new FatalError(`Lead ${state.leadId} not found`);
  }
  const history = await communicationsRepo.getRecentByLead(state.leadId, 10);
  const estimatedHoursSaved = estimateHoursSavedPerMonth(lead.monthly_invoice_volume);
  logger.info(
    {
      node: "loadLead",
      leadId: lead.id,
      company: lead.company_name,
      historyCount: history.length,
      estimatedHoursSaved
    },
    "Lead loaded"
  );
  return { lead, history, estimatedHoursSaved };
}

async function retrieveContextNode(state: AgentState): Promise<Partial<AgentState>> {
  const lead = state.lead;
  if (lead === null) throw new FatalError("retrieveContext: lead is null");

  const query = [lead.industry, ...lead.pain_points].join(". ");
  const chunks = await embeddingsRepo.searchByQuery(query, { topK: 4, threshold: 0.4 });

  logger.info(
    {
      node: "retrieveContext",
      query,
      hits: chunks.length,
      topSimilarity: chunks[0]?.similarity ?? null,
      topTitle: chunks[0]?.title ?? null
    },
    "RAG context retrieved"
  );
  return { retrievedContext: chunks };
}

interface CallModelDeps {
  model: ChatOpenAI;
  modelName: string;
}

function buildCallModelNode(deps: CallModelDeps) {
  return async (state: AgentState): Promise<Partial<AgentState>> => {
    const startedFresh = state.messages.length === 0;
    const messagesIn: BaseMessage[] = startedFresh
      ? [new SystemMessage(DANIELA_SYSTEM_PROMPT), buildInitialUserMessage(state)]
      : state.messages;

    const callbacks = state.stream
      ? [
          {
            handleLLMNewToken(token: string): void {
              process.stdout.write(token);
            }
          }
        ]
      : undefined;

    const response = await withRetry(
      () =>
        deps.model.invoke(messagesIn, {
          ...(callbacks !== undefined ? { callbacks } : {})
        }),
      { context: "openai.chat.invoke" }
    );

    if (state.stream) process.stdout.write("\n");

    const usage = (response as AIMessage).usage_metadata;
    const inputTokens = usage?.input_tokens ?? 0;
    const outputTokens = usage?.output_tokens ?? 0;
    const usd = priceUsd(deps.modelName, inputTokens, outputTokens);

    const newMessages: BaseMessage[] = startedFresh
      ? [...messagesIn, response]
      : [response];

    logger.info(
      {
        node: "callModel",
        iteration: state.iterations + 1,
        inputTokens,
        outputTokens,
        usd: Number(usd.toFixed(6)),
        toolCalls: isAIMessage(response) ? (response.tool_calls ?? []).map((t) => t.name) : []
      },
      "Model call completed"
    );

    return {
      messages: newMessages,
      iterations: state.iterations + 1,
      cost: { inputTokens, outputTokens, usd }
    };
  };
}

interface ExecuteToolsDeps {
  searchTool: ReturnType<typeof buildSearchKnowledgeTool>;
  bookTool: ReturnType<typeof buildBookMeetingTool>;
  logTool: ReturnType<typeof buildLogInteractionTool>;
}

function buildExecuteToolsNode(deps: ExecuteToolsDeps) {
  return async (state: AgentState): Promise<Partial<AgentState>> => {
    const lastMessage = state.messages[state.messages.length - 1];
    if (lastMessage === undefined || !isAIMessage(lastMessage)) {
      return { decision: "failed" };
    }
    const calls = lastMessage.tool_calls ?? [];
    if (calls.length === 0) return { decision: "needs_input" };

    const toolMessages: BaseMessage[] = [];
    let communicationId: string | null = state.communicationId;
    let draftedSubject: string | null = state.draftedSubject;
    let draftedBody: string | null = state.draftedBody;

    for (const call of calls) {
      const toolName = call.name;
      try {
        let result: string;
        const toolCallShape = { name: toolName, args: call.args, id: call.id ?? "", type: "tool_call" as const };
        if (toolName === "searchKnowledge") {
          result = (await deps.searchTool.invoke(toolCallShape)).content as string;
        } else if (toolName === "bookMeeting") {
          result = (await deps.bookTool.invoke(toolCallShape)).content as string;
        } else if (toolName === "logInteraction") {
          result = (await deps.logTool.invoke(toolCallShape)).content as string;
          const parsed = JSON.parse(result) as {
            communication_id: string;
            subject: string;
            body: string;
          };
          communicationId = parsed.communication_id;
          draftedSubject = parsed.subject;
          draftedBody = parsed.body;
        } else {
          result = JSON.stringify({ error: `unknown tool: ${toolName}` });
        }
        const toolCallId = call.id ?? `tool-${toolName}-${Date.now()}`;
        toolMessages.push(
          new ToolMessage({
            tool_call_id: toolCallId,
            name: toolName,
            content: result
          })
        );
      } catch (err) {
        logger.error(
          { tool: toolName, err: err instanceof Error ? err.message : String(err) },
          "Tool execution failed"
        );
        const toolCallId = call.id ?? `tool-${toolName}-${Date.now()}`;
        toolMessages.push(
          new ToolMessage({
            tool_call_id: toolCallId,
            name: toolName,
            content: JSON.stringify({
              error: err instanceof Error ? err.message : String(err)
            })
          })
        );
      }
    }

    return {
      messages: toolMessages,
      communicationId,
      draftedSubject,
      draftedBody
    };
  };
}

async function persistNode(state: AgentState): Promise<Partial<AgentState>> {
  const lead = state.lead;
  if (lead === null) return { decision: "failed" };
  await leadsRepo.updateStage(lead.id, "contacted", { lastContactedAt: new Date() });
  logger.info(
    {
      node: "persist",
      leadId: lead.id,
      communicationId: state.communicationId,
      totalUsd: Number(state.cost.usd.toFixed(6)),
      iterations: state.iterations
    },
    "Lead advanced to contacted"
  );
  return { decision: "persisted" };
}

// --- conditional edges -----------------------------------------------------

function afterCallModel(state: AgentState): "executeTools" | "end" {
  const last = state.messages[state.messages.length - 1];
  if (last === undefined || !isAIMessage(last)) return "end";
  const calls = last.tool_calls ?? [];
  if (calls.length === 0) return "end";
  if (state.iterations >= MAX_AGENT_ITERATIONS) return "end";
  return "executeTools";
}

function afterExecuteTools(state: AgentState): "callModel" | "persist" {
  if (state.communicationId !== null) return "persist";
  return "callModel";
}

// --- graph build -----------------------------------------------------------

export interface RunOutboundAgentInput {
  leadId: string;
  orgId: string;
  stream?: boolean;
}

export interface RunOutboundAgentResult {
  leadId: string;
  decision: "persisted" | "needs_input" | "failed";
  communicationId: string | null;
  subject: string | null;
  body: string | null;
  retrievedContext: KnowledgeChunk[];
  iterations: number;
  cost: AgentCost;
}

export function buildOutboundAgent(input: RunOutboundAgentInput) {
  const cfg = loadConfig();
  const modelName = cfg.OPENAI_MODEL_DRAFT;

  const searchTool = buildSearchKnowledgeTool();
  const bookTool = buildBookMeetingTool({ leadId: input.leadId, orgId: input.orgId });

  // The cost telemetry on logInteraction is whatever the running cost is
  // at the moment the tool is invoked. The agent compiles the closure at
  // graph-build time but the closure reads the live state through a ref.
  const costRef: { current: AgentCost; modelName: string } = {
    current: { inputTokens: 0, outputTokens: 0, usd: 0 },
    modelName
  };
  const logTool = buildLogInteractionTool(() => ({
    leadId: input.leadId,
    orgId: input.orgId,
    llmModel: costRef.modelName,
    inputTokens: costRef.current.inputTokens,
    outputTokens: costRef.current.outputTokens,
    llmCostUsd: Number(costRef.current.usd.toFixed(6))
  }));

  const model = new ChatOpenAI({
    model: modelName,
    temperature: 0.7,
    streaming: input.stream ?? false,
    apiKey: cfg.OPENAI_API_KEY,
    streamUsage: true
  }).bindTools([searchTool, bookTool, logTool], { tool_choice: "required" });

  const callModelNode = buildCallModelNode({ model: model as unknown as ChatOpenAI, modelName });
  const executeToolsNode = buildExecuteToolsNode({ searchTool, bookTool, logTool });

  const graph = new StateGraph(StateAnnotation)
    .addNode("loadLead", loadLeadNode)
    .addNode("retrieveContext", retrieveContextNode)
    .addNode("callModel", async (s) => {
      const out = await callModelNode(s);
      // keep the closure-side ref in sync so logInteraction sees current cost
      if (out.cost !== undefined) {
        costRef.current = {
          inputTokens: costRef.current.inputTokens + out.cost.inputTokens,
          outputTokens: costRef.current.outputTokens + out.cost.outputTokens,
          usd: costRef.current.usd + out.cost.usd
        };
      }
      return out;
    })
    .addNode("executeTools", executeToolsNode)
    .addNode("persist", persistNode)
    .addEdge(START, "loadLead")
    .addEdge("loadLead", "retrieveContext")
    .addEdge("retrieveContext", "callModel")
    .addConditionalEdges("callModel", afterCallModel, {
      executeTools: "executeTools",
      end: END
    })
    .addConditionalEdges("executeTools", afterExecuteTools, {
      callModel: "callModel",
      persist: "persist"
    })
    .addEdge("persist", END);

  return graph.compile();
}

export async function runOutboundAgent(
  input: RunOutboundAgentInput
): Promise<RunOutboundAgentResult> {
  const app = buildOutboundAgent(input);
  const final = (await app.invoke({
    leadId: input.leadId,
    orgId: input.orgId,
    stream: input.stream ?? false
  })) as AgentState;

  return {
    leadId: input.leadId,
    decision: final.decision ?? "needs_input",
    communicationId: final.communicationId,
    subject: final.draftedSubject,
    body: final.draftedBody,
    retrievedContext: final.retrievedContext,
    iterations: final.iterations,
    cost: final.cost
  };
}
