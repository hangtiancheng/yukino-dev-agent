import type { A2uiClientAction } from "@a2ui/web_core/v0_9";
import { ChevronDown, FileText, Sparkles, Wrench } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useState } from "react";
import { useTranslations } from "use-intl";

import FeedbackControl from "./feedback-control";

import Markdown from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Message,
  MessageAvatar,
  MessageContent,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverTitle,
  PopoverDescription,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { A2uiView } from "@/features/oncall/components/a2ui-view";
import type {
  ChatMessage,
  ChatReference,
  ChatToolCall,
} from "@/features/oncall/hooks/use-chat";
import type { KnowledgeType } from "@/lib/knowledge-types";
import { cn } from "@/lib/utils";

interface MessageListProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  sessionId: string;
  onA2uiAction: (messageIndex: number, action: A2uiClientAction) => void;
}

export default function MessageList({
  messages,
  isStreaming,
  sessionId,
  onA2uiAction,
}: MessageListProps) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport>
          <MessageScrollerContent className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
            {messages.map((m, i) => (
              <MessageScrollerItem
                key={i}
                scrollAnchor={i === messages.length - 1}
              >
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    y: { type: "spring", visualDuration: 0.4, bounce: 0.18 },
                    opacity: { duration: 0.25, ease: "easeOut" },
                  }}
                >
                  <MessageItem
                    message={m}
                    index={i}
                    sessionId={sessionId}
                    streaming={
                      isStreaming &&
                      i === messages.length - 1 &&
                      m.type === "assistant"
                    }
                    onA2uiAction={onA2uiAction}
                  />
                </motion.div>
              </MessageScrollerItem>
            ))}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}

function DetailSteps({ detail }: { detail: string[] }) {
  const t = useTranslations("chat");
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="rounded-full text-muted-foreground"
          >
            <ChevronDown
              data-icon="inline-start"
              className={cn(
                "transition-transform duration-300",
                open && "rotate-180",
              )}
            />
            {t("viewDetails", { count: detail.length })}
          </Button>
        }
      />
      <AnimatePresence initial={false}>
        {open && (
          <CollapsibleContent
            render={
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{
                  height: { duration: 0.32, ease: [0.23, 1, 0.32, 1] },
                  opacity: { duration: 0.2, ease: "easeOut" },
                }}
                className="overflow-hidden"
              />
            }
          >
            <div className="flex flex-col gap-2 pt-2">
              {detail.map((d, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border-l-2 border-primary/40 bg-card py-2 pr-3 pl-3 text-xs"
                >
                  <Badge variant="outline" className="mt-px shrink-0">
                    {t("step", { index: idx + 1 })}
                  </Badge>
                  <Markdown
                    content={d}
                    className="max-w-none min-w-0 flex-1 text-xs leading-relaxed wrap-break-word text-muted-foreground"
                  />
                </div>
              ))}
            </div>
          </CollapsibleContent>
        )}
      </AnimatePresence>
    </Collapsible>
  );
}

const KNOWLEDGE_TYPE_KEYS: Record<
  KnowledgeType,
  "sop" | "document" | "diagnosticCase"
> = {
  sop: "sop",
  document: "document",
  "diagnostic-case": "diagnosticCase",
};

function referenceStageTrace(
  ref: ChatReference,
  labels: { vector: string; bm25: string; rerank: string },
): string {
  const stages = ref.stages;
  if (!stages) {
    return "";
  }
  const parts: string[] = [];
  if (stages.vectorRank !== undefined) {
    parts.push(
      `${labels.vector} #${stages.vectorRank}${
        stages.vectorScore !== undefined
          ? ` (${stages.vectorScore.toFixed(3)})`
          : ""
      }`,
    );
  }
  if (stages.bm25Rank !== undefined) {
    parts.push(
      `${labels.bm25} #${stages.bm25Rank}${
        stages.bm25Score !== undefined
          ? ` (${stages.bm25Score.toFixed(3)})`
          : ""
      }`,
    );
  }
  if (stages.rerankRank !== undefined) {
    parts.push(
      `${labels.rerank} #${stages.rerankRank}${
        stages.rerankScore !== undefined
          ? ` (${stages.rerankScore.toFixed(3)})`
          : ""
      }`,
    );
  }
  return parts.length > 0 ? `\n${parts.join(" · ")}` : "";
}

function References({ references }: { references: ChatReference[] }) {
  const t = useTranslations("chat");
  return (
    <div
      aria-label={t("sources")}
      className="mt-2 flex flex-wrap items-center gap-1.5"
    >
      {references.map((ref, i) => {
        const trace = referenceStageTrace(ref, {
          vector: t("stageVector"),
          bm25: t("stageBm25"),
          rerank: t("stageRerank"),
        });
        return (
          <Popover key={`${ref.source}-${i}`}>
            <PopoverTrigger
              openOnHover
              delay={200}
              closeDelay={150}
              render={
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 max-w-full min-w-0 justify-start gap-1.5 rounded-lg bg-card px-2 text-xs font-normal text-foreground/85 hover:border-primary/30 hover:bg-accent aria-expanded:border-primary/30 aria-expanded:bg-accent sm:h-7 sm:max-w-64"
                />
              }
            >
              <FileText className="size-3.5 text-primary" />
              <span className="truncate">{ref.title}</span>
              {ref.stages?.rerankRank !== undefined && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  #{ref.stages.rerankRank}
                </span>
              )}
            </PopoverTrigger>
            <PopoverContent
              align="start"
              sideOffset={8}
              className="max-h-[min(24rem,var(--available-height))] w-[min(22rem,calc(100vw-2rem))] gap-3 overflow-y-auto rounded-xl p-4 wrap-anywhere shadow-lift"
            >
              <div className="flex items-start gap-2.5">
                <span className="rounded-lg bg-accent p-2 text-accent-foreground">
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0">
                  <PopoverTitle className="text-sm leading-5 font-semibold">
                    {ref.title}
                  </PopoverTitle>
                  <PopoverDescription className="mt-0.5 font-mono text-[11px]">
                    {ref.source}
                  </PopoverDescription>
                </div>
              </div>
              <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-foreground/90">
                {ref.excerpt}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5 text-xs text-muted-foreground tabular-nums">
                {ref.knowledgeType && (
                  <Badge>
                    {t(
                      `knowledgeTypes.${KNOWLEDGE_TYPE_KEYS[ref.knowledgeType]}`,
                    )}
                  </Badge>
                )}
                <Badge variant="secondary">
                  {t("sourceScore")} {ref.score.toFixed(3)}
                </Badge>
                {trace && <span className="w-full text-[11px]">{trace}</span>}
              </div>
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}

const TOOL_STATE_KEYS: Record<
  ChatToolCall["state"],
  "call" | "result" | "error"
> = {
  call: "call",
  result: "result",
  error: "error",
};

function ToolCallBadges({ toolCalls }: { toolCalls: ChatToolCall[] }) {
  const t = useTranslations("chat");
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
      {toolCalls.map((tc) => (
        <Badge
          key={tc.id}
          variant={tc.state === "error" ? "destructive" : "outline"}
          className="gap-1 font-normal"
        >
          {tc.state === "call" ? (
            <Spinner className="size-3 shrink-0" />
          ) : (
            <Wrench className="size-3 shrink-0" />
          )}
          <span className="max-w-40 truncate">{tc.name}</span>
          <span className={tc.state === "error" ? "" : "text-muted-foreground"}>
            {t(`toolStates.${TOOL_STATE_KEYS[tc.state]}`)}
          </span>
        </Badge>
      ))}
    </div>
  );
}

function ReasoningDetails({
  reasoning,
  streaming,
}: {
  reasoning: string;
  streaming: boolean;
}) {
  const t = useTranslations("chat");
  return (
    <Collapsible className="mb-1.5">
      <CollapsibleTrigger className="flex items-center gap-1 text-xs text-muted-foreground select-none hover:text-foreground">
        {t("reasoning")}
        <ChevronDown className="size-3 transition-transform in-aria-expanded:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1 max-h-60 overflow-y-auto rounded-md border-l-2 border-border border-l-primary/60 bg-muted/40 py-2 pr-3 pl-3">
        <Markdown
          content={reasoning}
          streaming={streaming}
          className="max-w-none min-w-0 text-xs leading-relaxed text-muted-foreground"
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

const MessageItem = memo(function MessageItem({
  message,
  index,
  sessionId,
  streaming,
  onA2uiAction,
}: {
  message: ChatMessage;
  index: number;
  sessionId: string;
  streaming: boolean;
  onA2uiAction: (messageIndex: number, action: A2uiClientAction) => void;
}) {
  const t = useTranslations("chat");
  if (message.type === "user") {
    return (
      <Message align="end">
        <Bubble
          align="end"
          variant="tinted"
          className="max-w-[88%] sm:max-w-[80%]"
        >
          <BubbleContent className="rounded-2xl rounded-br-sm whitespace-pre-wrap ring-1 ring-primary/10">
            {message.content}
          </BubbleContent>
        </Bubble>
      </Message>
    );
  }
  return (
    <Message>
      <MessageAvatar className="size-8 self-start border border-current bg-primary/10 text-primary">
        <Sparkles className="size-4" />
      </MessageAvatar>
      <MessageContent>
        {message.detail && message.detail.length > 0 && (
          <DetailSteps detail={message.detail} />
        )}
        {message.toolCalls && message.toolCalls.length > 0 && (
          <ToolCallBadges toolCalls={message.toolCalls} />
        )}
        {message.reasoning && message.reasoning !== "" && (
          <ReasoningDetails
            reasoning={message.reasoning}
            streaming={streaming && message.content === ""}
          />
        )}
        {message.pending ? (
          <div className="flex items-center gap-2 py-1 text-muted-foreground">
            <Spinner />
            <span className="text-sm">{t("thinking")}</span>
          </div>
        ) : (
          <Markdown content={message.content} streaming={streaming} />
        )}
        {message.references && message.references.length > 0 && (
          <References references={message.references} />
        )}
        {message.a2ui && message.a2ui.length > 0 && (
          <A2uiView
            messages={message.a2ui}
            onRawAction={(action) => {
              onA2uiAction(index, action);
            }}
          />
        )}
        {!streaming && !message.pending && sessionId !== "" && (
          <FeedbackControl
            targetType="chat_message"
            targetId={`${sessionId}:${index}`}
            sessionId={sessionId}
            compact
          />
        )}
      </MessageContent>
    </Message>
  );
});
