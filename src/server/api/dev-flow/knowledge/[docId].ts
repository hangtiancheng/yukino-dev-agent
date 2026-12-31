import { prisma } from "@/server/db";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { deleteKnowledgeDocument } from "@/server/dev-flow/rag";
import { defineApiRoute } from "@/server/http/route";

async function GET(_request: Request, routeParams: { docId: string }) {
  try {
    const { docId } = routeParams;
    const doc = await prisma.knowledgeDocument.findUnique({
      where: { id: docId },
    });
    if (!doc) {
      return fail(404, "docNotFound");
    }
    return ok({
      id: doc.id,
      repoId: doc.repoId,
      name: doc.name,
      sourceType: doc.sourceType,
      status: doc.status,
      charCount: doc.charCount,
      chunkCount: doc.chunkCount,
      errorMessage: doc.errorMessage,
      createdAt: doc.createdAt,
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

async function DELETE(_request: Request, routeParams: { docId: string }) {
  try {
    const { docId } = routeParams;
    await deleteKnowledgeDocument(docId);
    return ok({ deleted: docId });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute(
  { GET, DELETE },
  { params: ["docId"], cors: true },
);
