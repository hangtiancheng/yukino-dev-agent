import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { tool, jsonSchema, type Tool } from "ai";
import { z } from "zod/v4";

import { asString } from "@/lib/text";
import { config } from "@/server/config";
import { prisma } from "@/server/db";

const CONNECT_TIMEOUT_MS = 15_000;

export const mcpConnectionInputSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(80)
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "name may only contain letters, digits, _ and -",
    ),
  transport: z.enum(["sse", "http"]),
  url: z
    .string()
    .max(2000)
    .refine((value) => {
      try {
        const u = new URL(value);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    }, "url must be an absolute http(s) URL"),
  headers: z.record(z.string(), z.string().max(2000)).default({}),
  enabled: z.boolean().default(true),
});
export type McpConnectionInput = z.infer<typeof mcpConnectionInputSchema>;

interface ResolvedConnection {
  id: string;
  name: string;
  transport: "sse" | "http";
  url: string;
  headers: Record<string, string>;
}

const envHeaders: Record<string, string> = ((): Record<string, string> => {
  const token = config.mcpToken;
  return token === "" ? {} : { Authorization: `Bearer ${token}` };
})();

function parseHeaders(raw: unknown): Record<string, string> {
  const parsed = z.record(z.string(), z.string()).safeParse(raw);
  return parsed.success ? parsed.data : {};
}

async function resolveConnections(): Promise<ResolvedConnection[]> {
  const list: ResolvedConnection[] = [];
  if (config.mcpUrl !== "") {
    list.push({
      id: "env",
      name: "logs",
      transport: "sse",
      url: config.mcpUrl,
      headers: envHeaders,
    });
  }
  try {
    const rows = await prisma.mcpConnection.findMany({
      where: { enabled: true },
      orderBy: { createdAt: "asc" },
    });
    for (const row of rows) {
      const transport = row.transport === "http" ? "http" : "sse";
      list.push({
        id: row.id,
        name: row.name,
        transport,
        url: row.url,
        headers: parseHeaders(row.headers),
      });
    }
  } catch (e) {
    console.warn(
      "[mcp] connection list unavailable, using env only:",
      e instanceof Error ? e.message : e,
    );
  }
  return list;
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(
          err instanceof Error
            ? err
            : new Error(asString(err, "unknown error")),
        );
      },
    );
  });
}

async function connectAndList(conn: ResolvedConnection) {
  const url = new URL(conn.url);
  const requestInit = { headers: conn.headers };
  const transport =
    conn.transport === "http"
      ? new StreamableHTTPClientTransport(url, { requestInit })
      : // eslint-disable-next-line @typescript-eslint/no-deprecated
        new SSEClientTransport(url, { requestInit });
  const client = new Client(
    { name: "yukino-dev-agent", version: "1.0.0" },
    { capabilities: {} },
  );
  try {
    await withTimeout(
      client.connect(transport),
      CONNECT_TIMEOUT_MS,
      `mcp connect ${conn.name}`,
    );
    const listed = await withTimeout(
      client.listTools(),
      CONNECT_TIMEOUT_MS,
      `mcp listTools ${conn.name}`,
    );
    return { client, tools: listed.tools };
  } catch (error) {
    await client.close().catch(() => undefined);
    throw error;
  }
}

const mcpInputSchemaShape = z.record(z.string(), z.unknown());

interface ConnectionCacheEntry {
  signature: string;
  tools: Record<string, Tool>;
  toolNames: string[];
  error?: string;
}

const cache = new Map<string, ConnectionCacheEntry>();
const liveClients = new Map<string, Client>();

function signature(conn: ResolvedConnection): string {
  return `${conn.transport}|${conn.url}|${JSON.stringify(conn.headers)}`;
}

const pending = new Map<string, Promise<ConnectionCacheEntry>>();
let generation = 0;

async function getToolsForConnection(
  conn: ResolvedConnection,
): Promise<ConnectionCacheEntry> {
  const sig = signature(conn);
  const cached = cache.get(conn.id);
  if (cached?.signature === sig) {
    return cached;
  }
  const key = JSON.stringify([conn.id, sig]);
  const current = pending.get(key);
  if (current) {
    return current;
  }
  const task = loadTools(conn, sig, generation);
  pending.set(key, task);
  try {
    return await task;
  } finally {
    if (pending.get(key) === task) {
      pending.delete(key);
    }
  }
}

async function loadTools(
  conn: ResolvedConnection,
  sig: string,
  epoch: number,
): Promise<ConnectionCacheEntry> {
  const previous = liveClients.get(conn.id);
  if (previous) {
    liveClients.delete(conn.id);
    cache.delete(conn.id);
    await previous.close().catch(() => undefined);
  }

  const entry: ConnectionCacheEntry = {
    signature: sig,
    tools: {},
    toolNames: [],
  };
  let opened: Client | undefined;
  try {
    const { client, tools } = await connectAndList(conn);
    opened = client;
    if (generation !== epoch) {
      await client.close().catch(() => undefined);
      return entry;
    }
    entry.toolNames = tools.map((t) => t.name);
    for (const t of tools) {
      const toolName = t.name;
      const inputSchema = mcpInputSchemaShape.parse(t.inputSchema ?? {});
      entry.tools[toolName] = tool({
        description: t.description ?? toolName,
        inputSchema: jsonSchema(inputSchema),
        execute: async (input) => {
          const args = z.record(z.string(), z.unknown()).parse(input);
          const res = await client.callTool({
            name: toolName,
            arguments: args,
          });
          return JSON.stringify(res.content);
        },
      });
    }
    liveClients.set(conn.id, client);
    cache.set(conn.id, entry);
  } catch (e) {
    await opened?.close().catch(() => undefined);
    entry.tools = {};
    entry.toolNames = [];
    entry.error = e instanceof Error ? e.message : String(e);
    console.warn(
      `[mcp] connection "${conn.name}" unavailable, skipping its tools:`,
      entry.error,
    );
  }
  return entry;
}

export async function invalidateMcpConnections(): Promise<void> {
  generation++;
  pending.clear();
  cache.clear();
  const closing = [...liveClients.values()].map((c) =>
    c.close().catch(() => undefined),
  );
  liveClients.clear();
  await Promise.all(closing);
}

export async function checkMcpConnection(conn: {
  transport: "sse" | "http";
  url: string;
  headers: Record<string, string>;
  name: string;
}): Promise<{ ok: boolean; toolNames: string[]; message: string }> {
  try {
    const { client, tools } = await connectAndList({
      id: `check:${conn.name}`,
      ...conn,
    });
    await client.close().catch(() => undefined);
    const toolNames = tools.map((t) => t.name);
    return {
      ok: true,
      toolNames,
      message: `connected, ${toolNames.length} tools`,
    };
  } catch (e) {
    return {
      ok: false,
      toolNames: [],
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

export async function getLogMcpTools(): Promise<Record<string, Tool>> {
  const connections = await resolveConnections();
  const merged: Record<string, Tool> = {};
  for (const conn of connections) {
    const entry = await getToolsForConnection(conn);
    for (const [name, t] of Object.entries(entry.tools)) {
      if (name in merged) {
        const renamed = `${conn.name}__${name}`;
        console.warn(
          `[mcp] duplicate tool "${name}" from connection "${conn.name}" exposed as "${renamed}"`,
        );
        merged[renamed] = t;
      } else {
        merged[name] = t;
      }
    }
  }
  return merged;
}

export async function closeLogMcpClient(): Promise<void> {
  await invalidateMcpConnections();
}
