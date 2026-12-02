import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import {
  approveMemoryCandidate,
  rejectMemoryCandidate,
  MemoryCandidateActionSchema,
} from "@/server/dev-flow/memory";
import { defineApiRoute } from "@/server/http/route";

async function PATCH(
  request: Request,
  routeParams: { id: string; candidateId: string },
) {
  try {
    const { id, candidateId } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    const parsed = MemoryCandidateActionSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    if (parsed.data.action === "approve") {
      const result = await approveMemoryCandidate(id, candidateId);
      if (!result) {
        return fail(404, "memoryCandidateNotFound");
      }
      return ok(result);
    }
    const candidate = await rejectMemoryCandidate(id, candidateId);
    if (!candidate) {
      return fail(404, "memoryCandidateNotFound");
    }
    return ok({ candidate, documentId: null, kbStatus: null, kbError: null });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute(
  { PATCH },
  { params: ["id", "candidateId"], cors: true },
);
