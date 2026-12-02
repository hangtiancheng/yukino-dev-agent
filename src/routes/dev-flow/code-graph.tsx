import { createFileRoute } from "@tanstack/react-router";

import CodeGraphPage from "@/features/dev-flow/pages/code-graph";

export const Route = createFileRoute("/dev-flow/code-graph")({
  component: CodeGraphPage,
});
