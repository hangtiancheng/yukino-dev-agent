import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import { getSkillRegistry } from "@/server/dev-flow/skills";
import { defineApiRoute } from "@/server/http/route";

async function GET() {
  try {
    const registry = await getSkillRegistry();
    return ok({
      skills: registry.listSkills().map((s) => ({
        manifest: s.manifest,
        path: s.path,
      })),
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { cors: true });
