import { config as loadDotenv } from "dotenv";
import { z } from "zod";

loadDotenv();

// Treat empty-string env vars as unset. Without this, zod sees a present-
// but-empty value (e.g. `FOO=`) and runs validators on it; downstream
// `.optional()` doesn't kick in because the value isn't `undefined`.
for (const key of Object.keys(process.env)) {
  if (process.env[key] === "") {
    delete process.env[key];
  }
}

const truthy = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === "boolean" ? v : ["true", "1", "yes"].includes(v.toLowerCase())));

const timeOfDay = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "expected HH:MM");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  ORG_ID: z.string().uuid(),

  MOCK_EXTERNAL: truthy.default(true),

  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_DB_URL: z.string().url().optional(),

  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_MODEL_DRAFT: z.string().default("gpt-4o"),
  OPENAI_MODEL_ROUTER: z.string().default("gpt-4o-mini"),
  OPENAI_EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  OPENAI_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536),

  CALCOM_API_KEY: z.string().min(1).optional(),
  CALCOM_EVENT_TYPE_ID: z.string().min(1).optional(),
  CALCOM_USERNAME: z.string().min(1).optional(),

  POSTMARK_SERVER_TOKEN: z.string().min(1).optional(),
  POSTMARK_FROM_ADDRESS: z.string().email().default("daniela@catara.mx"),
  POSTMARK_INBOUND_HMAC_SECRET: z.string().min(1).optional(),

  RATE_LIMIT_EMAIL_PER_DAY: z.coerce.number().int().positive().default(50),
  RATE_LIMIT_LINKEDIN_PER_DAY: z.coerce.number().int().positive().default(80),
  SEND_WINDOW_TZ: z.string().default("America/Mexico_City"),
  SEND_WINDOW_START: timeOfDay.default("09:30"),
  SEND_WINDOW_END: timeOfDay.default("18:00")
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | null = null;

export function loadConfig(): AppConfig {
  if (cached !== null) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join(".") || "<root>"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function resetConfigCacheForTests(): void {
  cached = null;
}
