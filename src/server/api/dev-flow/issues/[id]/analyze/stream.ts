import { prisma } from "@/server/db";
import {
  analyzeIssue,
  type AnalysisProvenance,
} from "@/server/dev-flow/agents/analysis";
import { analysisStreamFrames } from "@/server/dev-flow/analyze-stream";
import { errorMessage, failRaw } from "@/server/dev-flow/http";
import type { IssueAnalysis } from "@/server/dev-flow/schemas";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";
import { eventStream } from "@/server/http/sse";

async function POST(_request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  let issue: {
    number: number;
    title: string;
    state: string;
    labels: string[];
    assignees: string[];
  } | null = null;
  try {
    issue = await prisma.issue.findUnique({
      where: { id },
      select: {
        number: true,
        title: true,
        state: true,
        labels: true,
        assignees: true,
      },
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
  if (!issue) {
    return failRaw(404, `Issue ${id} not found`);
  }

  const t = getTranslations("devFlow.analyzeStream");
  return eventStream(async ({ event }) => {
    for await (const frame of analysisStreamFrames<
      IssueAnalysis & AnalysisProvenance
    >({
      contextDetail: t("contextIssue", {
        number: issue.number,
        title: issue.title,
        state: issue.state,
        labels: issue.labels.length,
        assignees: issue.assignees.length,
      }),
      rulesDetail: t("rulesNote"),
      llmDetail: (mode) => (mode === "llm" ? t("llmUsed") : t("llmSkipped")),
      mergeDetail: (record) =>
        record.result.generationMode === "llm"
          ? t("mergedLlm", { id: record.id })
          : t("mergedDeterministic", { id: record.id }),
      run: () => analyzeIssue(id),
    })) {
      event(frame.event, frame.data);
    }
  });
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
