import { z } from "zod/v4";

import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  getRepoOrThrow,
  requireCheckout,
  searchCode,
  WorkspaceError,
} from "@/server/dev-flow/workspace";
import { defineApiRoute } from "@/server/http/route";

const CodeSearchSchema = z.object({
  query: z.string().min(1).max(500),
  path: z.string().max(500).optional(),
  limit: z.number().int().min(1).max(50).default(12),
});

async function POST(request: Request, routeParams: { id: string }) {
  const { id } = routeParams;
  const parsed = CodeSearchSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "invalidRequest", {
      detail: parsed.error.issues.map((i) => i.message).join(", "),
    });
  }
  try {
    const repo = await getRepoOrThrow(id);
    const checkout = await requireCheckout(repo);
    const hits = await searchCode(
      checkout,
      parsed.data.query,
      parsed.data.path,
      parsed.data.limit,
    );
    return ok({ query: parsed.data.query, count: hits.length, hits });
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
