import { prisma } from "@/server/db";
import {
  debugRun,
  type AnalysisProvenance,
} from "@/server/dev-flow/agents/analysis";
import { analysisStreamFrames } from "@/server/dev-flow/analyze-stream";
import { errorMessage, failRaw } from "@/server/dev-flow/http";
import type { CIDebug } from "@/server/dev-flow/schemas";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";
import { eventStream } from "@/server/http/sse";

async function POST(_request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  let run: {
    name: string;
    status: string;
    conclusion: string | null;
    logsText: string | null;
    jobs: unknown;
  } | null = null;
  try {
    run = await prisma.workflowRun.findUnique({
      where: { id },
      select: {
        name: true,
        status: true,
        conclusion: true,
        logsText: true,
        jobs: true,
      },
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
  if (!run) {
    return failRaw(404, `Workflow run ${id} not found`);
  }

  const t = getTranslations("devFlow.analyzeStream");
  const jobsCount = Array.isArray(run.jobs) ? run.jobs.length : 0;
  const logChars = (run.logsText ?? "").length;
  return eventStream(async ({ event }) => {
    for await (const frame of analysisStreamFrames<
      CIDebug & AnalysisProvenance
    >({
      contextDetail: t("contextRun", {
        name: run.name,
        status: run.status,
        conclusion: run.conclusion ?? "-",
        jobs: jobsCount,
        logChars,
      }),
      rulesDetail: t("rulesNote"),
      llmDetail: (mode) => (mode === "llm" ? t("llmUsed") : t("llmSkipped")),
      mergeDetail: (record) =>
        record.result.generationMode === "llm"
          ? t("mergedLlm", { id: record.id })
          : t("mergedDeterministic", { id: record.id }),
      run: () => debugRun(id),
    })) {
      event(frame.event, frame.data);
    }
  });
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
