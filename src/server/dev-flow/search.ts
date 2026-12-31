import {
  dedupeNearDuplicates,
  limitPerParent,
  heuristicRerank,
  expandSiblings,
} from "./retrieval-post";

import { rerankEnabled, tryRerank } from "@/server/ai/rerank";
import {
  retrieveRaw,
  type RetrievedDoc,
  type RetrievalMethod,
} from "@/server/milvus/retriever";

export interface ScopedRetrieveOptions {
  method?: RetrievalMethod;
  rerank?: boolean;
}

export async function scopedRetrieve(
  query: string,
  topK: number,
  filter: string,
  opts: ScopedRetrieveOptions = {},
): Promise<RetrievedDoc[]> {
  const useApiRerank = (opts.rerank ?? true) && rerankEnabled();
  const candidateLimit = Math.min(
    Math.max(topK * (useApiRerank ? 8 : 2), 20),
    100,
  );
  const raw = await retrieveRaw(
    query,
    candidateLimit,
    filter,
    opts.method ?? "hybrid",
  );
  const pool = limitPerParent(dedupeNearDuplicates(raw));
  if (opts.rerank === false) {
    return expandSiblings(pool.slice(0, topK));
  }

  let ranked: RetrievedDoc[] = [];
  const reasons = new Map<string, string>();
  if (useApiRerank && pool.length > 1) {
    const items = await tryRerank(
      query,
      pool.map((d) => d.content),
      Math.min(topK, pool.length),
    );
    if (items && items.length > 0) {
      ranked = items.map((r) => ({ ...pool[r.index], score: r.score }));
    }
  }
  if (ranked.length === 0) {
    const heuristic = heuristicRerank(query, pool, topK);
    ranked = heuristic.ranked;
    for (const doc of ranked) {
      const reason = heuristic.reasons.get(doc.id);
      if (reason) {
        reasons.set(doc.id, reason);
      }
    }
  }

  const expanded = await expandSiblings(ranked.slice(0, topK));
  return expanded.map((doc) => {
    const reason = reasons.get(doc.id);
    return reason
      ? { ...doc, metadata: { ...doc.metadata, rank_reason: reason } }
      : doc;
  });
}
