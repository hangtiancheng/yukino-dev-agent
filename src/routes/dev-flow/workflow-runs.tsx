import { createFileRoute } from "@tanstack/react-router";

import WorkflowRunsPage from "@/features/dev-flow/pages/workflow-runs";

export const Route = createFileRoute("/dev-flow/workflow-runs")({
  component: WorkflowRunsPage,
});
