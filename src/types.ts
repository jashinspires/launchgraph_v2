export type SourceType = "GITHUB" | "JIRA" | "SLACK";
export type TrustLabel = "INTERNAL" | "EXTERNAL_UNTRUSTED";

export enum LinkType {
  L1_IMPLEMENTS = "implements",
  L2_MENTIONS = "mentions",
  L3_FIXES = "fixes",
  L4_REVERTS = "reverts",
  L5_CONTAINS = "contains",
  L6_RELATES_TO = "relates_to",
  L7_DUPLICATE_OF = "duplicate_of",
  L8_BLOCKS = "blocks",
}

export enum ConfidenceBand {
  HIGH = "high",
  MEDIUM = "medium",
  LOW = "low",
}

export enum LaunchTier {
  T0 = "T0",
  T1 = "T1",
  T2 = "T2",
  T3 = "T3",
}

export enum PolicyEffect {
  ESCALATE_TIER = "ESCALATE_TIER",
  REQUIRE_DOMAIN_APPROVER = "REQUIRE_DOMAIN_APPROVER",
  ADD_BLOCKING_FINDING = "ADD_BLOCKING_FINDING",
  SUPPRESS_LAUNCH = "SUPPRESS_LAUNCH",
}

export type LintCode =
  | "LINT-CODENAME"
  | "LINT-UNCITED"
  | "LINT-TOKEN"
  | "LINT-COMPETITOR"
  | "LINT-SUPERLATIVE"
  | "LINT-PRICING"
  | "LINT-TIMING"
  | "LINT-EMBARGO"
  | "LINT-LENGTH"
  | "LINT-PROFANITY"
  | "LINT-SECURITY"
  | "LINT-FORMAT"
  | "LINT-PERSONA"
  | "LINT-DISALLOWED-CLAIM";

export type AssetType =
  | "INTERNAL_BRIEF"
  | "CHANGELOG"
  | "RELEASE_NOTE"
  | "EMAIL"
  | "SALES_SNIPPET"
  | "SUPPORT_FAQ"
  | "LINKEDIN"
  | "PRODUCT_BLOG"
  | "X_THREAD";

export interface LintFinding {
  id: string;
  rule_code: LintCode;
  severity: "BLOCKER" | "WARNING";
  message: string;
  snippet?: string;
  is_overridden: boolean;
  override_reason?: string;
}

export interface VerifiedClaim {
  claim: string;
  cited_chunks: string[];
  grounded: boolean;
  confidence: "high" | "medium" | "low";
  explanation: string;
}

export interface ClaimVerificationReport {
  verified_at: string;
  verifier_mode: "gemini" | "deterministic";
  model_name: string;
  total_claims: number;
  grounded_claims: number;
  ungrounded_claims: number;
  passed: boolean;
  claims: VerifiedClaim[];
}

export interface GtmDraft {
  id: string;
  workspace_id: string;
  launch_candidate_id: string;
  asset_type: AssetType;
  title: string;
  content: string;
  citations: string[];
  lint_findings: LintFinding[];
  is_external_safe: boolean;
  generation_mode?: "deterministic" | "gemini";
  few_shot_memory_ids?: string[];
  claim_verification?: ClaimVerificationReport | null;
  created_at: string;
  updated_at: string;
}

export interface BrandProfile {
  product_summary: string;
  voice_tone: string;
  codenames: string[];
  competitors: string[];
  disallowed_claims: string[];
}

export interface Workspace {
  id: string;
  slug: string;
  name: string;
  tier: string;
  settings: Record<string, unknown>;
  created_at: string;
}

export interface Connection {
  id: string;
  workspace_id: string;
  source_type: SourceType;
  status: string;
  config: Record<string, unknown>;
  created_at: string;
}

export interface WebhookInboxEntry {
  id: string;
  connection_id: string;
  idempotency_key: string;
  event_type: string;
  payload: Record<string, unknown>;
  status: string;
  received_at: string;
}

export interface SourceEvent {
  id: string;
  workspace_id: string;
  connection_id: string;
  source_type: SourceType;
  external_id: string;
  trust_label: TrustLabel;
  raw_payload: Record<string, unknown>;
  is_processed: boolean;
  created_at: string;
}

export interface ChangeEvent {
  id: string;
  workspace_id: string;
  anchor_ref: string;
  title: string;
  description: string | null;
  state: string;
  availability: string;
  last_activity_at: string;
  is_processed: boolean;
  created_at: string;
}

export interface ChangeMembership {
  id: string;
  change_event_id: string;
  source_event_id: string | null;
  ref_type: string;
  ref_key: string;
  link_type: string;
  role: string;
  attached_by: string;
  reason: string | null;
  is_active: boolean;
  unlinked_at?: string | null;
  unlinked_by?: string | null;
  unlink_reason?: string | null;
  created_at: string;
}

export interface LinkSuggestion {
  id: string;
  workspace_id: string;
  change_event_id: string;
  source_event_id: string;
  score: number;
  feature_breakdown: Record<string, number>;
  status: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface EvidenceChunk {
  chunk_id: string;
  source_ref: string;
  trust_label: string;
  content: string;
  token_count: number;
}

export interface EvidencePack {
  workspace_id: string;
  change_event_id: string;
  chunks: EvidenceChunk[];
  total_tokens: number;
  context_hash: string;
}

export interface QuestionAnswer {
  question_id: string;
  question_text: string;
  answer: unknown;
  confidence: ConfidenceBand;
  citations: string[];
  rationale: string;
}

export interface JudgmentConsensus {
  k_samples: number;
  consensus_tier: LaunchTier;
  confidence: ConfidenceBand;
  score: number;
  answers: QuestionAnswer[];
  raw_samples: Array<Record<string, unknown>>;
  agreement_score: number;
}

export interface PolicyRuleDef {
  code: string;
  name: string;
  description: string;
  effect: PolicyEffect;
  condition: string;
  target_tier?: LaunchTier;
  required_role?: string;
}

export interface DomainSignoff {
  role: string;
  signed_by: string;
  signed_at: string;
  notes?: string;
}

export interface LaunchCandidate {
  id: string;
  workspace_id: string;
  change_event_id: string;
  tier: string;
  confirmed_tier: string | null;
  confidence: string;
  score: number;
  reasons: string[];
  is_external_safe: boolean;
  safety_warnings: string[];
  required_approvers: string[];
  domain_signoffs: DomainSignoff[];
  status: string;
  is_processed: boolean;
  created_at: string;
}

export interface DecisionRun {
  id: string;
  launch_candidate_id: string;
  model_name: string;
  k_samples: number;
  evidence_pack_tokens: number;
  evidence_pack_hash: string;
  evidence_pack?: EvidencePack;
  raw_answers: Record<string, unknown>;
  policy_hits: Array<Record<string, unknown>>;
  created_at: string;
}

export interface PreFlightReport {
  secrets: {
    has_leaks: boolean;
    scrubbed_text: string;
    redaction_count: number;
  };
  references: {
    jira_keys: string[];
    pr_numbers: number[];
    commit_shas: string[];
    predicted_link_type: LinkType;
    predicted_anchor_ref: string;
  };
  sensitivity: {
    security_flags: boolean;
    customer_nda_detected: boolean;
    compliance_flag: boolean;
    pricing_impact: boolean;
    is_embargoed: boolean;
    summary_findings: string[];
  };
  lint_findings: LintFinding[];
  ready_for_push: boolean;
}

// ============================================================================
// Wave 4A: Immutable Launch Records, Retractions & Mem0 Long-Term Memory
// ============================================================================

export interface LaunchRecordAssetSnapshot {
  draft_id: string;
  asset_type: AssetType;
  title: string;
  content: string;
  citations: string[];
  is_external_safe: boolean;
}

export interface LaunchRecord {
  id: string;
  workspace_id: string;
  launch_candidate_id: string;
  change_event_id: string;
  anchor_ref: string;
  title: string;
  tier: string;
  status: "FINALIZED" | "RETRACTED";
  is_external_safe: boolean;
  embargo_date: string | null;
  finalized_by: string;
  finalized_at: string;
  approvers: DomainSignoff[];
  evidence_pack_hash: string;
  snapshot_hash: string;
  assets: LaunchRecordAssetSnapshot[];
  retracted_at?: string | null;
  retracted_by?: string | null;
  retraction_reason?: string | null;
}

export interface RetractionEntry {
  id: string;
  workspace_id: string;
  launch_record_id: string;
  anchor_ref: string;
  title: string;
  reason: string;
  retracted_by: string;
  invalidated_memory_ids: string[];
  created_at: string;
}

export type Mem0OpType = "ADD" | "UPDATE" | "DELETE" | "NOOP";

export interface Mem0Node {
  id: string;
  workspace_id: string;
  label: string;
  entity_type: "FEATURE" | "CAPABILITY" | "INTEGRATION" | "COMPLIANCE" | "TICKET";
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Mem0Edge {
  id: string;
  workspace_id: string;
  source_node_id: string;
  source_label: string;
  relation: string;
  target_node_id: string;
  target_label: string;
  launch_record_id: string;
  is_active: boolean;
  created_at: string;
}

export interface Mem0Fact {
  id: string;
  workspace_id: string;
  launch_record_id: string;
  anchor_ref: string;
  title: string;
  tier: string;
  fact_text: string;
  approved_copy_snippet: string;
  entities: string[];
  embedding: number[];
  is_active: boolean;
  superseded_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Mem0Operation {
  id: string;
  workspace_id: string;
  operation: Mem0OpType;
  fact_id: string;
  launch_record_id: string;
  summary: string;
  reason: string;
  created_at: string;
}

export interface BrandEvolutionSuggestion {
  id: string;
  category: "codenames" | "competitors" | "disallowed_claims" | "voice_tone";
  suggested_value: string;
  evidence_count: number;
  rationale: string;
}

// ============================================================================
// Wave 4B: A2A Protocol, Scoped API Keys & 5-Stage Egress Audit Logs
// ============================================================================

export type A2AScope =
  | "brand:read"
  | "launches:read"
  | "packs:read"
  | "check:write";

export interface A2AApiKey {
  id: string;
  workspace_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes: A2AScope[];
  rate_limit_per_min: number;
  is_active: boolean;
  created_by: string;
  created_at: string;
  last_used_at: string | null;
}

export interface A2ARequestLog {
  id: string;
  workspace_id: string;
  api_key_prefix: string;
  endpoint: string;
  method: string;
  status_code: number;
  gate_reached: string;
  blocked_reason: string | null;
  latency_ms: number;
  created_at: string;
}

// ============================================================================
// Wave 5: E1–E6 Evaluation Harness & Auto-Demotion Engine
// ============================================================================

export interface EvalBenchmarkResult {
  suite_id: "E1" | "E2" | "E3" | "E4" | "E5" | "E6";
  name: string;
  target: string;
  score_pct: number;
  passed: boolean;
  cases_passed: number;
  cases_total: number;
  details: string;
}

export interface AutoDemotionStatus {
  baseline_precision_pct: number;
  rolling_precision_pct: number;
  precision_drop_pct: number;
  threshold_drop_pct: number;
  auto_demoted: boolean;
  mode: "AUTONOMOUS_PROPOSAL" | "MANUAL_STRICT_REVIEW";
  total_reviewed_candidates: number;
  overridden_or_rejected_count: number;
  evaluated_at: string;
}

export interface EvalSuiteRun {
  id: string;
  ran_at: string;
  duration_ms: number;
  all_passed: boolean;
  benchmarks: EvalBenchmarkResult[];
  auto_demotion: AutoDemotionStatus;
}
