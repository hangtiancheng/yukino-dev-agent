import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const run = await prisma.agentWorkflowRun.findUnique({
      where: { id },
      include: {
        tasks: { orderBy: { startedAt: "asc" } },
        repo: { select: { fullName: true } },
      },
    });
    if (!run) {
      return fail(404, "workflowRunNotFound");
    }
    return ok({
      id: run.id,
      repoId: run.repoId,
      repoFullName: run.repo?.fullName ?? null,
      goal: run.goal,
      status: run.status,
      spec: run.specJson,
      observation: run.observationJson,
      finalAnswer: run.finalAnswer,
      metrics: run.metrics,
      createdAt: run.createdAt,
      completedAt: run.completedAt,
      tasks: run.tasks.map((task) => ({
        id: task.id,
        taskId: task.taskId,
        agentName: task.agentName,
        taskType: task.taskType,
        claim: task.claimJson,
        result: task.resultJson,
        status: task.status,
        error: task.error,
        startedAt: task.startedAt,
        completedAt: task.completedAt,
      })),
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
