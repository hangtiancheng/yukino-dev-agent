import { z } from "zod/v4";

import { runA2uiAction } from "@/server/ai/a2ui/action";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const a2uiActionRequestSchema = z.object({
  action: z.object({
    name: z.string().min(1),
    surfaceId: z.string().min(1),
    sourceComponentId: z.string().optional(),
    context: z.record(z.string(), z.unknown()).optional(),
  }),
  a2ui: z.array(z.unknown()).min(1),
});

async function POST(request: Request) {
  const t = getTranslations("api.oncall");
  try {
    const parsed = a2uiActionRequestSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return Response.json(
        { message: t("missingActionOrMessages"), data: null },
        { status: 400 },
      );
    }
    const { action, a2ui } = parsed.data;
    const result = await runA2uiAction(action, a2ui);
    if (result.error || !result.a2ui) {
      return Response.json(
        { message: result.error ?? t("noUpdateProduced"), data: null },
        { status: 502 },
      );
    }
    return Response.json({ message: "OK", data: { a2ui: result.a2ui } });
  } catch (e) {
    console.error(
      "[/api/a2ui_action] request failed",
      e instanceof Error ? e.name : "Unknown error",
    );
    return Response.json(
      { message: t("internalError"), data: null },
      { status: 500 },
    );
  }
}

export default defineApiRoute({ POST }, { cors: true });
