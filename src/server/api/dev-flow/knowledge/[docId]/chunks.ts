import { prisma } from "@/server/db";
import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import { listDocumentChunks } from "@/server/dev-flow/rag";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { docId: string }) {
  try {
    const { docId } = routeParams;
    const doc = await prisma.knowledgeDocument.findUnique({
      where: { id: docId },
      select: { id: true, repoId: true },
    });
    if (!doc) {
      return failRaw(404, "Knowledge document not found");
    }
    const chunks = await listDocumentChunks(doc.repoId, doc.id);
    return ok({ docId: doc.id, count: chunks.length, chunks });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET }, { params: ["docId"], cors: true });
