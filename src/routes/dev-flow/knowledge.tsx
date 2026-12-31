import { createFileRoute } from "@tanstack/react-router";

import KnowledgePage from "@/features/dev-flow/pages/knowledge";

export const Route = createFileRoute("/dev-flow/knowledge")({
  component: KnowledgePage,
});
