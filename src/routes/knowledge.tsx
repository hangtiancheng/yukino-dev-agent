import { createFileRoute } from "@tanstack/react-router";

import OnCallKnowledge from "@/features/oncall/pages/knowledge";

export const Route = createFileRoute("/knowledge")({
  component: OnCallKnowledge,
});
