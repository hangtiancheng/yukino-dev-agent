import { z } from "zod/v4";

import { requireOncallAdmin } from "@/server/ai/admin";
import { checkMcpConnection } from "@/server/ai/tools/query-log";
import { prisma } from "@/server/db";
import { getTranslations } from "@/server/http/i18n";
import { defineApiRoute } from "@/server/http/route";

const adhocSchema = z.object({
  transport: z.enum(["sse", "http"]).optional(),
  url: z.url().optional(),
  headers: z.record(z.string(), z.string()).optional(),
});

async function POST(request: Request, routeParams: { id: string }) {
  const t = getTranslations("api.oncall");
  const denied = requireOncallAdmin(request);
  if (denied) {
    const missing = denied === "not_configured";
    return Response.json(
      {
        message: t(missing ? "adminNotConfigured" : "adminUnauthorized"),
        data: null,
      },
      { status: missing ? 403 : 401 },
    );
  }
  const { id } = routeParams;

  let target: {
    transport: "sse" | "http";
    url: string;
    headers: Record<string, string>;
    name: string;
  };
  if (id === "adhoc") {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { message: t("invalidJsonBody"), data: null },
        { status: 400 },
      );
    }
    const parsed = adhocSchema.safeParse(body);
    if (!parsed.success || !parsed.data.url) {
      return Response.json(
        { message: t("invalidMcpConnection"), data: null },
        { status: 400 },
      );
    }
    target = {
      transport: parsed.data.transport ?? "sse",
      url: parsed.data.url,
      headers: parsed.data.headers ?? {},
      name: "adhoc",
    };
  } else {
    const row = await prisma.mcpConnection.findUnique({ where: { id } });
    if (!row) {
      return Response.json(
        { message: t("mcpConnectionNotFound"), data: null },
        { status: 404 },
      );
    }
    const headers =
      row.headers &&
      typeof row.headers === "object" &&
      !Array.isArray(row.headers)
        ? Object.fromEntries(
            Object.entries(row.headers as Record<string, unknown>).map(
              ([k, v]) => [k, String(v)],
            ),
          )
        : {};
    target = {
      transport: row.transport === "http" ? "http" : "sse",
      url: row.url,
      headers,
      name: row.name,
    };
  }

  const result = await checkMcpConnection(target);
  if (id !== "adhoc") {
    await prisma.mcpConnection
      .update({
        where: { id },
        data: {
          lastCheckStatus: result.ok ? "ok" : "error",
          lastCheckMessage: result.message.slice(0, 1000),
          lastToolNames: result.toolNames,
          lastCheckedAt: new Date(),
        },
      })
      .catch(() => undefined);
  }
  const status = result.ok ? 200 : 502;
  return Response.json(
    { message: result.ok ? "OK" : result.message, data: result },
    { status },
  );
}

export default defineApiRoute({ POST }, { params: ["id"], cors: "admin" });
