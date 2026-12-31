import assert from "node:assert/strict";

import { codeGraphFailure } from "@/server/dev-flow/code-graph";
import { GitHubApiError, listIssues } from "@/server/dev-flow/github";
import { WorkspaceError } from "@/server/dev-flow/workspace";

const originalFetch = globalThis.fetch;
try {
  for (const [status, headers, expected, message] of [
    [403, { "x-ratelimit-remaining": "0" }, 429, /rate limit/i],
    [403, { "x-ratelimit-remaining": "42" }, 403, /permissions/i],
    [429, { "retry-after": "60" }, 429, /rate limit/i],
  ] as const) {
    globalThis.fetch = async () =>
      new Response("private details", { status, headers });
    await assert.rejects(listIssues("test", "repo"), (error: unknown) => {
      assert.ok(error instanceof GitHubApiError);
      assert.equal(error.status, expected);
      assert.match(error.message, message);
      assert.doesNotMatch(error.message, /private details/);
      return true;
    });
  }
} finally {
  globalThis.fetch = originalFetch;
}

const response = codeGraphFailure(
  new WorkspaceError("private worker path", 502),
);
assert.equal(response.status, 502);
const body = await response.text();
assert.match(body, /CodeGraph/);
assert.doesNotMatch(body, /private worker path/);
console.log(
  "GitHub rate limits, permissions and public CodeGraph errors passed",
);
