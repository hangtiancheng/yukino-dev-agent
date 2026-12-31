import type { A2uiClientAction } from "@a2ui/web_core/v0_9";
import { BookSearch, LifeBuoy, Search, Snowflake } from "lucide-react";
import { useTranslations } from "use-intl";

import ChatInput from "./chat-input";
import MessageList from "./msg-list";

import { Button } from "@/components/ui/button";
import type { ChatMessage, Mode } from "@/features/oncall/hooks/use-chat";

const SUGGESTION_KEYS = [
  { key: "suggestionOncall", icon: LifeBuoy },
  { key: "suggestionRunbook", icon: BookSearch },
  { key: "suggestionIncident", icon: Search },
] as const;

interface ChatContainerProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  sessionId: string;
  mode: Mode;
  onModeChange: (m: Mode) => void;
  onSend: (text: string) => void;
  onA2uiAction: (messageIndex: number, action: A2uiClientAction) => void;
  onUpload: (file: File) => void;
}

export default function ChatContainer({
  messages,
  isStreaming,
  sessionId,
  mode,
  onModeChange,
  onSend,
  onA2uiAction,
  onUpload,
}: ChatContainerProps) {
  const t = useTranslations("chat");
  const centered = messages.length === 0;

  return (
    <div
      className={`relative flex min-h-0 flex-1 flex-col ${centered ? "justify-center-safe overflow-y-auto" : "overflow-hidden"}`}
    >
      {centered ? (
        <div className="mx-auto w-full max-w-[51rem] shrink-0 px-4 pt-6 pb-5 sm:px-6">
          <Snowflake
            className="mb-4 size-11 rounded-2xl bg-accent p-2 text-accent-foreground ring-1 ring-primary/15"
            strokeWidth={1.4}
          />
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance text-foreground sm:text-3xl">
            {t("greeting")}
          </h1>
        </div>
      ) : (
        <MessageList
          key={sessionId}
          messages={messages}
          isStreaming={isStreaming}
          sessionId={sessionId}
          onA2uiAction={onA2uiAction}
        />
      )}
      <div className="w-full shrink-0 px-2 pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:px-6 xl:pb-5">
        <div className="mx-auto w-full max-w-3xl">
          <ChatInput
            isStreaming={isStreaming}
            mode={mode}
            onModeChange={onModeChange}
            onSend={onSend}
            onUpload={onUpload}
          />
          {centered ? (
            <div className="mt-3 grid gap-2 pb-5 sm:grid-cols-3">
              {SUGGESTION_KEYS.map(({ key, icon: Icon }) => (
                <Button
                  variant="outline"
                  size="row"
                  key={key}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => {
                    onSend(t(key));
                  }}
                  className="flex items-start gap-2.5 rounded-xl bg-card/70 p-3 text-xs leading-relaxed text-foreground/80 hover:border-primary/30 hover:bg-accent"
                >
                  <Icon
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    strokeWidth={1.75}
                  />
                  <span>{t(key)}</span>
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
