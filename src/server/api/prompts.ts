import { z } from "zod/v4";

import { requireOncallAdmin } from "@/server/ai/admin";
import { validateChatPrompt } from "@/server/ai/prompts-skills";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const promptPostSchema = z.object({
  name: z.string(),
  content: z.string().optional(),
  enabled: z.boolean().optional(),
});

async function GET() {
  const t = getTranslations("api.oncall");
  try {
    const prompts = await prisma.chatPrompt.findMany({
      orderBy: { name: "asc" },
    });
    return Response.json({
      message: "OK",
      data: {
        items: prompts.map((p) => ({
          id: p.id,
          name: p.name,
          content: p.content,
          enabled: p.enabled,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        })),
      },
    });
  } catch (e) {
    return Response.json(
      {
        message: t("promptsUnavailable", {
          error: e instanceof Error ? e.message : String(e),
        }),
        data: null,
      },
      { status: 503 },
    );
  }
}

async function POST(request: Request) {
  const t = getTranslations("api.oncall");
  const admin = requireOncallAdmin(request);
  if (admin !== null) {
    return Response.json(
      {
        message: t(
          admin === "not_configured"
            ? "adminNotConfigured"
            : "adminUnauthorized",
        ),
        data: null,
      },
      { status: admin === "not_configured" ? 403 : 401 },
    );
  }
  const parsed = promptPostSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return Response.json(
      {
        message: t("invalidPromptBody", {
          error: parsed.error.issues.map((i) => i.message).join(", "),
        }),
        data: null,
      },
      { status: 400 },
    );
  }
  const { name, content, enabled } = parsed.data;
  const existing = await prisma.chatPrompt
    .findUnique({ where: { name: name.trim() } })
    .catch(() => null);
  const checked = validateChatPrompt(name, content ?? existing?.content ?? "");
  if (!checked.ok) {
    return Response.json(
      { message: t("promptValidation", { error: checked.error }), data: null },
      { status: 400 },
    );
  }
  try {
    const data = {
      name: checked.name,
      content: checked.content,
      ...(enabled !== undefined ? { enabled } : {}),
    };
    const record = existing
      ? await prisma.chatPrompt.update({ where: { id: existing.id }, data })
      : await prisma.chatPrompt.create({
          data: { ...data, enabled: enabled ?? true },
        });
    return Response.json({
      message: "OK",
      data: {
        id: record.id,
        name: record.name,
        content: record.content,
        enabled: record.enabled,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
      },
    });
  } catch (e) {
    return Response.json(
      {
        message: t("promptsUnavailable", {
          error: e instanceof Error ? e.message : String(e),
        }),
        data: null,
      },
      { status: 503 },
    );
  }
}

export default defineApiRoute({ GET, POST }, { cors: "admin" });
