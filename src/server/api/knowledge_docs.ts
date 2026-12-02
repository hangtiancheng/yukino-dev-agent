import { readdir, stat } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { classifyKnowledgeType } from "@/server/ai/pipelines/knowledge-index";
import { config } from "@/server/config";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";
import { count as milvusCount, quote } from "@/server/milvus/client";

const SUPPORTED_EXTENSIONS = new Set([
  ".md",
  ".markdown",
  ".txt",
  ".pdf",
  ".docx",
]);

async function GET() {
  const t = getTranslations("api.oncall");
  try {
    const dir = path.resolve(config.fileDir);
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      return Response.json({ message: "OK", data: { items: [] } });
    }
    const files = entries.filter((name) =>
      SUPPORTED_EXTENSIONS.has(path.extname(name).toLowerCase()),
    );
    const items = await Promise.all(
      files.slice(0, 500).map(async (name) => {
        const full = path.join(dir, name);
        const info = await stat(full).catch(() => null);
        const head = await readFile(full, "utf8")
          .then((s) => s.slice(0, 4000))
          .catch(() => "");
        const chunks = await milvusCount(`source == ${quote(name)}`).catch(
          () => null,
        );
        return {
          name,
          bytes: info?.size ?? 0,
          updatedAt: info?.mtime.toISOString() ?? null,
          knowledgeType: classifyKnowledgeType(name, head),
          chunks,
        };
      }),
    );
    items.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    return Response.json({ message: "OK", data: { items } });
  } catch (e) {
    console.error("[/api/knowledge_docs] error:", e);
    return Response.json(
      { message: t("internalError"), data: null },
      { status: 500 },
    );
  }
}

export default defineApiRoute({ GET }, { cors: true });
