# Deployment and operations

## Before exposing the app

OnCall and DevFlow share a single tenant. Visitors can view conversations, synced data, files, operational traces and feedback. They can start paid model work, upload documents, connect and delete repositories, and change shared state. The demo role is shared. Put the entire deployment behind your access gateway, restrict origins and apply per-client quotas at the proxy. Keep production data out of public demos.

Use a separate PostgreSQL database and Milvus collection per deployment. Back up PostgreSQL, the collection, uploaded files and the deployment secret together. Store credentials outside Git. The sample database URL is for local development. Set a restricted `ONCALL_DATABASE_URL` for the optional SQL tool. Leave it blank to disable that tool.

| Setting                                                           | Operator action                                                                                                                                                                                                                             |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ONCALL_ADMIN_TOKEN`                                              | Set a random token for prompt, skill and MCP changes and connection checks, knowledge reindex/delete and DevFlow draft execution. Supply it via `x-admin-token` or Bearer authorization. Missing server configuration denies these actions. |
| `DEV_FLOW_SECRET`                                                 | Generate with `openssl rand -hex 32` before storing any repository credentials. Keep the same value across instances. Changing it requires re-entering the affected tokens.                                                                 |
| `GITHUB_API_BASE_URL`, `GITHUB_TOKEN`                             | The default endpoint alone receives the fallback token. Grant the minimum permissions for your repositories. Use a read-only token unless confirmed writes are needed.                                                                      |
| `GITHUB_ALLOWED_API_BASES`                                        | Comma-separated exact HTTPS enterprise API roots including path, e.g. `https://git.example.org/api/v3`. Configure a separate repository token for private enterprise data.                                                                  |
| `GITHUB_WEBHOOK_SECRET`                                           | Match the GitHub webhook secret. Only signed raw payloads are accepted. Configure the webhook for `/api/dev-flow/webhooks/github`.                                                                                                          |
| `DEV_FLOW_LOCAL_ROOT`                                             | Local attachment is disabled until set. Use an existing directory containing only worktrees every visitor may inspect. CodeGraph writes its SQLite index beside the checkout.                                                               |
| `DEV_FLOW_REPO_CHECKOUT_DIR`                                      | Use dedicated persistent storage for managed clones. A custom parent must already exist within this root. Repository deletion removes its managed checkout. Local worktrees are retained.                                                   |
| `FILE_DIR`                                                        | Use a persistent, writable document directory. Seed the [runbook](../data/docs/alert-handling-guide.md). Same-name uploads replace documents. Do not store secrets here.                                                                    |
| `MCP_URL`, `MCP_TOKEN`                                            | Configure a trusted log server. Leave the URL blank to disable the built-in connection. Set both `LOG_TOPIC_REGION` and `LOG_TOPIC_ID` to supply topic context.                                                                             |
| `ALERT_SOURCES`, `PROMETHEUS_BASE_URL`                            | Configure the JSON source list using [the alert source schema](../src/server/ai/alerts.ts) or use the default Prometheus endpoint.                                                                                                          |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | Enable tracing only where incident data can be processed. Review the same data boundary before configuring the Feishu feedback webhook.                                                                                                     |

## Verification

Run `pnpm` from the repository root to list commands.

| Command                                           | Scope and prerequisites                                                                                                                                                                                           |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`, `pnpm db:setup` | Frozen install, then push the schema and generate Prisma. Use a new development database. Review schema changes before using an existing database.                                                                |
| `pnpm check`                                      | Generate and validate Prisma, check the route reference, typecheck, lint, verify formatting and run the offline suite.                                                                                            |
| `pnpm lint:fix`, `pnpm fmt`                       | Rewrite lint or formatting issues. The staged hook formats staged files only.                                                                                                                                     |
| `pnpm test`, `pnpm test:offline`                  | Discover offline smoke suites. Run one with `pnpm test chunking`. The default suite uses `.env.test` and skips opt-in live sections.                                                                              |
| `pnpm run ci`                                     | Run checks, build and verify startup with stalled indexing.                                                                                                                                                       |
| `pnpm test:pg`                                    | Exercise database round trips, cascades, workflow graph data, memory and chat persistence. Use a disposable schema initialized with `pnpm db:setup`.                                                              |
| `pnpm test:runtime`                               | Target an isolated running app via `APP_URL` (default `http://127.0.0.1:3000`). Checks SSR, API method handling, invalid inputs, admin gates and SSE.                                                             |
| `pnpm test:mobile`                                | Same server. Install Chromium once with `pnpm exec playwright install chromium --only-shell`. Checks every page at two portrait widths and one landscape width. Seed a repository to exercise the history dialog. |
| `pnpm test:milvus`                                | Use an isolated empty collection, a running Milvus instance and a valid embedding key. The test writes and removes fixture rows.                                                                                  |
| `pnpm test:integration`                           | Runs the PostgreSQL, startup, runtime and Milvus checks in sequence. Build and start the test server first.                                                                                                       |
| `AI_OPS_SMOKE_LIVE=1 pnpm test ai-ops-graph`      | Opt in to live model and tool calls. Check provider cost and data access first.                                                                                                                                   |

## Request and storage limits

The default request limit is 2 MiB including JSON. GitHub webhooks accept 25 MiB. Uploads have a separate 64 KiB multipart allowance in addition to the file limit. Use matching proxy limits. OnCall accepts 50 MiB of UTF-8 text or Markdown and up to 12 MiB per PDF or DOCX. DevFlow accepts up to 5 MiB per file. Binary extraction caps text at four million characters, PDFs at 500 pages and DOCX at 10,000 entries and 64 MiB expanded.

Keep SSE response buffering disabled. OnCall and DevFlow chat use named events. AI Ops streams JSON in data frames. A closed connection can leave a run completing in the background. Check run history before retrying a diagnosis. Review the target and content of a pending draft before execution. A report draft records a local result only. If a GitHub request times out, verify the remote state before creating a replacement.

## Failure recovery

1. Check `GET /api/config_check` and `GET /api/ready`. The readiness probe can return 503 while a core dependency is unavailable. Check connectivity from the Nitro host.
2. Missing or failing embeddings degrade retrieval to BM25. After a provider failure the next request after 60 seconds may retry. A new BM25-only collection uses a 1024-wide placeholder. On dimension mismatch, choose a fresh `MILVUS_COLLECTION`, reindex the OnCall files and rebuild each DevFlow index from original documents and checkouts. Retain the previous collection until retrieval has been verified.
3. For a failed checkout refresh, verify the remote, branch and local changes. Resolve divergence manually. Refresh uses a fast-forward merge. Never delete a local working tree to recover a managed clone.
4. Compare the [alert rules](../prometheus.rules.yml) with the runbook. Confirm recovery over multiple scrapes, then record the evidence, cause and remaining risks.
