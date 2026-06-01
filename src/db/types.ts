export type PipelineStage =
  | "new"
  | "enriched"
  | "contacted"
  | "replied"
  | "booked"
  | "won"
  | "lost"
  | "unsubscribed";

export type CommChannel = "email" | "linkedin" | "whatsapp";
export type CommDirection = "outbound" | "inbound";
export type CommStatus =
  | "drafted"
  | "sent"
  | "bounced"
  | "replied"
  | "meeting_booked"
  | "failed";

export type EmbeddingScope =
  | "regulation"
  | "industry_insight"
  | "case_study"
  | "objection_handler";

export type ReplyIntent =
  | "interested"
  | "objection_pricing"
  | "objection_timing"
  | "objection_authority"
  | "not_interested"
  | "ooo"
  | "other";

export type MeetingStatus = "pending" | "confirmed" | "cancelled" | "completed" | "no_show";

export interface Lead {
  id: string;
  org_id: string;
  company_name: string;
  company_domain: string;
  industry: string;
  employee_count_range: string;
  country: string;
  city: string | null;
  decision_maker_name: string;
  decision_maker_role: string;
  decision_maker_email: string;
  linkedin_url: string | null;
  monthly_invoice_volume: number;
  pain_points: string[];
  pipeline_stage: PipelineStage;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommunicationRow {
  id: string;
  lead_id: string;
  org_id: string;
  parent_message_id: string | null;
  channel: CommChannel;
  direction: CommDirection;
  subject: string | null;
  body: string;
  llm_model: string | null;
  llm_input_tokens: number | null;
  llm_output_tokens: number | null;
  llm_cost_usd: number | null;
  reply_intent: ReplyIntent | null;
  generated_at: string;
  sent_at: string | null;
  provider_message_id: string | null;
  status: CommStatus;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeChunk {
  id: string;
  scope: EmbeddingScope;
  title: string;
  content: string;
  source_url: string | null;
  similarity: number;
}

export interface MeetingRow {
  id: string;
  lead_id: string;
  org_id: string;
  cal_booking_id: string;
  scheduled_at: string;
  duration_min: number;
  status: MeetingStatus;
  booking_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}
