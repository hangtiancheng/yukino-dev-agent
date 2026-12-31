import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { z } from "zod/v4";

import { apiRoutes } from "../scripts/routes";

import { baseUrl, pages } from "./pages";

import en from "@/messages/en.json";
import { eventStream } from "@/server/http/sse";

const envelope = z.object({ message: z.string(), data: z.unknown() });

function request(path: string, init?: RequestInit) {
  return fetch(new URL(path, baseUrl), {
    ...init,
    signal: AbortSignal.timeout(20_000),
  });
}

await Promise.all(
  pages.map(async (page) => {
    const response = await request(page, {
      headers: { cookie: "yukino_locale=en", "accept-language": "en" },
    });
    const html = await response.text();
    assert.equal(response.status, 200, page);
    assert.match(html, /<html lang="en"/, page);
    const title = page.startsWith("/dev-flow")
      ? en.meta.devFlowTitle
      : en.meta.title;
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
  headers: { cookie: "yukino_locale=zh-CN", "accept-language": "zh-CN" },
});
assert.equal(invalidChat.status, 400);
assert.equal(invalidChat.headers.get("access-control-allow-origin"), "*");
assert.equal(
  envelope.parse(await invalidChat.json()).message,
  en.api.oncall.missingIdOrQuestion,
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
  ["en", "zh-CN", "fr"].map(async (acceptLanguage) => {
    const response = await request("/api/dev-flow/chat", {
      method: "POST",
      body: "{}",
      headers: { "accept-language": acceptLanguage },
    });
    assert.equal(response.status, 400);
    assert.equal(
      envelope.parse(await response.json()).message,
      en.api.devFlow.chatInvalidRequest,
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

for (const { route, methods } of apiRoutes) {
  const path = route.replace(/\[\w+\]/g, "runtime-test");
  const expected = [
    ...methods,
    ...(methods.includes("GET") && !methods.includes("HEAD") ? ["HEAD"] : []),
    "OPTIONS",
  ].join(", ");
  const options = await request(path, { method: "OPTIONS" });
  assert.equal(options.status, 204, path);
  assert.equal(options.headers.get("allow"), expected, path);
  const unsupported = await request(path, {
    method: ["PUT", "PATCH", "POST", "GET"].find(
      (method) => !methods.includes(method),
    ),
  });
  assert.equal(unsupported.status, 405, path);
  assert.equal(unsupported.headers.get("allow"), expected, path);
  assert.equal(envelope.parse(await unsupported.json()).data, null, path);
}
console.log(
  "Verified OPTIONS and method rejection on",
  apiRoutes.length,
  "API routes",
);

for (const path of [
  "/api/ai_ops",
  "/api/ai_ops/stream",
  "/api/chat",
  "/api/a2ui_action",
  "/api/dev-flow/repos",
  "/api/dev-flow/repos/missing/sync",
  "/api/dev-flow/repos/missing/project-index",
]) {
  const response = await request(path, { method: "POST", body: "{" });
  assert.equal(response.status, 400, path);
  assert.equal(envelope.parse(await response.json()).data, null);
}
const unsigned = await request("/api/dev-flow/webhooks/github", {
  method: "POST",
  body: "{}",
});
assert.equal(unsigned.status, 401);
const draftResponse = await request("/api/dev-flow/drafts/" + randomUUID(), {
  method: "PATCH",
  body: JSON.stringify({ action: "execute" }),
});
assert.ok([401, 403].includes(draftResponse.status));

for (const id of ["adhoc", randomUUID()]) {
  const probe = await request(`/api/mcp_connections/${id}/check`, {
    method: "POST",
    body: "{}",
  });
  assert.ok([401, 403].includes(probe.status));
}
