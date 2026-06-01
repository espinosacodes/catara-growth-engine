import { logger } from "../logger.js";
import { loadConfig } from "../config.js";
import { runOutboundAgent, type RunOutboundAgentResult } from "../agents/outboundAgent.js";
import { leadsRepo } from "../db/repositories/leads.repo.js";
import { validateEmail } from "../lib/qualityCheck.js";
import { FatalError } from "../lib/errors.js";

export interface DraftAndSendInput {
  leadId?: string;
  orgId?: string;
  stream?: boolean;
}

export interface DraftAndSendResult extends RunOutboundAgentResult {
  qualityOk: boolean;
  qualityViolations: string[];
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

  return {
    ...result,
    qualityOk,
    qualityViolations
  };
}
