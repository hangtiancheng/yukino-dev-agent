import { runCodeGraph } from "./codegraph-client";
import { errorMessage, failRaw, type ApiDevFlowKey } from "./http";
import { getRepoOrThrow, requireCheckout, WorkspaceError } from "./workspace";

import {
  GraphImpactSchema,
  GraphIndexSchema,
  GraphSearchQuerySchema,
  GraphSearchSchema,
  type GraphSearchQuery,
} from "@/lib/dev-flow/codegraph-types";

export type { GraphImpact as ImpactReport } from "@/lib/dev-flow/codegraph-types";

export async function indexCodeGraph(repoId: string, mode: "rebuild" | "sync") {
  const checkout = await requireCheckout(await getRepoOrThrow(repoId));
  return runCodeGraph(checkout, { action: "index", mode }, GraphIndexSchema);
}

export async function searchCodeGraph(
  repoId: string,
  filters: GraphSearchQuery = {},
) {
  const checkout = await requireCheckout(await getRepoOrThrow(repoId));
  return runCodeGraph(
    checkout,
    { action: "search", ...GraphSearchQuerySchema.parse(filters) },
    GraphSearchSchema,
  );
}

export async function impactForFiles(
  repoId: string,
  files: string[],
  depth = 2,
) {
  const checkout = await requireCheckout(await getRepoOrThrow(repoId));
  const uniqueFiles = [...new Set(files)];
  const report = await runCodeGraph(
    checkout,
    { action: "impact", files: uniqueFiles.slice(0, 50), depth },
    GraphImpactSchema,
  );
  return { ...report, truncated: report.truncated || uniqueFiles.length > 50 };
}

const graphErrors: Partial<Record<number, ApiDevFlowKey>> = {
  502: "graphWorkerFailed",
  503: "graphBusy",
  504: "graphTimeout",
};

export function codeGraphFailure(error: unknown) {
  const status = error instanceof WorkspaceError ? error.status : 500;
  return failRaw(
    status,
    errorMessage(error),
    graphErrors[status] ?? "graphFailed",
  );
}
