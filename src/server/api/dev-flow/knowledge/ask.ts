import { z } from "zod/v4";

import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  askKnowledge,
  askKnowledgeExtractive,
  getKnowledgeConfig,
} from "@/server/dev-flow/rag";
import { KnowledgeAskSchema } from "@/server/dev-flow/schemas";
import { defineApiRoute } from "@/server/http/route";

const TopKProbeSchema = z.object({ topK: z.number().optional() });

async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const parsed = KnowledgeAskSchema.safeParse(body);
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const { repoId, question } = parsed.data;
    const probe = TopKProbeSchema.safeParse(body);
    const providedTopK = probe.success && probe.data.topK !== undefined;
    const topK = providedTopK
      ? parsed.data.topK
      : (await getKnowledgeConfig(repoId)).topK;

    try {
      const result = await askKnowledge(repoId, question, topK);
      return ok(result);
    } catch (e) {
      try {
        const fallback = await askKnowledgeExtractive(repoId, question, topK);
        return ok({ ...fallback, degraded: errorMessage(e) });
      } catch {
        return failRaw(500, errorMessage(e));
      }
    }
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ POST }, { cors: true });
