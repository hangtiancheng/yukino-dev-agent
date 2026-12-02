import { createFileRoute } from "@tanstack/react-router";

import CodePage from "@/features/dev-flow/pages/code";

export const Route = createFileRoute("/dev-flow/code")({
  component: CodePage,
});
