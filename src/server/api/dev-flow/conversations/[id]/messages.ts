import { prisma } from "@/server/db";
import { listMessages, toMessageView } from "@/server/dev-flow/conversations";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { ConversationMessagesQuerySchema } from "@/server/dev-flow/schemas";
import { defineApiRoute } from "@/server/http/route";

async function GET(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const conversation = await prisma.conversation.findUnique({
      where: { id },
    });
    if (conversation?.status !== "active") {
      return fail(404, "conversationNotFound");
    }
    const url = new URL(request.url);
    const parsed = ConversationMessagesQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const messages = await listMessages(
      id,
      parsed.data.limit,
      parsed.data.beforeMessageId,
    );
    return ok(
      messages
        // System rows are compaction bookkeeping (compact boundaries /
        // compaction failures); the timeline exposes user+assistant only.
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          ...toMessageView(m),
          feedback: m.feedback
            ? {
                rating: m.feedback.rating,
                reviewStatus: m.feedback.reviewStatus,
              }
            : null,
        })),
    );
  } catch (e) {
    const message = errorMessage(e);
    if (message.includes("not found in conversation")) {
      return fail(400, "invalidRequest", { detail: message });
    }
    return failRaw(500, message);
  }
}

export default defineApiRoute({ GET }, { params: ["id"], cors: true });
