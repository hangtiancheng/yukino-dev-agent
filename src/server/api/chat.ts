import { z } from "zod/v4";

import { chat } from "@/server/ai/pipelines/chat";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const chatRequestSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
});

async function POST(request: Request) {
  try {
    const parsed = chatRequestSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      const t = getTranslations("api.oncall");
      return Response.json(
        { message: t("missingIdOrQuestion"), data: null },
        { status: 400 },
      );
    }
    const { id, question } = parsed.data;
    const { answer, a2ui, references, reasoning } = await chat(id, question);
    return Response.json({
      message: "OK",
      data: {
        answer,
        ...(a2ui ? { a2ui } : {}),
        ...(references ? { references } : {}),
        ...(reasoning ? { reasoning } : {}),
      },
    });
  } catch (e) {
    console.error(
      "[/api/chat] request failed",
      e instanceof Error ? e.name : "Unknown error",
    );
    return Response.json(
      { message: getTranslations("api.oncall")("internalError"), data: null },
      { status: 500 },
    );
  }
}

export default defineApiRoute({ POST }, { cors: true });
