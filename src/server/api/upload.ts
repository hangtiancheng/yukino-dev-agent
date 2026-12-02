import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { isKnowledgeType, type KnowledgeType } from "@/lib/knowledge-types";
import { buildKnowledgeIndex } from "@/server/ai/pipelines/knowledge-index";
import { config } from "@/server/config";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const SUPPORTED_EXTENSIONS = new Set([
  ".md",
  ".markdown",
  ".txt",
  ".pdf",
  ".docx",
]);
const BINARY_EXTENSIONS = new Set([".pdf", ".docx"]);

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function safeFileName(rawName: string): string {
  const base = path.basename(rawName.replaceAll("\\", "/"));
  const ext = path.extname(base).toLowerCase();
  const stem = base
    .slice(0, base.length - ext.length)
    .replace(/[^\w\-\u4e00-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${stem === "" ? "document" : stem}${ext}`;
}

async function POST(request: Request) {
  const t = getTranslations("api.oncall");
  const fail = (status: number, message: string) =>
    Response.json({ message, data: null }, { status });

  try {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail(400, t("noFileUploaded"));
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return fail(400, t("noFileUploaded"));
    }
    const rawType = form.get("knowledgeType");
    const knowledgeType: KnowledgeType | undefined = isKnowledgeType(rawType)
      ? rawType
      : undefined;
    const ext = path.extname(file.name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      return fail(400, t("unsupportedFileType", { name: file.name }));
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return fail(413, t("fileTooLarge"));
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!BINARY_EXTENSIONS.has(ext)) {
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      } catch {
        return fail(415, t("notATextFile"));
      }
    }

    const dir = path.resolve(config.fileDir);
    await mkdir(dir, { recursive: true });
    const name = safeFileName(file.name);
    const target = path.join(dir, name);

    let skipped = false;
    try {
      skipped = sha256(await readFile(target)) === sha256(buffer);
    } catch {
      // missing or unreadable target: not a skip, proceed to write
    }

    let chunks = 0;
    if (!skipped) {
      await writeFile(target, buffer);
      try {
        chunks = await buildKnowledgeIndex(target, knowledgeType);
      } catch (e) {
        return fail(
          500,
          t("indexFailed", {
            error: e instanceof Error ? e.message : String(e),
          }),
        );
      }
    }

    return Response.json({
      message: "OK",
      data: { name, chunks, skipped, knowledgeType },
    });
  } catch (e) {
    console.error("[/api/upload] error:", e);
    return fail(500, t("internalError"));
  }
}

export default defineApiRoute({ POST }, { cors: true });
