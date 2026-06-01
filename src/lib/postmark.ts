import { loadConfig } from "../config.js";
import { withRetry } from "./retry.js";
import { FatalError, AuthError } from "./errors.js";
import { logger } from "../logger.js";

export interface PostmarkSendInput {
  to: string;
  subject: string;
  body: string;
  from?: string;
  messageStream?: string;
}

export interface PostmarkSendResult {
  messageId: string;
  submittedAt: string;
  to: string;
}

interface PostmarkResponse {
  ErrorCode: number;
  Message: string;
  MessageID?: string;
  SubmittedAt?: string;
  To?: string;
}

/**
 * Single source of truth for outbound delivery. Both the TS worker and
 * future inbound-reply re-engagement flow route through here, so:
 *   - retry classification is consistent,
 *   - the From: header always honours config,
 *   - tests can stub at one seam.
 *
 * When MOCK_EXTERNAL is true we never hit Postmark — returns a deterministic
 * fixture that's shape-identical to a real response.
 */
export async function sendOutboundEmail(input: PostmarkSendInput): Promise<PostmarkSendResult> {
  const cfg = loadConfig();
  const from = input.from ?? cfg.POSTMARK_FROM_ADDRESS;
  const stream = input.messageStream ?? "outbound";

  if (cfg.MOCK_EXTERNAL || cfg.POSTMARK_SERVER_TOKEN === undefined) {
    const fixture: PostmarkSendResult = {
      messageId: `mock-pm-${Date.now()}`,
      submittedAt: new Date().toISOString(),
      to: input.to
    };
    logger.info(
      { mode: "mock", from, to: input.to, subject: input.subject },
      "Postmark send (mock)"
    );
    return fixture;
  }

  return withRetry(
    async () => {
      const response = await fetch("https://api.postmarkapp.com/email", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
          "X-Postmark-Server-Token": cfg.POSTMARK_SERVER_TOKEN as string
        },
        body: JSON.stringify({
          From: from,
          To: input.to,
          Subject: input.subject,
          TextBody: input.body,
          MessageStream: stream
        })
      });

      const json = (await response.json()) as PostmarkResponse;

      if (!response.ok || json.ErrorCode !== 0) {
        // 412 = pending approval domain restriction; 401/403 = bad token.
        if (response.status === 401 || response.status === 403) {
          throw new AuthError(`Postmark auth failed: ${json.Message}`);
        }
        // Surface a typed error with the Postmark-specific code embedded.
        throw new FatalError(
          `Postmark ${response.status} (code ${json.ErrorCode}): ${json.Message}`
        );
      }

      if (json.MessageID === undefined) {
        throw new FatalError("Postmark response missing MessageID");
      }
      const result: PostmarkSendResult = {
        messageId: json.MessageID,
        submittedAt: json.SubmittedAt ?? new Date().toISOString(),
        to: json.To ?? input.to
      };
      logger.info(
        {
          mode: "live",
          from,
          to: input.to,
          subject: input.subject,
          messageId: result.messageId
        },
        "Postmark send"
      );
      return result;
    },
    { context: "postmark.email.send" }
  );
}
