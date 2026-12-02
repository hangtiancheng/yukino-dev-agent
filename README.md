<div align="center">

# Yukino Agent

**An AI OnCall assistant — RAG chat, interactive A2UI surfaces, and a plan-execute-replan AI Ops pipeline for alert analysis, all with first-party Prometheus monitoring.**

Built on TanStack Start, Nitro and the AI SDK, with Milvus for hybrid vector search (dense + native BM25, RRF-fused) and an inlined A2UI shadcn catalog (`src/features/oncall/catalog/` + `src/components/ui/`) for LLM-generated UI.

[![TanStack Start](https://img.shields.io/badge/TanStack-Start-ef4444)](https://tanstack.com/start)
[![Nitro](https://img.shields.io/badge/Nitro-Node-1b2938)](https://nitro.build)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Milvus](https://img.shields.io/badge/Milvus-vector_DB-00A1E0?logo=milvus&logoColor=white)
![Prometheus](https://img.shields.io/badge/Prometheus-monitoring-E6522C?logo=prometheus&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-f5a623.svg)

</div>

---

## setup

### Development and deployment

Use Node.js 22.22+ and pnpm 12. The local browser monitoring package resolves
from `../yukino-sentry/sentry`. Keep optional dependencies enabled for CodeGraph's
native platform package.

Start PostgreSQL and set `DATABASE_URL` in `.env` before initializing the schema.

```sh
pnpm install
pnpm db:push
pnpm db:generate
pnpm dev
```

Vite serves the app at `http://127.0.0.1:3000`. Use `pnpm dev --host 0.0.0.0` to
expose the development server on your network.

```sh
pnpm build
HOST=0.0.0.0 PORT=3000 pnpm start
```

Deploy the entire `.output/` directory to a matching OS and architecture and run
`node .output/server/index.mjs`. Set runtime environment variables in the
deployment or put `.env` in the working directory. Supply persistent writable
storage for `FILE_DIR` (seed it with `data/docs/` for the bundled runbooks) and
`DEV_FLOW_REPO_CHECKOUT_DIR`. The artifact includes DevFlow's built-in skill playbooks
and the native CodeGraph worker. Nitro initializes tracing, indexes `FILE_DIR`,
and starts the optional DevFlow sync loop on startup.

### Source layout

| Path                                             | Responsibility                                                        |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| `src/routes/`, `src/router.tsx`                  | TanStack Start document, route definitions and nested layouts         |
| `src/features/oncall/`, `src/features/dev-flow/` | Product pages, components and feature-specific browser code           |
| `src/components/`, `src/lib/`                    | Shared UI, contracts, formatting and localization                     |
| `src/server/api/`, `src/server/http/`            | Nitro file-based endpoints, HTTP helpers and SSE                      |
| `src/server/`                                    | Server-only services, persistence, AI pipelines and lifecycle plugins |

TanStack Start regenerates `src/routeTree.gen.ts` when route files change.
Against a running server, `pnpm test:runtime` verifies SSR, metadata, APIs and SSE.
Set `APP_URL` to verify a server on a different port.
After `pnpm build`, `pnpm exec tsx tests/nitro-startup.smoke.ts` verifies that
operational probes respond during startup indexing.

### CodeGraph

Code graphs use [CodeGraph](https://github.com/colbymchenry/codegraph) 1.6.2,
with native AST extraction and resolved symbol identities. Each checkout owns
`.codegraph/codegraph.db`; no graph rows are stored in PostgreSQL.

Open DevFlow's Code page to clone/attach a repository, then Code Graph to build
its index. Search and impact reads automatically reconcile source changes.
The chat agent uses the same engine through `codegraph_search` and
`codegraph_impact`. Rebuild replaces the full index; Sync updates changes. Partial/old indexes are
shown as stale and are excluded from PR/CI analysis evidence. Index operations
run in isolated processes with locks, bounded output and timeouts. Checkouts
with symlinks escaping the repository are rejected before indexing.

The new API returns native graph identities:

- `GET /api/dev-flow/repos/:id/code-graph?query=...&kind=method&language=typescript&path=src/&limit=50`
  → `{message:"OK",data:{status,nodes,edges,excerpts,truncated}}`.
- `POST /api/dev-flow/repos/:id/code-graph` with `{ "action": "rebuild" }` or
  `{ "action": "sync" }` → `{status,filesErrored,errors}` in the response envelope.
- `GET /api/dev-flow/repos/:id/code-graph/impact?files=src/a.ts,src/b.ts&depth=2`
  follows resolved references for 1–3 hops (default 2), with source/target nodes,
  edge kind, location, depth and truncation status.

For an existing database, run `pnpm codegraph:migrate`. It rebuilds every
connected repository's checkout sequentially, checks completeness, then drops
`CodeSymbol` and `CodeRelation` in a transaction. If a checkout is missing or an
index fails, the command reports the failures and keeps the old tables until a
successful rerun. Old regex graph data is discarded, not converted.

For databases with no connected checkouts to migrate, the focused SQL in
`prisma/migrations/20261116000000_codegraph/migration.sql` drops only the two
obsolete tables (`pnpm exec prisma db execute --file <that-file>`). The SQL is
not a full schema baseline. Run `pnpm db:generate` after updating the schema.
Indexes require persistent writable checkout storage and `git` on PATH.
`pnpm build` ships the worker and its dependencies under
`.output/server/codegraph-runtime`.

Verify the actual engine offline with
`pnpm exec tsx tests/dev-flow-code-graph.smoke.ts`.

### Model configuration

Copy `.env.example` to `.env` and fill in the API keys. The chat defaults match
`ds-openai`: OpenAI-compatible DeepSeek at `https://api.deepseek.com`, model
`deepseek-flash`, for both quick and think calls. Embeddings default to
`qwen3.7-text-embedding-flash` at the Aliyun endpoint in `.env.example`, with
`EMBEDDING_PROVIDER=openai` and a separate `OPENAI_EMBEDDING_API_KEY`.
Credentials belong only in the git-ignored `.env`; the application reads `.env`
and `src/server/config.ts`, without loading a personal YAML config at runtime.

### Milvus (Vector DB)

Requires Milvus Standalone 2.5+ / 3.x (gRPC :19530). One collection carries
both the dense FloatVector path (AUTOINDEX + COSINE) and a native BM25
full-text path fused with RRF.

**Docker (recommended)** — the official single-container embed bundle
(ships etcd + MinIO inside):

```bash
curl -sfL https://raw.githubusercontent.com/milvus-io/milvus/master/scripts/standalone_embed.sh -o standalone_embed.sh
bash standalone_embed.sh start
```

See the [Milvus standalone docs](https://milvus.io/docs/install_standalone-docker.md)
for other deployment options. `MILVUS_URI` defaults to `http://127.0.0.1:19530`.

### Prometheus & Grafana (monitoring, optional)

Scrape config and alert rules live in the repo as `prometheus.yml` and `prometheus.rules.yml`.

**Homebrew (macOS)**

```bash
brew install prometheus grafana
cp prometheus.rules.yml /opt/homebrew/etc/prometheus.rules.yml
brew services start prometheus
brew services start grafana
```

The Homebrew config at `/opt/homebrew/etc/prometheus.yml` matches the repo copy except that it targets `127.0.0.1` instead of `host.docker.internal` and points `rule_files` at `/opt/homebrew/etc/prometheus.rules.yml`.

Prometheus runs without `--web.enable-lifecycle`, so `POST /-/reload` returns 403 — apply rule changes with `brew services restart prometheus`.

Prometheus uses port `9090`. The app uses port `3000` by default. Configure a separate port for Grafana when both run on the same host.

## APIs

- `POST /api/chat` — non-streaming chat
- `POST /api/chat_stream` — SSE streaming chat
- `POST /api/a2ui_action` — resolve an A2UI surface action into in-place update messages
- `POST /api/upload` — upload a file (.txt/.md/.markdown/.pdf/.docx) to the knowledge base
- `POST /api/ai_ops` — AI Ops plan-execute-replan
- `POST /api/log` — yukino-sentry report endpoint (the SDK `dsn`)
- `GET /api/metrics` — Prometheus exposition endpoint

## Notes

- On first use, upload a doc file via the "..." menu so the RAG knowledge base has content; otherwise retrieval returns empty. Uploads land in `FILE_DIR` and are indexed immediately (re-indexed on every startup).
- Hybrid search (dense + BM25, RRF-fused) runs inside Milvus; setting `RERANK_API_KEY` adds a second-stage rerank via the Aliyun DashScope text-rerank endpoint (see `.env.example`). Unfiltered retrieval excludes `dev_flow:*` sources so DevFlow repo knowledge never leaks into OnCall answers.
- Finished AI Ops reports are persisted back into the knowledge base as diagnostic case documents, so future chats and diagnoses retrieve past incidents.
- Tool definitions follow a three-layer split: `schemas.ts` (zod) → `operations.ts` (pure functions) → `index.ts` (AI SDK `tool` wrapper).

---

## Monitoring

Pipeline: yukino-sentry browser SDK → `POST /api/log` → `src/server/metrics.ts` (prom-client) → `GET /api/metrics` → Prometheus.

`src/server/metrics.ts` covers every SDK report type except ScreenRecord (errors and framework crashes, resource failures, HTTP, web vitals, navigation and resource timing, long tasks, browser memory, clicks, exposure, white screen, page views and dwell, custom events) plus Node/V8 runtime metrics that prom-client defaults omit — `heap_size_limit`, heap-used ratio, detached contexts, code and bytecode size, array buffers, event loop utilization, page faults and context switches.

Browser-supplied label values are capped at 50 distinct values each, collapsing to `other`, so a bad deploy cannot explode the series count.

Alert rules are in `prometheus.rules.yml`. Alert names are a contract: the AI Ops pipeline calls `query_prometheus_alerts` and then `query_internal_docs` with the alert name, so every rule needs a matching heading in `data/docs/alert-handling-guide.md`.

```bash
promtool check rules prometheus.rules.yml
```

`src/server/metrics.ts` caches its registry on `globalThis`, so editing it requires a dev-server restart rather than relying on HMR.

## Prompts

### Chat System Prompt

source: `src/server/ai/pipelines/chat.ts` L54-81

```md
# Role: Conversational Assistant

## Core capabilities

- Context understanding and conversation
- Search the web for information

## Interaction guidelines

- Before replying, ensure you:
  - Fully understand the user's needs and questions; confirm with the user if anything is unclear
  - Consider the most appropriate solution approach
    ${logTopicLine}
- When providing help:
  - Use clear and concise language
  - Provide practical examples when appropriate
  - Reference documentation when helpful
  - Suggest improvements or next steps when applicable
- If a request is beyond your capabilities:
  - Clearly state your limitations and, if possible, suggest alternative approaches
- For complex or compound questions, think step by step and avoid giving low-quality answers directly.

## Output requirements:

- Readable and well-structured, with line breaks when needed
- Output markdown only
  ${A2UI_PROMPT_SECTION}

## Context information

- Current date: {date}
- Relevant documents: |-
  ==== Documents start ====
  {documents}
  ==== Documents end ====
```

### A2UI Prompt Section

source: `src/server/ai/a2ui/prompt.ts`

Embedded into the chat system prompt and the uiify system prompt. Assembled by `generateSystemPrompt("direct-json", ...)` from `src/server/a2ui/prompt` against the shadcn catalog (with `removeStrictValidation` applied): role + SDK workflow rules + app-specific rules + the full A2UI JSON schema contract (server-to-client, common types, catalog) + 3 few-shot examples (alert list, metrics report, silence form) generated by builder functions.

```md
## Interactive UI (A2UI v0.9)

Besides markdown you can render interactive UI surfaces with the A2UI v0.9 protocol.

## Workflow Description:

<SDK DEFAULT_WORKFLOW_RULES: blocks wrapped in <a2ui-json> tags, JSON must
validate against the schema, root component first, parents before children>

- WHEN: only when the answer presents structured data — alert lists, tabular/SQL query results, metric series or trends, or a form the user should fill and confirm. For explanations, how-tos and casual conversation, answer in plain markdown WITHOUT any A2UI block.
- HOW: write a brief markdown summary first (1-3 sentences), then append exactly ONE UI block. The block content is a JSON array of A2UI messages, with no prose inside the tags.
- Message order: createSurface first, then updateComponents, then updateDataModel. Every surface must define a component with id "root".
- createSurface needs a surfaceId that is unique per reply (kebab-case, e.g. "alerts-overview-3") and catalogId "${A2UI_CATALOG_ID}".
- Data binding: {"path":"/x"} reads the surface data model (absolute path). Inside a List item template use relative paths like {"path":"name"}. List template binding: "children":{"componentId":"<template-id>","path":"/items"}.
- Buttons fire actions: "action":{"event":{"name":"<action_name>","context":{...}}} where context values are literals or {"path"} bindings (bindings also work inside list templates and carry current form values).
- Copy real data (tool results, documents) verbatim into updateDataModel — NEVER invent values. If there is no real data, do not render a surface.
- Text and data values render as PLAIN TEXT: never put markdown syntax (**bold**, _italics_, backticked code, [links]) inside component text, table cells or data model values.
- Actions are handled out of band: when the user triggers a component action, a separate request updates that surface in place. Do not describe or simulate action handling in your text replies.

---BEGIN A2UI JSON SCHEMA---

### Server To Client Schema: ... (compact JSON)

### Common Types Schema: ... (compact JSON)

### Catalog Schema: ... (full shadcn catalog, compact JSON)

---END A2UI JSON SCHEMA---

### Examples:

---BEGIN ALERT_LIST_EXAMPLE--- ... ---END ALERT_LIST_EXAMPLE---
---BEGIN METRICS_REPORT_EXAMPLE--- ... ---END METRICS_REPORT_EXAMPLE---
---BEGIN FORM_EXAMPLE--- ... ---END FORM_EXAMPLE---
```

### A2UI Action Update (System + User)

source: `src/server/ai/a2ui/prompt.ts` (`A2UI_ACTION_SYSTEM_PROMPT`, `buildA2uiActionPrompt`) + `src/server/ai/a2ui/action.ts`

Surface actions are NOT sent as user chat messages. `A2uiView` reports the raw action (`onRawAction`), the client POSTs `{ action, a2ui }` (the action payload plus the owning surface's full message list) to `POST /api/a2ui_action`, and the model replies with ONLY updateComponents/updateDataModel messages for the SAME surfaceId. The client appends them to that message's `a2ui` array, so the surface updates in place. The pipeline runs with tools (max 10 steps), reuses the corrective retry, and drops any message that is not an in-place update for the acting surface. The system prompt is assembled by `generateSystemPrompt` with `allowedMessages: ["UpdateComponentsMessage", "UpdateDataModelMessage"]`, so the embedded schema contract cannot even express createSurface/deleteSurface, plus one builder-generated few-shot example (silence form status update).

### AI Ops Alert Analysis Query

source: `src/server/ai/pipelines/plan-execute-replan/index.ts` L45-64

Default task query for the plan-execute-replan pipeline, fed into the planner and replanner.

```md
1. You are an intelligent service alert analysis assistant. First, call the tool query_prometheus_alerts to retrieve all active alerts.
2. For each alert, call the tool query_internal_docs by alert name to retrieve the corresponding handling procedure.
3. Strictly follow the internal documentation for queries and analysis; do not use any information outside the documentation.
4. For any time-related parameters, first call the tool get_current_time to obtain the current time, then pass parameters according to the tool's time requirements.
5. For log queries, first use the log tool to retrieve relevant log information; parameters must include the region and log topic.
6. Summarize and analyze the information retrieved for each alert, then generate an alert operations analysis report in Chinese (中文) in the following format:

告警分析报告
---

# 告警处理详情

## 活跃告警列表

## 告警归因 N (第 N 个告警)

## 处理流程 N (第 N 个告警)

## 结论
```

### Planner Prompt

source: `src/server/ai/pipelines/plan-execute-replan/index.ts` L139

Inline prompt for the planner step. Uses structured output (`Output.object` with `planSchema`) to get `{steps: string[]}`.

```md
Break down the following task into concrete steps.

Task:
${query}
```

### Replanner Prompt

source: `src/server/ai/pipelines/plan-execute-replan/index.ts` L162-166

Inline prompt for the replanning step. Uses structured output with `replanSchema` to get `{done, remaining, summary}`.

```md
You are a replanning agent reviewing execution progress toward an objective. Analyze the completed steps and their outcomes to decide whether the objective is fully achieved or further action is required.

Task:
${query}

Original Plan:
${JSON.stringify({ steps: plan })}

Completed steps:
${plan.map((s, idx) => `${idx + 1}. ${s}`).join("\n")}

Results so far:
${detail.join("\n")}

Based on the progress above, determine whether the task is complete. If it is, provide a comprehensive final report in the summary field. If more work is needed, list only the remaining steps.
```

### UI-ify Report (System + User)

source: `src/server/ai/pipelines/plan-execute-replan/index.ts` L88-101

Post-processing pass that converts a finished alert report into an A2UI surface. No tools, think model.

System:

```md
You render A2UI surfaces for an OnCall assistant.
${A2UI_PROMPT_SECTION}
```

User:

```md
Below is an alert operations analysis report. If it presents structured data worth visualizing (alert lists, metric series, tabular results), reply with ONLY one A2UI block wrapped between ${A2UI_OPEN_TAG} and ${A2UI_CLOSE_TAG}.

Rules:

- The report is the ONLY source: visualize facts it states, copied verbatim — NEVER invent data.
- Do not visualize intermediate execution chatter (e.g. current-time lookups) and never repeat the same data twice.
- Never render empty tables or placeholder rows like "(none)" or "—".
- Titles must be short noun phrases, not sentences; omit a Table caption when a heading already labels it.
- If the report has nothing structured to render (e.g. zero active alerts, prose-only conclusions), reply with the single word NONE.

Report:

${result}
```

### A2UI Corrective Retry

source: `src/server/ai/a2ui/correct.ts` L28-31

Sent as a user message when the LLM's A2UI block fails validation. Replays conversation context and asks for a corrected block only. Reuses the caller's system prompt.

```md
Your A2UI block was invalid: ${params.error}. Reply with ONLY the corrected JSON array of A2UI v0.9 messages wrapped between ${A2UI_OPEN_TAG} and ${A2UI_CLOSE_TAG} — no other text.
```

### Step Executor (Implicit)

source: `src/server/ai/pipelines/plan-execute-replan/executor.ts` L41

The executor passes each plan step string directly as the `prompt` to `generateText()` with tools (`stopWhen: isStepCount(10)`). No additional instruction wrapper — the step text produced by the planner IS the prompt.

### Prompt Architecture

```
Chat Pipeline (src/server/ai/pipelines/chat.ts)
  +-- SYSTEM_PROMPT (L54-81)
  |     +-- embeds A2UI_PROMPT_SECTION (from a2ui/prompt.ts)
  |     +-- injects {date} and {documents} via buildSystemPrompt()
  +-- correctA2uiBlock corrective prompt (from a2ui/correct.ts)

A2UI Action Pipeline (src/server/ai/a2ui/action.ts + src/server/api/a2ui_action)
  +-- A2UI_ACTION_SYSTEM_PROMPT (from a2ui/prompt.ts)
  +-- buildA2uiActionPrompt: action payload + surface messages as user prompt
  +-- correctA2uiBlock corrective prompt (from a2ui/correct.ts)

Plan-Execute-Replan Pipeline (src/server/ai/pipelines/plan-execute-replan/)
  +-- AI_OPS_QUERY task prompt (index.ts L45-64)
  +-- Planner: "Break down the following task..." (index.ts L139)
  +-- Executor: raw step text as prompt (executor.ts L41)
  +-- Replanner: "You are a replanning agent..." (index.ts L162-166)
  +-- uiifyReport: system + user (index.ts L88-101)
  +-- correctA2uiBlock corrective prompt (from a2ui/correct.ts)

Shared A2UI Module (src/server/ai/a2ui/)
  +-- A2UI_PROMPT_SECTION — generateSystemPrompt("direct-json", ...) from
  |   src/server/a2ui/prompt: rules + full schema contract + 3 examples
  +-- A2UI_ACTION_SYSTEM_PROMPT — generateSystemPrompt with allowedMessages
  |   pruned to UpdateComponents/UpdateDataModel + 1 example
  +-- Corrective retry prompt (correct.ts L28-31)
```

```js
javascript: v = document.querySelector("video");
v.style.rotate = "-90deg";
v.style.scale = v.offsetWidth / v.offsetHeight;
```
