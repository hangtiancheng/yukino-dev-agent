import { defineApiRoute } from "@/server/http/route";
import {
  recordInvalidReportBatch,
  recordReportBatch,
  reportBatchSchema,
} from "@/server/metrics";

async function POST(request: Request) {
  let body: unknown;
  try {
    body = JSON.parse(await request.text());
  } catch {
    recordInvalidReportBatch();
    return Response.json(
      { message: "invalid JSON body", data: null },
      { status: 400 },
    );
  }

  const parsed = reportBatchSchema.safeParse(body);
  if (!parsed.success) {
    recordInvalidReportBatch();
    return Response.json(
      { message: "invalid report batch", data: null },
      { status: 400 },
    );
  }

  recordReportBatch(parsed.data);
  return Response.json({
    message: "OK",
    data: { received: parsed.data.length },
  });
}

// The browser reporter probes the endpoint after a failed delivery.
function HEAD() {
  return new Response(null, { status: 204 });
}

export default defineApiRoute({ POST, HEAD }, { cors: true });
