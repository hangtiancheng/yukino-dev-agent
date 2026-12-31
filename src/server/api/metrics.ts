import { defineApiRoute } from "@/server/http/route";
import { sentryMetrics } from "@/server/metrics";

async function GET() {
  const body = await sentryMetrics.registry.metrics();
  return new Response(body, {
    headers: {
      "Content-Type": sentryMetrics.registry.contentType,
    },
  });
}

export default defineApiRoute({ GET }, { cors: true });
