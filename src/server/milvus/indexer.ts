import {
  upsert,
  deleteByExpr,
  quote,
  MAX_CONTENT_LENGTH,
  type MilvusRow,
} from "./client";

import { asString } from "@/lib/text";
import { embedTexts } from "@/server/ai/embedder";

export interface IndexChunk {
  id: string;
  content: string;
  embedText?: string;
  metadata: Record<string, unknown>;
}

export function utf8Prefix(text: string, limit: number) {
  const bytes = Buffer.from(text);
  if (bytes.length <= limit) {
    return text;
  }
  let end = limit;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) {
    end--;
  }
  return bytes.toString("utf8", 0, end);
}

export function serializeMetadata(metadata: Record<string, unknown>) {
  const json = JSON.stringify(metadata);
  if (Buffer.byteLength(json) <= 16384) {
    return json;
  }
  // Preserve identity and adjacency before optional descriptive fields.
  const compact: Record<string, unknown> = {};
  for (const key of [
    "_source",
    "doc_id",
    "chunk_index",
    "source_type",
    "knowledgeType",
    "sibling_ids",
    "parent_id",
    "doc_name",
    "title",
    "section_title",
  ]) {
    const value = metadata[key];
    const candidate =
      typeof value === "string" ? utf8Prefix(value, 1024) : value;
    if (
      Buffer.byteLength(JSON.stringify({ ...compact, [key]: candidate })) <=
      16384
    ) {
      compact[key] = candidate;
    }
  }
  return JSON.stringify(compact);
}

export async function indexChunks(chunks: IndexChunk[]): Promise<number> {
  if (chunks.length === 0) {
    return 0;
  }
  const vectors = await embedTexts(chunks.map((c) => c.embedText ?? c.content));

  const rows: MilvusRow[] = chunks.map((chunk, i) => ({
    id: chunk.id,
    vector: vectors?.[i] ?? null,
    content: utf8Prefix(chunk.content, MAX_CONTENT_LENGTH),
    source: asString(chunk.metadata._source),
    metadata: serializeMetadata(chunk.metadata),
    created_at: new Date().toISOString(),
  }));
  return upsert(rows);
}

export async function deleteBySource(source: string): Promise<void> {
  await deleteByExpr(`source == ${quote(source)}`);
}

export async function deleteBySourcePrefix(prefix: string): Promise<void> {
  const escaped = prefix.replaceAll("%", "\\%").replaceAll("_", "\\_");
  await deleteByExpr(`source like ${quote(`${escaped}%`)}`);
}
