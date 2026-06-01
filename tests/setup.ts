/**
 * Test setup — runs before any module is imported in test files.
 * Sets env shims so `loadConfig()` succeeds in unit tests that touch
 * the config-aware code paths (logger, embeddings, etc).
 *
 * Integration tests can override these by setting real values in .env
 * before `pnpm test` runs.
 */

process.env.NODE_ENV ??= "test";
process.env.LOG_LEVEL ??= "warn";
process.env.ORG_ID ??= "00000000-0000-0000-0000-000000000001";
process.env.SUPABASE_URL ??= "http://localhost:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-service-role-key";
process.env.MOCK_EXTERNAL ??= "true";
