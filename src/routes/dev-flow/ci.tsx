import { createFileRoute } from "@tanstack/react-router";

import CiPage from "@/features/dev-flow/pages/ci";

export const Route = createFileRoute("/dev-flow/ci")({
  component: CiPage,
});
