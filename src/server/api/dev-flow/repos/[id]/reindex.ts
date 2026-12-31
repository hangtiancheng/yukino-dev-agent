import { prisma } from "@/server/db";
import { indexRepositoryContent } from "@/server/dev-flow/content-index";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

async function POST(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    const result = await indexRepositoryContent(id);
    return ok(result);
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
