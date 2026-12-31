import { z } from "zod/v4";

import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { buildRecommendations } from "@/server/dev-flow/recommendations";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

async function GET(request: Request, routeParams: { id: string }) {
  try {
    const t = getTranslations("devFlow.recommendations");
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }

    const params = new URL(request.url).searchParams;
    const parsed = z
      .object({
        exclude: z.array(z.string().max(300)).max(20).default([]),
        limit: z.coerce.number().int().min(1).max(5).default(5),
      })
      .safeParse({
        exclude: params.getAll("exclude"),
        limit: params.get("limit") ?? undefined,
      });
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }

    const [issues, pulls, runs] = await Promise.all([
      prisma.issue.findMany({
        where: { repoId: id },
        orderBy: { githubUpdatedAt: "desc" },
        take: 20,
        select: {
          number: true,
          title: true,
          state: true,
          githubUpdatedAt: true,
        },
      }),
      prisma.pullRequest.findMany({
        where: { repoId: id },
        orderBy: { githubUpdatedAt: "desc" },
        take: 20,
        select: {
          number: true,
          title: true,
          state: true,
          githubUpdatedAt: true,
        },
      }),
      prisma.workflowRun.findMany({
        where: { repoId: id },
        orderBy: { githubCreatedAt: "desc" },
        take: 20,
        select: { name: true, conclusion: true, githubCreatedAt: true },
      }),
    ]);

    const result = buildRecommendations(
      {
        issues: issues.map((i) => ({
          number: i.number,
          title: i.title,
          state: i.state,
          updatedAt: i.githubUpdatedAt,
        })),
        pulls: pulls.map((p) => ({
          number: p.number,
          title: p.title,
          state: p.state,
          updatedAt: p.githubUpdatedAt,
        })),
        runs: runs.map((r) => ({
          name: r.name,
          conclusion: r.conclusion,
          createdAt: r.githubCreatedAt,
        })),
        exclude: parsed.data.exclude,
        limit: parsed.data.limit,
      },
      (key, values) => t(key, values),
    );
    return ok(result);
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
