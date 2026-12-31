import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import {
  getRepoOrThrow,
  syncCheckout,
  workspaceStatus,
  WorkspaceError,
} from "@/server/dev-flow/workspace";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await getRepoOrThrow(id);
    return ok(await workspaceStatus(repo));
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

async function POST(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await getRepoOrThrow(id);
    const result = await syncCheckout(repo);
    return ok({
      path: result.path,
      branch: result.branch,
      commitSha: result.commitSha,
      cloned: result.cloned,
    });
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message, "gitFailed");
    }
    return failRaw(500, errorMessage(e), "gitFailed");
  }
}

export default defineApiRoute({ GET, POST }, { params: ["id"], cors: true });
