import { definePlugin } from "nitro";

import { startInitialKnowledgeIndex } from "@/server/ai/pipelines/knowledge-index";
import { closeLogMcpClient } from "@/server/ai/tools/query-log";
import { prisma } from "@/server/db";
import {
  startAutoSyncLoop,
  stopAutoSyncLoop,
} from "@/server/dev-flow/scheduler";
import { close as closeMilvus } from "@/server/milvus/client";
import {
  initObservability,
  shutdownObservability,
} from "@/server/observability";

const operationalPaths = new Set([
  "/api/ready",
  "/api/config_check",
  "/api/metrics",
  "/api/log",
]);

export default definePlugin((app) => {
  initObservability();

  const indexing = startInitialKnowledgeIndex();
  // Keep diagnostics reachable while application APIs wait for the initial index.
  const releaseRequests = app.hooks.hook("request", (event) => {
    const pathname = new URL(event.req.url).pathname.replace(/\/$/, "");
    if (pathname.startsWith("/api/") && !operationalPaths.has(pathname)) {
      return indexing;
    }
  });
  let closing = false;
  void indexing.then(() => {
    releaseRequests();
    if (!closing) {
      startAutoSyncLoop();
    }
  });

  app.hooks.hook("close", async () => {
    closing = true;
    stopAutoSyncLoop();
    await indexing;
    await Promise.all([
      prisma.$disconnect(),
      closeMilvus(),
      closeLogMcpClient(),
      shutdownObservability(),
    ]);
  });
});
