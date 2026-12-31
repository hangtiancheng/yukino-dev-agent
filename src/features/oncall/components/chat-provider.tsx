import { useLocation } from "@tanstack/react-router";
import { createContext, useContext, type ReactNode } from "react";

import { useChat } from "@/features/oncall/hooks/use-chat";

const ChatContext = createContext<ReturnType<typeof useChat> | null>(null);

// Keep the session and its stream alive when the OnCall route unmounts.
export function OnCallChatProvider({ children }: { children: ReactNode }) {
  const onCall = useLocation({
    select: (location) => location.pathname === "/",
  });
  const chat = useChat(onCall);
  return <ChatContext.Provider value={chat}>{children}</ChatContext.Provider>;
}

export function useOnCallChat() {
  const chat = useContext(ChatContext);
  if (!chat) {
    throw new Error("useOnCallChat requires OnCallChatProvider");
  }
  return chat;
}
