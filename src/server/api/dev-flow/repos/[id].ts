import { requireOncallAdmin } from "@/server/ai/admin";
import { config } from "@/server/config";
import { prisma } from "@/server/db";
import { encryptToken } from "@/server/dev-flow/crypto";
import { getRepo, GitHubApiError } from "@/server/dev-flow/github";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { kbSource } from "@/server/dev-flow/rag";
import { RepoTokenUpdateSchema } from "@/server/dev-flow/schemas";
import { repoMilvusCleanupPrefixes } from "@/server/dev-flow/sync";
import { removeRepoCheckout } from "@/server/dev-flow/workspace";
import { defineApiRoute } from "@/server/http/route";
import { deleteBySourcePrefix } from "@/server/milvus/indexer";

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            issues: true,
            pullRequests: true,
            workflowRuns: true,
            knowledgeDocuments: true,
            actionDrafts: true,
          },
        },
      },
    });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    return ok({
      id: repo.id,
      owner: repo.owner,
      name: repo.name,
      fullName: repo.fullName,
      provider: repo.provider,
      apiBaseUrl: repo.apiBaseUrl,
      description: repo.description,
      defaultBranch: repo.defaultBranch,
      lastSyncAt: repo.lastSyncAt,
      lastSyncError: repo.lastSyncError,
      hasToken: repo.tokenEncrypted !== null,
      checkoutMode: repo.checkoutMode,
      localPath: repo.localPath,
      cloneParentDir: repo.cloneParentDir,
      createdAt: repo.createdAt,
      counts: {
        issues: repo._count.issues,
        pullRequests: repo._count.pullRequests,
        workflowRuns: repo._count.workflowRuns,
        knowledgeDocuments: repo._count.knowledgeDocuments,
        actionDrafts: repo._count.actionDrafts,
      },
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

async function PATCH(request: Request, { id }: { id: string }) {
  const parsed = RepoTokenUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "invalidToken");
  }
  const { token } = parsed.data;
  try {
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    if (repo.tokenEncrypted || !token) {
      const denied = requireOncallAdmin(request);
      if (denied) {
        return fail(
          403,
          denied === "not_configured"
            ? "tokenAdminMissing"
            : "tokenAdminRequired",
        );
      }
    }
    if (token) {
      if (config.devFlow.secret.trim().length < 32) {
        return fail(400, "tokenSecretRequired");
      }
      try {
        await getRepo(repo.owner, repo.name, {
          baseUrl: repo.apiBaseUrl,
          token,
        });
      } catch (error) {
        if (error instanceof GitHubApiError) {
          switch (error.status) {
            case 401:
              return fail(400, "tokenRejected");
            case 403:
            case 404:
              return fail(400, "tokenRepoDenied", { repo: repo.fullName });
            case 429:
              return fail(429, "tokenRateLimited");
          }
        }
        return fail(400, "tokenCheckFailed");
      }
    }
    // A concurrent change must not allow an unprivileged replacement.
    const updated = await prisma.repository.updateMany({
      where: { id, tokenEncrypted: repo.tokenEncrypted },
      data: { tokenEncrypted: token ? encryptToken(token) : null },
    });
    if (!updated.count) {
      return fail(409, "tokenAlreadySet");
    }
    return ok({ hasToken: Boolean(token) });
  } catch {
    return failRaw(500, "Failed to update repository credentials");
  }
}

async function DELETE(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({
      where: { id },
      include: { knowledgeDocuments: { select: { id: true } } },
    });
    if (!repo) {
      return fail(404, "repoNotFound");
    }

    for (const doc of repo.knowledgeDocuments) {
      await deleteBySourcePrefix(kbSource(id, doc.id)).catch(() => undefined);
    }
    const milvusErrors: string[] = [];
    for (const prefix of repoMilvusCleanupPrefixes(id)) {
      try {
        await deleteBySourcePrefix(prefix);
      } catch (e) {
        milvusErrors.push(`${prefix}: ${errorMessage(e)}`);
      }
    }
    const workspaceRemoved: string[] = await removeRepoCheckout(repo).catch(
      () => [],
    );
    await prisma.repository.delete({ where: { id } });
    return ok({
      deleted: id,
      cleanup: { workspaceRemoved, milvusErrors },
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute(
  { GET, PATCH, DELETE },
  { params: ["id"], cors: "admin" },
);
