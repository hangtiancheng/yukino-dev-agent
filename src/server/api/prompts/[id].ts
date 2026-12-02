import { z } from "zod/v4";

import { requireOncallAdmin } from "@/server/ai/admin";
import { validateChatPrompt } from "@/server/ai/prompts-skills";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const promptPatchSchema = z.object({
  name: z.string().optional(),
  content: z.string().optional(),
  enabled: z.boolean().optional(),
});

function adminFailure(
  admin: "not_configured" | "unauthorized",
): Promise<Response> {
  return (async () => {
    const t = getTranslations("api.oncall");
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
  })();
}

async function PATCH(request: Request, routeParams: { id: string }) {
  const t = getTranslations("api.oncall");
  const admin = requireOncallAdmin(request);
  if (admin !== null) {
    return adminFailure(admin);
  }
  const { id } = routeParams;
  const parsed = promptPatchSchema.safeParse(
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
  if (name === undefined && content === undefined && enabled === undefined) {
    return Response.json(
      {
        message: t("invalidPromptBody", { error: "nothing to update" }),
        data: null,
      },
      { status: 400 },
    );
  }
  try {
    const existing = await prisma.chatPrompt.findUnique({ where: { id } });
    if (existing === null) {
      return Response.json(
        { message: t("promptNotFound"), data: null },
        { status: 404 },
      );
    }
    let nextName: string | undefined;
    let nextContent: string | undefined;
    if (name !== undefined || content !== undefined) {
      const checked = validateChatPrompt(
        name ?? existing.name,
        content ?? existing.content,
      );
      if (!checked.ok) {
        return Response.json(
          {
            message: t("promptValidation", { error: checked.error }),
            data: null,
          },
          { status: 400 },
        );
      }
      nextName = checked.name;
      nextContent = checked.content;
    }
    const record = await prisma.chatPrompt.update({
      where: { id },
      data: {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(nextContent !== undefined ? { content: nextContent } : {}),
        ...(enabled !== undefined ? { enabled } : {}),
      },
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

async function DELETE(request: Request, routeParams: { id: string }) {
  const t = getTranslations("api.oncall");
  const admin = requireOncallAdmin(request);
  if (admin !== null) {
    return adminFailure(admin);
  }
  const { id } = routeParams;
  try {
    const existing = await prisma.chatPrompt.findUnique({ where: { id } });
    if (existing === null) {
      return Response.json(
        { message: t("promptNotFound"), data: null },
        { status: 404 },
      );
    }
    await prisma.chatPrompt.delete({ where: { id } });
    return Response.json({ message: "OK", data: { deleted: id } });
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

export default defineApiRoute(
  { PATCH, DELETE },
  { params: ["id"], cors: "admin" },
);
