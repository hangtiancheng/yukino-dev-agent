import { config as loadEnv } from "dotenv";
import "dotenv/config";

let devFlowSecret = process.env.DEV_FLOW_SECRET ?? "";

function integer(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
) {
  if (!raw || !/^\d+$/.test(raw.trim())) {
    return fallback;
  }
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : fallback;
}

const devFlowContextWindowTokens = Number(
  process.env.DEV_FLOW_CONTEXT_WINDOW_TOKENS,
);

export const config = {
  oncallDatabaseUrl: process.env.ONCALL_DATABASE_URL ?? "",
  openai: {
    think: {
      model: process.env.OPENAI_THINK_MODEL ?? "deepseek-flash",
      apiKey: process.env.OPENAI_THINK_API_KEY ?? "",
      baseURL: process.env.OPENAI_THINK_BASE_URL ?? "https://api.deepseek.com",
    },
    quick: {
      model: process.env.OPENAI_QUICK_MODEL ?? "deepseek-flash",
      apiKey: process.env.OPENAI_QUICK_API_KEY ?? "",
      baseURL: process.env.OPENAI_QUICK_BASE_URL ?? "https://api.deepseek.com",
    },
  },
  anthropic: {
    think: {
      model: process.env.ANTHROPIC_THINK_MODEL ?? "deepseek-flash",
      apiKey: process.env.ANTHROPIC_THINK_API_KEY ?? "",
      baseURL:
        process.env.ANTHROPIC_THINK_BASE_URL ?? "https://api.anthropic.com",
    },
    quick: {
      model: process.env.ANTHROPIC_QUICK_MODEL ?? "deepseek-flash",
      apiKey: process.env.ANTHROPIC_QUICK_API_KEY ?? "",
      baseURL:
        process.env.ANTHROPIC_QUICK_BASE_URL ?? "https://api.anthropic.com",
    },
    thinking: process.env.ANTHROPIC_THINKING !== "false",
    maxOutputTokens: integer(
      process.env.ANTHROPIC_MAX_OUTPUT_TOKENS,
      8192,
      1,
      1000000,
    ),
  },
  openaiEmbedding: {
    model: process.env.OPENAI_EMBEDDING_MODEL ?? "qwen3.7-text-embedding-flash",
    apiKey: process.env.OPENAI_EMBEDDING_API_KEY ?? "",
    baseURL:
      process.env.OPENAI_EMBEDDING_BASE_URL ??
      "https://llm-8dz8bqpid4h81d8y.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
  },
  rerank: {
    apiKey: process.env.RERANK_API_KEY ?? "",
    url:
      process.env.RERANK_URL ??
      "https://dashscope.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank",
    model: process.env.RERANK_MODEL ?? "qwen3.7-text-rerank",
    timeoutMs: integer(process.env.RERANK_TIMEOUT_MS, 10000, 1, 300000),
    maxRetries: integer(process.env.RERANK_MAX_RETRIES, 2, 0, 10),
  },
  milvus: {
    uri: process.env.MILVUS_URI ?? "http://127.0.0.1:19530",
    token: process.env.MILVUS_TOKEN ?? "",
    collection: process.env.MILVUS_COLLECTION ?? "yukino_knowledge",
    analyzer: process.env.MILVUS_ANALYZER ?? "standard",
  },
  database: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://yukino:yukino@localhost:5432/yukino_agent",
  },
  mcpUrl: process.env.MCP_URL ?? "",
  mcpToken: process.env.MCP_TOKEN ?? "",
  logTopicRegion: process.env.LOG_TOPIC_REGION ?? "",
  logTopicId: process.env.LOG_TOPIC_ID ?? "",
  oncallAdminToken: process.env.ONCALL_ADMIN_TOKEN ?? "",
  alertSourcesJson: process.env.ALERT_SOURCES ?? "",
  fileDir: process.env.FILE_DIR ?? "./data/docs",
  prometheusBaseUrl: process.env.PROMETHEUS_BASE_URL ?? "http://127.0.0.1:9090",
  langfuse: {
    publicKey: process.env.LANGFUSE_PUBLIC_KEY ?? "",
    secretKey: process.env.LANGFUSE_SECRET_KEY ?? "",
    baseUrl: process.env.LANGFUSE_BASE_URL ?? "https://cloud.langfuse.com",
  },
  provider: (process.env.LLM_PROVIDER ?? "openai") as "openai" | "anthropic",
  embeddingProvider: (process.env.EMBEDDING_PROVIDER ?? "openai") as "openai",
  github: {
    token: process.env.GITHUB_TOKEN?.trim() ?? "",
    ghToken: process.env.GH_TOKEN?.trim() ?? "",
    useCli: process.env.DEV_FLOW_USE_GH_CLI === "true",
    apiBaseUrl: process.env.GITHUB_API_BASE_URL ?? "https://api.github.com",
    additionalApiBases: (process.env.GITHUB_ALLOWED_API_BASES ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    webhookSecret: process.env.GITHUB_WEBHOOK_SECRET ?? "",
  },
  devFlow: {
    get secret() {
      // Pick up first-time setup without rotating a key already in use.
      if (devFlowSecret.trim().length < 32) {
        const file = loadEnv({ processEnv: {}, quiet: true }).parsed;
        devFlowSecret = file?.DEV_FLOW_SECRET ?? devFlowSecret;
      }
      return devFlowSecret;
    },
    contextWindowTokens:
      Number.isSafeInteger(devFlowContextWindowTokens) &&
      devFlowContextWindowTokens >= 4_096
        ? devFlowContextWindowTokens
        : 27_000,
    autoSync: {
      enabled: process.env.DEV_FLOW_AUTO_SYNC_ENABLED === "true",
      intervalSeconds: integer(
        process.env.DEV_FLOW_AUTO_SYNC_INTERVAL_SECONDS,
        900,
        30,
        2147483,
      ),
      limit: integer(process.env.DEV_FLOW_AUTO_SYNC_LIMIT, 30, 1, 100),
    },
    feedback: {
      feishuWebhookUrl: process.env.DEV_FLOW_FEISHU_WEBHOOK_URL ?? "",
      traceBaseUrl: process.env.DEV_FLOW_FEEDBACK_TRACE_BASE_URL ?? "",
    },
    workspace: {
      localRoot: process.env.DEV_FLOW_LOCAL_ROOT?.trim() ?? "",
      checkoutDir:
        process.env.DEV_FLOW_REPO_CHECKOUT_DIR ?? "./data/workspaces",
      gitTimeoutMs: integer(
        process.env.DEV_FLOW_GIT_TIMEOUT_MS,
        180000,
        1,
        1800000,
      ),
      maxFileBytes: integer(
        process.env.DEV_FLOW_MAX_FILE_BYTES,
        300000,
        1,
        16777216,
      ),
      maxScanFiles: integer(
        process.env.DEV_FLOW_MAX_SCAN_FILES,
        2000,
        1,
        100000,
      ),
    },
  },
} as const;

export const MEMORY_WINDOW_SIZE = 6;
export const MEMORY_SUMMARY_ENABLED =
  process.env.MEMORY_SUMMARY_ENABLED !== "false";
