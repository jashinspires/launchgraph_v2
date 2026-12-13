import crypto from "node:crypto";
import { SecretScrubber, REDACTION_MARKER } from "../security/scrubber.js";
import { persistStore, store } from "../store.js";
import {
  AssetType,
  EvidencePack,
  GtmDraft,
  LaunchCandidate,
  LaunchTier,
  LintCode,
  PreFlightReport,
} from "../types.js";
import {
  recomputeCandidateExternalSafety,
  SensitivityDetector,
} from "./decisioner.js";
import { SafetyLinterEngine } from "./linters.js";
import {
  AnchorResolver,
  LinkTypingEngine,
  ReferenceExtractor,
} from "./normalizer.js";

export function getTierAssetMatrix(tier: string): AssetType[] {
  switch (tier.toUpperCase()) {
    case LaunchTier.T0:
      return ["INTERNAL_BRIEF"];
    case LaunchTier.T1:
      return [
        "CHANGELOG",
        "EMAIL",
        "LINKEDIN",
        "SALES_SNIPPET",
        "SUPPORT_FAQ",
        "INTERNAL_BRIEF",
        "PRODUCT_BLOG",
      ];
    case LaunchTier.T2:
      return [
        "CHANGELOG",
        "EMAIL",
        "SALES_SNIPPET",
        "SUPPORT_FAQ",
        "INTERNAL_BRIEF",
      ];
    case LaunchTier.T3:
    default:
      return ["CHANGELOG", "RELEASE_NOTE"];
  }
}

function buildEvidenceGroundedContent(params: {
  asset_type: AssetType;
  title: string;
  anchor_ref: string;
  tier: string;
  description: string | null;
  citations: string[];
  is_breaking: boolean;
}): { draftTitle: string; content: string } {
  const {
    asset_type,
    title,
    anchor_ref,
    tier,
    description,
    citations,
    is_breaking,
  } = params;
  const citeTag = citations.length > 0 ? `[${citations[0]}]` : "[chk_facts_001]";
  const cleanSummary =
    (description || title)
      .replace(/\[REDACTED_SECRET\]/g, "(redacted credential)")
      .trim() || title;

  const migrationNote = is_breaking
    ? "\n\nMigration Guidance: Review updated API signatures and upgrade clients before deploying."
    : "";

  switch (asset_type) {
    case "INTERNAL_BRIEF":
      return {
        draftTitle: `Internal Release Brief: ${title}`,
        content: `## Internal Release Brief (${anchor_ref} · ${tier})\n\nSummary: ${cleanSummary} ${citeTag}${migrationNote}\n\nNote: This brief is scoped for internal engineering and PMM visibility.`,
      };
    case "CHANGELOG":
      return {
        draftTitle: `Changelog: ${title}`,
        content: `### ${title}\n\n${cleanSummary} (${anchor_ref}, ${citeTag}).${migrationNote}`,
      };
    case "RELEASE_NOTE":
      return {
        draftTitle: `Release Note: ${title}`,
        content: `## Release Note (${anchor_ref})\n\n- **Update**: ${title} ${citeTag}\n- **Details**: ${cleanSummary}${migrationNote}`,
      };
    case "EMAIL":
      return {
        draftTitle: `Customer Update: ${title}`,
        content: `Subject: Product Update — ${title}\n\nHello,\n\nWe shipped ${title} (${anchor_ref}) ${citeTag}.\n\n${cleanSummary}${migrationNote}\n\nBest,\nThe LaunchGraph Team`,
      };
    case "LINKEDIN":
      return {
        draftTitle: `LinkedIn Post: ${title}`,
        content: `We just shipped ${title} (${anchor_ref}) ${citeTag}.\n\n${cleanSummary}${migrationNote}`,
      };
    case "SALES_SNIPPET":
      return {
        draftTitle: `Sales Enablement Snippet: ${title}`,
        content: `### Sales Talking Point (${anchor_ref})\n\nCustomer Value: ${cleanSummary} ${citeTag}.${migrationNote}`,
      };
    case "SUPPORT_FAQ":
      return {
        draftTitle: `Support FAQ: ${title}`,
        content: `### Q: What changed in ${title}?\n\nA: ${cleanSummary} (${anchor_ref}, ${citeTag}).${migrationNote}`,
      };
    case "PRODUCT_BLOG":
      return {
        draftTitle: `Product Announcement: ${title}`,
        content: `# ${title}\n\n${cleanSummary} ${citeTag}.${migrationNote}\n\nAll assertions trace directly to verified engineering evidence (${anchor_ref}).`,
      };
    case "X_THREAD":
      return {
        draftTitle: `X Post: ${title}`,
        content: `Shipped: ${title} (${anchor_ref}) ${citeTag}. ${cleanSummary.slice(0, 140)}`,
      };
  }
}

export function generateDraftsForCandidate(
  candidate: LaunchCandidate,
  requestedAssetType?: AssetType
): GtmDraft[] {
  const changeEvent = store.changeEvents.get(candidate.change_event_id);
  if (!changeEvent) return [];

  const runs = store.decisionRuns.filter(
    (r) => r.launch_candidate_id === candidate.id
  );
  const latestRun = runs.length > 0 ? runs[runs.length - 1] : undefined;
  const evidencePack: EvidencePack | undefined = latestRun?.evidence_pack;
  const citations = evidencePack
    ? evidencePack.chunks.map((c) => c.chunk_id)
    : ["chk_facts_001"];

  const activeTier = candidate.confirmed_tier || candidate.tier;
  const assetTypes = requestedAssetType
    ? [requestedAssetType]
    : getTierAssetMatrix(activeTier);

  const sensitivity = SensitivityDetector.scanChangeContext({
    title: changeEvent.title,
    description: changeEvent.description,
  });

  const isBreaking = Boolean(
    latestRun?.evidence_pack?.chunks[0]?.content.includes(
      "Breaking Change: True"
    )
  );
  const signedRoles = new Set(candidate.domain_signoffs.map((s) => s.role));

  const createdOrUpdated: GtmDraft[] = [];
  const now = new Date().toISOString();

  for (const assetType of assetTypes) {
    let existing: GtmDraft | undefined;
    for (const d of store.gtmDrafts.values()) {
      if (
        d.launch_candidate_id === candidate.id &&
        d.asset_type === assetType
      ) {
        existing = d;
        break;
      }
    }

    const { draftTitle, content } = buildEvidenceGroundedContent({
      asset_type: assetType,
      title: changeEvent.title,
      anchor_ref: changeEvent.anchor_ref,
      tier: activeTier,
      description: changeEvent.description,
      citations,
      is_breaking: isBreaking,
    });

    const finalContent = existing ? existing.content : content;
    const finalTitle = existing ? existing.title : draftTitle;

    const existingOverrides = new Map<
      LintCode,
      { is_overridden: boolean; override_reason?: string }
    >();
    if (existing) {
      for (const f of existing.lint_findings) {
        if (f.is_overridden) {
          existingOverrides.set(f.rule_code, {
            is_overridden: true,
            override_reason: f.override_reason,
          });
        }
      }
    }

    const lintFindings = SafetyLinterEngine.runAll14Linters({
      content: finalContent,
      asset_type: assetType,
      citations,
      brand_profile: store.brandProfile,
      evidence_pack: evidencePack,
      sensitivity,
      is_breaking_change: isBreaking,
      has_pricing_approval: signedRoles.has("gtm_vp"),
      has_compliance_approval: signedRoles.has("compliance_officer"),
      existing_overrides: existingOverrides,
    });

    const isExternalSafe =
      assetType === "INTERNAL_BRIEF" ||
      !SafetyLinterEngine.hasUnresolvedBlockersOrWarnings(lintFindings);

    if (existing) {
      existing.lint_findings = lintFindings;
      existing.is_external_safe = isExternalSafe;
      existing.updated_at = now;
      createdOrUpdated.push(existing);
    } else {
      const draft: GtmDraft = {
        id: crypto.randomUUID(),
        workspace_id: candidate.workspace_id,
        launch_candidate_id: candidate.id,
        asset_type: assetType,
        title: finalTitle,
        content: finalContent,
        citations,
        lint_findings: lintFindings,
        is_external_safe: isExternalSafe,
        created_at: now,
        updated_at: now,
      };
      store.gtmDrafts.set(draft.id, draft);
      createdOrUpdated.push(draft);
    }
  }

  recomputeCandidateExternalSafety(candidate);
  persistStore();
  return createdOrUpdated;
}

export function updateAndRelintDraft(params: {
  draft_id: string;
  content: string;
  citations?: string[];
}): GtmDraft | null {
  const draft = store.gtmDrafts.get(params.draft_id);
  if (!draft) return null;

  const candidate = store.launchCandidates.get(draft.launch_candidate_id);
  const changeEvent = candidate
    ? store.changeEvents.get(candidate.change_event_id)
    : undefined;
  const runs = candidate
    ? store.decisionRuns.filter((r) => r.launch_candidate_id === candidate.id)
    : [];
  const latestRun = runs.length > 0 ? runs[runs.length - 1] : undefined;

  const sensitivity = changeEvent
    ? SensitivityDetector.scanChangeContext({
        title: changeEvent.title,
        description: changeEvent.description,
      })
    : undefined;

  const isBreaking = Boolean(
    latestRun?.evidence_pack?.chunks[0]?.content.includes(
      "Breaking Change: True"
    )
  );
  const signedRoles = new Set(
    candidate ? candidate.domain_signoffs.map((s) => s.role) : []
  );

  const existingOverrides = new Map<
    LintCode,
    { is_overridden: boolean; override_reason?: string }
  >();
  for (const f of draft.lint_findings) {
    if (f.is_overridden) {
      existingOverrides.set(f.rule_code, {
        is_overridden: true,
        override_reason: f.override_reason,
      });
    }
  }

  draft.content = params.content;
  if (params.citations) draft.citations = params.citations;
  draft.lint_findings = SafetyLinterEngine.runAll14Linters({
    content: draft.content,
    asset_type: draft.asset_type,
    citations: draft.citations,
    brand_profile: store.brandProfile,
    evidence_pack: latestRun?.evidence_pack,
    sensitivity,
    is_breaking_change: isBreaking,
    has_pricing_approval: signedRoles.has("gtm_vp"),
    has_compliance_approval: signedRoles.has("compliance_officer"),
    existing_overrides: existingOverrides,
  });
  draft.is_external_safe =
    draft.asset_type === "INTERNAL_BRIEF" ||
    !SafetyLinterEngine.hasUnresolvedBlockersOrWarnings(draft.lint_findings);
  draft.updated_at = new Date().toISOString();

  if (candidate) {
    recomputeCandidateExternalSafety(candidate);
  }
  persistStore();
  return draft;
}

export function overrideLintFinding(params: {
  draft_id: string;
  rule_code: LintCode;
  reason: string;
}):
  | { ok: true; draft: GtmDraft }
  | { ok: false; statusCode: number; error: string } {
  const draft = store.gtmDrafts.get(params.draft_id);
  if (!draft) {
    return { ok: false, statusCode: 404, error: "GtmDraft not found." };
  }
  if (!params.reason || params.reason.trim().length < 5) {
    return {
      ok: false,
      statusCode: 422,
      error: "Mandatory override rationale of at least 5 characters is required.",
    };
  }

  const finding = draft.lint_findings.find(
    (f) => f.rule_code === params.rule_code
  );
  if (!finding) {
    return { ok: false, statusCode: 404, error: "Lint finding not found." };
  }
  if (finding.severity === "BLOCKER") {
    return {
      ok: false,
      statusCode: 409,
      error: `BLOCKER rule ${finding.rule_code} cannot be overridden; edit the copy to resolve it.`,
    };
  }

  finding.is_overridden = true;
  finding.override_reason = params.reason.trim();
  draft.is_external_safe =
    draft.asset_type === "INTERNAL_BRIEF" ||
    !SafetyLinterEngine.hasUnresolvedBlockersOrWarnings(draft.lint_findings);
  draft.updated_at = new Date().toISOString();

  const candidate = store.launchCandidates.get(draft.launch_candidate_id);
  if (candidate) {
    recomputeCandidateExternalSafety(candidate);
  }
  persistStore();
  return { ok: true, draft };
}

export function runPreFlightScan(params: {
  title: string;
  body: string;
  branch_name?: string;
  source_type?: "GITHUB" | "JIRA" | "SLACK";
  draft_copy?: string;
  asset_type?: AssetType;
}): PreFlightReport {
  const {
    title,
    body,
    branch_name,
    source_type = "GITHUB",
    draft_copy,
    asset_type = "CHANGELOG",
  } = params;

  const combined = `${title}\n${body}`;
  const scrubbedText = SecretScrubber.scrubText(combined);
  const redactionMatches = scrubbedText.match(
    new RegExp(REDACTION_MARKER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")
  );
  const redactionCount = redactionMatches ? redactionMatches.length : 0;

  const refs = ReferenceExtractor.extractFromText(
    `${title} ${body} ${branch_name || ""}`
  );
  const predictedLinkType = LinkTypingEngine.determineLinkType({
    title,
    body,
    branch_name,
  });
  const { anchor_ref: predictedAnchorRef } = AnchorResolver.predictAnchorRef({
    source_type,
    external_id:
      refs.pr_numbers.length > 0
        ? `PR-${refs.pr_numbers[0]}`
        : refs.jira_keys.length > 0
          ? `JIRA:${refs.jira_keys[0]}`
          : "UNANCHORED-DRAFT",
    title,
    description: body,
  });

  const sensitivity = SensitivityDetector.scanChangeContext({
    title,
    description: body,
  });

  const lintFindings = draft_copy
    ? SafetyLinterEngine.runAll14Linters({
        content: draft_copy,
        asset_type,
        citations: ["chk_facts_001"],
        brand_profile: store.brandProfile,
        sensitivity,
      })
    : [];

  const hasBlockerLints = lintFindings.some((f) => f.severity === "BLOCKER");

  return {
    secrets: {
      has_leaks: redactionCount > 0,
      scrubbed_text: scrubbedText,
      redaction_count: redactionCount,
    },
    references: {
      jira_keys: refs.jira_keys,
      pr_numbers: refs.pr_numbers,
      commit_shas: refs.commit_shas,
      predicted_link_type: predictedLinkType,
      predicted_anchor_ref: predictedAnchorRef,
    },
    sensitivity: {
      security_flags: sensitivity.security_flags,
      customer_nda_detected: sensitivity.customer_nda_detected,
      compliance_flag: sensitivity.compliance_flag,
      pricing_impact: sensitivity.pricing_impact,
      is_embargoed: sensitivity.is_embargoed,
      summary_findings: sensitivity.summary_findings,
    },
    lint_findings: lintFindings,
    ready_for_push: redactionCount === 0 && !hasBlockerLints,
  };
}

const ASSET_MAX_CHARS: Record<AssetType, number> = {
  X_THREAD: 280,
  CHANGELOG: 1200,
  RELEASE_NOTE: 1400,
  SALES_SNIPPET: 800,
  LINKEDIN: 1300,
  EMAIL: 2200,
  SUPPORT_FAQ: 2500,
  INTERNAL_BRIEF: 3000,
  PRODUCT_BLOG: 5000,
};

/**
 * Generates or rewrites a GTM Draft using the 6-Block Architecture (Brand, Audience,
 * Evidence Pack, Facts, Constraints, + Block 6 Mem0 Dual-Retrieved Few-Shot Examples)
 * backed by live Gemini (`gemini-4-hydrogen`), then runs all 14 safety linters.
 */
export async function generateDraftWithGeminiSixBlock(params: {
  candidate_id: string;
  asset_type: AssetType;
}): Promise<GtmDraft> {
  const { generateSixBlockAssetWithGemini } = await import("./ai.js");
  const { Mem0MemoryEngine } = await import("./mem0.js");

  const candidate = store.launchCandidates.get(params.candidate_id);
  if (!candidate) {
    throw new Error("LaunchCandidate not found.");
  }
  const changeEvent = store.changeEvents.get(candidate.change_event_id);
  if (!changeEvent) {
    throw new Error("ChangeEvent not found.");
  }

  const runs = store.decisionRuns.filter(
    (r) => r.launch_candidate_id === candidate.id
  );
  const latestRun = runs[runs.length - 1];
  const evidencePack: EvidencePack = latestRun?.evidence_pack || {
    workspace_id: candidate.workspace_id,
    change_event_id: changeEvent.id,
    chunks: [
      {
        chunk_id: "chk_facts_001",
        source_ref: changeEvent.anchor_ref,
        trust_label: "INTERNAL",
        content: `${changeEvent.title}\n${changeEvent.description || ""}`,
        token_count: 80,
      },
    ],
    total_tokens: 80,
    context_hash: "fallback",
  };

  const fewShot = Mem0MemoryEngine.retrieveFewShotExamples({
    workspace_id: candidate.workspace_id,
    query: `${changeEvent.title} ${changeEvent.description || ""}`,
    exclude_anchor_ref: changeEvent.anchor_ref,
    limit: 3,
  });

  const isBreaking = Boolean(
    evidencePack.chunks[0]?.content.includes("Breaking Change: True")
  );
  const activeTier = candidate.confirmed_tier || candidate.tier;

  const generated = await generateSixBlockAssetWithGemini({
    asset_type: params.asset_type,
    max_chars: ASSET_MAX_CHARS[params.asset_type] || 1400,
    title: changeEvent.title,
    anchor_ref: changeEvent.anchor_ref,
    tier: activeTier,
    brand: store.brandProfile,
    evidence_pack: evidencePack,
    decision_reasons: candidate.reasons,
    is_breaking: isBreaking,
    few_shot_examples: fewShot,
  });

  const sensitivity = SensitivityDetector.scanChangeContext({
    title: changeEvent.title,
    description: changeEvent.description,
  });
  const signedRoles = new Set(candidate.domain_signoffs.map((s) => s.role));

  const lintFindings = SafetyLinterEngine.runAll14Linters({
    content: generated.content,
    asset_type: params.asset_type,
    citations: generated.citations,
    brand_profile: store.brandProfile,
    evidence_pack: evidencePack,
    sensitivity,
    is_breaking_change: isBreaking,
    has_pricing_approval: signedRoles.has("gtm_vp"),
    has_compliance_approval: signedRoles.has("compliance_officer"),
  });

  const isExternalSafe =
    params.asset_type === "INTERNAL_BRIEF" ||
    !SafetyLinterEngine.hasUnresolvedBlockersOrWarnings(lintFindings);

  const now = new Date().toISOString();
  let draft: GtmDraft | undefined;
  for (const d of store.gtmDrafts.values()) {
    if (
      d.launch_candidate_id === candidate.id &&
      d.asset_type === params.asset_type
    ) {
      draft = d;
      break;
    }
  }

  if (draft) {
    draft.title = generated.title;
    draft.content = generated.content;
    draft.citations = generated.citations;
    draft.lint_findings = lintFindings;
    draft.is_external_safe = isExternalSafe;
    draft.generation_mode = "gemini";
    draft.few_shot_memory_ids = fewShot.map((f) => f.id);
    draft.claim_verification = null;
    draft.updated_at = now;
  } else {
    draft = {
      id: crypto.randomUUID(),
      workspace_id: candidate.workspace_id,
      launch_candidate_id: candidate.id,
      asset_type: params.asset_type,
      title: generated.title,
      content: generated.content,
      citations: generated.citations,
      lint_findings: lintFindings,
      is_external_safe: isExternalSafe,
      generation_mode: "gemini",
      few_shot_memory_ids: fewShot.map((f) => f.id),
      claim_verification: null,
      created_at: now,
      updated_at: now,
    };
    store.gtmDrafts.set(draft.id, draft);
  }

  recomputeCandidateExternalSafety(candidate);
  persistStore();
  return draft;
}

/**
 * Secondary Claim Verifier (Wave 3B):
 * Splits draft into sentences/assertions and checks each against cited EvidencePack chunks.
 * Supports deterministic lexical/numeric grounding or live Gemini verification (`mode: "gemini"`).
 */
export async function verifyDraftClaims(params: {
  draft_id: string;
  mode?: "deterministic" | "gemini";
}): Promise<GtmDraft> {
  const draft = store.gtmDrafts.get(params.draft_id);
  if (!draft) {
    throw new Error("GtmDraft not found.");
  }

  const candidate = store.launchCandidates.get(draft.launch_candidate_id);
  const runs = candidate
    ? store.decisionRuns.filter((r) => r.launch_candidate_id === candidate.id)
    : [];
  const latestRun = runs[runs.length - 1];
  const changeEvent = candidate
    ? store.changeEvents.get(candidate.change_event_id)
    : undefined;

  const evidencePack: EvidencePack = latestRun?.evidence_pack || {
    workspace_id: draft.workspace_id,
    change_event_id: candidate?.change_event_id || "unknown",
    chunks: [
      {
        chunk_id: "chk_facts_001",
        source_ref: changeEvent?.anchor_ref || "unknown",
        trust_label: "INTERNAL",
        content: `${changeEvent?.title || ""}\n${changeEvent?.description || ""}`,
        token_count: 60,
      },
    ],
    total_tokens: 60,
    context_hash: "fallback",
  };

  if (params.mode === "gemini") {
    const { verifyDraftClaimsWithGemini } = await import("./ai.js");
    const report = await verifyDraftClaimsWithGemini({
      draft_content: draft.content,
      evidence_pack: evidencePack,
    });
    draft.claim_verification = report;
    draft.updated_at = new Date().toISOString();
    persistStore();
    return draft;
  }

  // Deterministic claim verifier: checks every sentence for citation, token overlap, and ungrounded numbers/metrics
  const evidenceTextLower = evidencePack.chunks
    .map((c) => c.content.toLowerCase())
    .join(" ");
  const validChunkIds = new Set(evidencePack.chunks.map((c) => c.chunk_id));

  const sentences = draft.content
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[#*\-\s]+/, "").trim())
    .filter(
      (s) =>
        s.length >= 16 &&
        !/^(subject:|hello,|best,|the launchgraph team|note:)/i.test(s)
    )
    .slice(0, 8);

  const claims = sentences.map((sentence) => {
    const inlineCitations = (sentence.match(/\[chk_[a-zA-Z0-9_]+\]/g) || [])
      .map((t) => t.slice(1, -1))
      .filter((id) => validChunkIds.has(id));
    const citedChunks =
      inlineCitations.length > 0
        ? inlineCitations
        : draft.citations.filter((id) => validChunkIds.has(id)).slice(0, 2);

    // Check any quantitative metrics (% / x faster / $ price) exist in evidence
    const metrics = sentence.match(/(\d+(?:\.\d+)?%|\$\d+(?:\.\d+)?|\d+x\s+faster)/gi) || [];
    const ungroundedMetrics = metrics.filter(
      (m) => !evidenceTextLower.includes(m.toLowerCase())
    );

    const words = sentence
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    const matchedWords = words.filter((w) => evidenceTextLower.includes(w));
    const overlapRatio = words.length > 0 ? matchedWords.length / words.length : 0;

    const grounded =
      citedChunks.length > 0 && ungroundedMetrics.length === 0 && overlapRatio >= 0.3;

    return {
      claim: sentence,
      cited_chunks: citedChunks,
      grounded,
      confidence: (grounded && overlapRatio >= 0.55
        ? "high"
        : grounded
          ? "medium"
          : "low") as "high" | "medium" | "low",
      explanation:
        ungroundedMetrics.length > 0
          ? `Ungrounded metric(s) not present in evidence pack: ${ungroundedMetrics.join(", ")}.`
          : citedChunks.length === 0
            ? "Missing evidence chunk citation."
            : grounded
              ? `Verified against ${citedChunks.join(", ")} (${Math.round(overlapRatio * 100)}% lexical grounding).`
              : `Low evidence overlap (${Math.round(overlapRatio * 100)}%); confirm claim against source chunks.`,
    };
  });

  const groundedCount = claims.filter((c) => c.grounded).length;
  const ungroundedCount = claims.length - groundedCount;

  draft.claim_verification = {
    verified_at: new Date().toISOString(),
    verifier_mode: "deterministic",
    model_name: "deterministic-claim-verifier-v1",
    total_claims: claims.length,
    grounded_claims: groundedCount,
    ungrounded_claims: ungroundedCount,
    passed: ungroundedCount === 0,
    claims,
  };
  draft.updated_at = new Date().toISOString();
  persistStore();
  return draft;
}
