export interface Client {
  id: string;
  name: string;
  company?: string | null;
  email?: string | null;
  hiring_manager?: string | null;
  address?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientInput {
  name: string;
  company?: string | null;
  email?: string | null;
  hiring_manager?: string | null;
  address?: string | null;
  notes?: string | null;
}

export interface ClientWithStats extends Client {
  jobs_count: number;
  candidates_count: number;
}

export interface BooleanString {
  name: string;
  query: string;
}

export interface Job {
  id: string;
  client_id: string;
  job_id: string;
  title: string;
  location?: string | null;
  work_model?: string | null;
  contract_type?: string | null;
  bill_rate?: string | null;
  pay_rate?: string | null;
  job_url?: string | null;
  status: string;
  refined_jd?: string | null;
  boolean_strings: BooleanString[];
  candidate_pitch?: string | null;
  screening_questions: string[];
  notes?: string | null;
  created_at: string;
  updated_at: string;
  closed_at?: string | null;
}

export interface JobInput {
  client_id?: string;
  job_id?: string;
  title?: string;
  location?: string | null;
  work_model?: string | null;
  contract_type?: string | null;
  bill_rate?: string | null;
  pay_rate?: string | null;
  job_url?: string | null;
  status?: string | null;
  refined_jd?: string | null;
  boolean_strings?: BooleanString[];
  candidate_pitch?: string | null;
  screening_questions?: string[];
  notes?: string | null;
  closed_at?: string | null;
}

export interface JobWithStats extends Job {
  candidate_count: number;
  placed_count?: number;
  client_name: string;
}

export interface InterviewFeedback {
  q1_duration_and_vibe?: string;
  q2_topics?: string[];
  q3_scope_and_team?: string;
  q4_availability_to_start?: string;
  q5_competing_interviews_and_rating?: string;
  q6_offer_acceptance_permission?: string;
  q7_decision_timeline?: string;
  custom_questions?: Record<string, string>;
}

export interface Candidate {
  id: string;
  job_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  current_title?: string | null;
  current_company?: string | null;
  experience_years?: number | null;
  resume_path?: string | null;
  linkedin_url?: string | null;
  recruiter_notes?: string | null;
  match_score?: number | null;
  submission_status: string;
  interview_status?: string | null;
  client_feedback?: string | null;
  candidate_status: string;
  submitted_at?: string | null;
  interview_at?: string | null;
  placed_at?: string | null;
  rejection_reason?: string | null;
  screening_answers?: string | null;
  submission_details?: string | null;
  status_history?: string | null;
  interview_feedback?: string | null;
  date_added: string;
  last_updated: string;
}

export interface CandidateInput {
  job_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  current_title?: string | null;
  current_company?: string | null;
  experience_years?: number | null;
  resume_path?: string | null;
  linkedin_url?: string | null;
  recruiter_notes?: string | null;
  match_score?: number | null;
  submission_status?: string | null;
  interview_status?: string | null;
  client_feedback?: string | null;
  candidate_status?: string | null;
  submitted_at?: string | null;
  interview_at?: string | null;
  placed_at?: string | null;
  rejection_reason?: string | null;
  screening_answers?: string | null;
  submission_details?: string | null;
  status_history?: string | null;
  interview_feedback?: string | null;
}

export interface CandidateWithJob extends Candidate {
  job_title: string;
  job_id_ref: string;
  client_name: string;
}

export interface CandidatePatch {
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  current_title?: string | null;
  current_company?: string | null;
  experience_years?: number | null;
  recruiter_notes?: string | null;
  match_score?: number | null;
  submission_status?: string | null;
  interview_status?: string | null;
  client_feedback?: string | null;
  candidate_status?: string | null;
  submitted_at?: string | null;
  interview_at?: string | null;
  placed_at?: string | null;
  rejection_reason?: string | null;
  screening_answers?: string | null;
  submission_details?: string | null;
  status_history?: string | null;
  interview_feedback?: string | null;
}

export interface StatusCount {
  status: string;
  count: number;
}

export interface TrendPoint {
  date: string;
  label: string;
  count: number;
}

export interface MetricTrend {
  this_week: number;
  this_month: number;
  points: TrendPoint[];
}

export interface DashboardStats {
  active_jobs: number;
  total_jobs: number;
  total_candidates: number;
  total_clients: number;
  candidates_needing_action: number;
  interview_candidates: number;
  placed_candidates: number;
  on_hold_jobs: number;
  external_submissions?: number;
  candidates_by_status: StatusCount[];
  jobs_by_status: StatusCount[];
  recent_jobs: JobWithStats[];
  recent_candidates: Candidate[];
  candidates_trend?: MetricTrend;
  submissions_trend?: MetricTrend;
  interviews_trend?: MetricTrend;
  placed_trend?: MetricTrend;
}

export interface SearchResults {
  clients: Client[];
  jobs: JobWithStats[];
  candidates: CandidateWithJob[];
}

export interface ExportEnvelope {
  version: number;
  exported_at: string;
  clients: Client[];
  jobs: Job[];
  candidates: Candidate[];
}

export type CandidateSubmissionStatus =
  | "sourced"
  | "in_touch"
  | "submitted"
  | "interview"
  | "placed"
  | "not_interested"
  | "rejected";

export type RejectionOrigin =
  | "internal"
  | "client_screening"
  | "interview"
  | "general"
  | "candidate_withdrew";

export interface InterviewRound {
  id: string;
  round_number: number;
  round_name: string;
  scheduled_at?: string | null;
  interviewer?: string | null;
  meeting_link?: string | null;
  notes?: string | null;
  status: "scheduled" | "completed" | "passed" | "rejected";
}

export interface RejectionDetail {
  origin: RejectionOrigin;
  round_number?: number | null;
  category?: string | null;
  reason?: string | null;
  rejected_at?: string | null;
}

export interface ImportSummary {
  clients: number;
  jobs: number;
  candidates: number;
  replaced: boolean;
}

export type ThemeMode = "light" | "dark" | "system";
export type ThemeName =
  | "blue"
  | "teal"
  | "violet"
  | "rose"
  | "amber"
  | "slate";

export interface ExtractedCandidateProfile {
  name: string;
  email?: string | null;
  phone?: string | null;
  current_role?: string | null;
  experience_years?: number | null;
  skills: string[];
  location?: string | null;
  linkedin_url?: string | null;
  notes_summary?: string | null;
}

export type AiProviderKind = "ollama" | "openai" | "groq" | "openrouter" | "custom";
export type BridgeSyncMode = "refresh_jd_too" | "status_and_core";

export interface AiSettingsView {
  ai_enabled: boolean;
  active_provider: AiProviderKind;
  ollama_url: string;
  ollama_model: string;
  ollama_keep_alive: string;
  ollama_auto_wake: boolean;
  openai_model: string;
  openai_key_masked: string;
  has_openai_key: boolean;
  groq_model: string;
  groq_key_masked: string;
  has_groq_key: boolean;
  openrouter_model: string;
  openrouter_key_masked: string;
  has_openrouter_key: boolean;
  custom_base_url: string;
  custom_model: string;
  custom_key_masked: string;
  has_custom_key: boolean;
  bridge_token: string;
  bridge_port: number;
  resync_mode: BridgeSyncMode;
}

export interface AiSettingsPatch {
  ai_enabled?: boolean;
  active_provider?: AiProviderKind;
  ollama_url?: string;
  ollama_model?: string;
  ollama_keep_alive?: string;
  ollama_auto_wake?: boolean;
  openai_api_key?: string;
  openai_model?: string;
  groq_api_key?: string;
  groq_model?: string;
  openrouter_api_key?: string;
  openrouter_model?: string;
  custom_base_url?: string;
  custom_api_key?: string;
  custom_model?: string;
  resync_mode?: BridgeSyncMode;
  regenerate_token?: boolean;
}

export interface OllamaModelInfo {
  name: string;
  size: number;
  modified_at: string;
}

export interface OllamaStatus {
  state: "ready" | "sleeping" | "missing";
  installed_binary: boolean;
  models: OllamaModelInfo[];
  message: string;
}

export interface OllamaPullProgress {
  model: string;
  status: string;
  completed: number;
  total: number;
  percent: number;
  done: boolean;
}

export interface AiConnectionTestResult {
  ok: boolean;
  provider: AiProviderKind;
  model: string;
  latency_ms: number;
  message: string;
}

export interface JobDivaPageSnapshot {
  ui_mode?: string | null;
  job_id?: string | null;
  title?: string | null;
  client_name?: string | null;
  hiring_manager?: string | null;
  location?: string | null;
  work_model?: string | null;
  contract_type?: string | null;
  bill_rate?: string | null;
  pay_rate?: string | null;
  status?: string | null;
  job_url?: string | null;
  raw_page_text?: string | null;
}

export interface JobDivaSyncResult {
  action: "created" | "updated" | "unchanged";
  job: JobWithStats;
  client_created: boolean;
  ai_used: boolean;
  provider_used?: string | null;
  warnings: string[];
}

export interface BrowserOption {
  id: string;
  name: string;
}

export interface JobDivaSyncProgressEvent {
  stage: string;
  message: string;
  job_id?: string | null;
}




