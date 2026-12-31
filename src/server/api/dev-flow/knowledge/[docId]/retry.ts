import { errorMessage, failRaw, ok } from "@/server/dev-flow/http";
import { retryDocument } from "@/server/dev-flow/rag";
import { defineApiRoute } from "@/server/http/route";

async function POST(_request: Request, routeParams: { docId: string }) {
  try {
    const { docId } = routeParams;
    const result = await retryDocument(docId);
    return ok(result);
  } catch (e) {
    const message = errorMessage(e);
    return failRaw(message.includes("not found") ? 404 : 400, message);
  }
}

export default defineApiRoute({ POST }, { params: ["docId"], cors: true });
