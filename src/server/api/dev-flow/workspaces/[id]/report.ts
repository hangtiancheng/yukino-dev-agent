import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  PermissionError,
  requirePermission,
  writeAuditLog,
} from "@/server/dev-flow/permissions";
import {
  MultiRepoReportSchema,
  WorkspaceError,
  generateMultiRepoReport,
} from "@/server/dev-flow/workspaces";
import { defineApiRoute } from "@/server/http/route";

async function POST(request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  const parsed = MultiRepoReportSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "invalidRequest", {
      detail: parsed.error.issues.map((i) => i.message).join(", "),
    });
  }

  let user;
  try {
    user = await requirePermission("agent:run");
  } catch (e) {
    if (e instanceof PermissionError) {
      return failRaw(403, e.message);
    }
    return failRaw(500, errorMessage(e));
  }

  try {
    const result = await generateMultiRepoReport({
      workspaceId: id,
      ...parsed.data,
    });
    await writeAuditLog({
      user,
      action: "workspace.multi_repo_report",
      targetType: "workspace",
      targetId: id,
      requestJson: parsed.data,
      resultJson: {
        metrics: result.metrics,
        generationMode: result.generationMode,
        repoReportsTriggered: result.repoReportsTriggered,
      },
    }).catch((err: unknown) => {
      console.warn(
        "[dev_flow:audit] failed to record workspace.multi_repo_report:",
        err instanceof Error ? err.message : String(err),
      );
    });
    return ok(result);
  } catch (e) {
    if (e instanceof WorkspaceError) {
      if (e.code === "notFound") {
        return fail(404, "workspaceNotFound");
      }
      if (e.code === "noRepos") {
        return fail(400, "workspaceNoRepos");
      }
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
