import { prisma } from "@/server/db";
import {
  contentScopeFilter,
  mapSimilarHits,
} from "@/server/dev-flow/content-index";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { scopedRetrieve } from "@/server/dev-flow/search";
import { defineApiRoute } from "@/server/http/route";

const SIMILAR_TOP_K = 5;

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const issue = await prisma.issue.findUnique({ where: { id } });
    if (!issue) {
      return fail(404, "issueNotFound");
    }
    const repo = await prisma.repository.findUnique({
      where: { id: issue.repoId },
    });
    if (!repo) {
      return fail(404, "repoNotFound");
    }

    const query = `${issue.title}\n${issue.body ?? ""}`;
    let docs;
    try {
      docs = await scopedRetrieve(
        query,
        SIMILAR_TOP_K + 1,
        contentScopeFilter(issue.repoId, "issue"),
      );
    } catch {
      return fail(503, "vectorSearchUnavailable");
    }
    return ok(
      mapSimilarHits(docs, {
        repoFullName: repo.fullName,
        excludeItemId: issue.id,
        limit: SIMILAR_TOP_K,
      }),
    );
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
