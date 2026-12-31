import { useCallback } from "react";
import { useTranslations } from "use-intl";

import { WorkspaceShell } from "@/components/workspace-header";
import ActiveAlertsPanel from "@/features/oncall/components/active-alerts-panel";
import AIOpsBtn from "@/features/oncall/components/ai-ops-btn";
import ChatContainer from "@/features/oncall/components/chat-container";
import { useOnCallChat } from "@/features/oncall/components/chat-provider";
import LoadingOverlay from "@/features/oncall/components/loading-overlay";
import { OncallSettings } from "@/features/oncall/components/oncall-settings";
import Sidebar from "@/features/oncall/components/sidebar";

export default function OnCallChat() {
  const t = useTranslations("chat");
  const {
    isStreaming,
    messages,
    sessionId,
    mode,
    setMode,
    histories,
    overlay,
    showNotification,
    newChat,
    loadChatHistory,
    deleteChatHistory,
    sendMessage,
    sendA2uiAction,
    triggerAIOps,
    uploadFile,
    addMessage,
  } = useOnCallChat();

  const handleAIOps = useCallback(async () => {
    if (isStreaming) {
      showNotification(t("notifications.waitForOperation"), "warning");
      return;
    }
    await triggerAIOps();
  }, [isStreaming, showNotification, triggerAIOps, t]);

  const handleUpload = useCallback(
    async (file: File) => {
      const msg = await uploadFile(file);
      if (msg) {
        addMessage({ type: "assistant", content: msg });
      }
    },
    [uploadFile, addMessage],
  );

  return (
    <>
      <WorkspaceShell
        sidebar={
          <Sidebar
            histories={histories}
            activeId={sessionId}
            onNewChat={newChat}
            onLoad={loadChatHistory}
            onDelete={deleteChatHistory}
          />
        }
        actions={
          <>
            <AIOpsBtn
              onClick={() => {
                void handleAIOps();
              }}
              disabled={isStreaming}
            />
            <OncallSettings />
          </>
        }
      >
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <ChatContainer
            messages={messages}
            isStreaming={isStreaming}
            sessionId={sessionId}
            mode={mode}
            onModeChange={setMode}
            onSend={(text) => {
              void sendMessage(text);
            }}
            onA2uiAction={(messageIndex, action) => {
              void sendA2uiAction(messageIndex, action);
            }}
            onUpload={(file) => {
              void handleUpload(file);
            }}
          />
          <ActiveAlertsPanel />
        </div>
      </WorkspaceShell>
      <LoadingOverlay overlay={overlay} />
    </>
  );
}
