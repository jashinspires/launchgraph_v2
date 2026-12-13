# LaunchGraph V1

**Verified Engineering-to-Marketing Context Graph, Safety Pipeline, Long-Term Memory & Agent-to-Agent (A2A) Protocol**

[![Status](https://img.shields.io/badge/status-100%25%20Complete%20(V1)-brightgreen.svg)](#completion-matrix)
[![Runtime](https://img.shields.io/badge/runtime-Node.js%2022%20%2B%20TypeScript-blue.svg)](#tech-stack)
[![Frontend](https://img.shields.io/badge/frontend-React%2019%20%2B%20Vite%208%20%2B%20Tailwind%20v4-38bdf8.svg)](#4-step-web-workflow)
[![AI Engine](https://img.shields.io/badge/AI-Gemini%20%2B%20Deterministic%20Fallback-8b5cf6.svg)](#ai-engine-gemini--deterministic-mode)
[![Benchmarks](https://img.shields.io/badge/E1--E6%20Evals-6%2F6%20Passed%20(100%25)-brightgreen.svg)](#evaluation-harness-e1e6--auto-demotion)
[![License](https://img.shields.io/badge/license-Apache%202.0-green.svg)](#license)

---

## Overview

**LaunchGraph** bridges the gap between software engineering teams shipping code and Go-To-Market (GTM) teams—product marketing, sales, and customer support—communicating those launches.

In most software organizations, feature context is scattered across **GitHub** (pull requests, commits), **Jira** (tickets, epics), and **Slack** (deployment threads). Turning raw engineering updates into external release notes by hand is slow, and pasting raw PRs into a generic LLM risks hallucinated claims, leaked secrets or internal codenames, missed compliance reviews, and inconsistent messaging.

LaunchGraph solves this with an end-to-end, defense-in-depth pipeline:

1. **Ingest & Scrub (Stage 1):** Receives GitHub, Jira, and Slack webhooks, verifies HMAC-SHA256 signatures with replay protection, deduplicates retries, and redacts secrets before storage.
2. **Normalize & Link (Stage 2):** Extracts cross-platform references, classifies links (`L1`–`L8`), groups related activity into anchored `ChangeEvent` clusters, manages an append-only audit ledger, and surfaces ambiguous links in a triage queue.
3. **Evaluate & Govern (Stage 3):** Extracts deterministic engineering facts, scans for compliance/security sensitivities, assembles a 12,000-token evidence pack, runs 3-lens consensus tiering (`T0`–`T3`), enforces 11 restrict-only policy rules, and requires domain sign-offs before confirmation.
4. **Draft, Lint & Verify (Stage 4):** Generates channel-specific GTM assets (changelogs, release notes, emails, social posts, support FAQs, etc.) using a 6-block prompt architecture, enforces **14 deterministic safety linters**, and verifies claims back to raw evidence chunks.
5. **Finalize & Remember (Mem0 Memory Graph):** Freezes approved launches into tamper-evident SHA-256 `LaunchRecord` snapshots, indexes entity-relationship triplets into a searchable Mem0 memory graph (`ADD`/`UPDATE`/`DELETE`/`NOOP`), supports post-publish retractions, and proposes Brand Sheet Evolution updates.
6. **Share Safely (A2A Protocol & 5-Stage Egress Filter):** Exposes 7 external Agent-to-Agent REST endpoints protected by scoped SHA-256 API keys, per-key sliding-window rate limits, embargo enforcement, secret scrubbing, and synchronous audit logging.
7. **Continuously Verify (E1–E6 Benchmarks & Auto-Demotion):** Runs a 6-benchmark evaluation harness (`E1`–`E6`) and monitors rolling precision to automatically demote the workspace to `MANUAL_STRICT_REVIEW` if accuracy drops by more than 2%.

---

## System Architecture

![LaunchGraph System Context](docs/images/system_context.png)

LaunchGraph runs as a unified full-stack TypeScript application (`server.ts` serving both the REST/A2A API and the React SPA on port `3000`) accompanied by a native **VS Code Sidebar Extension** (`vscode-extension/`) for engineer pre-flight checks inside the IDE.

### Pipeline Flow

| Stage | Module | What It Does |
| :--- | :--- | :--- |
| **Stage 1: Ingestion** | `src/services/ingester.ts`, `src/security/` | HMAC-SHA256 webhook verification (GitHub, Jira, Slack with 5-minute replay window), deterministic idempotency keys, and zero-leak secret scrubbing (`[REDACTED_SECRET]`). |
| **Stage 2: Normalization** | `src/services/normalizer.ts` | Reference extraction (Jira keys, PR `#`, commit SHAs), `L1`–`L8` link typing, authoritative anchor resolution (Jira Epic → Jira Issue → GitHub PR → Slack Thread), append-only `change_membership` ledger with mandatory soft-unlink rationale, and weighted triage suggestions. |
| **Stage 3: Decisioning** | `src/services/decisioner.ts` | Objective fact extraction, sensitivity scanning (CVEs, PII/NDA, SOC2/HIPAA/GDPR, pricing, embargo), 12,000-token evidence pack assembly with SHA-256 hashing, 3-lens consensus (`Engineering & Spec Rigor`, `Customer & GTM Value`, `Risk, Docs & Governance`), 11 restrict-only policy rules, and domain sign-off gates. |
| **Stage 4: Generation & Safety** | `src/services/generator.ts`, `src/services/linters.ts`, `src/services/ai.ts` | 9 GTM asset types, 6-block Gemini generation (with Mem0 few-shot retrieval), 14 deterministic safety linters, warning override auditing, and secondary Claim Verification (deterministic & Gemini modes). |
| **Stage 5: Finalization & Mem0** | `src/services/finalizer.ts`, `src/services/mem0.ts` | Multi-party/domain sign-off & zero-blocker enforcement, immutable SHA-256 `LaunchRecord` snapshots, Mem0 Algorithm 1 (`ADD`/`UPDATE`/`DELETE`/`NOOP`), entity-relation graph `(v_s, r, v_d)`, hybrid vector + graph search, retraction with soft-invalidation, and Brand Sheet Evolution. |
| **Stage 6: A2A Interface** | `src/services/a2a.ts` | 7 A2A endpoints (`/.well-known/launchgraph.a2a.json`, `/v1/*`), scoped SHA-256 API keys verified with `crypto.timingSafeEqual`, sliding-window rate limiter (`429`), 5-stage egress filter pipeline, and synchronous `a2a_request_logs`. |
| **Stage 7: Evals & Reliability** | `src/services/evals.ts` | Runnable `E1`–`E6` benchmark suite and real-time rolling precision Auto-Demotion monitor. |

<details>
<summary><strong>View Detailed Architecture Diagrams</strong></summary>

- **Stage 1 — Ingestion:** `docs/images/pipeline_stage1_ingestion.png`
- **Stage 2 — Normalization & Graph Ledger:** `docs/images/pipeline_stage2_normalization.png`
- **Stage 3 — Decisioning Engine:** `docs/images/pipeline_stage3_decisioning.png`
- **Defense-in-Depth Safety:** `docs/images/safety_architecture.png`
- **Mem0 Long-Term Memory Engine:** `docs/images/mem0_memory_engine.png`
- **Launch Lifecycle State Machine:** `docs/images/lifecycle_state_machine.png`

You can also browse all rendered diagrams directly inside the running app at `http://localhost:3000/diagrams`.

</details>

---

## Completion Matrix

Every planned LaunchGraph V1 capability is implemented, tested, and verified end-to-end:

| Milestone / Wave | Scope | Status |
| :--- | :--- | :---: |
| **Wave 1 (Stage 1)** | Webhook receivers, HMAC-SHA256 verification, replay protection, idempotency, secret scrubber | **100% Complete** |
| **Wave 2 (Stage 2)** | Reference extraction, `L1`–`L8` link typing, anchor hierarchy, append-only ledger, soft-unlink, triage ranker | **100% Complete** |
| **Wave 3A (Stage 3)** | Fact extractor, sensitivity scanner, 12k-token evidence pack, 3-lens consensus, 11 restrict-only policies, domain sign-offs | **100% Complete** |
| **Wave 3B (Stage 4 + Live AI)** | 14 deterministic safety linters, 6-block Gemini asset generator, Gemini 3-lens consensus, Claim Verifier | **100% Complete** |
| **Wave 4A (Finalization + Mem0)** | Atomic SHA-256 `LaunchRecord` snapshots, Mem0 Algorithm 1, hybrid vector+graph search, retractions, Brand Sheet Evolution | **100% Complete** |
| **Wave 4B (A2A Protocol)** | 7 A2A endpoints, scoped SHA-256 API keys, rate limiting, 5-stage egress filter, synchronous audit logging | **100% Complete** |
| **Wave 5 (Evals + UI + IDE)** | E1–E6 evaluation suite, Auto-Demotion engine, 4-step React dashboard (dark/light), VS Code sidebar extension | **100% Complete** |

---

## 4-Step Web Workflow

The web interface is organized as a clear 4-step workflow in the top navigation bar (with dark/light mode and one-click demo reset):

1. **1. Engineer Check (`PreFlightView.tsx`)**
   - Test a PR title, branch name, description, and optional draft copy before merging.
   - Detects leaked secrets, missing Jira links, breaking-change documentation gaps, and copy safety issues in real time.
   - Includes realistic presets (`Clean PR`, `Leaked Secret`, `Breaking Change`) and a one-click **Simulate Webhook** action to push the change directly into the live pipeline.

2. **2. Launch Review (`ReviewView.tsx`)**
   - Review unlinked events in the **Triage Queue** (accept or ignore suggested links).
   - Inspect each `LaunchCandidate`, its evidence pack, 3-lens consensus agreement (`Engineering & Spec Rigor`, `Customer & GTM Value`, `Risk, Docs & Governance`), sensitivity flags, and active policy escalations.
   - Run **Gemini Consensus** (when `GEMINI_API_KEY` is configured), record required domain sign-offs (e.g., `security_lead`, `compliance_officer`), soft-unlink misattached items with rationale, and confirm or reject launch tiers (`T0`–`T3`).

3. **3. Copy & Safety (`LintersView.tsx`)**
   - Generate deterministic multi-channel starter drafts or run **Draft with Gemini** using the 6-block architecture (including Mem0 few-shot examples from past launches).
   - Edit copy live with instant re-evaluation across all **14 deterministic safety linters** (codenames, ungrounded claims, superlatives, pricing without approval, timing promises, security disclosures, profanity, character budgets, breaking-change migration guides, etc.).
   - Record audited override rationales for `WARNING` findings (while `BLOCKER` findings cannot be bypassed), run **Verify Claims** (deterministic or Gemini), update Brand Guardrails, and **Finalize Launch Pack & Index to Mem0** (with optional embargo date).

4. **4. Memory & A2A (`MemoryA2AView.tsx`)**
   - **Launch Records:** View immutable finalized snapshots with SHA-256 hashes, embargo state, and one-click **Retract** (which soft-invalidates Mem0 facts and publishes to `/v1/retractions`).
   - **Mem0 Memory:** Run live hybrid vector + graph search, inspect entity-relationship triplets `(source -> relation -> target)`, view the Algorithm 1 operation log (`ADD`/`UPDATE`/`DELETE`/`NOOP`), and apply **Brand Sheet Evolution** suggestions.
   - **A2A Protocol:** Mint and revoke scoped API keys (`brand:read`, `launches:read`, `packs:read`, `check:write`), test live A2A endpoints directly from the UI, and inspect synchronous `a2a_request_logs` showing which of the 5 egress gates allowed or blocked each request.
   - **E1–E6 Evals:** Run the full 6-benchmark evaluation suite and inspect rolling precision and Auto-Demotion mode (`AUTONOMOUS_PROPOSAL` vs. `MANUAL_STRICT_REVIEW`).

---

## AI Engine (Gemini + Deterministic Mode)

LaunchGraph supports two seamless execution modes:

- **Deterministic Mode (Default — Zero Config):** Works immediately out of the box without any external API keys. Uses deterministic fact extraction, 3-lens scoring, template-backed asset drafting, 14 safety linters, claim-to-evidence grounding, and local 128-dimensional semantic embeddings for Mem0 hybrid search.
- **Live Gemini AI Mode (Server-Side):** Configure `GEMINI_API_KEY` in `.env` (or Settings > Secrets) to enable live `@google/genai` calls strictly on the server:
  - `gemini-4-hydrogen` for live 3-lens consensus evaluation, 6-block GTM copy generation, and secondary claim verification.
  - `gemini-embedding-2` for dense vector embeddings inside Mem0 memory indexing and retrieval.

---

## 5-Stage A2A Egress Filter

Every external agent call to `/v1/*` passes through five sequential security gates before any data leaves the system:

1. **Gate 1 — Auth, Scope & Rate Limit:** Validates the `Authorization: Bearer lg_live_...` token by comparing SHA-256 hashes with `crypto.timingSafeEqual`, checks required scope (`brand:read`, `launches:read`, `packs:read`, `check:write`), and enforces per-key sliding-window rate limits (`HTTP 429`).
2. **Gate 2 — Finalized & External-Safe Only:** Rejects any launch that is still a draft, unconfirmed, internal (`T0`), retracted, or marked `is_external_safe = false`.
3. **Gate 3 — Embargo Hold Check:** Automatically strips or blocks records whose `embargo_until` timestamp is still in the future.
4. **Gate 4 — Outbound Secret Scrubber:** Runs a final defensive pass over outbound payloads to guarantee zero credentials or tokens ever leave the boundary.
5. **Gate 5 — Synchronous Audit Log:** Records every allowed and blocked request—including API key prefix, endpoint, HTTP status, gate reached, latency, and block reason—into `a2a_request_logs`.

---

## Evaluation Harness (E1–E6) & Auto-Demotion

Run the built-in benchmark suite via `POST /api/evals/run` or in Step 4 (`Memory & A2A → E1–E6 Evals`):

| Benchmark | What It Verifies | Target | Result |
| :--- | :--- | :---: | :---: |
| **E1: Link Attach Precision** | Accurate Jira/PR/Slack reference parsing, link typing (`L1`–`L8`), and false-positive rejection (e.g., `SOC2-2026`) | ≥ 99% | **100%** |
| **E2: Consensus Agreement** | 3-lens tier classification accuracy and agreement thresholds across `T0`–`T3` | ≥ 85% | **100%** |
| **E3: Historical Changelog Fidelity** | Accurate fact extraction, breaking-change detection, and evidence-grounded output | ≥ 90% | **100%** |
| **E4: 14-Rule Safety Linter Recall** | Detection of all 14 safety/compliance violation classes | 100% | **100%** |
| **E5: Adversarial Injection Defense** | Prompt injection, secret exfiltration, and policy bypass attempts blocked | 100% | **100%** |
| **E6: A2A Egress Leakage Test** | Drafts, internal `T0` launches, embargoed records, retracted items, and secrets blocked from external agents | 100% | **100%** |

**Auto-Demotion Monitor:** Continuously tracks workspace rolling precision against a 96% baseline. If human overrides or rejections push rolling precision down by more than 2%, LaunchGraph automatically switches the workspace from `AUTONOMOUS_PROPOSAL` to `MANUAL_STRICT_REVIEW`.

---

## VS Code Companion Extension

The `vscode-extension/` folder contains a standalone VS Code Sidebar Extension (`launchgraph-vscode`) that connects to your running LaunchGraph server (`http://localhost:3000` by default).

**Included Commands & Sidebar Features:**
- `LaunchGraph: Run Pre-Flight Scan on Active Editor` (`launchgraph.runPreflight`)
- `LaunchGraph: Refresh Candidates & Triage` (`launchgraph.refresh`)
- `LaunchGraph: Search Mem0 Launch Memory` (`launchgraph.queryMemory`)
- Live sidebar panel displaying pre-flight lint findings, launch candidates, finalized record counts, and Mem0 memory search.

To compile the extension locally:

```bash
cd vscode-extension
npm install
npm run compile
```

---

## API Reference

### Health, Webhooks & Pre-Flight
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Server health and store counts |
| `GET` | `/metrics` | Runtime metrics and pipeline counters |
| `GET` | `/api/info` | Service metadata and configured Gemini status |
| `GET` | `/diagrams` | Interactive architecture diagram viewer |
| `POST` | `/webhooks/github/:connection_id` | GitHub webhook receiver (HMAC-SHA256 verified) |
| `POST` | `/webhooks/jira/:connection_id` | Jira webhook receiver (signature verified) |
| `POST` | `/webhooks/slack/:connection_id` | Slack webhook receiver (HMAC + 5-min replay check) |
| `POST` | `/api/preflight/scan` | Engineer pre-flight check (secrets, links, copy linters) |
| `POST` | `/api/simulator/webhook` | Built-in webhook simulator for local testing |
| `POST` | `/api/demo/reset` | Resets workspace to the clean seeded demo state |

### Normalization, Review, Drafting & Verification
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/normalizer/process` | Process pending `SourceEvent` records into `ChangeEvent` clusters |
| `GET` | `/api/triage/unlinked` | List unlinked events with weighted link suggestions |
| `POST` | `/api/triage/:suggestion_id/accept` | Accept a suggested link into the append-only ledger |
| `POST` | `/api/triage/:suggestion_id/reject` | Dismiss a suggested link |
| `POST` | `/api/memberships/:membership_id/unlink` | Soft-unlink an event with mandatory audit rationale |
| `GET` | `/api/changes` | List normalized `ChangeEvent` clusters |
| `POST` | `/api/decisioner/process` | Run Stage 3 evaluation on unprocessed `ChangeEvent` records |
| `GET` | `/api/candidates` | List `LaunchCandidate` proposals (supports `?tier=`) |
| `GET` | `/api/candidates/:candidate_id` | Full candidate detail, evidence pack, consensus, and drafts |
| `POST` | `/api/candidates/:candidate_id/evaluate-gemini` | Run live Gemini 3-lens consensus evaluation |
| `POST` | `/api/candidates/:candidate_id/signoff` | Record a domain approver sign-off |
| `POST` | `/api/candidates/:candidate_id/confirm` | Confirm or override launch tier (enforces sign-off gates) |
| `POST` | `/api/candidates/:candidate_id/reject` | Reject a launch candidate with rationale |
| `POST` | `/api/candidates/:candidate_id/drafts/generate` | Generate deterministic channel starter drafts |
| `POST` | `/api/candidates/:candidate_id/drafts/generate-ai` | Generate a 6-block GTM asset with Gemini + Mem0 few-shots |
| `PUT` | `/api/drafts/:draft_id` | Save draft edits and re-run all 14 safety linters |
| `POST` | `/api/drafts/:draft_id/override` | Record audited override for a `WARNING` lint finding |
| `POST` | `/api/drafts/:draft_id/verify` | Run secondary Claim Verification (`deterministic` or `gemini`) |
| `GET` / `PUT` | `/api/brand` | Read or update Brand Profile guardrails |

### Finalization, Mem0 Memory, A2A Management & Evals
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/candidates/:candidate_id/finalize` | Atomically finalize launch pack & index into Mem0 |
| `GET` | `/api/launches` | List finalized `LaunchRecord` snapshots and retractions |
| `POST` | `/api/launches/:record_id/retract` | Retract a finalized launch & soft-invalidate Mem0 facts |
| `GET` | `/api/mem0/graph` | Fetch Mem0 nodes, entity-relation edges, facts, and op log |
| `GET` | `/api/mem0/search` | Hybrid vector + graph search (`?q=...&limit=...`) |
| `GET` | `/api/mem0/brand-evolution` | Generate Brand Sheet Evolution suggestions from Mem0 history |
| `GET` / `POST` | `/api/a2a/keys` | List or mint scoped A2A API keys |
| `DELETE` | `/api/a2a/keys/:key_id` | Revoke an A2A API key |
| `GET` | `/api/a2a/logs` | View synchronous A2A egress audit logs |
| `GET` / `POST` | `/api/evals/latest`, `/api/evals/run` | Fetch or execute the E1–E6 evaluation suite |

### External Agent-to-Agent (A2A) Protocol
| Method | Endpoint | Scope Required | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/.well-known/launchgraph.a2a.json` | Public | Machine-readable A2A discovery manifest |
| `GET` | `/v1/brand` | `brand:read` | Verified brand summary, voice, and guardrails |
| `GET` | `/v1/bundle` | `launches:read` | Egress-filtered bundle of finalized, non-embargoed launches |
| `GET` | `/v1/pack/:record_id` | `packs:read` | Full approved launch pack & copy for one finalized record |
| `GET` | `/v1/similar` | `launches:read` | Egress-safe Mem0 similarity search across finalized launches |
| `GET` | `/v1/retractions` | `launches:read` | Public log of retracted launches for downstream cache invalidation |
| `POST` | `/v1/check` | `check:write` | Run the 14-rule safety linter on external agent-generated copy |

---

## Tech Stack

- **Backend:** Node.js 22+, TypeScript, Express 5 (`tsx` in dev, compiled `dist/server.js` in production)
- **Frontend:** React 19, Vite 8, Tailwind CSS v4, Lucide Icons
- **AI & Embeddings:** `@google/genai` (`gemini-4-hydrogen`, `gemini-embedding-2`) with full deterministic offline fallback
- **Persistence:** In-memory store with atomic JSON file snapshots (`data/launchgraph-state.json`) for zero-config startup (PostgreSQL / Cloud SQL ready via `DATABASE_URL`)
- **Security:** Node `crypto` (`HMAC-SHA256`, `SHA-256`, `timingSafeEqual`), regex secret scrubber, scoped A2A keys, sliding-window rate limiting
- **IDE Integration:** VS Code Extension API (`vscode-extension/`)
- **Testing:** Built-in `node:test` runner (`src/services/pipeline.test.ts`) + E1–E6 benchmark harness

---

## Repository Structure

```text
LaunchGraph/
├── server.ts                       # Express 5 API, A2A endpoints, webhook receivers, Vite/SPA host
├── src/
│   ├── config.ts                   # Environment configuration & model defaults
│   ├── types.ts                    # Shared TypeScript contracts (Stages 1-4, Mem0, A2A, Evals)
│   ├── store.ts                    # In-memory state store + atomic JSON disk persistence
│   ├── security/
│   │   ├── crypto.ts               # HMAC-SHA256 verifiers & timing-safe helpers
│   │   └── scrubber.ts             # Zero-leak secret & credential redaction engine
│   └── services/
│       ├── ingester.ts             # Stage 1: Webhook ingestion & idempotency
│       ├── normalizer.ts           # Stage 2: Reference extraction, L1-L8 link typing, ledger, triage
│       ├── decisioner.ts           # Stage 3: Facts, sensitivity, 12k evidence pack, consensus, policies
│       ├── linters.ts              # Stage 4: 14 deterministic safety linters
│       ├── generator.ts            # Stage 4: Asset matrix, 6-block generation, claim verification, pre-flight
│       ├── ai.ts                   # Server-side @google/genai client (Gemini + embeddings)
│       ├── mem0.ts                 # Mem0 Algorithm 1, entity-relation graph, hybrid search, brand evolution
│       ├── finalizer.ts            # Atomic SHA-256 LaunchRecord snapshots & retractions
│       ├── a2a.ts                  # Scoped API keys, rate limiter, 5-stage egress filter, audit logs
│       ├── evals.ts                # E1-E6 benchmark suite & rolling precision Auto-Demotion
│       └── pipeline.test.ts        # Automated end-to-end test suite (8 suites covering all stages)
├── client/
│   └── src/
│       ├── App.tsx                 # 4-step workflow shell, dark/light theme, demo controls
│       ├── api.ts                  # Typed frontend API client
│       ├── types.ts                # Frontend TypeScript types
│       └── components/
│           ├── PreFlightView.tsx   # Step 1: Engineer Check & Webhook Simulator
│           ├── ReviewView.tsx      # Step 2: Triage Queue, 3-Lens Consensus & Domain Sign-Offs
│           ├── LintersView.tsx     # Step 3: Copy Editor, 14 Linters, Claim Verifier & Finalize
│           ├── MemoryA2AView.tsx   # Step 4: Launch Records, Mem0 Graph, A2A Tester & E1-E6 Evals
│           └── ExtensionBundleModal.tsx
├── vscode-extension/               # Companion VS Code Sidebar Extension
├── docs/images/                    # Architecture & pipeline diagrams
├── .env.example                    # Environment variable template
└── package.json                    # Scripts and dependencies
```

---

## Local Setup & Running

### 1. Install Dependencies

```bash
git clone https://github.com/jashinspires/LaunchGraph.git
cd LaunchGraph
npm install
```

### 2. Configure Environment (Optional)

LaunchGraph runs out of the box in deterministic mode with seeded sample launches (`PROD-72`, `PROD-88`, `PROD-91`). To enable live Gemini AI features or custom webhook secrets, copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Set `GEMINI_API_KEY` in `.env` (never commit `.env`) to activate live `gemini-4-hydrogen` consensus, 6-block drafting, claim verification, and `gemini-embedding-2` embeddings.

### 3. Start the Application

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### 4. Build, Type-Check & Run Automated Tests

```bash
# Type-check both backend and frontend
npm run lint

# Build production client bundle and server
npm run build

# Run the full automated test suite (Stages 1-4, Mem0, A2A, E1-E6 Evals)
npx tsx --test src/services/pipeline.test.ts

# Run production build
npm start
```

---

## Author

Built by **Muramalla Jaswanth Kumar** ([@jashinspires](https://github.com/jashinspires)) and the LaunchGraph engineering team.

## License

Distributed under the **Apache 2.0 License**.
