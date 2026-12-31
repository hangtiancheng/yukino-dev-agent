import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { id: string }) {
  const t = getTranslations("api.oncall");
  const { id } = routeParams;
  try {
    const run = await prisma.aiOpsRun.findUnique({ where: { id } });
    if (run === null) {
      return Response.json(
        { message: t("runNotFound"), data: null },
        { status: 404 },
      );
    }
    return Response.json({
      message: "OK",
      data: {
        id: run.id,
        query: run.query,
        status: run.status,
        alertName: run.alertName,
        report: run.report,
        detail: run.detail,
        events: run.events,
        a2ui: run.a2ui,
        error: run.error,
        startedAt: run.startedAt.toISOString(),
        endedAt: run.endedAt?.toISOString() ?? null,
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

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
