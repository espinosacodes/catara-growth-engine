import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadConfig } from "../config.js";

let cached: SupabaseClient | null = null;

/**
 * Service-role client. Bypasses RLS — only ever used by trusted backend
 * workers. End-user surfaces (future dashboard, edge proxy) must mint
 * per-tenant JWTs and use the anon key + RLS.
 */
export function getSupabase(): SupabaseClient {
  if (cached !== null) return cached;
  const cfg = loadConfig();
  cached = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: "public" },
    global: { headers: { "x-catara-service": "growth-engine" } }
  });
  return cached;
}

export function resetSupabaseForTests(): void {
  cached = null;
}
