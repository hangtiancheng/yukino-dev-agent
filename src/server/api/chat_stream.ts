import { z } from "zod/v4";

import { chatStream } from "@/server/ai/pipelines/chat";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";
import { eventStream } from "@/server/http/sse";

const streamRequestSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
});

async function POST(request: Request) {
  const parsed = streamRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    const t = getTranslations("api.oncall");
    return Response.json(
      { message: t("missingIdOrQuestion"), data: null },
      { status: 400 },
    );
  }
  const { id, question } = parsed.data;

  return eventStream(async ({ event: send }) => {
    send("connected", JSON.stringify({ status: "connected", client_id: id }));
    try {
      for await (const ev of chatStream(id, question)) {
        if (ev.type === "a2ui") {
          send("a2ui", JSON.stringify(ev.messages));
        } else if (ev.type === "references") {
          send("references", JSON.stringify(ev.references));
        } else if (ev.type === "reasoning") {
          send("reasoning", ev.content);
        } else if (ev.type === "tool") {
          send(
            "tool",
            JSON.stringify({ id: ev.id, name: ev.name, state: ev.state }),
          );
        } else {
          send("message", ev.content);
        }
      }
      send("done", "Stream completed");
    } catch (e) {
      send("error", e instanceof Error ? e.message : String(e));
    }
  });
}

export default defineApiRoute({ POST }, { cors: true });
