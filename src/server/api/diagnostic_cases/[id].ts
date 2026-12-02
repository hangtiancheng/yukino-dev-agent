import { readFile } from "node:fs/promises";
import path from "node:path";

import { config } from "@/server/config";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { id: string }) {
  const t = getTranslations("api.oncall");
  const { id } = routeParams;
  try {
    const record = await prisma.diagnosticCaseRecord.findUnique({
      where: { id },
    });
    if (!record) {
      return Response.json(
        { message: t("historyUnavailable"), data: null },
        { status: 404 },
      );
    }
    let body = "";
    const baseName = path.basename(record.fileName);
    if (baseName.startsWith("aiops-case-") && baseName.endsWith(".md")) {
      const full = path.resolve(config.fileDir, baseName);
      body = await readFile(full, "utf8").catch(() => "");
    }
    return Response.json({
      message: "OK",
      data: {
        id: record.id,
        hash: record.hash,
        title: record.title,
        alertName: record.alertName,
        summary: record.summary,
        keywords: record.keywords,
        fileName: record.fileName,
        body,
        createdAt: record.createdAt,
      },
    });
  } catch (e) {
    console.error("[/api/diagnostic_cases/:id] error:", e);
    return Response.json(
      { message: t("historyUnavailable"), data: null },
      { status: 500 },
    );
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
