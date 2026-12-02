import { createFileRoute } from "@tanstack/react-router";

import WorkspacesPage from "@/features/dev-flow/pages/workspaces";

export const Route = createFileRoute("/dev-flow/workspaces")({
  component: WorkspacesPage,
});
