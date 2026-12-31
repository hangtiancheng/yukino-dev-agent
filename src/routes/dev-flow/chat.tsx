import { createFileRoute } from "@tanstack/react-router";

import ChatPage from "@/features/dev-flow/pages/chat";

export const Route = createFileRoute("/dev-flow/chat")({
  component: ChatPage,
});
