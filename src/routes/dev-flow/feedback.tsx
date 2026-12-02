import { createFileRoute } from "@tanstack/react-router";

import FeedbackPage from "@/features/dev-flow/pages/feedback";

export const Route = createFileRoute("/dev-flow/feedback")({
  component: FeedbackPage,
});
