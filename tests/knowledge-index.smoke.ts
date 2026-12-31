import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mock } from "node:test";

import { ErrorCode, MilvusClient } from "@zilliz/milvus2-sdk-node";

process.env.OPENAI_EMBEDDING_API_KEY = "";
const { indexKnowledgeUpload, removeKnowledgeDocument } =
  await import("@/server/ai/pipelines/knowledge-index");
const { close, upsert } = await import("@/server/milvus/client");

const status = { error_code: ErrorCode.SUCCESS };
const dimension = 384;
const client = MilvusClient.prototype;
mock.method(client, "connect", () => undefined);
mock.method(client, "hasCollection", async () => ({ status, value: true }));
mock.method(client, "describeCollection", async () => ({
  status,
  schema: {
    fields: [
      {
        name: "vector",
        type_params: [{ key: "dim", value: String(dimension) }],
      },
    ],
  },
}));
mock.method(client, "loadCollection", async () => status);
const drop = mock.method(client, "dropCollection", async () => {
  throw new Error("the existing collection must be kept");
});
let deleteFailure = false;
const remove = mock.method(
  client,
  "delete",
  async (_request: Parameters<MilvusClient["delete"]>[0]) => {
    if (deleteFailure) {
      throw new Error("Milvus delete unavailable");
    }
    return { status };
  },
);

let indexed = 0;
let upsertFailure = true;
let blockPublishAt: string | undefined;
mock.method(client, "query", async () => ({
  status,
  data: [{ "count(*)": indexed }],
}));
const save = mock.method(
  client,
  "upsert",
  async (request: Parameters<MilvusClient["upsert"]>[0]) => {
    if (upsertFailure) {
      throw new Error("Milvus unavailable");
    }
    assert.ok(Array.isArray(request.data));
    const vector: unknown = request.data[0]?.vector;
    assert.ok(Array.isArray(vector));
    assert.equal(vector.length, dimension);
    if (blockPublishAt) {
      await mkdir(blockPublishAt);
    }
    indexed = request.data.length;
    return { status };
  },
);

const dir = await mkdtemp(path.join(os.tmpdir(), "oncall-index-"));
try {
  await assert.rejects(
    upsert([
      {
        id: "dim-test",
        vector: [1, 2],
        metadata: "{}",
        content: "test",
        source: "test",
        created_at: new Date().toISOString(),
      },
    ]),
    /dimension mismatch/,
  );
  assert.equal(drop.mock.callCount(), 0);
  const target = path.join(dir, "runbook.md");
  const previous = "# Runbook\nOld instructions.";
  const replacement = Buffer.from("# Runbook\nUpdated instructions.");
  await writeFile(target, previous);

  await assert.rejects(
    indexKnowledgeUpload(target, replacement),
    /unavailable/,
  );
  await assert.rejects(
    indexKnowledgeUpload(target, replacement),
    /unavailable/,
  );
  assert.equal(await readFile(target, "utf8"), previous);
  assert.equal(remove.mock.callCount(), 0);

  upsertFailure = false;
  deleteFailure = true;
  await assert.rejects(
    indexKnowledgeUpload(target, replacement),
    /Milvus delete unavailable/,
  );
  assert.deepEqual(await readFile(target), replacement);
  deleteFailure = false;
  assert.deepEqual(await indexKnowledgeUpload(target, replacement), {
    chunks: 0,
    skipped: true,
  });
  assert.equal(save.mock.callCount(), 3);

  // A document already on disk may have been left unindexed by an earlier failure.
  indexed = 0;
  assert.deepEqual(await indexKnowledgeUpload(target, replacement), {
    chunks: 1,
    skipped: false,
  });
  assert.deepEqual(await indexKnowledgeUpload(target, replacement), {
    chunks: 0,
    skipped: true,
  });
  assert.equal(save.mock.callCount(), 4);

  deleteFailure = true;
  await assert.rejects(
    removeKnowledgeDocument(target),
    /Milvus delete unavailable/,
  );
  assert.deepEqual(await readFile(target), replacement);
  deleteFailure = false;
  assert.equal(await removeKnowledgeDocument(target), true);
  assert.equal(await removeKnowledgeDocument(target), false);

  indexed = 0;
  blockPublishAt = path.join(dir, "blocked.md");
  const previousDeletes = remove.mock.callCount();
  await assert.rejects(indexKnowledgeUpload(blockPublishAt, replacement), {
    syscall: "rename",
  });
  assert.equal(remove.mock.callCount(), previousDeletes + 1);
  const cleanup = remove.mock.calls.at(-1)?.arguments[0];
  assert.ok(cleanup && "filter" in cleanup);
  assert.match(cleanup.filter ?? "", /^source == "blocked\.md" and id like /);
  assert.equal(drop.mock.callCount(), 0);
  console.log(
    "Knowledge index smoke OK: publication, deletion, retry and BM25 vector width",
  );
} finally {
  await close();
  mock.restoreAll();
  await rm(dir, { recursive: true, force: true });
}
