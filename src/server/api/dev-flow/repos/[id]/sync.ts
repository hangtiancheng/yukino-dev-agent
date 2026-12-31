import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { RepoSyncSchema } from "@/server/dev-flow/schemas";
import { RepositorySyncError, syncRepository } from "@/server/dev-flow/sync";
import { optionalJson } from "@/server/http/body";
import { defineApiRoute } from "@/server/http/route";

async function POST(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const body: unknown = await optionalJson(request);
    const parsed = RepoSyncSchema.safeParse(body);
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const synced = await syncRepository(id, parsed.data);
    return ok({
      repoId: id,
      status: synced.warning ? "partial" : "completed",
      synced,
    });
  } catch (e) {
    if (e instanceof RepositorySyncError) {
      return failRaw(424, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
