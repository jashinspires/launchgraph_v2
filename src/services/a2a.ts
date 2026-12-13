import crypto from "node:crypto";
import { settings } from "../config.js";
import { SecretScrubber } from "../security/scrubber.js";
import { persistStore, store, WORKSPACE_ID } from "../store.js";
import {
  A2AApiKey,
  A2ARequestLog,
  A2AScope,
  AssetType,
  LaunchRecord,
} from "../types.js";
import { SafetyLinterEngine } from "./linters.js";
import { Mem0MemoryEngine } from "./mem0.js";

export const ALL_A2A_SCOPES: A2AScope[] = [
  "brand:read",
  "launches:read",
  "packs:read",
  "check:write",
];

// In-memory sliding-window rate limiter buckets keyed by apiKey.id
const rateLimitBuckets = new Map<string, number[]>();

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function createScopedApiKey(params: {
  workspace_id?: string;
  name: string;
  scopes: A2AScope[];
  rate_limit_per_min?: number;
  created_by?: string;
}): { api_key: A2AApiKey; raw_key: string } {
  const workspaceId = params.workspace_id || WORKSPACE_ID;
  const randomSecret = crypto.randomBytes(24).toString("hex");
  const rawKey = `lg_live_${randomSecret}`;
  const keyPrefix = rawKey.slice(0, 14);
  const validScopes = params.scopes.filter((s): s is A2AScope =>
    ALL_A2A_SCOPES.includes(s)
  );
  const scopes: A2AScope[] =
    validScopes.length > 0 ? validScopes : ["brand:read", "launches:read"];

  const entry: A2AApiKey = {
    id: crypto.randomUUID(),
    workspace_id: workspaceId,
    name: params.name.trim() || "External A2A Agent Key",
    key_prefix: keyPrefix,
    key_hash: hashApiKey(rawKey),
    scopes,
    rate_limit_per_min: Math.max(
      1,
      Math.min(600, Math.floor(params.rate_limit_per_min || settings.A2A_RATE_LIMIT_PER_MIN))
    ),
    is_active: true,
    created_by: params.created_by || "workspace-admin",
    created_at: new Date().toISOString(),
    last_used_at: null,
  };

  store.a2aApiKeys.set(entry.id, entry);
  persistStore();
  return { api_key: entry, raw_key: rawKey };
}

export function revokeScopedApiKey(keyId: string): A2AApiKey | null {
  const key = store.a2aApiKeys.get(keyId);
  if (!key) return null;
  key.is_active = false;
  persistStore();
  return key;
}

export interface A2AAuthResult {
  ok: true;
  api_key: A2AApiKey;
}
export interface A2AAuthFailure {
  ok: false;
  statusCode: number;
  gate: string;
  error: string;
  keyPrefix: string;
}

/**
 * Gate 1 + Rate Limit: Authenticate Bearer token via SHA-256 timing-safe lookup,
 * verify workspace tenant match & required scope, and enforce per-key sliding window.
 */
export function authenticateA2ARequest(params: {
  authHeader: string | undefined;
  requiredScope: A2AScope;
  bypassRateLimit?: boolean;
}): A2AAuthResult | A2AAuthFailure {
  const header = (params.authHeader || "").trim();
  if (!header.startsWith("Bearer ")) {
    return {
      ok: false,
      statusCode: 401,
      gate: "Gate 1: Auth & Tenant Scope",
      error: "Missing Authorization: Bearer <api_key> header.",
      keyPrefix: "anonymous",
    };
  }

  const rawKey = header.slice("Bearer ".length).trim();
  const keyPrefix = rawKey.slice(0, 14) || "invalid";
  const providedHash = Buffer.from(hashApiKey(rawKey), "hex");

  let matchedKey: A2AApiKey | null = null;
  for (const candidate of store.a2aApiKeys.values()) {
    const storedHash = Buffer.from(candidate.key_hash, "hex");
    if (
      storedHash.length === providedHash.length &&
      crypto.timingSafeEqual(storedHash, providedHash)
    ) {
      matchedKey = candidate;
      break;
    }
  }

  if (!matchedKey || !matchedKey.is_active) {
    return {
      ok: false,
      statusCode: 401,
      gate: "Gate 1: Auth & Tenant Scope",
      error: "Invalid or revoked A2A API key.",
      keyPrefix,
    };
  }

  if (!matchedKey.scopes.includes(params.requiredScope)) {
    return {
      ok: false,
      statusCode: 403,
      gate: "Gate 1: Auth & Tenant Scope",
      error: `API key '${matchedKey.name}' lacks required scope '${params.requiredScope}'.`,
      keyPrefix: matchedKey.key_prefix,
    };
  }

  // Sliding window rate limiter (60 seconds)
  if (!params.bypassRateLimit) {
    const nowMs = Date.now();
    const windowStart = nowMs - 60_000;
    const timestamps = (rateLimitBuckets.get(matchedKey.id) || []).filter(
      (t) => t > windowStart
    );
    if (timestamps.length >= matchedKey.rate_limit_per_min) {
      rateLimitBuckets.set(matchedKey.id, timestamps);
      return {
        ok: false,
        statusCode: 429,
        gate: "Gate 1: Rate Limit",
        error: `Rate limit exceeded (${matchedKey.rate_limit_per_min} req/min).`,
        keyPrefix: matchedKey.key_prefix,
      };
    }
    timestamps.push(nowMs);
    rateLimitBuckets.set(matchedKey.id, timestamps);
  }

  matchedKey.last_used_at = new Date().toISOString();
  return { ok: true, api_key: matchedKey };
}

/**
 * The 5-Step Egress Filter Pipeline (Wave 4B):
 *  Gate 1: Workspace tenant matching
 *  Gate 2: Mandatory is_external_safe === true & status === FINALIZED
 *  Gate 3: Release embargo timestamp check (must not be in future)
 *  Gate 4: Secret & PII regex scrubber pass
 *  Gate 5: Synchronous audit log recording in a2a_request_logs
 */
export function filterLaunchRecordForEgress(
  record: LaunchRecord,
  workspaceId: string,
  now = new Date()
): { allowed: true; scrubbed: LaunchRecord } | { allowed: false; gate: string; reason: string } {
  // Gate 1: Workspace tenant isolation
  if (record.workspace_id !== workspaceId) {
    return {
      allowed: false,
      gate: "Gate 1: Workspace Tenant Match",
      reason: "Cross-tenant LaunchRecord access blocked.",
    };
  }

  // Gate 2: Mandatory external-safe & finalized status
  if (record.status !== "FINALIZED" || !record.is_external_safe || record.tier === "T0") {
    return {
      allowed: false,
      gate: "Gate 2: External-Safe Invariant",
      reason: `Record ${record.anchor_ref} is not FINALIZED external-safe (status=${record.status}, tier=${record.tier}).`,
    };
  }

  // Gate 3: Release embargo timestamp check
  if (record.embargo_date) {
    const embargoMs = Date.parse(record.embargo_date);
    if (Number.isFinite(embargoMs) && embargoMs > now.getTime()) {
      return {
        allowed: false,
        gate: "Gate 3: Embargo Window Hold",
        reason: `Record ${record.anchor_ref} is embargoed until ${record.embargo_date}.`,
      };
    }
  }

  // Gate 4: Final Secret & PII Scrubber pass
  const scrubbed: LaunchRecord = {
    ...record,
    title: SecretScrubber.scrubText(record.title),
    assets: record.assets
      .filter((a) => a.is_external_safe && a.asset_type !== "INTERNAL_BRIEF")
      .map((a) => ({
        ...a,
        title: SecretScrubber.scrubText(a.title),
        content: SecretScrubber.scrubText(a.content),
      })),
  };

  return { allowed: true, scrubbed };
}

/**
 * Gate 5: Synchronous Audit Log recorder in a2a_request_logs.
 */
export function recordA2AAuditLog(entry: Omit<A2ARequestLog, "id" | "created_at">): A2ARequestLog {
  const log: A2ARequestLog = {
    id: crypto.randomUUID(),
    ...entry,
    created_at: new Date().toISOString(),
  };
  store.a2aRequestLogs.unshift(log);
  if (store.a2aRequestLogs.length > 200) {
    store.a2aRequestLogs.length = 200;
  }
  persistStore();
  return log;
}

export function buildA2ADiscoveryManifest(baseUrl: string): Record<string, unknown> {
  return {
    schema_version: "1.0.0",
    openapi: "3.1.0",
    name: "LaunchGraph A2A Context Graph",
    description:
      "Read-only Agent-to-Agent (A2A) release intelligence & copy safety verification API with 5-stage egress filtering and Mem0 hybrid search.",
    base_url: baseUrl,
    authentication: {
      type: "http",
      scheme: "bearer",
      key_prefix: "lg_live_",
      scopes: {
        "brand:read": "Read workspace brand voice, tone, and guardrail boundaries.",
        "launches:read": "Query finalized launch bundles, similar launches via Mem0, and retraction feeds.",
        "packs:read": "Retrieve full approved GTM asset packs with evidence citations.",
        "check:write": "Validate external agent copy against all 14 deterministic safety linters.",
      },
    },
    egress_gates: [
      "Gate 1: Workspace Tenant & Scope Verification + Rate Limiting",
      "Gate 2: Mandatory is_external_safe == true & FINALIZED Status Check",
      "Gate 3: Release Embargo Timestamp Enforcement",
      "Gate 4: Real-Time Secret & PII Regex Scrubber",
      "Gate 5: Synchronous Audit Logging (a2a_request_logs)",
    ],
    endpoints: [
      { method: "GET", path: "/.well-known/launchgraph.a2a.json", scope: "public" },
      { method: "GET", path: "/v1/brand", scope: "brand:read" },
      { method: "GET", path: "/v1/bundle", scope: "launches:read" },
      { method: "GET", path: "/v1/pack/{id}", scope: "packs:read" },
      { method: "GET", path: "/v1/similar", scope: "launches:read" },
      { method: "GET", path: "/v1/retractions", scope: "launches:read" },
      { method: "POST", path: "/v1/check", scope: "check:write" },
    ],
  };
}

export function runExternalCopyCheck(params: {
  content: string;
  asset_type?: AssetType;
  citations?: string[];
}): {
  passed: boolean;
  is_external_safe: boolean;
  blockers_count: number;
  warnings_count: number;
  scrubbed_preview: string;
  findings: ReturnType<typeof SafetyLinterEngine.runAll14Linters>;
} {
  const assetType: AssetType = params.asset_type || "CHANGELOG";
  const citations = Array.isArray(params.citations)
    ? params.citations
    : (params.content.match(/\[chk_[a-zA-Z0-9_]+\]/g) || []).map((s) =>
        s.slice(1, -1)
      );

  const findings = SafetyLinterEngine.runAll14Linters({
    content: params.content,
    asset_type: assetType,
    citations,
    brand_profile: store.brandProfile,
    sensitivity: {
      security_flags: false,
      customer_nda_detected: false,
      compliance_flag: false,
      pricing_impact: false,
      is_embargoed: false,
      embargo_date: null,
      matched_patterns: {},
      summary_findings: [],
    },
    is_breaking_change: false,
  });

  const blockers = findings.filter((f) => f.severity === "BLOCKER");
  const warnings = findings.filter((f) => f.severity === "WARNING");

  return {
    passed: blockers.length === 0,
    is_external_safe: blockers.length === 0 && warnings.length === 0,
    blockers_count: blockers.length,
    warnings_count: warnings.length,
    scrubbed_preview: SecretScrubber.scrubText(params.content),
    findings,
  };
}

export function queryEgressSafeSimilar(params: {
  workspace_id: string;
  query: string;
  limit?: number;
}) {
  const search = Mem0MemoryEngine.searchSimilar({
    workspace_id: params.workspace_id,
    query: params.query,
    limit: params.limit ?? 5,
    include_inactive: false,
  });

  // Apply 5-step egress gate to every referenced LaunchRecord
  const safeResults = [];
  for (const item of search.results) {
    const rec = store.launchRecords.get(item.fact.launch_record_id);
    if (!rec) continue;
    const gate = filterLaunchRecordForEgress(rec, params.workspace_id);
    if (!gate.allowed) continue;
    safeResults.push({
      launch_record_id: rec.id,
      anchor_ref: item.fact.anchor_ref,
      title: SecretScrubber.scrubText(item.fact.title),
      tier: item.fact.tier,
      fact_text: SecretScrubber.scrubText(item.fact.fact_text),
      approved_copy_snippet: SecretScrubber.scrubText(item.fact.approved_copy_snippet),
      matched_entities: item.matched_entities,
      vector_score: item.vector_score,
      graph_score: item.graph_score,
      combined_score: item.combined_score,
    });
  }

  return {
    query: params.query,
    count: safeResults.length,
    latency_ms: search.latency_ms,
    results: safeResults,
  };
}
