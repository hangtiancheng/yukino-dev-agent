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

## Getting started

OnCall at `/` connects alert diagnosis, chat, runbooks and case history. DevFlow at `/dev-flow` connects repository sync, issue and PR analysis, CI diagnostics, code graphs, conversations and drafts. Both surfaces share a public single-tenant server.

Read the [deployment and testing guide](docs/operations.md) before connecting real repositories. The [HTTP reference](docs/api.md) links every endpoint to its implementation. The [alert guide](data/docs/alert-handling-guide.md) covers the bundled Prometheus rules.

See [review findings and verification limits](docs/review.md) for the changes affecting existing deployments.

### Development and deployment

Use Node.js 22.22+ and pnpm 12. The local browser monitoring package resolves
from `../yukino-sentry/sentry`. Keep optional dependencies enabled for CodeGraph's
native platform package.

Start PostgreSQL and set `DATABASE_URL` in `.env` before initializing the schema.

```sh
test -f .env || cp .env.example .env
# Set DATABASE_URL for an empty development database before continuing.
pnpm install --frozen-lockfile
pnpm db:setup
pnpm dev
```

Run `pnpm check` for local verification or `pnpm run ci` to include a production build and startup test. Use `pnpm` to list scripts.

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

### GitHub access in DevFlow

Open **Repositories → Access** to verify and save a repository token such as
`github_pat_…`. Configure `DEV_FLOW_SECRET` with at least 32 random characters
before saving tokens. Replacing or removing a saved token requires
`ONCALL_ADMIN_TOKEN`. Sync again after changing credentials.

GitHub.com reads and managed Git checkouts use the repository token first,
then `GITHUB_TOKEN`, then `GH_TOKEN`. Set `DEV_FLOW_USE_GH_CLI=true` to try
`gh auth token --hostname github.com` when those are absent. Run `gh auth login`
as the server account beforehand. Missing CLI credentials fall back to anonymous
access. The CLI and `GH_TOKEN` fallbacks never authorize draft execution.

DevFlow has no sign-in. Use a trusted deployment and grant access only to
repositories whose synced content can be shared with all visitors.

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

For a local Docker installation, inspect the upstream bootstrap script before running it.

```bash
curl -sfL https://raw.githubusercontent.com/milvus-io/milvus/master/scripts/standalone_embed.sh -o standalone_embed.sh
bash standalone_embed.sh start
```

See the [Milvus standalone docs](https://milvus.io/docs/install_standalone-docker.md)
for other deployment options. `MILVUS_URI` defaults to `http://127.0.0.1:19530`.

### Prometheus & Grafana (monitoring, optional)

Scrape config and alert rules live in the repo as `prometheus.yml` and `prometheus.rules.yml`.

The example assumes Prometheus runs in a container with access to `host.docker.internal:3000`. Mount the rules at `/etc/prometheus/prometheus.rules.yml`. For a native installation, update the scrape target and rule file path for that host. Verify the target at `/targets` in Prometheus. Choose a separate Grafana port if the app occupies port 3000.

## Common OnCall requests

- `POST /api/chat` — non-streaming chat
- `POST /api/chat_stream` — SSE streaming chat
- `POST /api/a2ui_action` — resolve an A2UI surface action into in-place update messages
- `POST /api/upload` — upload a file (.txt/.md/.markdown/.pdf/.docx) to the knowledge base
- `POST /api/ai_ops` — AI Ops plan-execute-replan
- `POST /api/log` — yukino-sentry report endpoint (the SDK `dsn`)
- `GET /api/metrics` — Prometheus exposition endpoint

## Notes

- Use the chat attachment button or `/knowledge` to upload a document. Uploads land in `FILE_DIR` and are indexed immediately (re-indexed on every startup).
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

`src/server/metrics.ts` caches its registry on `globalThis`, so bump `METRICS_VERSION` when the metric set changes and restart the server.

## Prompts and model behavior

| Feature     | Implementation and verification                                                                                                                                                                                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OnCall chat | [Chat pipeline](src/server/ai/pipelines/chat.ts) builds the system prompt and injects references and conversation memory. Review `tests/oncall-chat-protocol.smoke.ts` for stream events and fallback behavior.                                                                          |
| A2UI        | [Prompt builders](src/server/ai/a2ui/prompt.ts) assemble the catalog and examples. [Extraction](src/server/ai/a2ui/extract.ts) validates v0.9 messages. [Action handling](src/server/ai/a2ui/action.ts) returns in-place updates to the owning surface. Run `pnpm test a2ui`.            |
| AI Ops      | The [graph](src/server/ai/pipelines/plan-execute-replan/graph.ts) plans, executes and replans. A final optional UI pass can fail without losing the report. Run `pnpm test ai-ops-graph oncall-ops`.                                                                                     |
| DevFlow     | [Agent prompts](src/server/dev-flow/agents/prompts.ts) and [skill manifests](data/dev-flow-skills/) guide analysis. [Chat](src/server/dev-flow/agents/chat.ts) binds repository tools, evidence and history. Run `pnpm test dev-flow-skills dev-flow-analysis dev-flow-chat-resilience`. |

Use the implementation links for exact prompt text. Change examples in their builders and update the associated smoke tests when the message format changes.
