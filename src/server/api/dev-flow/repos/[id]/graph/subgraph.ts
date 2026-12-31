import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  SubgraphQuerySchema,
  fetchSubgraph,
} from "@/server/dev-flow/knowledge-graph";
import { defineApiRoute } from "@/server/http/route";

async function GET(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }

    const query = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = SubgraphQuerySchema.safeParse(query);
    if (!parsed.success) {
      return fail(400, "invalidQuery", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    return ok(await fetchSubgraph(id, parsed.data));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
