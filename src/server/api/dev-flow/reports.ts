import { generateWeeklyReport } from "@/server/dev-flow/agents/report";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { WeeklyReportSchema } from "@/server/dev-flow/schemas";
import { defineApiRoute } from "@/server/http/route";

async function POST(request: Request) {
  try {
    const parsed = WeeklyReportSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const result = await generateWeeklyReport(parsed.data);
    return ok(result);
  } catch (e) {
    const message = errorMessage(e);
    return failRaw(message.includes("not found") ? 404 : 500, message);
  }
}

export default defineApiRoute({ POST }, { cors: true });
