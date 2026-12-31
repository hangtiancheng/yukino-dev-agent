import { requireOncallAdmin } from "@/server/ai/admin";
import {
  mcpConnectionInputSchema,
  invalidateMcpConnections,
} from "@/server/ai/tools/query-log";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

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

async function PATCH(request: Request, routeParams: { id: string }) {
  const admin = requireOncallAdmin(request);
  if (admin) {
    return admin === "not_configured"
      ? fail(403, "adminNotConfigured")
      : fail(401, "adminUnauthorized");
  }

  const { id } = routeParams;
  const row = await prisma.mcpConnection.findUnique({ where: { id } });
  if (!row) {
    return fail(404, "mcpConnectionNotFound");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "invalidJsonBody");
  }
  const parsed = mcpConnectionInputSchema.partial().safeParse(body);
  if (!parsed.success) {
    return fail(400, "invalidMcpConnection");
  }

  const updated = await prisma.mcpConnection.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.transport !== undefined
        ? { transport: parsed.data.transport }
        : {}),
      ...(parsed.data.url !== undefined ? { url: parsed.data.url } : {}),
      ...(parsed.data.headers !== undefined
        ? { headers: parsed.data.headers }
        : {}),
      ...(parsed.data.enabled !== undefined
        ? { enabled: parsed.data.enabled }
        : {}),
    },
  });
  await invalidateMcpConnections();
  return Response.json({
    message: "OK",
    data: { id: updated.id, name: updated.name },
  });
}

async function DELETE(request: Request, routeParams: { id: string }) {
  const admin = requireOncallAdmin(request);
  if (admin) {
    return admin === "not_configured"
      ? fail(403, "adminNotConfigured")
      : fail(401, "adminUnauthorized");
  }

  const { id } = routeParams;
  const row = await prisma.mcpConnection.findUnique({ where: { id } });
  if (!row) {
    return fail(404, "mcpConnectionNotFound");
  }
  await prisma.mcpConnection.delete({ where: { id } });
  await invalidateMcpConnections();
  return Response.json({ message: "OK", data: { deleted: id } });
}

export default defineApiRoute(
  { PATCH, DELETE },
  { params: ["id"], cors: "admin" },
);
