import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  TeamMemberCreateSchema,
  createTeamMember,
  listTeamMembers,
  teamMemberView,
} from "@/server/dev-flow/team";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    const members = await listTeamMembers(id);
    return ok(members.map(teamMemberView));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

async function POST(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }

    const parsed = TeamMemberCreateSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const outcome = await createTeamMember(id, parsed.data);
    if (!outcome.ok) {
      if (outcome.error === "duplicate") {
        return fail(409, "teamMemberExists");
      }
      return fail(404, "teamMemberNotFound");
    }
    return ok(teamMemberView(outcome.member), 201);
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET, POST }, { params: ["id"], cors: true });
