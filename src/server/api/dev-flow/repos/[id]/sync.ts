import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { RepoSyncSchema } from "@/server/dev-flow/schemas";
import { syncRepository } from "@/server/dev-flow/sync";
import { defineApiRoute } from "@/server/http/route";

async function POST(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const body: unknown = await request.json().catch(() => ({}));
    const parsed = RepoSyncSchema.safeParse(body);
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const synced = await syncRepository(id, parsed.data);
    return ok({ repoId: id, status: "completed", synced });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
