import { createFileRoute } from "@tanstack/react-router";

import OnCallChat from "@/features/oncall/pages/chat";

export const Route = createFileRoute("/")({
  component: OnCallChat,
});
