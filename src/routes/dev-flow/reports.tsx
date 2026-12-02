import { createFileRoute } from "@tanstack/react-router";

import ReportsPage from "@/features/dev-flow/pages/reports";

export const Route = createFileRoute("/dev-flow/reports")({
  component: ReportsPage,
});
