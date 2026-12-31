// Content-Length is optional. Enforce the same byte budget for streamed bodies.
export async function boundedRequest(request: Request, limit: number) {
  const tooLarge = () =>
    Response.json(
      { message: "Request body too large", data: null },
      { status: 413 },
    );
  if (Number(request.headers.get("content-length")) > limit) {
    return tooLarge();
  }
  if (!request.body) {
    return request;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => undefined);
        return tooLarge();
      }
      chunks.push(value);
    }
    return new Request(request.url, {
      method: request.method,
      headers: request.headers,
      signal: request.signal,
      body: Buffer.concat(chunks, size),
    });
  } catch {
    return Response.json(
      { message: "Invalid request body", data: null },
      { status: 400 },
    );
  } finally {
    reader.releaseLock();
  }
}

// Only an absent body selects the default operation. Invalid JSON fails schema validation.
export async function optionalJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
