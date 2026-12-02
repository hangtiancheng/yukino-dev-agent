import { createFileRoute } from "@tanstack/react-router";

import GraphPage from "@/features/dev-flow/pages/graph";

export const Route = createFileRoute("/dev-flow/graph")({
  component: GraphPage,
});
