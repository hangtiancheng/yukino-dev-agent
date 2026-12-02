import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  getRepoMemoryOverview,
  mergeThreadMemory,
  MemoryRepoQuerySchema,
} from "@/server/dev-flow/memory";
import { defineApiRoute } from "@/server/http/route";

async function resolveRepoId(request: Request): Promise<string | null> {
  const url = new URL(request.url);
  const fromQuery = MemoryRepoQuerySchema.safeParse(
    Object.fromEntries(url.searchParams),
  );
  if (fromQuery.success) {
    return fromQuery.data.repoId;
  }
  const body: unknown = await request.json().catch(() => null);
  const fromBody = MemoryRepoQuerySchema.safeParse(body);
  return fromBody.success ? fromBody.data.repoId : null;
}

async function GET(request: Request) {
  try {
    const repoId = await resolveRepoId(request);
    if (!repoId) {
      return fail(400, "repoIdQueryRequired");
    }
    const repo = await prisma.repository.findUnique({ where: { id: repoId } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    return ok(await getRepoMemoryOverview(repoId));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

async function PUT(request: Request) {
  try {
    const repoId = await resolveRepoId(request);
    if (!repoId) {
      return fail(400, "repoIdQueryRequired");
    }
    const repo = await prisma.repository.findUnique({ where: { id: repoId } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    return ok(await mergeThreadMemory(repoId));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET, PUT }, { cors: true });
