import { z } from "zod/v4";

import { requireOncallAdmin } from "@/server/ai/admin";
import { validateSkillMarkdown } from "@/server/ai/prompts-skills";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const skillPatchSchema = z.object({
  enabled: z.boolean().optional(),
  content: z.string().optional(),
});

async function PATCH(request: Request, routeParams: { id: string }) {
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
  const { id } = routeParams;
  const parsed = skillPatchSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return Response.json(
      {
        message: t("invalidSkillBody", {
          error: parsed.error.issues.map((i) => i.message).join(", "),
        }),
        data: null,
      },
      { status: 400 },
    );
  }
  const { enabled, content } = parsed.data;
  if (enabled === undefined && content === undefined) {
    return Response.json(
      {
        message: t("invalidSkillBody", { error: "nothing to update" }),
        data: null,
      },
      { status: 400 },
    );
  }
  let validated: { name: string; description: string } | null = null;
  if (content !== undefined) {
    const result = validateSkillMarkdown(content);
    if (!result.ok) {
      return Response.json(
        { message: t("skillValidation", { error: result.error }), data: null },
        { status: 400 },
      );
    }
    validated = {
      name: result.skill.name,
      description: result.skill.description,
    };
  }
  try {
    const existing = await prisma.skillAsset.findUnique({ where: { id } });
    if (existing === null) {
      return Response.json(
        { message: t("skillNotFound"), data: null },
        { status: 404 },
      );
    }
    if (validated !== null && validated.name !== existing.name) {
      return Response.json(
        {
          message: t("skillValidation", {
            error: `SKILL.md name "${validated.name}" does not match this asset ("${existing.name}").`,
          }),
          data: null,
        },
        { status: 400 },
      );
    }
    const skill = await prisma.skillAsset.update({
      where: { id },
      data: {
        ...(enabled !== undefined ? { enabled } : {}),
        ...(content !== undefined ? { content: content.trim() } : {}),
        ...(validated !== null ? { description: validated.description } : {}),
      },
    });
    return Response.json({
      message: "OK",
      data: {
        id: skill.id,
        name: skill.name,
        description: skill.description,
        content: skill.content,
        enabled: skill.enabled,
      },
    });
  } catch (e) {
    return Response.json(
      {
        message: t("skillsUnavailable", {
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
  const { id } = routeParams;
  try {
    const existing = await prisma.skillAsset.findUnique({ where: { id } });
    if (existing === null) {
      return Response.json(
        { message: t("skillNotFound"), data: null },
        { status: 404 },
      );
    }
    await prisma.skillAsset.delete({ where: { id } });
    return Response.json({ message: "OK", data: { id, deleted: true } });
  } catch (e) {
    return Response.json(
      {
        message: t("skillsUnavailable", {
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
  { params: ["id"], cors: true },
);
