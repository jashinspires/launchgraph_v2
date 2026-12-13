import React, { useState } from "react";
import {
  Activity,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Network,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import type {
  A2AApiKey,
  A2ARequestLog,
  A2AScope,
  BrandEvolutionSuggestion,
  EvalSuiteRun,
  LaunchRecord,
  Mem0Edge,
  Mem0Fact,
  Mem0Node,
  Mem0Operation,
  Mem0SearchHit,
  RetractionEntry,
} from "../types";

interface MemoryA2AWorkspaceProps {
  records: LaunchRecord[];
  retractions: RetractionEntry[];
  mem0Nodes: Mem0Node[];
  mem0Edges: Mem0Edge[];
  mem0Facts: Mem0Fact[];
  mem0Operations: Mem0Operation[];
  brandSuggestions: BrandEvolutionSuggestion[];
  a2aKeys: A2AApiKey[];
  a2aLogs: A2ARequestLog[];
  evalRun: EvalSuiteRun | null;
  busy: boolean;
  error: string | null;
  onRetractLaunch: (recordId: string, reason: string) => Promise<void>;
  onApplyBrandSuggestion: (suggestion: BrandEvolutionSuggestion) => Promise<void>;
  onCreateA2AKey: (
    name: string,
    scopes: A2AScope[],
    rateLimit: number
  ) => Promise<string | null>;
  onRevokeA2AKey: (keyId: string) => Promise<void>;
  onRefreshA2ALogs: () => Promise<void>;
  onRunEvalSuite: () => Promise<void>;
}

const ALL_SCOPES: A2AScope[] = [
  "brand:read",
  "launches:read",
  "packs:read",
  "check:write",
];

type SubTab = "records" | "mem0" | "a2a" | "evals";

export const MemoryA2AWorkspace: React.FC<MemoryA2AWorkspaceProps> = ({
  records,
  retractions,
  mem0Nodes,
  mem0Edges,
  mem0Facts,
  mem0Operations,
  brandSuggestions,
  a2aKeys,
  a2aLogs,
  evalRun,
  busy,
  error,
  onRetractLaunch,
  onApplyBrandSuggestion,
  onCreateA2AKey,
  onRevokeA2AKey,
  onRefreshA2ALogs,
  onRunEvalSuite,
}) => {
  const [subTab, setSubTab] = useState<SubTab>("records");

  // Retraction state
  const [retractTargetId, setRetractTargetId] = useState<string | null>(null);
  const [retractReason, setRetractReason] = useState("");

  // Mem0 Search state
  const [memQuery, setMemQuery] = useState("webhook HMAC audit export");
  const [memSearching, setMemSearching] = useState(false);
  const [memSearchResult, setMemSearchResult] = useState<{
    latency_ms: number;
    results: Mem0SearchHit[];
  } | null>(null);

  // A2A Key Creation & Endpoint Tester state
  const [newKeyName, setNewKeyName] = useState("Docs Sync Agent");
  const [newKeyScopes, setNewKeyScopes] = useState<A2AScope[]>([...ALL_SCOPES]);
  const [newKeyRateLimit, setNewKeyRateLimit] = useState(60);
  const [lastRawKey, setLastRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const [testerEndpoint, setTesterEndpoint] = useState<string>("/v1/bundle");
  const [testerBearer, setTesterBearer] = useState<string>("");
  const [testerQuery, setTesterQuery] = useState<string>("webhook audit");
  const [testerCheckCopy, setTesterCheckCopy] = useState<string>(
    "LaunchGraph Webhook Replay is now GA for workspace admins [chk_facts_001]."
  );
  const [testerBusy, setTesterBusy] = useState(false);
  const [testerOutput, setTesterOutput] = useState<{
    status: number;
    latency_ms: number;
    data: unknown;
  } | null>(null);

  const activeFacts = mem0Facts.filter((f) => f.is_active);
  const activeEdges = mem0Edges.filter((e) => e.is_active);
  const firstFinalizedRecordId =
    records.find((r) => r.status === "FINALIZED")?.id || records[0]?.id || "";

  const handleMem0Search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memQuery.trim()) return;
    setMemSearching(true);
    try {
      const res = await api.searchMem0(memQuery.trim(), 5);
      setMemSearchResult({ latency_ms: res.latency_ms, results: res.results });
    } finally {
      setMemSearching(false);
    }
  };

  const toggleScope = (scope: A2AScope) => {
    setNewKeyScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleGenerateKey = async () => {
    const raw = await onCreateA2AKey(
      newKeyName.trim() || "External Agent Key",
      newKeyScopes.length > 0 ? newKeyScopes : ["brand:read", "launches:read"],
      newKeyRateLimit
    );
    if (raw) {
      setLastRawKey(raw);
      setTesterBearer(raw);
      setCopiedKey(false);
    }
  };

  const handleRunA2ATest = async () => {
    setTesterBusy(true);
    try {
      let path = testerEndpoint;
      let method: "GET" | "POST" = "GET";
      let body: Record<string, unknown> | undefined;

      if (testerEndpoint === "/v1/pack/:id") {
        path = `/v1/pack/${firstFinalizedRecordId || "00000000-0000-0000-0000-000000000000"}`;
      } else if (testerEndpoint === "/v1/similar") {
        path = `/v1/similar?q=${encodeURIComponent(testerQuery.trim() || "webhook")}`;
      } else if (testerEndpoint === "/v1/check") {
        method = "POST";
        body = { content: testerCheckCopy, asset_type: "CHANGELOG" };
      }

      const res = await api.testA2AEndpoint({
        path,
        method,
        bearerKey:
          testerEndpoint === "/.well-known/launchgraph.a2a.json"
            ? undefined
            : testerBearer,
        body,
      });
      setTesterOutput(res);
      await onRefreshA2ALogs();
    } finally {
      setTesterBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Step 4: Long-Term Memory, A2A Egress &amp; Benchmarks
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Inspect immutable finalized launches, search the Mem0 knowledge graph, test the 5-stage A2A API, and verify E1–E6 quality benchmarks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span>
            Finalized:{" "}
            <strong className="text-slate-900 dark:text-white">
              {records.filter((r) => r.status === "FINALIZED").length}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Mem0 Facts:{" "}
            <strong className="text-slate-900 dark:text-white">
              {activeFacts.length}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            A2A Keys:{" "}
            <strong className="text-slate-900 dark:text-white">
              {a2aKeys.filter((k) => k.is_active).length}
            </strong>
          </span>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* 4 Clean Subtabs */}
      <div
        role="tablist"
        aria-label="Step 4 Sections"
        className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800"
      >
        {(
          [
            ["records", `Launch Records (${records.length})`, Database],
            ["mem0", `Mem0 Memory (${activeFacts.length})`, Network],
            ["a2a", `A2A Protocol (${a2aLogs.length} logs)`, KeyRound],
            ["evals", "E1–E6 Evals", Activity],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === id
                ? "border-blue-600 text-blue-600 dark:text-blue-400 font-semibold"
                : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* SUBTAB 1: LAUNCH RECORDS & RETRACTIONS                            */}
      {/* ================================================================= */}
      {subTab === "records" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <section className="space-y-4 lg:col-span-8">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Immutable LaunchRecord Snapshots
            </h2>

            {records.length === 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-6 text-xs text-slate-500 dark:text-slate-400">
                No finalized launches yet. Confirm a feature in Step 2 and finalize its pack in Step 3.
              </div>
            ) : (
              <div className="space-y-3">
                {records.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {rec.anchor_ref}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-600 dark:text-blue-400 font-semibold">
                            {rec.tier}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              rec.status === "FINALIZED"
                                ? "font-semibold text-emerald-600 dark:text-emerald-400"
                                : "font-semibold text-red-600 dark:text-red-400"
                            }
                          >
                            {rec.status}
                          </span>
                          {rec.embargo_date && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-600 dark:text-amber-400">
                                Embargo: {rec.embargo_date.slice(0, 10)}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {rec.title}
                        </h3>
                      </div>

                      {rec.status === "FINALIZED" && (
                        <button
                          type="button"
                          onClick={() => {
                            setRetractTargetId(
                              retractTargetId === rec.id ? null : rec.id
                            );
                            setRetractReason("");
                          }}
                          className="inline-flex items-center gap-1 rounded border border-red-300 dark:border-red-900 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Retract Launch
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span>SHA-256: {rec.snapshot_hash.slice(0, 16)}...</span>
                      <span>Assets: {rec.assets.map((a) => a.asset_type).join(", ")}</span>
                      <span>Finalized by: {rec.finalized_by}</span>
                    </div>

                    {rec.status === "RETRACTED" && rec.retraction_reason && (
                      <div className="rounded border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/20 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                        Retracted by {rec.retracted_by}: {rec.retraction_reason}
                      </div>
                    )}

                    {retractTargetId === rec.id && rec.status === "FINALIZED" && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                        <input
                          type="text"
                          aria-label={`Retraction reason for ${rec.anchor_ref}`}
                          value={retractReason}
                          onChange={(e) => setRetractReason(e.target.value)}
                          placeholder="Why is this launch being retracted? (min 5 chars)"
                          className="flex-1 min-w-[220px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={busy || retractReason.trim().length < 5}
                          onClick={async () => {
                            await onRetractLaunch(rec.id, retractReason.trim());
                            setRetractTargetId(null);
                            setRetractReason("");
                          }}
                          className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Confirm Retraction
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-3 lg:col-span-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              A2A Retraction Feed (/v1/retractions)
            </h2>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] divide-y divide-slate-200 dark:divide-slate-800">
              {retractions.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
                  No active retractions. Retracting a launch soft-invalidates its Mem0 memory and publishes a notice here for downstream agents.
                </p>
              ) : (
                retractions.map((ret) => (
                  <div key={ret.id} className="p-4 space-y-1 text-xs">
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold text-red-600 dark:text-red-400">
                        {ret.anchor_ref}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {ret.invalidated_memory_ids.length} mem invalidated
                      </span>
                    </div>
                    <p className="font-medium text-slate-900 dark:text-white">
                      {ret.title}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">{ret.reason}</p>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUBTAB 2: MEM0 LONG-TERM MEMORY & KNOWLEDGE GRAPH                 */}
      {/* ================================================================= */}
      {subTab === "mem0" && (
        <div className="space-y-6">
          {/* Hybrid Vector + Graph Search */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Hybrid Vector + Entity-Graph Search (Mem0)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Retrieves similar past launches by combining cosine embedding similarity with entity-relation graph overlap (&lt; 200ms).
                </p>
              </div>
              {memSearchResult && (
                <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {memSearchResult.results.length} hits · {memSearchResult.latency_ms} ms
                </span>
              )}
            </div>

            <form onSubmit={handleMem0Search} className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Search Mem0 memory graph"
                value={memQuery}
                onChange={(e) => setMemQuery(e.target.value)}
                placeholder="Search past launches (e.g. Okta SAML2 SSO, webhook HMAC audit)..."
                className="flex-1 min-w-[240px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={memSearching}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                {memSearching ? "Searching..." : "Hybrid Search"}
              </button>
            </form>

            {memSearchResult && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                {memSearchResult.results.length === 0 ? (
                  <p className="pt-3 text-xs text-slate-500 dark:text-slate-400">
                    No active Mem0 facts matched that query.
                  </p>
                ) : (
                  memSearchResult.results.map((hit) => (
                    <div key={hit.fact_id} className="py-3 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          <span className="font-mono text-blue-600 dark:text-blue-400">
                            {hit.anchor_ref}
                          </span>{" "}
                          · {hit.title} ({hit.tier})
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Combined: {hit.combined_score.toFixed(2)} (Vec{" "}
                          {hit.vector_score.toFixed(2)} · Graph {hit.graph_score.toFixed(2)})
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        {hit.approved_copy_snippet}
                      </p>
                      {hit.matched_entities.length > 0 && (
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          Matched entities: {hit.matched_entities.join(", ")}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Entity-Relation Graph Triplets */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-3 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Entity-Relation Triplets ({activeEdges.length} active · {mem0Nodes.length} nodes)
                </h3>
              </div>
              {activeEdges.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No active entity triplets yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Source Entity</th>
                        <th className="py-2 px-3 font-medium">Relation</th>
                        <th className="py-2 pl-3 font-medium">Target Entity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                      {activeEdges.slice(0, 20).map((edge) => (
                        <tr key={edge.id}>
                          <td className="py-2 pr-3 text-slate-900 dark:text-slate-100">
                            {edge.source_label}
                          </td>
                          <td className="py-2 px-3 text-blue-600 dark:text-blue-400">
                            —[{edge.relation}]→
                          </td>
                          <td className="py-2 pl-3 text-slate-700 dark:text-slate-300">
                            {edge.target_label}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Right: Algorithm 1 Operations & Brand Sheet Evolution */}
            <div className="space-y-4 lg:col-span-5">
              <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Mem0 Algorithm 1 Log (ADD / UPDATE / DELETE / NOOP)
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-52 overflow-y-auto text-xs">
                  {mem0Operations.length === 0 ? (
                    <p className="text-slate-500 dark:text-slate-400">
                      No memory operations logged yet.
                    </p>
                  ) : (
                    mem0Operations.slice(0, 12).map((op) => (
                      <div key={op.id} className="py-2 space-y-0.5">
                        <div className="flex items-center justify-between font-mono">
                          <span
                            className={
                              op.operation === "ADD"
                                ? "font-semibold text-emerald-600 dark:text-emerald-400"
                                : op.operation === "DELETE"
                                  ? "font-semibold text-red-600 dark:text-red-400"
                                  : "font-semibold text-blue-600 dark:text-blue-400"
                            }
                          >
                            {op.operation}
                          </span>
                          <span className="text-[11px] text-slate-500 truncate max-w-[200px]">
                            {op.summary}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          {op.reason}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Brand Sheet Evolution Suggestions
                </h3>
                {brandSuggestions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Finalize more launches or approve warning exceptions to generate Brand Sheet evolution proposals.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {brandSuggestions.map((s) => (
                      <div
                        key={s.id}
                        className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-semibold text-blue-600 dark:text-blue-400">
                            {s.category}
                          </span>
                          <span className="text-slate-500">
                            {s.evidence_count} signals
                          </span>
                        </div>
                        <p className="text-slate-800 dark:text-slate-200">
                          {s.suggested_value}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {s.rationale}
                        </p>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onApplyBrandSuggestion(s)}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#161B22] px-2.5 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Apply to Brand Profile
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUBTAB 3: A2A PROTOCOL, SCOPED API KEYS & 5-STAGE EGRESS LOGS     */}
      {/* ================================================================= */}
      {subTab === "a2a" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Scoped API Key Generator & Active Keys */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-4 lg:col-span-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Scoped A2A API Keys (SHA-256)
              </h2>

              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1">
                    <label
                      htmlFor="a2a-key-name"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Agent Key Name
                    </label>
                    <input
                      id="a2a-key-name"
                      type="text"
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="a2a-rate-limit"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Req / Min
                    </label>
                    <input
                      id="a2a-rate-limit"
                      type="number"
                      min={1}
                      max={600}
                      value={newKeyRateLimit}
                      onChange={(e) =>
                        setNewKeyRateLimit(Number(e.target.value) || 60)
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Scopes
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 text-xs font-mono">
                    {ALL_SCOPES.map((sc) => (
                      <label
                        key={sc}
                        className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={newKeyScopes.includes(sc)}
                          onChange={() => toggleScope(sc)}
                          className="rounded border-slate-300 dark:border-slate-700"
                        />
                        {sc}
                      </label>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGenerateKey}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Scoped API Key
                </button>
              </div>

              {lastRawKey && (
                <div className="rounded-md border border-emerald-300 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-semibold text-emerald-800 dark:text-emerald-300">
                    <span>Key Created (copied to tester below)</span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(lastRawKey);
                        setCopiedKey(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] underline cursor-pointer"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      {copiedKey ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <code className="block break-all font-mono text-[11px] text-slate-900 dark:text-slate-100">
                    {lastRawKey}
                  </code>
                </div>
              )}

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                {a2aKeys.length === 0 ? (
                  <p className="pt-3 text-xs text-slate-500 dark:text-slate-400">
                    No API keys generated yet. Generate one above to test authenticated /v1/* endpoints.
                  </p>
                ) : (
                  a2aKeys.map((k) => (
                    <div
                      key={k.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-white truncate">
                          {k.name}{" "}
                          <span
                            className={`font-mono text-[11px] ${
                              k.is_active
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-red-600 dark:text-red-400"
                            }`}
                          >
                            ({k.is_active ? "Active" : "Revoked"})
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {k.key_prefix}... · {k.scopes.join(", ")}
                        </div>
                      </div>
                      {k.is_active && (
                        <button
                          type="button"
                          onClick={() => onRevokeA2AKey(k.id)}
                          aria-label={`Revoke ${k.name}`}
                          className="rounded border border-slate-300 dark:border-slate-700 p-1.5 text-slate-500 hover:text-red-600 hover:border-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Interactive A2A Endpoint Tester */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Interactive A2A Endpoint Tester (All 7 Endpoints)
                </h2>
                {testerOutput && (
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      testerOutput.status >= 200 && testerOutput.status < 300
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    HTTP {testerOutput.status} · {testerOutput.latency_ms} ms
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="space-y-1 sm:col-span-5">
                  <label
                    htmlFor="a2a-endpoint-select"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Endpoint
                  </label>
                  <select
                    id="a2a-endpoint-select"
                    value={testerEndpoint}
                    onChange={(e) => setTesterEndpoint(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="/.well-known/launchgraph.a2a.json">
                      GET /.well-known/launchgraph.a2a.json (Public)
                    </option>
                    <option value="/v1/brand">GET /v1/brand (brand:read)</option>
                    <option value="/v1/bundle">GET /v1/bundle (launches:read)</option>
                    <option value="/v1/pack/:id">GET /v1/pack/:id (packs:read)</option>
                    <option value="/v1/similar">GET /v1/similar (launches:read)</option>
                    <option value="/v1/retractions">
                      GET /v1/retractions (launches:read)
                    </option>
                    <option value="/v1/check">POST /v1/check (check:write)</option>
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-5">
                  <label
                    htmlFor="a2a-bearer-input"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Bearer API Key (leave empty to test 401 gate)
                  </label>
                  <input
                    id="a2a-bearer-input"
                    type="text"
                    value={testerBearer}
                    onChange={(e) => setTesterBearer(e.target.value)}
                    placeholder="lg_live_..."
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex items-end sm:col-span-2">
                  <button
                    type="button"
                    disabled={testerBusy}
                    onClick={handleRunA2ATest}
                    className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Send
                  </button>
                </div>
              </div>

              {testerEndpoint === "/v1/similar" && (
                <div className="space-y-1">
                  <label
                    htmlFor="a2a-similar-q"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Similarity Query (?q=)
                  </label>
                  <input
                    id="a2a-similar-q"
                    type="text"
                    value={testerQuery}
                    onChange={(e) => setTesterQuery(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              {testerEndpoint === "/v1/check" && (
                <div className="space-y-1">
                  <label
                    htmlFor="a2a-check-content"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    External Agent Copy to Validate (POST /v1/check)
                  </label>
                  <textarea
                    id="a2a-check-content"
                    rows={3}
                    value={testerCheckCopy}
                    onChange={(e) => setTesterCheckCopy(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] p-2.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <pre className="max-h-64 overflow-auto rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
                {testerOutput
                  ? JSON.stringify(testerOutput.data, null, 2)
                  : "Click Send to execute a live request through the 5-stage A2A egress pipeline."}
              </pre>
            </section>
          </div>

          {/* Synchronous Gate 5 Audit Log */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Gate 5 Synchronous Egress Audit Log (a2a_request_logs)
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {a2aLogs.length} recorded requests
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-medium">Method &amp; Endpoint</th>
                    <th className="px-4 py-2 font-medium">Key Prefix</th>
                    <th className="px-4 py-2 font-medium">HTTP</th>
                    <th className="px-4 py-2 font-medium">Gate Reached</th>
                    <th className="px-4 py-2 font-medium">Details</th>
                    <th className="px-4 py-2 font-medium">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {a2aLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-4 text-center font-sans text-slate-500 dark:text-slate-400"
                      >
                        No A2A requests logged yet. Send a test request above to see Gate 5 audit logging in action.
                      </td>
                    </tr>
                  ) : (
                    a2aLogs.slice(0, 20).map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2 text-slate-900 dark:text-slate-100">
                          {log.method} {log.endpoint}
                        </td>
                        <td className="px-4 py-2 text-slate-500">{log.api_key_prefix}</td>
                        <td className="px-4 py-2">{log.status_code}</td>
                        <td className="px-4 py-2">
                          {!log.blocked_reason ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              {log.gate_reached}
                            </span>
                          ) : (
                            <span className="text-red-600 dark:text-red-400 font-semibold">
                              {log.gate_reached}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 font-sans text-slate-600 dark:text-slate-400 max-w-xs truncate">
                          {log.blocked_reason || "Passed all 5 egress gates"}
                        </td>
                        <td className="px-4 py-2 text-slate-500">{log.latency_ms} ms</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUBTAB 4: E1-E6 EVALUATION HARNESS & AUTO-DEMOTION ENGINE         */}
      {/* ================================================================= */}
      {subTab === "evals" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Auto-Demotion Precision Monitor */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 space-y-3 md:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Auto-Demotion Precision Monitor
                </h2>
                {evalRun?.auto_demotion && (
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold ${
                      evalRun.auto_demotion.auto_demoted
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {evalRun.auto_demotion.auto_demoted ? (
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    )}
                    {evalRun.auto_demotion.mode}
                  </span>
                )}
              </div>

              {evalRun?.auto_demotion && (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 border-t border-slate-200 dark:border-slate-800 pt-3 font-mono tabular-nums">
                  <div>
                    <div className="text-[11px] font-sans text-slate-500">
                      Rolling Precision
                    </div>
                    <div className="text-lg font-semibold text-slate-900 dark:text-white">
                      {evalRun.auto_demotion.rolling_precision_pct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-slate-500">
                      Baseline Target
                    </div>
                    <div className="text-lg font-semibold text-slate-700 dark:text-slate-300">
                      {evalRun.auto_demotion.baseline_precision_pct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-slate-500">
                      Drop vs Baseline
                    </div>
                    <div className="text-lg font-semibold text-slate-900 dark:text-white">
                      {evalRun.auto_demotion.precision_drop_pct}% (max{" "}
                      {evalRun.auto_demotion.threshold_drop_pct}%)
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-slate-500">
                      Reviewed / Overridden
                    </div>
                    <div className="text-lg font-semibold text-slate-900 dark:text-white">
                      {evalRun.auto_demotion.total_reviewed_candidates} /{" "}
                      {evalRun.auto_demotion.overridden_or_rejected_count}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Run Suite Action Card */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] p-5 flex flex-col justify-between gap-3 md:col-span-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  E1–E6 Verification Suite
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {evalRun
                    ? `Last run: ${evalRun.duration_ms} ms · ${
                        evalRun.all_passed ? "All 6 Passed" : "Attention Needed"
                      }`
                    : "Run all 6 release safety and accuracy benchmarks."}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onRunEvalSuite}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {busy ? "Running Suite..." : "Run Full E1–E6 Suite"}
              </button>
            </section>
          </div>

          {/* 6-Row Benchmark Table */}
          {evalRun && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Suite</th>
                    <th className="px-4 py-2.5 font-medium">Benchmark</th>
                    <th className="px-4 py-2.5 font-medium">Target</th>
                    <th className="px-4 py-2.5 font-medium">Score</th>
                    <th className="px-4 py-2.5 font-medium">Cases</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {evalRun.benchmarks.map((b) => (
                    <tr key={b.suite_id}>
                      <td className="px-4 py-3 font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {b.suite_id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {b.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {b.details}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {b.target}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {b.score_pct}%
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {b.cases_passed} / {b.cases_total}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {b.passed ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            PASS
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            FAIL
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
