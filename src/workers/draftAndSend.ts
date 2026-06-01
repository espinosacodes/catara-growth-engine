import { logger } from "../logger.js";
import { loadConfig } from "../config.js";
import { runOutboundAgent, type RunOutboundAgentResult } from "../agents/outboundAgent.js";
import { leadsRepo } from "../db/repositories/leads.repo.js";
import { communicationsRepo } from "../db/repositories/communications.repo.js";
import { validateEmail } from "../lib/qualityCheck.js";
import { sendOutboundEmail } from "../lib/postmark.js";
import { FatalError, ClassifiedError } from "../lib/errors.js";

export interface DraftAndSendInput {
  leadId?: string;
  orgId?: string;
  stream?: boolean;
  send?: boolean;
}

export interface DraftAndSendResult extends RunOutboundAgentResult {
  qualityOk: boolean;
  qualityViolations: string[];
  delivery:
    | { sent: true; providerMessageId: string; submittedAt: string; to: string }
    | { sent: false; reason: string };
}

/**
 * Worker entry point: pick (or accept) a lead, run the agent, validate the
 * generated draft against the bullet-proof quality rules, and surface the
 * full trace to the caller. The TS worker and the n8n workflow both delegate
 * here so business logic stays single-sourced.
 */
export async function draftAndSend(input: DraftAndSendInput = {}): Promise<DraftAndSendResult> {
  const cfg = loadConfig();
  const orgId = input.orgId ?? cfg.ORG_ID;

  let leadId = input.leadId;
  if (leadId === undefined) {
    const candidates = await leadsRepo.listByStage(orgId, "new", 1);
    const first = candidates[0];
    if (first === undefined) {
      throw new FatalError(`No 'new' leads found for org ${orgId}`);
    }
    leadId = first.id;
  }

  logger.info({ leadId, orgId, stream: input.stream ?? false }, "draftAndSend starting");

  const result = await runOutboundAgent({
    leadId,
    orgId,
    stream: input.stream ?? false
  });

  let qualityOk = false;
  let qualityViolations: string[] = ["draft missing"];
  if (result.subject !== null && result.body !== null) {
    const report = validateEmail(result.subject, result.body);
    qualityOk = report.ok;
    qualityViolations = report.violations;
    if (!report.ok) {
      logger.warn(
        { leadId, violations: report.violations, bodyWords: report.bodyWords },
        "Generated draft failed quality check — NOT marking sendable"
      );
    } else {
      logger.info(
        { leadId, bodyWords: report.bodyWords, questions: report.questionCount },
        "Draft passed quality check"
      );
    }
  }

  const shouldSend =
    (input.send ?? !cfg.MOCK_EXTERNAL) &&
    qualityOk &&
    result.communicationId !== null &&
    result.subject !== null &&
    result.body !== null;

  let delivery: DraftAndSendResult["delivery"];
  if (!shouldSend) {
    const reasons: string[] = [];
    if (cfg.MOCK_EXTERNAL && input.send !== true) reasons.push("MOCK_EXTERNAL=true");
    if (!qualityOk) reasons.push("quality check failed");
    if (result.communicationId === null) reasons.push("no draft persisted");
    delivery = { sent: false, reason: reasons.join("; ") || "skipped" };
  } else {
    const lead = await leadsRepo.getById(leadId);
    if (lead === null) {
      delivery = { sent: false, reason: "lead vanished between draft and send" };
    } else {
      try {
        const sent = await sendOutboundEmail({
          to: lead.decision_maker_email,
          subject: result.subject as string,
          body: result.body as string
        });
        await communicationsRepo.markSent(result.communicationId as string, sent.messageId);
        delivery = {
          sent: true,
          providerMessageId: sent.messageId,
          submittedAt: sent.submittedAt,
          to: sent.to
        };
        logger.info(
          {
            leadId,
            communicationId: result.communicationId,
            providerMessageId: sent.messageId,
            to: sent.to
          },
          "Outbound email delivered"
        );
      } catch (err) {
        const message = err instanceof ClassifiedError ? err.message : String(err);
        delivery = { sent: false, reason: message };
        logger.error(
          { leadId, communicationId: result.communicationId, err: message },
          "Outbound email send failed"
        );
      }
    }
  }

  return {
    ...result,
    qualityOk,
    qualityViolations,
    delivery
  };
}
