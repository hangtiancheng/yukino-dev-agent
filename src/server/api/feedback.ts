import {
  FeedbackListQuerySchema,
  FeedbackUpsertSchema,
  type FeedbackView,
} from "@/server/ai/feedback";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

function toView(row: {
  id: string;
  sessionId: string;
  targetType: string;
  targetId: string;
  subjectId: string;
  rating: string;
  reason: string | null;
  comment: string | null;
  correction: string | null;
  createdAt: Date;
  updatedAt: Date;
}): FeedbackView {
  return {
    id: row.id,
    sessionId: row.sessionId,
    targetType: row.targetType,
    targetId: row.targetId,
    subjectId: row.subjectId,
    rating: row.rating,
    reason: row.reason,
    comment: row.comment,
    correction: row.correction,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function GET(request: Request) {
  const t = getTranslations("api.oncall");
  const parsed = FeedbackListQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return Response.json(
      { message: t("invalidFeedbackQuery"), data: null },
      { status: 400 },
    );
  }
  try {
    const rows = await prisma.userFeedback.findMany({
      where: {
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
      },
      orderBy: { updatedAt: "desc" },
    });
    return Response.json({ message: "OK", data: { items: rows.map(toView) } });
  } catch (e) {
    console.error("[/api/feedback] list failed:", e);
    return Response.json(
      { message: t("feedbackUnavailable"), data: null },
      { status: 503 },
    );
  }
}

async function POST(request: Request) {
  const t = getTranslations("api.oncall");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { message: t("invalidJsonBody"), data: null },
      { status: 400 },
    );
  }
  const parsed = FeedbackUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { message: t("invalidFeedbackBody"), data: null },
      { status: 400 },
    );
  }
  const input = parsed.data;
  try {
    const row = await prisma.userFeedback.upsert({
      where: {
        targetType_targetId_subjectId: {
          targetType: input.targetType,
          targetId: input.targetId,
          subjectId: input.subjectId ?? "",
        },
      },
      create: {
        targetType: input.targetType,
        targetId: input.targetId,
        subjectId: input.subjectId ?? "",
        sessionId: input.sessionId ?? "",
        rating: input.rating,
        reason: input.reason ?? null,
        comment: input.comment ?? null,
        correction: input.correction ?? null,
      },
      update: {
        rating: input.rating,
        reason: input.reason ?? null,
        comment: input.comment ?? null,
        correction: input.correction ?? null,
        ...(input.sessionId !== undefined
          ? { sessionId: input.sessionId }
          : {}),
      },
    });
    return Response.json({ message: "OK", data: toView(row) });
  } catch (e) {
    console.error("[/api/feedback] upsert failed:", e);
    return Response.json(
      { message: t("feedbackUnavailable"), data: null },
      { status: 503 },
    );
  }
}

export default defineApiRoute({ GET, POST }, { cors: true });
