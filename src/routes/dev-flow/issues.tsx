import { createFileRoute } from "@tanstack/react-router";

import IssuesPage from "@/features/dev-flow/pages/issues";

export const Route = createFileRoute("/dev-flow/issues")({
  component: IssuesPage,
});
