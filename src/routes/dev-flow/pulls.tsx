import { createFileRoute } from "@tanstack/react-router";

import PullsPage from "@/features/dev-flow/pages/pulls";

export const Route = createFileRoute("/dev-flow/pulls")({
  component: PullsPage,
});
