import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const SUMMARY_CHARS = 200;

async function GET() {
  const t = getTranslations("api.oncall");
  try {
    const runs = await prisma.aiOpsRun.findMany({
      orderBy: { startedAt: "desc" },
      take: 20,
      select: {
        id: true,
        query: true,
        status: true,
        alertName: true,
        report: true,
        startedAt: true,
        endedAt: true,
      },
    });
    return Response.json({
      message: "OK",
      data: {
        items: runs.map((run) => ({
          id: run.id,
          query: run.query.slice(0, SUMMARY_CHARS),
          status: run.status,
          alertName: run.alertName,
          reportExcerpt: run.report.slice(0, SUMMARY_CHARS),
          startedAt: run.startedAt.toISOString(),
          endedAt: run.endedAt?.toISOString() ?? null,
        })),
      },
    });
  } catch (e) {
    return Response.json(
      {
        message: t("historyUnavailable", {
          error: e instanceof Error ? e.message : String(e),
        }),
        data: null,
      },
      { status: 503 },
    );
  }
}

export default defineApiRoute({ GET }, { cors: true });
