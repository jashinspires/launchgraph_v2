import type {
  A2AApiKey,
  A2ARequestLog,
  A2AScope,
  AssetType,
  BrandEvolutionSuggestion,
  BrandProfile,
  CandidateDetailResponse,
  ClaimVerificationReport,
  EvalSuiteRun,
  ExtensionManifestInfo,
  GtmDraft,
  LaunchCandidateSummary,
  LaunchRecord,
  Mem0Edge,
  Mem0Fact,
  Mem0Node,
  Mem0Operation,
  Mem0SearchHit,
  PreFlightReport,
  RetractionEntry,
  SourceType,
  TriageItem,
} from "./types";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      (data && (data.detail || data.error)) || `Request failed (${res.status})`
    ) as Error & { status?: number; payload?: unknown };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export const api = {
  getInfo: () =>
    requestJson<{
      service: string;
      version: string;
      counts: Record<string, number>;
      ai?: {
        gemini_configured: boolean;
        model_name: string;
        embedding_model: string;
      };
    }>("/api/info"),

  scanPreFlight: (payload: {
    title: string;
    body: string;
    branch_name?: string;
    source_type: SourceType;
    draft_copy?: string;
    asset_type?: AssetType;
  }) =>
    requestJson<PreFlightReport>("/api/preflight/scan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  simulateWebhook: (payload: {
    source: SourceType;
    title: string;
    body: string;
    branch_name?: string;
    labels?: string[];
    merged?: boolean;
    changed_files?: string[];
    jira_key?: string;
    run_pipeline?: boolean;
  }) =>
    requestJson<{
      status: string;
      source: SourceType;
      external_id: string;
      signature_header: string;
      hmac_verified: boolean;
      source_event_id: string;
      normalized_events: number;
      evaluated_changes: number;
    }>("/api/simulator/webhook", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listTriage: () =>
    requestJson<{ count: number; items: TriageItem[] }>("/api/triage/unlinked"),

  acceptTriage: (suggestionId: string) =>
    requestJson<{ status: string }>(`/api/triage/${suggestionId}/accept`, {
      method: "POST",
      body: JSON.stringify({ reviewed_by: "pmm-extension-user" }),
    }),

  rejectTriage: (suggestionId: string) =>
    requestJson<{ status: string }>(`/api/triage/${suggestionId}/reject`, {
      method: "POST",
      body: JSON.stringify({ reviewed_by: "pmm-extension-user" }),
    }),

  softUnlinkMembership: (membershipId: string, reason: string) =>
    requestJson<{ status: string }>(
      `/api/memberships/${membershipId}/unlink`,
      {
        method: "POST",
        body: JSON.stringify({
          unlinked_by: "pmm-extension-user",
          reason,
        }),
      }
    ),

  listCandidates: (tier?: string) => {
    const q = tier && tier !== "ALL" ? `?tier=${encodeURIComponent(tier)}` : "";
    return requestJson<{ count: number; items: LaunchCandidateSummary[] }>(
      `/api/candidates${q}`
    );
  },

  getCandidateDetail: (candidateId: string) =>
    requestJson<CandidateDetailResponse>(`/api/candidates/${candidateId}`),

  evaluateWithGemini: (candidateId: string) =>
    requestJson<{
      status: string;
      model: string;
      candidate: LaunchCandidateSummary;
    }>(`/api/candidates/${candidateId}/evaluate-gemini`, {
      method: "POST",
    }),

  addDomainSignoff: (
    candidateId: string,
    role: string,
    signedBy: string,
    notes?: string
  ) =>
    requestJson<{ status: string; candidate: LaunchCandidateSummary }>(
      `/api/candidates/${candidateId}/signoff`,
      {
        method: "POST",
        body: JSON.stringify({ role, signed_by: signedBy, notes }),
      }
    ),

  confirmCandidate: (
    candidateId: string,
    confirmedTier: string,
    overrideReason?: string
  ) =>
    requestJson<{
      candidate_id: string;
      confirmed_tier: string;
      status: string;
      is_external_safe: boolean;
    }>(`/api/candidates/${candidateId}/confirm`, {
      method: "POST",
      body: JSON.stringify({
        confirmed_tier: confirmedTier,
        override_reason: overrideReason,
      }),
    }),

  rejectCandidate: (candidateId: string, reason: string) =>
    requestJson<{ status: string }>(`/api/candidates/${candidateId}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  generateDrafts: (candidateId: string, assetType?: AssetType) =>
    requestJson<{ candidate_id: string; count: number; drafts: GtmDraft[] }>(
      `/api/candidates/${candidateId}/drafts/generate`,
      {
        method: "POST",
        body: JSON.stringify({ asset_type: assetType }),
      }
    ),

  generateDraftWithAI: (candidateId: string, assetType: AssetType) =>
    requestJson<{ status: string; model: string; draft: GtmDraft }>(
      `/api/candidates/${candidateId}/drafts/generate-ai`,
      {
        method: "POST",
        body: JSON.stringify({ asset_type: assetType }),
      }
    ),

  verifyDraftClaims: (draftId: string, mode: "deterministic" | "gemini") =>
    requestJson<{
      status: string;
      report: ClaimVerificationReport;
      draft: GtmDraft;
    }>(`/api/drafts/${draftId}/verify`, {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),

  updateDraft: (draftId: string, content: string, citations?: string[]) =>
    requestJson<{ status: string; draft: GtmDraft }>(`/api/drafts/${draftId}`, {
      method: "PUT",
      body: JSON.stringify({ content, citations }),
    }),

  overrideLint: (draftId: string, ruleCode: string, reason: string) =>
    requestJson<{ status: string; draft: GtmDraft }>(
      `/api/drafts/${draftId}/override`,
      {
        method: "POST",
        body: JSON.stringify({ rule_code: ruleCode, reason }),
      }
    ),

  finalizeCandidate: (
    candidateId: string,
    finalizedBy: string,
    embargoDate?: string | null
  ) =>
    requestJson<{
      status: string;
      record: LaunchRecord;
      mem0_operation: string;
      mem0_fact_id: string;
      edges_created: number;
    }>(`/api/candidates/${candidateId}/finalize`, {
      method: "POST",
      body: JSON.stringify({
        finalized_by: finalizedBy,
        embargo_date: embargoDate || null,
      }),
    }),

  listLaunches: () =>
    requestJson<{ records: LaunchRecord[]; retractions: RetractionEntry[] }>(
      "/api/launches"
    ),

  retractLaunch: (recordId: string, reason: string, retractedBy = "pmm-lead") =>
    requestJson<{
      status: string;
      record: LaunchRecord;
      retraction: RetractionEntry;
    }>(`/api/launches/${recordId}/retract`, {
      method: "POST",
      body: JSON.stringify({ reason, retracted_by: retractedBy }),
    }),

  getMem0Graph: () =>
    requestJson<{
      nodes: Mem0Node[];
      edges: Mem0Edge[];
      facts: Mem0Fact[];
      operations: Mem0Operation[];
      brand_suggestions: BrandEvolutionSuggestion[];
    }>("/api/mem0/graph"),

  searchMem0: (q: string, limit = 5) =>
    requestJson<{
      query: string;
      latency_ms: number;
      count: number;
      results: Mem0SearchHit[];
    }>(`/api/mem0/search?q=${encodeURIComponent(q)}&limit=${limit}`),

  listA2AKeys: () =>
    requestJson<{ keys: A2AApiKey[]; available_scopes: A2AScope[] }>(
      "/api/a2a/keys"
    ),

  createA2AKey: (name: string, scopes: A2AScope[], rateLimitPerMin = 60) =>
    requestJson<{ api_key: A2AApiKey; raw_key: string }>("/api/a2a/keys", {
      method: "POST",
      body: JSON.stringify({
        name,
        scopes,
        rate_limit_per_min: rateLimitPerMin,
      }),
    }),

  revokeA2AKey: (keyId: string) =>
    requestJson<{ status: string; id: string }>(`/api/a2a/keys/${keyId}`, {
      method: "DELETE",
    }),

  listA2ALogs: () =>
    requestJson<{ logs: A2ARequestLog[] }>("/api/a2a/logs"),

  testA2AEndpoint: async (params: {
    path: string;
    method: "GET" | "POST";
    bearerKey?: string;
    body?: Record<string, unknown>;
  }): Promise<{ status: number; latency_ms: number; data: unknown }> => {
    const started = performance.now();
    const headers: Record<string, string> = {};
    if (params.bearerKey && params.bearerKey.trim()) {
      headers["Authorization"] = `Bearer ${params.bearerKey.trim()}`;
    }
    if (params.method === "POST") {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(params.path, {
      method: params.method,
      headers,
      body: params.method === "POST" ? JSON.stringify(params.body || {}) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return {
      status: res.status,
      latency_ms: Number((performance.now() - started).toFixed(1)),
      data,
    };
  },

  getLatestEval: () =>
    requestJson<{ eval_run: EvalSuiteRun }>("/api/evals/latest"),

  runEvalSuite: () =>
    requestJson<{ eval_run: EvalSuiteRun }>("/api/evals/run", {
      method: "POST",
    }),

  getBrandProfile: () => requestJson<BrandProfile>("/api/brand"),

  updateBrandProfile: (profile: Partial<BrandProfile>) =>
    requestJson<BrandProfile>("/api/brand", {
      method: "PUT",
      body: JSON.stringify(profile),
    }),

  getExtensionManifest: () =>
    requestJson<ExtensionManifestInfo>("/api/extension/manifest"),

  resetDemo: () =>
    requestJson<{ status: string }>("/api/demo/reset", { method: "POST" }),
};
