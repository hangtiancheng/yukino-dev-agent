import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

async function GET(request: Request) {
  const t = getTranslations("api.oncall");
  const url = new URL(request.url);
  const limit = Math.min(
    Math.max(
      Number.parseInt(url.searchParams.get("limit") ?? "50", 10) || 50,
      1,
    ),
    200,
  );
  try {
    const cases = await prisma.diagnosticCaseRecord.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return Response.json({
      message: "OK",
      data: {
        items: cases.map((c) => ({
          id: c.id,
          hash: c.hash,
          title: c.title,
          alertName: c.alertName,
          summary: c.summary,
          fileName: c.fileName,
          createdAt: c.createdAt,
        })),
      },
    });
  } catch (e) {
    console.error("[/api/diagnostic_cases] error:", e);
    return Response.json(
      { message: t("historyUnavailable"), data: null },
      { status: 500 },
    );
  }
}

export default defineApiRoute({ GET }, { cors: true });
