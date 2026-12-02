import { unlink } from "node:fs/promises";
import path from "node:path";

import { requireOncallAdmin } from "@/server/ai/admin";
import {
  buildKnowledgeIndex,
  previewChunks,
} from "@/server/ai/pipelines/knowledge-index";
import { config } from "@/server/config";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";
import { quote } from "@/server/milvus/client";
import { deleteByExpr } from "@/server/milvus/client";

function resolveDoc(name: string): string | null {
  const dir = path.resolve(config.fileDir);
  const base = path.basename(name.replaceAll("\\", "/"));
  if (base === "" || base !== name) {
    return null;
  }
  const full = path.resolve(dir, base);
  if (!full.startsWith(dir + path.sep)) {
    return null;
  }
  return full;
}

async function fail(status: number, message: string) {
  return Response.json({ message, data: null }, { status });
}

async function GET(_request: Request, routeParams: { name: string }) {
  const t = getTranslations("api.oncall");
  const { name } = routeParams;
  const full = resolveDoc(name);
  if (full === null) {
    return fail(400, t("invalidRequest"));
  }
  try {
    const preview = await previewChunks(full);
    return Response.json({ message: "OK", data: { name, ...preview } });
  } catch {
    return fail(404, t("docNotFound"));
  }
}

async function POST(request: Request, routeParams: { name: string }) {
  const t = getTranslations("api.oncall");
  const admin = requireOncallAdmin(request);
  if (admin) {
    return fail(
      admin === "not_configured" ? 403 : 401,
      t(
        admin === "not_configured" ? "adminNotConfigured" : "adminUnauthorized",
      ),
    );
  }
  const { name } = routeParams;
  const full = resolveDoc(name);
  if (full === null) {
    return fail(400, t("invalidRequest"));
  }
  try {
    const chunks = await buildKnowledgeIndex(full);
    return Response.json({ message: "OK", data: { name, chunks } });
  } catch (e) {
    return fail(
      500,
      t("indexFailed", { error: e instanceof Error ? e.message : String(e) }),
    );
  }
}

async function DELETE(request: Request, routeParams: { name: string }) {
  const t = getTranslations("api.oncall");
  const admin = requireOncallAdmin(request);
  if (admin) {
    return fail(
      admin === "not_configured" ? 403 : 401,
      t(
        admin === "not_configured" ? "adminNotConfigured" : "adminUnauthorized",
      ),
    );
  }
  const { name } = routeParams;
  const full = resolveDoc(name);
  if (full === null) {
    return fail(400, t("invalidRequest"));
  }
  try {
    await unlink(full);
  } catch {
    return fail(404, t("docNotFound"));
  }
  await deleteByExpr(`source == ${quote(name)}`).catch(() => undefined);
  return Response.json({ message: "OK", data: { deleted: name } });
}

export default defineApiRoute(
  { GET, POST, DELETE },
  { params: ["name"], cors: "admin" },
);
