import { createFileRoute } from "@tanstack/react-router";

import DraftsPage from "@/features/dev-flow/pages/drafts";

export const Route = createFileRoute("/dev-flow/drafts")({
  component: DraftsPage,
});
