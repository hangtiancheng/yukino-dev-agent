import { requireOncallAdmin } from "@/server/ai/admin";
import {
  deleteDraft,
  DraftStateError,
  executeDraft,
  rejectDraft,
} from "@/server/dev-flow/drafts";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  PermissionError,
  requirePermission,
  writeAuditLog,
} from "@/server/dev-flow/permissions";
import { DraftActionSchema } from "@/server/dev-flow/schemas";
import { defineApiRoute } from "@/server/http/route";

async function PATCH(request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  const parsed = DraftActionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "invalidRequest", {
      detail: parsed.error.issues.map((i) => i.message).join(", "),
    });
  }
  const action = parsed.data.action;

  if (action === "execute") {
    const denied = requireOncallAdmin(request);
    if (denied) {
      return denied === "not_configured"
        ? failRaw(403, "Draft execution requires ONCALL_ADMIN_TOKEN")
        : failRaw(401, "Invalid admin token");
    }
  }
  let user;
  try {
    user = await requirePermission("draft:approve");
  } catch (e) {
    if (e instanceof PermissionError) {
      await writeAuditLog({
        action: `draft:${action}`,
        targetType: "action_draft",
        targetId: id,
        status: "denied",
      }).catch(() => {
        // audit write failure must not mask the 403 response
      });
      return failRaw(403, e.message);
    }
    return failRaw(500, errorMessage(e));
  }

  try {
    const draft =
      action === "execute" ? await executeDraft(id) : await rejectDraft(id);
    await writeAuditLog({
      user,
      repoId: draft.repoId,
      action: `draft:${action}`,
      targetType: draft.targetType ?? "action_draft",
      targetId: draft.id,
      status: draft.status === "failed" ? "failed" : "success",
      resultJson: {
        status: draft.status,
        executionResult: draft.executionResult ?? null,
        errorMessage: draft.errorMessage ?? null,
      },
    }).catch((e: unknown) => {
      console.warn(
        "[dev_flow:audit] failed to record draft action:",
        e instanceof Error ? e.message : String(e),
      );
    });
    return ok({
      id: draft.id,
      status: draft.status,
      executionResult: draft.executionResult,
      errorMessage: draft.errorMessage,
    });
  } catch (e) {
    return failRaw(
      e instanceof DraftStateError ? e.status : 500,
      errorMessage(e),
    );
  }
}

async function DELETE(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    await deleteDraft(id);
    return ok({ deleted: id });
  } catch (e) {
    return failRaw(
      e instanceof DraftStateError ? e.status : 500,
      errorMessage(e),
    );
  }
}

export default defineApiRoute(
  { PATCH, DELETE },
  { params: ["id"], cors: "admin" },
);
