import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  PermissionError,
  requirePermission,
  writeAuditLog,
} from "@/server/dev-flow/permissions";
import {
  WorkspaceCreateSchema,
  WorkspaceError,
  createWorkspace,
  listWorkspaces,
} from "@/server/dev-flow/workspaces";
import { defineApiRoute } from "@/server/http/route";

async function GET() {
  try {
    await requirePermission("repo:read");
    const items = await listWorkspaces();
    return ok(items);
  } catch (e) {
    if (e instanceof PermissionError) {
      return failRaw(403, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

async function POST(request: Request) {
  const parsed = WorkspaceCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "invalidRequest", {
      detail: parsed.error.issues.map((i) => i.message).join(", "),
    });
  }

  let user;
  try {
    user = await requirePermission("settings:manage");
  } catch (e) {
    if (e instanceof PermissionError) {
      return failRaw(403, e.message);
    }
    return failRaw(500, errorMessage(e));
  }

  try {
    const workspace = await createWorkspace(parsed.data);
    await writeAuditLog({
      user,
      action: "workspace.create",
      targetType: "workspace",
      targetId: workspace.id,
      requestJson: parsed.data,
    }).catch((err: unknown) => {
      console.warn(
        "[dev_flow:audit] failed to record workspace.create:",
        err instanceof Error ? err.message : String(err),
      );
    });
    return ok(workspace, 201);
  } catch (e) {
    if (e instanceof WorkspaceError) {
      if (e.code === "nameTaken") {
        return fail(409, "workspaceNameTaken");
      }
      if (e.code === "reposMissing") {
        return fail(404, "workspaceReposMissing", {
          repos: e.missingRepoIds.join(", "),
        });
      }
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET, POST }, { cors: true });
