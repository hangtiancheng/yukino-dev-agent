import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { embed, embedMany, type EmbeddingModel } from "ai";

import { config } from "@/server/config";

const EMBED_BATCH_SIZE = 10;

function createEmbeddingProvider(): EmbeddingModel {
  const openai = createOpenAICompatible({
    name: "openai",
    baseURL: config.openaiEmbedding.baseURL,
    apiKey: config.openaiEmbedding.apiKey,
  });
  return openai.embeddingModel(config.openaiEmbedding.model);
}

export const embeddingModel = createEmbeddingProvider();

let retryAt = 0;
let warned = false;

function remoteConfigured(): boolean {
  return config.openaiEmbedding.apiKey.trim() !== "";
}

export function embeddingAvailable(): boolean {
  return remoteConfigured() && Date.now() >= retryAt;
}

export function embeddingFallbackActive(): boolean {
  return !embeddingAvailable();
}

function warnFallback(reason: string): void {
  if (warned) {
    return;
  }
  warned = true;
  console.warn(
    `[embedding] ${reason}; dense similarity search is disabled and ` +
      "retrieval degrades to BM25.",
  );
}

if (embeddingFallbackActive()) {
  warnFallback("no embedding API key configured");
}

function markRemoteFailure(error: unknown): void {
  retryAt = Date.now() + 60_000;
  const message = error instanceof Error ? error.message : String(error);
  warnFallback(`embedding provider failed (${message})`);
}

export async function embedText(text: string): Promise<number[] | null> {
  if (embeddingFallbackActive()) {
    return null;
  }
  try {
    const { embedding } = await embed({ model: embeddingModel, value: text });
    return embedding;
  } catch (error) {
    markRemoteFailure(error);
    return null;
  }
}

export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  if (embeddingFallbackActive()) {
    return null;
  }
  const results: number[][] = [];
  try {
    for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
      const { embeddings } = await embedMany({
        model: embeddingModel,
        values: texts.slice(i, i + EMBED_BATCH_SIZE),
      });
      results.push(...embeddings);
    }
    return results;
  } catch (error) {
    markRemoteFailure(error);
    return null;
  }
}
