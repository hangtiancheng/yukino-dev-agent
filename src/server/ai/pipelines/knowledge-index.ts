import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

import { isKnowledgeType, type KnowledgeType } from "@/lib/knowledge-types";
import { loadFile } from "@/server/ai/loader";
import { config } from "@/server/config";
import { count, deleteByExpr, quote } from "@/server/milvus/client";
import { deleteBySource, indexChunks } from "@/server/milvus/indexer";

interface MarkdownChunk {
  content: string;
  title: string;
}

export function parseFrontmatterKnowledgeType(
  content: string,
): KnowledgeType | undefined {
  const match =
    /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!match) {
    return undefined;
  }
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^\s*knowledgeType\s*:\s*(.+?)\s*$/.exec(line);
    if (!kv) {
      continue;
    }
    const value = kv[1].replaceAll(/^["']|["']$/g, "");
    if (isKnowledgeType(value)) {
      return value;
    }
  }
  return undefined;
}

export function classifyKnowledgeType(
  fileName: string,
  content: string,
): KnowledgeType {
  const explicit = parseFrontmatterKnowledgeType(content);
  if (explicit) {
    return explicit;
  }
  const name = fileName.toLowerCase();
  if (name.startsWith("aiops-case-")) {
    return "diagnostic-case";
  }
  if (name.includes("sop")) {
    return "sop";
  }
  if (/standard operating procedure/i.test(content.slice(0, 2000))) {
    return "sop";
  }
  return "document";
}

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;

const splitter = RecursiveCharacterTextSplitter.fromLanguage("markdown", {
  chunkSize: CHUNK_SIZE,
  chunkOverlap: CHUNK_OVERLAP,
});

const HEADING_PATTERN = /^#{1,6} +(.+)$/;

function headingsIn(chunk: string): string[] {
  const titles: string[] = [];
  for (const line of chunk.split("\n")) {
    const match = HEADING_PATTERN.exec(line);
    if (match) {
      titles.push(match[1].trim());
    }
  }
  return titles;
}

async function splitMarkdown(content: string): Promise<MarkdownChunk[]> {
  const parts = await splitter.splitText(content);
  const chunks: MarkdownChunk[] = [];
  let currentTitle = "";
  for (const part of parts) {
    const titles = headingsIn(part);
    chunks.push({ content: part, title: titles[0] ?? currentTitle });
    if (titles.length > 0) {
      currentTitle = titles[titles.length - 1];
    }
  }
  return chunks;
}

async function readKnowledgeText(filePath: string): Promise<string> {
  if (
    !SUPPORTED_EXTENSIONS.has(path.extname(filePath).toLowerCase()) ||
    !(await lstat(filePath)).isFile()
  ) {
    throw new Error("Expected a regular knowledge document");
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".pdf" || ext === ".docx") {
    const { extractBinaryDocumentText } =
      await import("@/server/ai/doc-extract");
    const source = path.basename(filePath);
    const buffer = await readFile(filePath);
    const text = await extractBinaryDocumentText(source, buffer);
    if (text === null || text.trim() === "") {
      throw new Error(
        `${source}: no extractable text (scanned image PDF or empty document)`,
      );
    }
    return text;
  }
  return (await loadFile(filePath)).content;
}

async function indexDocument(
  filePath: string,
  {
    knowledgeTypeOverride,
    allowSkip = false,
    publish,
  }: {
    knowledgeTypeOverride?: KnowledgeType;
    allowSkip?: boolean;
    publish?: () => Promise<void>;
  } = {},
): Promise<{ chunks: number; skipped: boolean }> {
  const source = path.basename(filePath);
  const content = await readKnowledgeText(filePath);
  const parts = (await splitMarkdown(content)).filter(
    (part) => part.content.trim() !== "",
  );
  const knowledgeType =
    knowledgeTypeOverride ?? classifyKnowledgeType(source, content);
  const hash = createHash("sha256").update(`${source}\0${knowledgeType}\0`);
  for (const part of parts) {
    hash.update(JSON.stringify(part));
  }
  const prefix = `${hash.digest("hex")}:`;
  const chunks = parts.map((part, index) => ({
    id: `${prefix}${index}`,
    content: part.content,
    metadata: {
      _source: source,
      title: part.title,
      knowledgeType,
    },
  }));
  const sourceFilter = `source == ${quote(source)}`;
  const revisionFilter = `id like ${quote(`${prefix}%`)}`;
  const currentFilter = `${sourceFilter} and ${revisionFilter}`;
  const existingChunks = allowSkip || publish ? await count(currentFilter) : 0;
  const skipped = allowSkip && existingChunks === chunks.length;
  const indexed = skipped ? 0 : await indexChunks(chunks);
  if (publish) {
    try {
      await publish();
    } catch (error) {
      if (existingChunks === 0 && indexed > 0) {
        await deleteByExpr(currentFilter).catch((cleanupError: unknown) => {
          console.warn(
            "[knowledge-index] unpublished revision cleanup failed:",
            cleanupError,
          );
        });
      }
      throw error;
    }
  }
  // Keep the previous version searchable until the replacement is published.
  await deleteByExpr(`${sourceFilter} and not (${revisionFilter})`);
  return { chunks: indexed, skipped };
}

const documentOperations = new Map<string, Promise<void>>();

async function withKnowledgeDocumentLock<T>(
  filePath: string,
  run: () => Promise<T>,
): Promise<T> {
  const key = path.resolve(filePath);
  const previous = documentOperations.get(key) ?? Promise.resolve();
  const result = previous.then(run);
  const settled = result.then(
    () => undefined,
    () => undefined,
  );
  documentOperations.set(key, settled);
  try {
    return await result;
  } finally {
    if (documentOperations.get(key) === settled) {
      documentOperations.delete(key);
    }
  }
}

export async function buildKnowledgeIndex(
  filePath: string,
  knowledgeTypeOverride?: KnowledgeType,
): Promise<number> {
  return withKnowledgeDocumentLock(filePath, async () => {
    const { chunks } = await indexDocument(filePath, { knowledgeTypeOverride });
    return chunks;
  });
}

function ignoreMissingFile(error: unknown): undefined {
  if (error instanceof Error && "code" in error && error.code === "ENOENT") {
    return undefined;
  }
  throw error;
}

export async function indexKnowledgeUpload(
  target: string,
  buffer: Buffer,
  knowledgeType?: KnowledgeType,
): Promise<{ chunks: number; skipped: boolean }> {
  return withKnowledgeDocumentLock(target, async () => {
    const info = await lstat(target).catch(ignoreMissingFile);
    if (info && !info.isFile()) {
      throw new Error("Expected a regular knowledge document");
    }
    const existing = info ? await readFile(target) : undefined;
    if (existing?.equals(buffer)) {
      return indexDocument(target, {
        knowledgeTypeOverride: knowledgeType,
        allowSkip: true,
      });
    }

    const dir = path.dirname(target);
    await mkdir(dir, { recursive: true });
    const staging = await mkdtemp(path.join(dir, ".upload-"));
    try {
      const staged = path.join(staging, path.basename(target));
      await writeFile(staged, buffer);
      return await indexDocument(staged, {
        knowledgeTypeOverride: knowledgeType,
        publish: () => rename(staged, target),
      });
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(
        (error: unknown) => {
          console.warn("[knowledge-index] upload cleanup failed:", error);
        },
      );
    }
  });
}

export async function removeKnowledgeDocument(
  filePath: string,
): Promise<boolean> {
  return withKnowledgeDocumentLock(filePath, async () => {
    const info = await lstat(filePath).catch(ignoreMissingFile);
    if (!info?.isFile()) {
      return false;
    }
    await deleteBySource(path.basename(filePath));
    await unlink(filePath);
    return true;
  });
}

const SUPPORTED_EXTENSIONS = new Set([
  ".md",
  ".markdown",
  ".txt",
  ".pdf",
  ".docx",
]);

export async function previewChunks(
  filePath: string,
  limit = 12,
): Promise<{
  total: number;
  chunks: { content: string; title: string }[];
}> {
  const content = await readKnowledgeText(filePath);
  const parts = await splitMarkdown(content);
  return { total: parts.length, chunks: parts.slice(0, limit) };
}

let initialIndex: Promise<void> | undefined;

export function getInitialKnowledgeIndex() {
  return initialIndex;
}

export function startInitialKnowledgeIndex() {
  initialIndex ??= indexDataDir()
    .catch((error: unknown) => {
      console.error("[startup] knowledge indexing failed:", error);
    })
    .finally(() => {
      initialIndex = undefined;
    });
  return initialIndex;
}

async function indexDataDir(): Promise<void> {
  const dir = path.resolve(config.fileDir);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    console.warn(`[knowledge-index] data dir not found, skipping: ${dir}`);
    return;
  }

  const files = entries
    .filter(
      (e) =>
        e.isFile() &&
        SUPPORTED_EXTENSIONS.has(path.extname(e.name).toLowerCase()),
    )
    .map((e) => e.name);
  console.log(`[knowledge-index] indexing ${files.length} file(s) from ${dir}`);

  for (const file of files) {
    try {
      const count = await buildKnowledgeIndex(path.join(dir, file));
      console.log(`[knowledge-index] indexed ${file}: ${count} chunk(s)`);
    } catch (e) {
      console.error(`[knowledge-index] failed to index ${file}:`, e);
    }
  }
}
