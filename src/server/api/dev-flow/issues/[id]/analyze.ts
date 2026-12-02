import { analyzeIssue } from "@/server/dev-flow/agents/analysis";
import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

async function POST(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const record = await analyzeIssue(id);
    return ok(record);
  } catch (e) {
    const message = errorMessage(e);
    return failRaw(message.includes("not found") ? 404 : 500, message);
  }
}

export default defineApiRoute({ POST }, { params: ["id"], cors: true });
