import { z } from "zod/v4";

import { prisma } from "@/server/db";
import {
  countContentByType,
  indexRepositoryContent,
} from "@/server/dev-flow/content-index";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

const PostSchema = z.object({ repoId: z.string().min(1) });

async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const repoId = url.searchParams.get("repoId");
    if (!repoId) {
      return fail(400, "repoIdQueryRequired");
    }
    const repo = await prisma.repository.findUnique({ where: { id: repoId } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    const started = Date.now();
    const chunksByType = await countContentByType(repoId);
    return ok({
      repoId,
      chunksByType,
      durationMs: Date.now() - started,
    });
  } catch {
    return fail(503, "vectorSearchUnavailable");
  }
}

async function POST(request: Request) {
  try {
    const parsed = PostSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const { repoId } = parsed.data;
    const repo = await prisma.repository.findUnique({ where: { id: repoId } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    const result = await indexRepositoryContent(repoId);
    return ok(result);
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET, POST }, { cors: true });
