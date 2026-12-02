import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { z } from "zod/v4";

import en from "@/messages/en.json";
import zhCN from "@/messages/zh-CN.json";
import { eventStream } from "@/server/http/sse";

const baseUrl = process.env.APP_URL ?? "http://127.0.0.1:3000";
const envelope = z.object({ message: z.string(), data: z.unknown() });

function request(path: string, init?: RequestInit) {
  return fetch(new URL(path, baseUrl), {
    ...init,
    signal: AbortSignal.timeout(20_000),
  });
}

const pages = [
  "/",
  "/knowledge",
  "/dev-flow",
  ...[
    "chat",
    "ci",
    "code",
    "code-graph",
    "drafts",
    "feedback",
    "graph",
    "issues",
    "knowledge",
    "pulls",
    "reports",
    "repos",
    "workflow-runs",
    "workspaces",
  ].map((page) => `/dev-flow/${page}`),
];

await Promise.all(
  pages.map(async (page) => {
    const response = await request(page, {
      headers: { cookie: "yukino_locale=zh-CN", "accept-language": "en" },
    });
    const html = await response.text();
    assert.equal(response.status, 200, page);
    assert.match(html, /<html lang="zh-CN"/, page);
    const title = page.startsWith("/dev-flow")
      ? zhCN.meta.devFlowTitle
      : zhCN.meta.title;
    assert.ok(html.includes(`<title>${title}</title>`), page);
  }),
);

const favicon = await request("/favicon.ico");
assert.equal(favicon.status, 200);
assert.match(favicon.headers.get("content-type") ?? "", /^image\//);
await favicon.arrayBuffer();

const skills = await request("/api/dev-flow/skills/issue%2Dtriage");
assert.equal(skills.status, 200);
assert.equal(envelope.parse(await skills.json()).message, "OK");

const config = await request("/api/config_check");
assert.equal(config.status, 200);
assert.equal(envelope.parse(await config.json()).message, "OK");

const preflight = await request("/api/prompts", { method: "OPTIONS" });
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
assert.match(
  preflight.headers.get("access-control-allow-headers") ?? "",
  /x-admin-token/i,
);

const unsupported = await request("/api/metrics", { method: "POST" });
assert.equal(unsupported.status, 405);
assert.equal(unsupported.headers.get("access-control-allow-origin"), "*");

const reporterProbe = await request("/api/log", { method: "HEAD" });
assert.equal(reporterProbe.status, 204);
assert.equal(reporterProbe.headers.get("access-control-allow-origin"), "*");
assert.equal(await reporterProbe.text(), "");

const invalidChat = await request("/api/chat_stream", {
  method: "POST",
  body: "{",
  headers: { cookie: "yukino_locale=zh-CN", "accept-language": "en" },
});
assert.equal(invalidChat.status, 400);
assert.equal(invalidChat.headers.get("access-control-allow-origin"), "*");
assert.equal(
  envelope.parse(await invalidChat.json()).message,
  zhCN.api.oncall.missingIdOrQuestion,
);

const form = new FormData();
form.append("file", new File(["runtime smoke"], "sample.bin"));
const rejectedUpload = await request("/api/upload", {
  method: "POST",
  body: form,
});
assert.equal(rejectedUpload.status, 400);
assert.match(
  envelope.parse(await rejectedUpload.json()).message,
  /sample\.bin/,
);

const denied = await request("/api/prompts", {
  method: "POST",
  body: JSON.stringify({ name: "runtime-smoke" }),
  headers: { "content-type": "application/json" },
});
assert.ok([401, 403].includes(denied.status));
assert.equal(denied.headers.get("access-control-allow-origin"), "*");
await denied.json();

await Promise.all(
  [en, zhCN, en, zhCN].map(async (catalog) => {
    const response = await request("/api/dev-flow/chat", {
      method: "POST",
      body: "{}",
      headers: { "accept-language": catalog === en ? "en" : "zh-CN" },
    });
    assert.equal(response.status, 400);
    assert.equal(
      envelope.parse(await response.json()).message,
      catalog.api.devFlow.chatInvalidRequest,
    );
  }),
);

const sse = await request("/api/dev-flow/chat", {
  method: "POST",
  body: JSON.stringify({ repoId: randomUUID(), message: "runtime smoke" }),
});
assert.equal(sse.status, 200);
assert.match(sse.headers.get("content-type") ?? "", /^text\/event-stream/);
assert.equal(sse.headers.get("access-control-allow-origin"), "*");
assert.match(
  await sse.text(),
  /event: connected\ndata: .+\n\n[\s\S]*event: error\ndata: /,
);

const frames = eventStream(async (writer) => {
  writer.event("message", "line one\nline two");
  writer.data({ type: "done" });
  await Promise.resolve();
});
assert.match(
  await frames.text(),
  /^id: \d+\nevent: message\ndata: line one\ndata: line two\n\ndata: {"type":"done"}\n\n$/,
);

const resume = Promise.withResolvers<undefined>();
const finished = Promise.withResolvers<undefined>();
const cancellable = eventStream(async (writer) => {
  writer.event("connected", "{}");
  await resume.promise;
  writer.event("done", "{}");
  finished.resolve(undefined);
});
assert.ok(cancellable.body);
const reader = cancellable.body.getReader();
assert.equal((await reader.read()).done, false);
await reader.cancel();
resume.resolve(undefined);
await finished.promise;

console.log(
  `Runtime smoke OK: ${pages.length} SSR pages, assets, routing, i18n, CORS, admin gate and SSE`,
);
