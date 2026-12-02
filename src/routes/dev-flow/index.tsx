import { createFileRoute } from "@tanstack/react-router";

import IndexPage from "@/features/dev-flow/pages/index";

export const Route = createFileRoute("/dev-flow/")({
  component: IndexPage,
});
