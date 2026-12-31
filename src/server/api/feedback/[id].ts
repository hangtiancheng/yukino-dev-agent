import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

async function DELETE(_request: Request, routeParams: { id: string }) {
  const t = getTranslations("api.oncall");
  const { id } = routeParams;
  try {
    const existing = await prisma.userFeedback.findUnique({ where: { id } });
    if (existing === null) {
      return Response.json(
        { message: t("feedbackNotFound"), data: null },
        { status: 404 },
      );
    }
    await prisma.userFeedback.delete({ where: { id } });
    return Response.json({ message: "OK", data: { deleted: id } });
  } catch (e) {
    console.error("[/api/feedback] delete failed:", e);
    return Response.json(
      { message: t("feedbackUnavailable"), data: null },
      { status: 503 },
    );
  }
}

export default defineApiRoute({ DELETE }, { params: ["id"], cors: true });
