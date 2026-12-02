import { z } from "zod/v4";

import { requireOncallAdmin } from "@/server/ai/admin";
import { validateSkillMarkdown } from "@/server/ai/prompts-skills";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const skillPostSchema = z.object({
  fileName: z.string().optional(),
  content: z.string(),
});

function skillPayload(skill: {
  id: string;
  name: string;
  description: string;
  content: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    content: skill.content,
    enabled: skill.enabled,
    createdAt: skill.createdAt.toISOString(),
    updatedAt: skill.updatedAt.toISOString(),
  };
}

async function GET() {
  const t = getTranslations("api.oncall");
  try {
    const skills = await prisma.skillAsset.findMany({
      orderBy: { name: "asc" },
    });
    return Response.json({
      message: "OK",
      data: { items: skills.map(skillPayload) },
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
  const parsed = skillPostSchema.safeParse(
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
  const result = validateSkillMarkdown(
    parsed.data.content,
    parsed.data.fileName,
  );
  if (!result.ok) {
    return Response.json(
      { message: t("skillValidation", { error: result.error }), data: null },
      { status: 400 },
    );
  }
  const { name, description, content } = result.skill;
  try {
    const existing = await prisma.skillAsset.findUnique({ where: { name } });
    const skill = existing
      ? await prisma.skillAsset.update({
          where: { id: existing.id },
          data: { description, content },
        })
      : await prisma.skillAsset.create({
          data: { name, description, content },
        });
    return Response.json({ message: "OK", data: skillPayload(skill) });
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

export default defineApiRoute({ GET, POST }, { cors: true });
