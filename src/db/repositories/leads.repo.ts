import { getSupabase } from "../client.js";
import { FatalError } from "../../lib/errors.js";
import type { Lead, PipelineStage } from "../types.js";

const LEAD_COLUMNS =
  "id, org_id, company_name, company_domain, industry, employee_count_range, country, city, decision_maker_name, decision_maker_role, decision_maker_email, linkedin_url, monthly_invoice_volume, pain_points, pipeline_stage, last_contacted_at, created_at, updated_at";

interface RawLead extends Omit<Lead, "pain_points"> {
  pain_points: unknown;
}

function normalize(raw: RawLead): Lead {
  const pain = raw.pain_points;
  const painPoints: string[] = Array.isArray(pain)
    ? (pain as unknown[]).filter((x): x is string => typeof x === "string")
    : [];
  return { ...raw, pain_points: painPoints };
}

export const leadsRepo = {
  async getById(id: string): Promise<Lead | null> {
    const { data, error } = await getSupabase()
      .from("leads")
      .select(LEAD_COLUMNS)
      .eq("id", id)
      .maybeSingle<RawLead>();

    if (error !== null) {
      throw new FatalError(`leads.getById(${id}): ${error.message}`, { cause: error });
    }
    return data === null ? null : normalize(data);
  },

  async listByStage(orgId: string, stage: PipelineStage, limit = 25): Promise<Lead[]> {
    const { data, error } = await getSupabase()
      .from("leads")
      .select(LEAD_COLUMNS)
      .eq("org_id", orgId)
      .eq("pipeline_stage", stage)
      .order("created_at", { ascending: true })
      .limit(limit)
      .returns<RawLead[]>();

    if (error !== null) {
      throw new FatalError(`leads.listByStage: ${error.message}`, { cause: error });
    }
    return (data ?? []).map(normalize);
  },

  async updateStage(
    id: string,
    stage: PipelineStage,
    opts: { lastContactedAt?: Date } = {}
  ): Promise<void> {
    const patch: Record<string, unknown> = { pipeline_stage: stage };
    if (opts.lastContactedAt !== undefined) {
      patch["last_contacted_at"] = opts.lastContactedAt.toISOString();
    }
    const { error } = await getSupabase().from("leads").update(patch).eq("id", id);
    if (error !== null) {
      throw new FatalError(`leads.updateStage(${id}): ${error.message}`, { cause: error });
    }
  }
};
