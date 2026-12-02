import { createFileRoute } from "@tanstack/react-router";

import ReposPage from "@/features/dev-flow/pages/repos";

export const Route = createFileRoute("/dev-flow/repos")({
  component: ReposPage,
});
