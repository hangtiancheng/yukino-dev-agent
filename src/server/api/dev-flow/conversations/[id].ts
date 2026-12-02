import { prisma } from "@/server/db";
import {
  deleteConversation,
  listConversations,
  toConversationSummary,
} from "@/server/dev-flow/conversations";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { defineApiRoute } from "@/server/http/route";

async function DELETE(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const target = await prisma.conversation.findUnique({ where: { id } });
    if (target?.status !== "active") {
      return fail(404, "conversationNotFound");
    }
    const replacement = await deleteConversation(target.repoId, id);
    const conversations = await listConversations(target.repoId);
    return ok({
      deleted: id,
      activeConversationId: replacement.id,
      conversations: conversations.map(toConversationSummary),
    });
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ DELETE }, { params: ["id"], cors: true });
