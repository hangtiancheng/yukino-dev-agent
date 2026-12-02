import { aggregateAlerts } from "@/server/ai/alerts";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

async function GET() {
  const t = getTranslations("api.oncall");
  try {
    const { alerts, sourceErrors, anySourceOk } = await aggregateAlerts();
    if (!anySourceOk) {
      return Response.json(
        { message: t("alertsUnavailable"), data: null },
        { status: 503 },
      );
    }
    return Response.json({
      message: "OK",
      data: {
        items: alerts,
        sourceErrors,
      },
    });
  } catch (e) {
    return Response.json(
      {
        message: t("alertsUnavailable"),
        data: {
          sourceErrors: [
            {
              source: "aggregator",
              error: e instanceof Error ? e.message : String(e),
            },
          ],
        },
      },
      { status: 503 },
    );
  }
}

export default defineApiRoute({ GET }, { cors: true });
