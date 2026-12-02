import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  MemorySearchQuerySchema,
  searchRepoMemory,
} from "@/server/dev-flow/memory";
import { defineApiRoute } from "@/server/http/route";

async function GET(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    const parsed = MemorySearchQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const query = parsed.data.q.trim();
    const results =
      query === "" ? [] : await searchRepoMemory(id, query, parsed.data.limit);
    return ok({ query, results, resultCount: results.length });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
