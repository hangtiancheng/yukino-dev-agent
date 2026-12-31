import { probeAlertSources } from "@/server/ai/alerts";
import { getInitialKnowledgeIndex } from "@/server/ai/pipelines/knowledge-index";
import { config } from "@/server/config";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";
import { count as milvusCount } from "@/server/milvus/client";

type BaseCheckName =
  | "database"
  | "vectorStore"
  | "embedding"
  | "llm"
  | "rerank"
  | "prometheus"
  | "mcp";

interface CheckResult {
  name: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => {
        reject(new Error(`probe timed out after ${ms}ms`));
      }, ms),
    ),
  ]);
}

async function check(
  name: BaseCheckName,
  fn: () => Promise<{ ok: boolean; detail: string }>,
): Promise<CheckResult> {
  const started = Date.now();
  try {
    const res = await fn();
    return {
      name,
      ok: res.ok,
      latencyMs: Date.now() - started,
      detail: res.detail,
    };
  } catch (e) {
    return {
      name,
      ok: false,
      latencyMs: Date.now() - started,
      detail: e instanceof Error ? e.message.slice(0, 200) : String(e),
    };
  }
}

async function GET() {
  const t = getTranslations("api.oncall");

  if (getInitialKnowledgeIndex()) {
    return Response.json(
      {
        message: t("readinessDegraded"),
        data: {
          status: "degraded",
          checks: [
            {
              name: "knowledgeIndex",
              ok: false,
              latencyMs: 0,
              detail: "initial knowledge indexing in progress",
            },
          ],
        },
      },
      { status: 503 },
    );
  }

  const database = await check("database", async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, detail: "postgresql reachable" };
  });
  const vectorStore = await check("vectorStore", async () => {
    await withTimeout(milvusCount(), 16_000);
    return {
      ok: true,
      detail: `collection ${config.milvus.collection} loaded`,
    };
  });
  const embedding = await check("embedding", async () => {
    return {
      ok: config.openaiEmbedding.apiKey !== "",
      detail:
        config.openaiEmbedding.apiKey !== ""
          ? config.openaiEmbedding.model
          : t("readinessUnconfigured"),
    };
  });
  const llm = await check("llm", async () => {
    const key =
      config.provider === "anthropic"
        ? config.anthropic.quick.apiKey
        : config.openai.quick.apiKey;
    return {
      ok: key !== "",
      detail:
        key !== "" ? t("readinessConfigured") : t("readinessUnconfigured"),
    };
  });
  const rerank = await check("rerank", async () => {
    return {
      ok: config.rerank.apiKey !== "",
      detail:
        config.rerank.apiKey !== ""
          ? config.rerank.model
          : t("readinessDisabled"),
    };
  });
  const prometheus = await check("prometheus", async () => {
    const res = await fetch(`${config.prometheusBaseUrl}/-/ready`, {
      signal: AbortSignal.timeout(4000),
    });
    return { ok: res.ok, detail: `HTTP ${res.status}` };
  });
  const mcp = await check("mcp", async () => {
    if (config.mcpUrl === "") {
      return { ok: true, detail: t("readinessUnconfigured") };
    }
    const res = await fetch(config.mcpUrl, {
      signal: AbortSignal.timeout(3000),
    });
    return { ok: true, detail: `HTTP ${res.status}` };
  });
  const alertProbes = await probeAlertSources(3000);
  const alertChecks: CheckResult[] = await Promise.all(
    Object.entries(alertProbes).map(async ([name, probe]) => {
      const res = await probe();
      return {
        name,
        ok: res.ok,
        latencyMs: res.latencyMs ?? 0,
        detail: res.detail ?? "",
      };
    }),
  );

  const results: CheckResult[] = [
    database,
    vectorStore,
    embedding,
    llm,
    rerank,
    prometheus,
    mcp,
    ...alertChecks,
  ];
  const coreOk = database.ok && vectorStore.ok;
  return Response.json(
    {
      message: coreOk ? "OK" : t("readinessDegraded"),
      data: { status: coreOk ? "ready" : "degraded", checks: results },
    },
    { status: coreOk ? 200 : 503 },
  );
}

export default defineApiRoute({ GET });
