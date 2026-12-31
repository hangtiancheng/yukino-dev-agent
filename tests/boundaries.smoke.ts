import assert from "node:assert/strict";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { z } from "zod/v4";

import { previewChunks } from "@/server/ai/pipelines/knowledge-index";
import { resolveBaseUrl } from "@/server/dev-flow/github";
import { RepoConnectSchema, RepoIdSchema } from "@/server/dev-flow/schemas";
import { allowedWorkspacePath } from "@/server/dev-flow/workspace";
import { boundedRequest, optionalJson } from "@/server/http/body";
import { eventStream } from "@/server/http/sse";
import { serializeMetadata, utf8Prefix } from "@/server/milvus/indexer";

const post = (body: string) =>
  new Request("http://localhost/", { method: "POST", body });
assert.deepEqual(await optionalJson(post("")), {});
assert.equal(await optionalJson(post("{")), null);
assert.deepEqual(await optionalJson(post('{"limit":2}')), { limit: 2 });
const large = await boundedRequest(post("中文"), 5);
assert.ok(large instanceof Response && large.status === 413);
const exact = await boundedRequest(post("中文"), 6);
assert.ok(exact instanceof Request);
assert.equal(await exact.text(), "中文");
const frame = await eventStream(async (writer) => {
  writer.event("message", "first\rsecond\r\nthird");
  await Promise.resolve();
}).text();
assert.match(frame, /data: first\ndata: second\ndata: third\n\n$/);
assert.equal(utf8Prefix("a中🙂", 7), "a中");
assert.equal(utf8Prefix("a中🙂", 8), "a中🙂");
const json = serializeMetadata({
  _source: "docs",
  title: "中文".repeat(5000),
  chunk_index: 1,
});
assert.ok(Buffer.byteLength(json) <= 16384);
assert.equal(
  z.object({ _source: z.string() }).parse(JSON.parse(json))._source,
  "docs",
);
assert.throws(
  () => resolveBaseUrl({ baseUrl: "https://unconfigured.invalid/api" }),
  /Unconfigured/,
);
assert.equal(
  RepoConnectSchema.safeParse({ owner: "a/b", repo: "repo" }).success,
  false,
);
assert.equal(RepoIdSchema.safeParse("foo%").success, false);
const root = await mkdtemp(path.join(os.tmpdir(), "workspace-path-"));
try {
  await writeFile(path.join(root, "file.md"), "# Intro");
  await symlink(path.dirname(root), path.join(root, "other"));
  await symlink(path.join(root, "file.md"), path.join(root, "alias.md"));
  await assert.rejects(
    allowedWorkspacePath(root, path.join(root, "other")),
    /outside/,
  );
  await assert.rejects(allowedWorkspacePath("", root), /DEV_FLOW_LOCAL_ROOT/);
  await assert.rejects(previewChunks(path.join(root, "alias.md")), /regular/);
} finally {
  await rm(root, { recursive: true, force: true });
}
