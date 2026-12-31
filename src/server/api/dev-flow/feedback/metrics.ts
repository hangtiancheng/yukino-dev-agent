import { feedbackMetrics } from "@/server/dev-flow/feedback";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const repoId = url.searchParams.get("repoId");
    if (!repoId) {
      return fail(400, "repoIdRequired");
    }
    return ok(await feedbackMetrics(repoId));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { cors: true });
