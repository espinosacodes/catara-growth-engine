import pino from "pino";
import { loadConfig } from "./config.js";

const cfg = loadConfig();

const redactPaths = [
  "*.api_key",
  "*.apiKey",
  "*.authorization",
  "*.Authorization",
  "*.password",
  "ANTHROPIC_API_KEY",
  "VOYAGE_API_KEY",
  "OPENAI_API_KEY",
  "CALCOM_API_KEY",
  "POSTMARK_SERVER_TOKEN",
  "SUPABASE_SERVICE_ROLE_KEY",
  "*.decision_maker_email",
  "lead.decision_maker_email",
  "*.body",
  "draft.body",
  "communication.body"
];

const isProd = cfg.NODE_ENV === "production";

export const logger = pino({
  level: cfg.LOG_LEVEL,
  base: { service: "catara-growth-engine", env: cfg.NODE_ENV },
  redact: {
    paths: redactPaths,
    censor: "[REDACTED]",
    remove: false
  },
  ...(isProd
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "HH:MM:ss.l",
            ignore: "pid,hostname,service,env",
            singleLine: false
          }
        }
      })
});

export type Logger = typeof logger;
