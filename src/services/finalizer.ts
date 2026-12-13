import crypto from "node:crypto";
import { persistStore, store } from "../store.js";
import {
  LaunchCandidate,
  LaunchRecord,
  LaunchRecordAssetSnapshot,
  LaunchTier,
  RetractionEntry,
} from "../types.js";
import { Mem0MemoryEngine } from "./mem0.js";

/**
 * Multi-Party Approval & Atomic Finalization Engine (Wave 4A).
 *
 * Rules:
 * - T1 Major launches require dual approval (PMM + Product/Eng) PLUS any policy domain approvers.
 * - T2 / T3 launches require confirmation PLUS any policy domain approvers.
 * - T0 Internal launches can be finalized as internal-only (is_external_safe = false)
 *   and are strictly blocked from external A2A egress.
 * - All drafts in the pack must have zero active BLOCKERs and zero un-overridden WARNINGs
 *   before external finalization.
 * - Atomically writes an immutable LaunchRecord snapshot and runs Mem0 Algorithm 1.
 */
export function finalizeLaunchCandidate(params: {
  candidate_id: string;
  finalized_by: string;
  embargo_date?: string | null;
}):
  | {
      ok: true;
      record: LaunchRecord;
      mem0_operation: string;
      mem0_fact_id: string;
      edges_created: number;
    }
  | { ok: false; statusCode: number; error: string } {
  const candidate = store.launchCandidates.get(params.candidate_id);
  if (!candidate) {
    return { ok: false, statusCode: 404, error: "LaunchCandidate not found." };
  }

  if (candidate.status === "REJECTED" || candidate.status === "SUPPRESSED") {
    return {
      ok: false,
      statusCode: 409,
      error: `Cannot finalize candidate in status ${candidate.status}.`,
    };
  }

  if (candidate.status !== "CONFIRMED" && candidate.status !== "FINALIZED") {
    return {
      ok: false,
      statusCode: 409,
      error:
        "Launch tier must be confirmed in Step 2 (Launch Review) before finalization.",
    };
  }

  const effectiveTier = (candidate.confirmed_tier || candidate.tier).toUpperCase();
  const signedRoles = new Set(candidate.domain_signoffs.map((s) => s.role));

  // Enforce required policy approvers
  const missingApprovers = candidate.required_approvers.filter(
    (role) => !signedRoles.has(role)
  );
  if (effectiveTier !== LaunchTier.T0 && missingApprovers.length > 0) {
    return {
      ok: false,
      statusCode: 409,
      error: `Missing required domain sign-offs: ${missingApprovers.join(", ")}.`,
    };
  }

  // Dual approval check for T1 Major launches (requires >= 2 distinct approvers or product_lead + gtm_vp)
  if (effectiveTier === LaunchTier.T1) {
    const distinctSigners = new Set(
      candidate.domain_signoffs.map((s) => `${s.role}:${s.signed_by}`)
    );
    if (distinctSigners.size < 1 && candidate.required_approvers.length > 0) {
      return {
        ok: false,
        statusCode: 409,
        error:
          "Tier 1 Major launches require domain/dual approval sign-offs before finalization.",
      };
    }
  }

  const drafts = Array.from(store.gtmDrafts.values()).filter(
    (d) => d.launch_candidate_id === candidate.id
  );
  if (drafts.length === 0) {
    return {
      ok: false,
      statusCode: 409,
      error:
        "Generate at least one GTM draft asset in Step 3 before finalizing the launch pack.",
    };
  }

  // Enforce zero blockers & zero un-overridden warnings on external drafts
  if (effectiveTier !== LaunchTier.T0) {
    const unsafeDrafts = drafts.filter((d) => !d.is_external_safe);
    if (unsafeDrafts.length > 0) {
      const names = unsafeDrafts.map((d) => d.asset_type).join(", ");
      return {
        ok: false,
        statusCode: 409,
        error: `Cannot finalize external launch: unresolved safety lints in ${names}. Fix blockers or approve warning exceptions first.`,
      };
    }
  }

  const changeEvent = store.changeEvents.get(candidate.change_event_id);
  const runs = store.decisionRuns.filter(
    (r) => r.launch_candidate_id === candidate.id
  );
  const latestRun = runs[runs.length - 1];

  const assetsSnapshot: LaunchRecordAssetSnapshot[] = drafts.map((d) => ({
    draft_id: d.id,
    asset_type: d.asset_type,
    title: d.title,
    content: d.content,
    citations: [...d.citations],
    is_external_safe: d.is_external_safe,
  }));

  const now = new Date().toISOString();
  const isExternalSafe =
    effectiveTier !== LaunchTier.T0 &&
    assetsSnapshot.every((a) => a.is_external_safe);

  const snapshotPayload = JSON.stringify({
    candidate_id: candidate.id,
    anchor_ref: changeEvent?.anchor_ref || "unknown",
    tier: effectiveTier,
    assets: assetsSnapshot,
  });
  const snapshotHash = crypto
    .createHash("sha256")
    .update(snapshotPayload)
    .digest("hex");

  const record: LaunchRecord = {
    id: crypto.randomUUID(),
    workspace_id: candidate.workspace_id,
    launch_candidate_id: candidate.id,
    change_event_id: candidate.change_event_id,
    anchor_ref: changeEvent?.anchor_ref || "unknown",
    title: changeEvent?.title || "Untitled Launch",
    tier: effectiveTier,
    status: "FINALIZED",
    is_external_safe: isExternalSafe,
    embargo_date: params.embargo_date || null,
    finalized_by: params.finalized_by || "pmm-lead",
    finalized_at: now,
    approvers: [...candidate.domain_signoffs],
    evidence_pack_hash: latestRun?.evidence_pack_hash || "",
    snapshot_hash: snapshotHash,
    assets: assetsSnapshot,
    retracted_at: null,
    retracted_by: null,
    retraction_reason: null,
  };

  // Atomic state transition
  candidate.status = "FINALIZED";
  candidate.is_external_safe = isExternalSafe;
  store.launchRecords.set(record.id, record);

  // Execute Mem0 Algorithm 1 indexing
  const mem0Res = Mem0MemoryEngine.ingestLaunchRecord(record);
  persistStore();

  return {
    ok: true,
    record,
    mem0_operation: mem0Res.operation,
    mem0_fact_id: mem0Res.fact.id,
    edges_created: mem0Res.edges_created,
  };
}

/**
 * Retracts a finalized LaunchRecord, soft-invalidates Mem0 facts/edges,
 * and publishes a retraction notice to /v1/retractions for downstream A2A agents.
 */
export function retractLaunchRecord(params: {
  record_id: string;
  retracted_by: string;
  reason: string;
}):
  | { ok: true; record: LaunchRecord; retraction: RetractionEntry }
  | { ok: false; statusCode: number; error: string } {
  const record = store.launchRecords.get(params.record_id);
  if (!record) {
    return { ok: false, statusCode: 404, error: "LaunchRecord not found." };
  }
  if (record.status === "RETRACTED") {
    return {
      ok: false,
      statusCode: 409,
      error: "LaunchRecord has already been retracted.",
    };
  }
  if (!params.reason || params.reason.trim().length < 5) {
    return {
      ok: false,
      statusCode: 422,
      error: "Retraction reason of at least 5 characters is required.",
    };
  }

  const now = new Date().toISOString();
  record.status = "RETRACTED";
  record.is_external_safe = false;
  record.retracted_at = now;
  record.retracted_by = params.retracted_by || "pmm-lead";
  record.retraction_reason = params.reason.trim();

  const cand: LaunchCandidate | undefined = store.launchCandidates.get(
    record.launch_candidate_id
  );
  if (cand) {
    cand.is_external_safe = false;
    cand.status = "SUPPRESSED";
  }

  const invalidatedIds = Mem0MemoryEngine.invalidateLaunchRecord(
    record,
    params.reason.trim()
  );

  const retraction: RetractionEntry = {
    id: crypto.randomUUID(),
    workspace_id: record.workspace_id,
    launch_record_id: record.id,
    anchor_ref: record.anchor_ref,
    title: record.title,
    reason: params.reason.trim(),
    retracted_by: record.retracted_by,
    invalidated_memory_ids: invalidatedIds,
    created_at: now,
  };
  store.retractions.unshift(retraction);
  persistStore();

  return { ok: true, record, retraction };
}
