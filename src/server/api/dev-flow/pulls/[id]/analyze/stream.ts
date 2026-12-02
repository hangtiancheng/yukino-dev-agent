import { prisma } from "@/server/db";
import {
  reviewPull,
  type AnalysisProvenance,
} from "@/server/dev-flow/agents/analysis";
import { analysisStreamFrames } from "@/server/dev-flow/analyze-stream";
import { errorMessage, failRaw } from "@/server/dev-flow/http";
import type { PRReview } from "@/server/dev-flow/schemas";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";
import { eventStream } from "@/server/http/sse";

async function POST(_request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  let pr: {
    number: number;
    title: string;
    state: string;
    _count: { files: number; reviewComments: number };
  } | null = null;
  try {
    pr = await prisma.pullRequest.findUnique({
      where: { id },
      select: {
        number: true,
        title: true,
        state: true,
        _count: { select: { files: true, reviewComments: true } },
      },
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
  if (!pr) {
    return failRaw(404, `Pull request ${id} not found`);
  }

  const t = getTranslations("devFlow.analyzeStream");
  return eventStream(async ({ event }) => {
    for await (const frame of analysisStreamFrames<
      PRReview & AnalysisProvenance
    >({
      contextDetail: t("contextPull", {
        number: pr.number,
        title: pr.title,
        files: pr._count.files,
        comments: pr._count.reviewComments,
      }),
      rulesDetail: t("rulesNote"),
      llmDetail: (mode) => (mode === "llm" ? t("llmUsed") : t("llmSkipped")),
      mergeDetail: (record) =>
        record.result.generationMode === "llm"
          ? t("mergedLlm", { id: record.id })
          : t("mergedDeterministic", { id: record.id }),
      run: () => reviewPull(id),
    })) {
      event(frame.event, frame.data);
    }
  });
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
