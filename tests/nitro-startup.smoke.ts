import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type ServerHttp2Session } from "node:http2";
import os from "node:os";
import path from "node:path";

import { z } from "zod/v4";

const entry = path.resolve(".output/server/index.mjs");
const fixture = await mkdtemp(path.join(os.tmpdir(), "nitro-startup-"));
const docs = path.join(fixture, "docs");
const filename = "handbook%2F example.md";
await mkdir(docs);
await writeFile(
  path.join(docs, filename),
  "# Startup fixture\nExample runbook.",
);

const milvus = createServer();
const sessions = new Set<ServerHttp2Session>();
milvus.on("session", (session) => {
  sessions.add(session);
  session.once("close", () => sessions.delete(session));
});
milvus.listen(0, "127.0.0.1");
await once(milvus, "listening");
const address = milvus.address();
assert.ok(address && typeof address !== "string");

const controller = new AbortController();
const indexing = once(milvus, "stream", { signal: controller.signal });
const app = spawn(process.execPath, [entry], {
  cwd: fixture,
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    ...process.env,
    NITRO_HOST: "127.0.0.1",
    NITRO_PORT: "0",
    NITRO_UNIX_SOCKET: "",
    SERVER_SHUTDOWN_TIMEOUT: "5",
    FILE_DIR: docs,
    MILVUS_URI: `127.0.0.1:${address.port}`,
    DEV_FLOW_AUTO_SYNC_ENABLED: "false",
    LANGFUSE_PUBLIC_KEY: "",
  },
});
const listening = Promise.withResolvers<string>();
let output = "";
app.stdout.setEncoding("utf8").on("data", (chunk: string) => {
  output += chunk;
  const url = /Listening on:\s+(http:\/\/127\.0\.0\.1:\d+\/)/.exec(output)?.[1];
  if (url) {
    listening.resolve(url);
  }
});
app.stderr.setEncoding("utf8").on("data", (chunk: string) => {
  output += chunk;
});
const exited = once(app, "exit");
const startupTimeout = setTimeout(() => {
  controller.abort();
}, 15_000);

try {
  const [baseUrl] = await Promise.all([listening.promise, indexing]);
  const request = (route: string) =>
    fetch(new URL(route, baseUrl), { signal: AbortSignal.timeout(5_000) });
  const [config, readiness, metrics] = await Promise.all([
    request("/api/config_check"),
    request("/api/ready"),
    request("/api/metrics"),
  ]);
  assert.equal(config.status, 200);
  assert.equal(readiness.status, 503);
  assert.equal(metrics.status, 200);
  const ready = z
    .object({
      data: z.object({ checks: z.array(z.object({ name: z.string() })) }),
    })
    .parse(await readiness.json());
  assert.ok(ready.data.checks.some(({ name }) => name === "knowledgeIndex"));
  await Promise.all([config.body?.cancel(), metrics.body?.cancel()]);

  // Release the backend so startup can finish and the document API can run.
  milvus.close();
  for (const session of sessions) {
    session.destroy();
  }
  const preview = await request(
    `/api/knowledge_docs/${encodeURIComponent(filename)}`,
  );
  assert.equal(preview.status, 200);
  const document = z
    .object({ data: z.object({ name: z.string() }) })
    .parse(await preview.json());
  assert.equal(document.data.name, filename);
  console.log(
    "Nitro startup smoke OK: probes under stalled indexing and encoded document names",
  );
} catch (error) {
  throw new Error(`Nitro startup smoke failed\n${output}`, { cause: error });
} finally {
  clearTimeout(startupTimeout);
  milvus.close();
  for (const session of sessions) {
    session.destroy();
  }
  app.kill("SIGTERM");
  await exited;
  await rm(fixture, { recursive: true, force: true });
}
