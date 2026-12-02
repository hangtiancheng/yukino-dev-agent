import { devFlowChatStream } from "@/server/dev-flow/agents/chat";
import { fail } from "@/server/dev-flow/http";
import { DevFlowChatSchema } from "@/server/dev-flow/schemas";
import { defineApiRoute } from "@/server/http/route";
import { eventStream } from "@/server/http/sse";

async function POST(request: Request) {
  const parsed = DevFlowChatSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return fail(400, "chatInvalidRequest");
  }
  const { repoId, conversationId, message } = parsed.data;

  return eventStream(async ({ event: send }) => {
    send("connected", JSON.stringify({ status: "connected", repoId }));
    try {
      for await (const ev of devFlowChatStream(repoId, {
        conversationId,
        message,
      })) {
        if (ev.type === "text") {
          send("message", ev.content);
        } else if (ev.type === "tool") {
          send(
            "tool",
            JSON.stringify({
              name: ev.name,
              state: ev.state,
              ...(ev.state === "call" && ev.input !== undefined
                ? { input: ev.input }
                : {}),
            }),
          );
        } else if (ev.type === "error") {
          send(
            "error",
            JSON.stringify({
              message: ev.message,
              ...(ev.assistantMessageId
                ? { assistantMessageId: ev.assistantMessageId }
                : {}),
            }),
          );
        } else {
          send(
            "done",
            JSON.stringify({
              conversationId: ev.conversationId,
              userMessageId: ev.userMessageId,
              assistantMessageId: ev.assistantMessageId,
              ...(ev.citations && ev.citations.length > 0
                ? { citations: ev.citations }
                : {}),
            }),
          );
        }
      }
    } catch (e) {
      send("error", e instanceof Error ? e.message : String(e));
    }
  });
}

export default defineApiRoute({ POST }, { cors: true });
