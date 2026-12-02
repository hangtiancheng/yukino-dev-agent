import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  TeamMemberUpdateSchema,
  deleteTeamMember,
  teamMemberView,
  updateTeamMember,
} from "@/server/dev-flow/team";
import { defineApiRoute } from "@/server/http/route";

async function repoExists(repoId: string): Promise<boolean> {
  const repo = await prisma.repository.findUnique({ where: { id: repoId } });
  return repo !== null;
}

async function PATCH(
  request: Request,
  routeParams: { id: string; memberId: string },
) {
  try {
    const { id, memberId } = routeParams;
    if (!(await repoExists(id))) {
      return fail(404, "repoNotFound");
    }

    const parsed = TeamMemberUpdateSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const outcome = await updateTeamMember(id, memberId, parsed.data);
    if (!outcome.ok) {
      return fail(404, "teamMemberNotFound");
    }
    return ok(teamMemberView(outcome.member));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

async function DELETE(
  _request: Request,
  routeParams: { id: string; memberId: string },
) {
  try {
    const { id, memberId } = routeParams;
    if (!(await repoExists(id))) {
      return fail(404, "repoNotFound");
    }

    const outcome = await deleteTeamMember(id, memberId);
    if (!outcome.ok) {
      return fail(404, "teamMemberNotFound");
    }
    return ok(teamMemberView(outcome.member));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute(
  { PATCH, DELETE },
  { params: ["id", "memberId"], cors: true },
);
