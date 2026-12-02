import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  getRepoOrThrow,
  readCodeFile,
  requireCheckout,
  WorkspaceError,
} from "@/server/dev-flow/workspace";
import { defineApiRoute } from "@/server/http/route";

function intParam(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : undefined;
}

async function GET(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await getRepoOrThrow(id);
    const url = new URL(request.url);
    const relPath = url.searchParams.get("path");
    if (!relPath) {
      return fail(400, "pathRequired");
    }
    const checkout = await requireCheckout(repo);
    const file = await readCodeFile(checkout, relPath, {
      startLine: intParam(url.searchParams.get("startLine")),
      lineCount: intParam(url.searchParams.get("lineCount")),
    });
    return ok(file);
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
