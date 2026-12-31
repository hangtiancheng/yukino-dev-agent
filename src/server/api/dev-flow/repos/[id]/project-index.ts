import { z } from "zod/v4";

import { prisma } from "@/server/db";
import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import {
  getProjectIndexState,
  indexProject,
} from "@/server/dev-flow/project-index";
import { ProjectIndexSnoozeSchema } from "@/server/dev-flow/schemas";
import { getRepoOrThrow, WorkspaceError } from "@/server/dev-flow/workspace";
import { optionalJson } from "@/server/http/body";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await getRepoOrThrow(id);
    const state = await getProjectIndexState(repo);
    const snoozedUntil = state.index?.snoozedUntil ?? null;
    const snoozed =
      snoozedUntil !== null && snoozedUntil.getTime() > Date.now();
    return ok({
      status: state.index?.status ?? "idle",
      fingerprint: state.index?.fingerprint ?? null,
      branch: state.index?.branch ?? null,
      commitSha: state.index?.commitSha ?? null,
      fileCount: state.index?.fileCount ?? 0,
      chunkCount: state.index?.chunkCount ?? 0,
      summary: state.index?.summary ?? null,
      errorMessage: state.index?.errorMessage ?? null,
      lastIndexedAt: state.index?.lastIndexedAt
        ? state.index.lastIndexedAt.toISOString()
        : null,
      stale: state.stale && !snoozed,
      snoozed,
      snoozedUntil: snoozedUntil ? snoozedUntil.toISOString() : null,
      checkoutCloned: state.checkoutCloned,
    });
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

async function POST(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const body = await optionalJson(request);
    if (
      !z.union([z.strictObject({}), ProjectIndexSnoozeSchema]).safeParse(body)
        .success
    ) {
      return failRaw(400, "Expected {} or a valid snooze action");
    }
    const repo = await getRepoOrThrow(id);
    const snooze = ProjectIndexSnoozeSchema.safeParse(body);
    if (snooze.success) {
      const snoozedUntil = new Date(Date.now() + snooze.data.days * 86_400_000);
      await prisma.projectIndex.upsert({
        where: { repoId: repo.id },
        create: { repoId: repo.id, snoozedUntil },
        update: { snoozedUntil },
      });
      return ok({
        repoId: repo.id,
        snoozedUntil: snoozedUntil.toISOString(),
        days: snooze.data.days,
      });
    }
    const result = await indexProject(repo);
    return ok(result);
  } catch (e) {
    if (e instanceof WorkspaceError) {
      return failRaw(e.status, e.message);
    }
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET, POST }, { params: ["id"], cors: true });
