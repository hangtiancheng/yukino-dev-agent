import { z } from "zod/v4";

import { GraphSearchQuerySchema } from "@/lib/dev-flow/codegraph-types";
import { indexCodeGraph, searchCodeGraph } from "@/server/dev-flow/code-graph";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { WorkspaceError } from "@/server/dev-flow/workspace";
import { defineApiRoute } from "@/server/http/route";

const IndexBodySchema = z
  .object({ action: z.enum(["rebuild", "sync"]) })
  .strict();

async function GET(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const parsed = GraphSearchQuerySchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) {
      return fail(400, "invalidQuery", {
        detail: parsed.error.issues[0]?.message ?? "invalid parameters",
      });
    }
    return ok(await searchCodeGraph(id, parsed.data));
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

async function POST(request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  const parsed = IndexBodySchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "invalidRequest", {
      detail: "action must be rebuild or sync",
    });
  }
  try {
    return ok(await indexCodeGraph(id, parsed.data.action));
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET, POST }, { params: ["id"], cors: true });
