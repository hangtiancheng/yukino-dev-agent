// This is a separate Node process: native parsing/WASM/SQLite never block the server.
import { lstat, mkdir, open, readdir, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

import type * as CodeGraphSdk from "@colbymchenry/codegraph";
import { z } from "zod/v4";

// The published SDK is CommonJS; named ESM imports fail at runtime.
const loadNative = createRequire(import.meta.url);
const sdk = loadNative("@colbymchenry/codegraph") as typeof CodeGraphSdk;
const {
  CodeGraph,
  NODE_KINDS,
  LANGUAGES,
  FileLock,
  getCodeGraphDir,
  setLogger,
  silentLogger,
} = sdk;
const manifest: unknown = loadNative("@colbymchenry/codegraph/package.json");
const { version } = z.object({ version: z.string() }).parse(manifest);

setLogger(silentLogger);
// Keep the JSON wire channel separate from dependency diagnostics.
console.log = (...args: unknown[]) => {
  console.error(...args);
};
console.info = (...args: unknown[]) => {
  console.error(...args);
};

const RequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("index"),
    checkout: z.string(),
    mode: z.enum(["rebuild", "sync"]),
  }),
  z.object({
    action: z.literal("search"),
    checkout: z.string(),
    query: z.string().max(200).default(""),
    kind: z.enum(NODE_KINDS).optional(),
    language: z.enum(LANGUAGES).optional(),
    path: z.string().max(400).optional(),
    limit: z.number().int().min(1).max(200).default(50),
  }),
  z.object({
    action: z.literal("impact"),
    checkout: z.string(),
    files: z.array(z.string().min(1).max(400)).min(1).max(50),
    depth: z.number().int().min(1).max(3).default(2),
  }),
]);

type WorkerRequest = z.infer<typeof RequestSchema>;
type SearchRequest = Extract<WorkerRequest, { action: "search" }>;
type ImpactRequest = Extract<WorkerRequest, { action: "impact" }>;

/** CodeGraph can revive gitignored paths and follow symlinks. Check the
 * source tree without following links, including ignored directories, so a
 * codegraph.json include override cannot bypass the workspace boundary.
 */
async function assertRepositoryBoundary(root: string): Promise<void> {
  const skip = new Set([
    ".git",
    "node_modules",
    ".next",
    ".nuxt",
    "dist",
    "build",
    "coverage",
    ".venv",
    "venv",
    "__pycache__",
  ]);
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (skip.has(entry.name) || entry.name.startsWith(".codegraph")) {
        continue;
      }
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(file);
        continue;
      }
      if (!entry.isSymbolicLink()) {
        continue;
      }
      const target = await realpath(file).catch(() => null);
      if (!target) {
        continue;
      }
      const relative = path.relative(root, target);
      const display = path.relative(root, file);
      if (
        relative === ".." ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative)
      ) {
        throw new Error(
          `Repository path escapes the checkout through a symbolic link: ${display}`,
        );
      }
      if (
        relative
          .split(path.sep)
          .some(
            (part) =>
              skip.has(part) ||
              part.startsWith(".env") ||
              part.startsWith(".codegraph") ||
              [".npmrc", ".pypirc"].includes(part),
          )
      ) {
        throw new Error(
          `Repository symbolic link targets a protected file or directory: ${display}`,
        );
      }
    }
  };
  await walk(root);
}

function status(graph: CodeGraphSdk.CodeGraph | null) {
  const stats = graph?.getStats();
  const failedFiles =
    graph
      ?.getFiles()
      .filter((file) =>
        file.errors?.some((error) => error.severity === "error"),
      ).length ?? 0;
  const changed = graph?.getChangedFiles();
  const pendingFiles = changed
    ? changed.added.length + changed.modified.length + changed.removed.length
    : 0;
  return {
    engine: "codegraph",
    version,
    initialized: graph !== null,
    state: graph?.getIndexState() ?? null,
    stale:
      graph !== null &&
      (graph.isIndexStale() ||
        pendingFiles > 0 ||
        failedFiles > 0 ||
        graph.getPendingReferenceCount() > 0 ||
        graph.getIndexState() !== "complete"),
    lastIndexedAt: graph?.getLastIndexedAt() ?? null,
    fileCount: stats?.fileCount ?? 0,
    nodeCount: stats?.nodeCount ?? 0,
    edgeCount: stats?.edgeCount ?? 0,
    pendingFiles,
    failedFiles,
  };
}

function nodeView(node: CodeGraphSdk.Node) {
  return {
    id: node.id,
    name: node.name,
    qualifiedName: node.qualifiedName,
    kind: node.kind,
    language: node.language,
    filePath: node.filePath,
    startLine: node.startLine,
    endLine: node.endLine,
    ...(node.signature ? { signature: node.signature } : {}),
  };
}

function edgeKey(edge: CodeGraphSdk.Edge) {
  return JSON.stringify([
    edge.source,
    edge.target,
    edge.kind,
    edge.line ?? null,
    edge.column ?? null,
  ]);
}

function edgeViews(graph: CodeGraphSdk.CodeGraph, edges: CodeGraphSdk.Edge[]) {
  const nodes = graph.getNodesByIds([
    ...new Set(edges.flatMap((edge) => [edge.source, edge.target])),
  ]);
  return edges.flatMap((edge) => {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) {
      return [];
    }
    return [
      {
        id: edgeKey(edge),
        source: nodeView(source),
        target: nodeView(target),
        kind: edge.kind,
        line: edge.line ?? null,
        provenance: edge.provenance ?? null,
      },
    ];
  });
}

function normalizedPath(file: string) {
  const value = file.trim().replaceAll("\\", "/");
  if (
    path.posix.isAbsolute(value) ||
    /^[A-Za-z]:/.test(value) ||
    value.split("/").includes("..")
  ) {
    throw new Error(
      "Files must be repository-relative paths without traversal",
    );
  }
  const normalized = path.posix.normalize(value);
  if (!normalized || normalized === ".") {
    throw new Error("File path is required");
  }
  return normalized;
}

/**
 * Read only bounded, in-root source. Never return config secrets or index files,
 * even if an existing graph contains a node pointing at one.
 */
async function excerpt(root: string, node: CodeGraphSdk.Node) {
  const file = normalizedPath(node.filePath);
  if (
    file
      .split("/")
      .some(
        (part) =>
          part.startsWith(".env") ||
          part.startsWith(".codegraph") ||
          [".git", ".npmrc", ".pypirc", "node_modules"].includes(part),
      )
  ) {
    return null;
  }
  const absolute = await realpath(path.resolve(root, file));
  const relative = path.relative(root, absolute);
  if (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    return null;
  }
  const handle = await open(absolute, "r");
  try {
    if ((await handle.stat()).size > 1024 * 1024) {
      return null;
    }
    const data = await handle.readFile();
    if (data.subarray(0, 4096).includes(0)) {
      return null;
    }
    const lines = data.toString("utf8").split("\n");
    const startLine = Math.max(1, node.startLine);
    const endLine = Math.min(node.endLine, startLine + 19, lines.length);
    return {
      nodeId: node.id,
      filePath: file,
      symbol: node.name,
      startLine,
      endLine,
      content: lines
        .slice(startLine - 1, endLine)
        .join("\n")
        .slice(0, 3000),
    };
  } finally {
    await handle.close();
  }
}

async function search(
  graph: CodeGraphSdk.CodeGraph | null,
  request: SearchRequest,
) {
  if (!graph) {
    return {
      status: status(null),
      nodes: [],
      edges: [],
      excerpts: [],
      truncated: false,
    };
  }
  const options = {
    ...(request.kind ? { kinds: [request.kind] } : {}),
    ...(request.language ? { languages: [request.language] } : {}),
    limit: request.limit + 1,
  };
  // The SDK's includePatterns option is not implemented in 1.6.2. Resolve the
  // full matching file set before applying the result cap so path filters cannot
  // silently lose a symbol that ranked below unrelated files.
  const needle = request.query.toLowerCase();
  const hits = request.path
    ? graph
        .getNodesInFiles(
          graph
            .getFiles()
            .filter((file) => file.path.includes(request.path ?? ""))
            .map((file) => file.path),
        )
        .filter(
          (node) =>
            (!request.kind || node.kind === request.kind) &&
            (!request.language || node.language === request.language) &&
            (!needle ||
              `${node.name} ${node.qualifiedName} ${node.filePath}`
                .toLowerCase()
                .includes(needle)),
        )
        .sort(
          (a, b) =>
            Number(b.name.toLowerCase() === needle) -
              Number(a.name.toLowerCase() === needle) ||
            a.filePath.localeCompare(b.filePath) ||
            a.startLine - b.startLine,
        )
        .slice(0, request.limit + 1)
        .map((node) => ({ node, score: 1 }))
    : graph.searchNodes(request.query, options);
  const nodes = hits.slice(0, request.limit).map((hit) => hit.node);
  const ids = nodes.map((node) => node.id);
  const unique = new Map(
    [...graph.getIncomingEdgesTo(ids), ...graph.getOutgoingEdgesFrom(ids)].map(
      (edge) => [edgeKey(edge), edge],
    ),
  );
  const edges = [...unique.values()];
  const excerpts = (
    await Promise.all(
      nodes
        .slice(0, 20)
        .map((node) => excerpt(request.checkout, node).catch(() => null)),
    )
  ).filter((entry) => entry !== null);
  return {
    status: status(graph),
    nodes: nodes.map(nodeView),
    edges: edgeViews(graph, edges.slice(0, 400)),
    excerpts,
    truncated:
      hits.length > request.limit || edges.length > 400 || nodes.length > 20,
  };
}

function impact(graph: CodeGraphSdk.CodeGraph | null, request: ImpactRequest) {
  const files = [...new Set(request.files.map(normalizedPath))];
  if (!graph) {
    return {
      status: status(null),
      files,
      nodes: [],
      dependents: [],
      truncated: false,
    };
  }
  const nodes = graph.getNodesInFiles(files);
  const changed = new Set(files);
  const visited = new Set(nodes.map((node) => node.id));
  let frontier = [...visited];
  const dependents: (ReturnType<typeof edgeViews>[number] & {
    sameFile: boolean;
    depth: number;
  })[] = [];
  const seen = new Set<string>();
  let truncated = false;
  for (
    let depth = 1;
    depth <= request.depth && frontier.length > 0;
    depth += 1
  ) {
    const incoming = graph
      .getIncomingEdgesTo(frontier)
      .filter(
        (edge) => edge.kind !== "contains" && edge.source !== edge.target,
      );
    const next = new Set<string>();
    for (const edge of edgeViews(graph, incoming)) {
      if (seen.has(edge.id)) {
        continue;
      }
      seen.add(edge.id);
      if (dependents.length >= 1000) {
        truncated = true;
        break;
      }
      dependents.push({
        ...edge,
        sameFile: changed.has(edge.source.filePath),
        depth,
      });
      if (!visited.has(edge.source.id)) {
        visited.add(edge.source.id);
        next.add(edge.source.id);
      }
    }
    if (truncated) {
      break;
    }
    frontier = [...next];
  }
  return {
    status: status(graph),
    files,
    nodes: nodes.slice(0, 1000).map(nodeView),
    dependents,
    truncated: truncated || nodes.length > 1000,
  };
}

async function main() {
  let input = "";
  for await (const chunk of process.stdin) {
    const text: unknown = chunk;
    input += Buffer.isBuffer(text) ? text.toString("utf8") : String(text);
    if (input.length > 32_000) {
      throw new Error("CodeGraph request is too large");
    }
  }
  const payload: unknown = JSON.parse(input);
  const request = RequestSchema.parse(payload);
  request.checkout = await realpath(request.checkout);
  await assertRepositoryBoundary(request.checkout);
  // Every app process takes this lock for its entire operation, including DB
  // replacement. CodeGraph retains its own lock for indexing and CLI interop.
  const directory = getCodeGraphDir(request.checkout);
  await mkdir(directory, { recursive: true });
  for (const name of [
    "",
    "codegraph.db",
    "codegraph.db-wal",
    "codegraph.db-shm",
    "devflow.lock",
    "codegraph.lock",
  ]) {
    const entry = await lstat(path.join(directory, name)).catch(() => null);
    if (entry?.isSymbolicLink()) {
      throw new Error("CodeGraph index paths must not be symbolic links");
    }
  }
  const operationLock = new FileLock(path.join(directory, "devflow.lock"));
  operationLock.acquire();
  let graph: CodeGraphSdk.CodeGraph | null = null;
  try {
    if (request.action === "index") {
      const initialized = CodeGraph.isInitialized(request.checkout);
      const rebuilding = request.mode === "rebuild";
      if (initialized && rebuilding) {
        const indexLock = new FileLock(path.join(directory, "codegraph.lock"));
        indexLock.withLock(() => undefined);
        graph = await CodeGraph.recreate(request.checkout);
      } else {
        graph = initialized
          ? await CodeGraph.open(request.checkout, { sync: false })
          : await CodeGraph.init(request.checkout, { index: false });
      }
      if (
        !rebuilding &&
        initialized &&
        (graph.getIndexState() !== "complete" || graph.isIndexStale())
      ) {
        graph.close();
        graph = null;
        const indexLock = new FileLock(path.join(directory, "codegraph.lock"));
        indexLock.withLock(() => undefined);
        graph = await CodeGraph.recreate(request.checkout);
      }
      if (
        rebuilding ||
        graph.getIndexState() !== "complete" ||
        graph.isIndexStale()
      ) {
        const result = await graph.indexAll();
        if (
          !result.success &&
          result.errors.some((error) => /lock/i.test(error.message))
        ) {
          throw new Error("CodeGraph index is locked by another process");
        }
        return {
          status: status(graph),
          filesErrored: result.filesErrored,
          errors: result.errors
            .slice(0, 20)
            .map((error) => `${error.filePath ?? "index"}: ${error.message}`),
        };
      }
      const result = await graph.sync();
      return {
        status: status(graph),
        filesErrored: result.failedFilePaths?.length ?? 0,
        errors: (result.failedFilePaths ?? [])
          .slice(0, 20)
          .map((file) => `Failed to index ${file}`),
      };
    }
    if (CodeGraph.isInitialized(request.checkout)) {
      graph = await CodeGraph.open(request.checkout, { sync: false });
      // Queries reconcile checkout changes, including git pull/branch switches.
      // An interrupted/old full index must be explicitly rebuilt, never called complete.
      if (graph.getIndexState() === "complete" && !graph.isIndexStale()) {
        await graph.sync();
      }
    }
    return request.action === "search"
      ? await search(graph, request)
      : impact(graph, request);
  } finally {
    graph?.close();
    operationLock.release();
  }
}

// A synchronous write to the nonblocking child pipe can fail with EAGAIN
// after a partial JSON frame. Exit only once Node has flushed the entire frame.
function respond(payload: unknown, code: number) {
  process.stdout.write(JSON.stringify(payload), () => process.exit(code));
}

main()
  .then((data) => {
    respond({ ok: true, data }, 0);
  })
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : "CodeGraph operation failed";
    const status =
      error instanceof z.ZodError ||
      message.includes("repository-relative") ||
      message === "File path is required" ||
      message.includes("escapes the checkout") ||
      message.includes("targets a protected") ||
      message.includes("must not be symbolic")
        ? 400
        : /lock|already.*index/i.test(message)
          ? 409
          : 500;
    respond({ ok: false, error: message, status }, 1);
  });
