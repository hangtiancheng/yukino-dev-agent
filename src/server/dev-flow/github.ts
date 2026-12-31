import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { z } from "zod/v4";

import {
  GitHubIssueSchema,
  GitHubPullRequestFileSchema,
  GitHubPullRequestSchema,
  GitHubRepoSchema,
  GitHubReviewCommentSchema,
  GitHubWorkflowJobsResponseSchema,
  GitHubWorkflowRunsResponseSchema,
  type GitHubIssue,
  type GitHubPullRequest,
  type GitHubPullRequestFile,
  type GitHubRepo,
  type GitHubReviewComment,
  type GitHubWorkflowJob,
  type GitHubWorkflowRun,
} from "./schemas";

import { config } from "@/server/config";

export interface GitHubContext {
  token?: string | null;
  baseUrl?: string | null;
}

export class GitHubApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "GitHubApiError";
  }
}

export function resolveBaseUrl(ctx: GitHubContext): string {
  const base = (ctx.baseUrl || config.github.apiBaseUrl).replace(/\/+$/, "");
  const allowed = [
    config.github.apiBaseUrl,
    ...config.github.additionalApiBases,
  ].some((item) => item.replace(/\/+$/, "") === base);
  if (!allowed) {
    throw new GitHubApiError(
      400,
      "Unconfigured GitHub API base. Check GITHUB_ALLOWED_API_BASES.",
    );
  }
  const url = new URL(base);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" && base !== config.github.apiBaseUrl)
  ) {
    throw new GitHubApiError(400, "Invalid GitHub API base");
  }
  return base;
}

const runCli = promisify(execFile);
let cliLookup: Promise<string> | undefined;

// Share a single lookup across concurrent sync requests, including failed probes.
function cliToken(): Promise<string> {
  cliLookup ??= runCli("gh", ["auth", "token", "--hostname", "github.com"], {
    timeout: 3000,
    maxBuffer: 4096,
    env: {
      ...process.env,
      GH_PROMPT_DISABLED: "1",
      GH_NO_UPDATE_NOTIFIER: "1",
    },
  })
    .then(({ stdout }) => {
      const token = stdout.trim();
      return /^[A-Za-z0-9_]+$/.test(token) ? token : "";
    })
    .catch(() => "")
    .finally(() => {
      setTimeout(() => {
        cliLookup = undefined;
      }, 30_000).unref();
    });
  return cliLookup;
}

export async function resolveGitHubToken(
  ctx: GitHubContext,
  readOnly: boolean,
): Promise<string> {
  const base = resolveBaseUrl(ctx);
  if (ctx.token) {
    return ctx.token;
  }
  if (base !== resolveBaseUrl({})) {
    return "";
  }
  if (config.github.token) {
    return config.github.token;
  }
  if (base !== "https://api.github.com" || !readOnly) {
    return "";
  }
  if (config.github.ghToken) {
    return config.github.ghToken;
  }
  return config.github.useCli ? cliToken() : "";
}

async function ghFetch(
  path: string,
  ctx: GitHubContext,
  init?: RequestInit & { params?: Record<string, string | number | undefined> },
): Promise<unknown> {
  const url = new URL(`${resolveBaseUrl(ctx)}${path}`);
  if (init?.params) {
    for (const [key, value] of Object.entries(init.params)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "yukino-dev-flow",
  };
  const token = await resolveGitHubToken(
    ctx,
    (init?.method ?? "GET") === "GET",
  );
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (init?.body) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string>) },
    signal: init?.signal ?? AbortSignal.timeout(30_000),
    redirect: path.endsWith("/logs") ? "follow" : "error",
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (response.status === 401) {
      throw new GitHubApiError(401, "GitHub rejected the access token.");
    }
    if (response.status === 403 || response.status === 429) {
      const limited =
        response.status === 429 ||
        response.headers.get("x-ratelimit-remaining") === "0" ||
        response.headers.has("retry-after") ||
        /rate limit/i.test(text);
      const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
      const retry =
        reset > Date.now() && reset < 8.64e15
          ? `Retry after ${new Date(reset).toISOString()}.`
          : "Retry later.";
      throw new GitHubApiError(
        limited ? 429 : 403,
        limited
          ? `GitHub API rate limit reached. ${retry}${token ? "" : " Configure a GitHub token for a higher quota."}`
          : "GitHub API 403. Check the token's repository access and read permissions.",
      );
    }
    throw new GitHubApiError(
      response.status,
      `GitHub API ${response.status} for ${path}: ${text.slice(0, 400)}`,
    );
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  return response.text();
}

function parseResponse<T>(
  schema: z.ZodType<T>,
  payload: unknown,
  what: string,
): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(
      `Unexpected GitHub API response for ${what}: ${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

export async function getRepo(
  owner: string,
  repo: string,
  ctx: GitHubContext = {},
): Promise<GitHubRepo> {
  const path = `/repos/${owner}/${repo}`;
  return parseResponse(
    GitHubRepoSchema,
    await ghFetch(path, ctx),
    `GET ${path}`,
  );
}

export async function listIssues(
  owner: string,
  repo: string,
  ctx: GitHubContext = {},
  limit = 50,
): Promise<GitHubIssue[]> {
  const path = `/repos/${owner}/${repo}/issues`;
  const items = parseResponse(
    z.array(GitHubIssueSchema),
    await ghFetch(path, ctx, {
      params: { state: "all", per_page: Math.min(limit, 100), sort: "updated" },
    }),
    `GET ${path}`,
  );
  return items.filter((item) => !item.pull_request);
}

export async function listPullRequests(
  owner: string,
  repo: string,
  ctx: GitHubContext = {},
  limit = 50,
): Promise<GitHubPullRequest[]> {
  const path = `/repos/${owner}/${repo}/pulls`;
  return parseResponse(
    z.array(GitHubPullRequestSchema),
    await ghFetch(path, ctx, {
      params: { state: "all", per_page: Math.min(limit, 100), sort: "updated" },
    }),
    `GET ${path}`,
  );
}

export async function listPullRequestFiles(
  owner: string,
  repo: string,
  prNumber: number,
  ctx: GitHubContext = {},
): Promise<GitHubPullRequestFile[]> {
  const path = `/repos/${owner}/${repo}/pulls/${prNumber}/files`;
  return parseResponse(
    z.array(GitHubPullRequestFileSchema),
    await ghFetch(path, ctx, { params: { per_page: 100 } }),
    `GET ${path}`,
  );
}

export async function listPullRequestReviewComments(
  owner: string,
  repo: string,
  prNumber: number,
  ctx: GitHubContext = {},
): Promise<GitHubReviewComment[]> {
  const path = `/repos/${owner}/${repo}/pulls/${prNumber}/comments`;
  return parseResponse(
    z.array(GitHubReviewCommentSchema),
    await ghFetch(path, ctx, { params: { per_page: 100 } }),
    `GET ${path}`,
  );
}

export async function listWorkflowRuns(
  owner: string,
  repo: string,
  ctx: GitHubContext = {},
  limit = 30,
): Promise<GitHubWorkflowRun[]> {
  const path = `/repos/${owner}/${repo}/actions/runs`;
  const data = parseResponse(
    GitHubWorkflowRunsResponseSchema,
    await ghFetch(path, ctx, { params: { per_page: Math.min(limit, 100) } }),
    `GET ${path}`,
  );
  return data.workflow_runs ?? [];
}

export async function listWorkflowRunJobs(
  owner: string,
  repo: string,
  runId: number,
  ctx: GitHubContext = {},
): Promise<GitHubWorkflowJob[]> {
  const path = `/repos/${owner}/${repo}/actions/runs/${runId}/jobs`;
  const data = parseResponse(
    GitHubWorkflowJobsResponseSchema,
    await ghFetch(path, ctx, { params: { per_page: 100 } }),
    `GET ${path}`,
  );
  return data.jobs ?? [];
}

export async function getJobLogs(
  owner: string,
  repo: string,
  jobId: number,
  ctx: GitHubContext = {},
): Promise<string> {
  const text = await ghFetch(
    `/repos/${owner}/${repo}/actions/jobs/${jobId}/logs`,
    ctx,
  );
  return typeof text === "string" ? text : JSON.stringify(text);
}

export async function createIssueComment(
  owner: string,
  repo: string,
  issueNumber: number,
  body: string,
  ctx: GitHubContext = {},
): Promise<unknown> {
  return ghFetch(
    `/repos/${owner}/${repo}/issues/${issueNumber}/comments`,
    ctx,
    {
      method: "POST",
      body: JSON.stringify({ body }),
    },
  );
}

export async function createIssue(
  owner: string,
  repo: string,
  title: string,
  body: string,
  ctx: GitHubContext = {},
): Promise<unknown> {
  return ghFetch(`/repos/${owner}/${repo}/issues`, ctx, {
    method: "POST",
    body: JSON.stringify({ title, body }),
  });
}

export async function closeIssue(
  owner: string,
  repo: string,
  issueNumber: number,
  ctx: GitHubContext = {},
): Promise<unknown> {
  return ghFetch(`/repos/${owner}/${repo}/issues/${issueNumber}`, ctx, {
    method: "PATCH",
    body: JSON.stringify({ state: "closed" }),
  });
}

export async function addIssueLabels(
  owner: string,
  repo: string,
  issueNumber: number,
  labels: string[],
  ctx: GitHubContext = {},
): Promise<unknown> {
  return ghFetch(`/repos/${owner}/${repo}/issues/${issueNumber}/labels`, ctx, {
    method: "POST",
    body: JSON.stringify({ labels }),
  });
}
