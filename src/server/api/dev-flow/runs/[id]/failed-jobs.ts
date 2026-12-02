import { prisma } from "@/server/db";
import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

interface JobShape {
  name?: string;
  conclusion?: string | null;
  steps?: { name?: string; conclusion?: string | null }[];
}

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const run = await prisma.workflowRun.findUnique({ where: { id } });
    if (!run) {
      return failRaw(404, "Workflow run not found");
    }
    const jobs = Array.isArray(run.jobs) ? (run.jobs as JobShape[]) : [];
    const failedJobs = jobs
      .filter((job) => job.conclusion === "failure")
      .map((job) => ({
        ...job,
        failed_steps: (job.steps ?? []).filter(
          (step) => step.conclusion === "failure",
        ),
      }));
    return ok({ runId: run.id, workflow: run.name, failed_jobs: failedJobs });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
