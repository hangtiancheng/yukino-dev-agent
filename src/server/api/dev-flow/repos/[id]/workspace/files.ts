import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import {
  getRepoOrThrow,
  listFiles,
  requireCheckout,
  WorkspaceError,
} from "@/server/dev-flow/workspace";
import { defineApiRoute } from "@/server/http/route";

async function GET(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await getRepoOrThrow(id);
    const url = new URL(request.url);
    const relPath = url.searchParams.get("path") ?? ".";
    const limitRaw = Number.parseInt(
      url.searchParams.get("limit") ?? "200",
      10,
    );
    const checkout = await requireCheckout(repo);
    const entries = await listFiles(
      checkout,
      relPath,
      Number.isFinite(limitRaw) ? limitRaw : 200,
      { recursive: url.searchParams.get("recursive") !== "false" },
    );
    return ok({ path: relPath, count: entries.length, entries });
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
