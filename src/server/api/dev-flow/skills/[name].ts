import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import { getSkillRegistry } from "@/server/dev-flow/skills";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { name: string }) {
  try {
    const { name } = routeParams;
    const registry = await getSkillRegistry();
    const skill = registry.getSkill(name);
    if (!skill) {
      return failRaw(404, "Skill not found");
    }
    return ok({
      manifest: skill.manifest,
      path: skill.path,
      instructions: skill.instructions,
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["name"], cors: true });
