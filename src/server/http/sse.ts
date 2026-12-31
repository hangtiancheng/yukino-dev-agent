const encoder = new TextEncoder();

interface EventWriter {
  event: (name: string, data: string) => void;
  data: (payload: Record<string, unknown>) => void;
}

export function eventStream(
  run: (writer: EventWriter) => Promise<void>,
): Response {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (frame: string) => {
        if (!cancelled) {
          controller.enqueue(encoder.encode(frame));
        }
      };

      try {
        await run({
          event(name, data) {
            const lines = data
              .split(/\r\n|[\r\n]/)
              .map((line) => `data: ${line}`)
              .join("\n");
            write(`id: ${Date.now()}\nevent: ${name}\n${lines}\n\n`);
          },
          data(payload) {
            write(`data: ${JSON.stringify(payload)}\n\n`);
          },
        });
      } finally {
        // A disconnected client can still have a run or chat turn to persist.
        if (!cancelled) {
          controller.close();
        }
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
