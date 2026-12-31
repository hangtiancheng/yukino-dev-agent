import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = await mkdtemp(path.join(tmpdir(), "dev-flow-gh-"));
const before = { ...process.env };
try {
  const calls = path.join(dir, "calls");
  await writeFile(
    path.join(dir, "gh"),
    `#!/bin/sh
echo "$@" >> "$GH_TEST_CALLS"
echo gho_test
`,
    { mode: 0o700 },
  );
  Object.assign(process.env, {
    PATH: dir,
    GH_TEST_CALLS: calls,
    GITHUB_TOKEN: "",
    GH_TOKEN: "",
    DEV_FLOW_USE_GH_CLI: "true",
    GITHUB_API_BASE_URL: "https://api.github.com",
    GITHUB_ALLOWED_API_BASES: "https://example.test/api/v3",
    DEV_FLOW_SECRET: "x".repeat(32),
  });
  const { resolveGitHubToken } = await import("@/server/dev-flow/github");
  const { encryptToken, decryptToken } =
    await import("@/server/dev-flow/crypto");
  const { RepoTokenUpdateSchema } = await import("@/server/dev-flow/schemas");
  const { sanitizeCiLog } = await import("@/server/dev-flow/sanitize");
  const token = "github_pat_test_12345678901234567890";
  assert.equal(
    RepoTokenUpdateSchema.parse({ token: " " + token + " " }).token,
    token,
  );
  assert.equal(
    RepoTokenUpdateSchema.safeParse({ token: "bad\nvalue" }).success,
    false,
  );
  assert.equal(sanitizeCiLog(token), "[REDACTED_GITHUB_TOKEN]");
  const encrypted = encryptToken(token);
  assert.equal(encrypted.includes(token), false);
  assert.equal(
    await resolveGitHubToken({ token: decryptToken(encrypted) }, true),
    token,
  );
  assert.equal(
    await resolveGitHubToken({ baseUrl: "https://example.test/api/v3" }, true),
    "",
  );
  assert.equal(await resolveGitHubToken({}, false), "");
  await assert.rejects(readFile(calls), { code: "ENOENT" });
  assert.deepEqual(
    await Promise.all([
      resolveGitHubToken({}, true),
      resolveGitHubToken({}, true),
    ]),
    ["gho_test", "gho_test"],
  );
  assert.equal(
    await readFile(calls, "utf8"),
    "auth token --hostname github.com\n",
  );
  console.log("GitHub credential smoke passed");
} finally {
  process.env = before;
  await rm(dir, { recursive: true, force: true });
}
