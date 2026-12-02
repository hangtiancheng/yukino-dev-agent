import { z } from "zod/v4";

import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const MAX_AUDITS = 50;

const querySchema = z.object({
  session: z.string().min(1),
});

async function GET(request: Request) {
  const t = getTranslations("api.oncall");
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return Response.json(
      { message: t("missingSessionId"), data: null },
      { status: 400 },
    );
  }
  try {
    const audits = await prisma.toolCallAudit.findMany({
      where: { sessionId: parsed.data.session },
      orderBy: { createdAt: "desc" },
      take: MAX_AUDITS,
    });
    return Response.json({ message: "OK", data: { audits } });
  } catch (e) {
    console.error("[/api/tool_audits] error:", e);
    return Response.json(
      { message: t("internalError"), data: null },
      { status: 500 },
    );
  }
}

export default defineApiRoute({ GET }, { cors: true });
