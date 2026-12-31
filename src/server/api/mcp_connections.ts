import { requireOncallAdmin } from "@/server/ai/admin";
import {
  mcpConnectionInputSchema,
  invalidateMcpConnections,
} from "@/server/ai/tools/query-log";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

function sanitizeRow(row: {
  id: string;
  name: string;
  transport: string;
  url: string;
  headers: unknown;
  enabled: boolean;
  lastCheckStatus: string;
  lastCheckMessage: string | null;
  lastToolNames: unknown;
  lastCheckedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  const headers =
    row.headers && typeof row.headers === "object"
      ? Object.fromEntries(
          Object.keys(row.headers as Record<string, unknown>).map((k) => [
            k,
            "***",
          ]),
        )
      : {};
  return {
    id: row.id,
    name: row.name,
    transport: row.transport,
    url: row.url,
    headerNames: Object.keys(headers),
    enabled: row.enabled,
    lastCheckStatus: row.lastCheckStatus,
    lastCheckMessage: row.lastCheckMessage,
    lastToolNames: Array.isArray(row.lastToolNames) ? row.lastToolNames : [],
    lastCheckedAt: row.lastCheckedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type OncallKey =
  | "adminNotConfigured"
  | "adminUnauthorized"
  | "invalidJsonBody"
  | "invalidMcpConnection"
  | "mcpConnectionNameTaken"
  | "mcpConnectionNotFound";

async function fail(status: number, key: OncallKey) {
  const t = getTranslations("api.oncall");
  return Response.json({ message: t(key), data: null }, { status });
}

async function GET() {
  try {
    const rows = await prisma.mcpConnection.findMany({
      orderBy: { createdAt: "asc" },
    });
    return Response.json({ message: "OK", data: rows.map(sanitizeRow) });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ message, data: null }, { status: 500 });
  }
}

async function POST(request: Request) {
  const admin = requireOncallAdmin(request);
  if (admin) {
    return admin === "not_configured"
      ? fail(403, "adminNotConfigured")
      : fail(401, "adminUnauthorized");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "invalidJsonBody");
  }
  const parsed = mcpConnectionInputSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "invalidMcpConnection");
  }

  const existing = await prisma.mcpConnection.findUnique({
    where: { name: parsed.data.name },
  });
  if (existing) {
    return fail(409, "mcpConnectionNameTaken");
  }

  try {
    const row = await prisma.mcpConnection.create({
      data: {
        name: parsed.data.name,
        transport: parsed.data.transport,
        url: parsed.data.url,
        headers: parsed.data.headers,
        enabled: parsed.data.enabled,
      },
    });
    await invalidateMcpConnections();
    return Response.json({ message: "OK", data: sanitizeRow(row) });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ message, data: null }, { status: 500 });
  }
}

export default defineApiRoute({ GET, POST }, { cors: "admin" });
