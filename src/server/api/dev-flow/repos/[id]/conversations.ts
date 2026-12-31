import { z } from "zod/v4";

import { prisma } from "@/server/db";
import {
  createConversation,
  listConversations,
  toConversationSummary,
} from "@/server/dev-flow/conversations";
import { errorMessage, fail, failRaw, ok } from "@/server/dev-flow/http";
import { optionalJson } from "@/server/http/body";
import { defineApiRoute } from "@/server/http/route";

const ConversationCreateSchema = z.object({
  title: z.string().max(200).optional(),
});

async function GET(_request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }
    const conversations = await listConversations(id);
    return ok(conversations.map(toConversationSummary));
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

async function POST(request: Request, routeParams: { id: string }) {
  try {
    const { id } = routeParams;
    const repo = await prisma.repository.findUnique({ where: { id } });
    if (!repo) {
      return fail(404, "repoNotFound");
    }

    const parsed = ConversationCreateSchema.safeParse(
      await optionalJson(request),
    );
    if (!parsed.success) {
      return fail(400, "invalidRequest", {
        detail: parsed.error.issues.map((i) => i.message).join(", "),
      });
    }
    const conversation = await createConversation(id, parsed.data.title);
    return ok(toConversationSummary(conversation), 201);
  } catch (e) {
    return failRaw(500, errorMessage(e));
  }
}

export default defineApiRoute({ GET, POST }, { params: ["id"], cors: true });
