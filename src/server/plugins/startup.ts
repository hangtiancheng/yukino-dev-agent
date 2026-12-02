import { definePlugin } from "nitro";

import { indexDataDir } from "@/server/ai/pipelines/knowledge-index";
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

export default definePlugin(async (app) => {
  initObservability();
  app.hooks.hook("close", async () => {
    stopAutoSyncLoop();
    await Promise.all([
      prisma.$disconnect(),
      closeMilvus(),
      shutdownObservability(),
    ]);
  });

  try {
    await indexDataDir();
  } catch (error) {
    console.error("[startup] knowledge indexing failed:", error);
  }
  startAutoSyncLoop();
});
