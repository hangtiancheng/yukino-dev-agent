import type { A2uiClientAction } from "@a2ui/web_core/v0_9";
import { useState, useCallback, useEffect, useMemo } from "react";
import { useTranslations } from "use-intl";
import { z } from "zod/v4";

import { toast } from "@/components/ui/toast";
import { runAiOpsStream } from "@/features/oncall/hooks/aiops-stream";
import type { KnowledgeType } from "@/lib/knowledge-types";
import {
  a2uiActionResponseSchema,
  chatReferenceSchema,
  chatResponseSchema,
  uploadResponseSchema,
} from "@/lib/schemas";

export type Mode = "quick" | "stream";

export interface ChatReferenceStages {
  vectorRank?: number;
  vectorScore?: number;
  bm25Rank?: number;
  bm25Score?: number;
  rerankRank?: number;
  rerankScore?: number;
}

export interface ChatReference {
  title: string;
  source: string;
  score: number;
  excerpt: string;
  knowledgeType?: KnowledgeType;
  stages?: ChatReferenceStages;
}

export interface ChatToolCall {
  id: string;
  name: string;
  state: "call" | "result" | "error";
}

export interface ChatMessage {
  type: "user" | "assistant";
  content: string;
  detail?: string[];
  a2ui?: unknown[];
  references?: ChatReference[];
  reasoning?: string;
  toolCalls?: ChatToolCall[];
  pending?: boolean;
}

export interface ChatHistory {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AIOpsResult {
  result: string;
  detail: string[];
  a2ui?: unknown[];
}

export type NotificationType = "info" | "success" | "warning" | "error";

interface OverlayState {
  show: boolean;
  text: string;
  subtext: string;
}

const MAX_HISTORIES = 50;
const STORAGE_KEY = "yukino-dev-agent-chat-histories";

const chatMessageSchema = z.object({
  type: z.enum(["user", "assistant"]),
  content: z.string(),
  detail: z.array(z.string()).optional(),
  a2ui: z.array(z.unknown()).optional(),
  references: z.array(chatReferenceSchema).optional(),
  reasoning: z.string().optional(),
  toolCalls: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        state: z.enum(["call", "result", "error"]),
      }),
    )
    .optional(),
});

const chatHistorySchema = z.object({
  id: z.string(),
  title: z.string(),
  messages: z.array(chatMessageSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const chatHistoriesSchema = z.array(chatHistorySchema.nullable().catch(null));

const toolEventSchema = z.object({
  id: z.string(),
  name: z.string(),
  state: z.enum(["call", "result", "error"]),
});

function generateSessionId(): string {
  return "session_" + crypto.randomUUID();
}

function loadHistories(): ChatHistory[] {
  if (typeof localStorage === "undefined") {
    return [];
  }
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return [];
    }
    const parsed = chatHistoriesSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data.filter((item) => item !== null) : [];
  } catch {
    return [];
  }
}

function deriveTitle(messages: ChatMessage[], fallbackTitle: string): string {
  const firstUser = messages.find((m) => m.type === "user");
  if (!firstUser) {
    return fallbackTitle;
  }
  const c = firstUser.content;
  return c.slice(0, 30) + (c.length > 30 ? "..." : "");
}

export function useChat(onCall: boolean) {
  const t = useTranslations("chat");
  const tCommon = useTranslations("common");
  const [mode, setMode] = useState<Mode>("quick");
  const [sessionId, setSessionId] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [histories, setHistories] = useState<ChatHistory[]>([]);

  const initialized = sessionId !== "";
  useEffect(() => {
    if (!onCall || initialized) {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initialize client-only state on the first OnCall visit
    setSessionId(generateSessionId());
    setHistories(loadHistories());
  }, [onCall, initialized]);

  const [streamController, setStreamController] =
    useState<AbortController | null>(null);
  useEffect(() => {
    if (!streamController) {
      return;
    }
    return () => {
      streamController.abort();
    };
  }, [streamController]);

  const [overlay, setOverlay] = useState<OverlayState>({
    show: false,
    text: "",
    subtext: "",
  });

  const showNotification = useCallback(
    (message: string, type: NotificationType = "info") => {
      toast.add({ title: message, type, timeout: 3000 });
    },
    [],
  );

  useEffect(() => {
    if (!initialized) {
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(histories));
    } catch {}
  }, [histories, initialized]);

  const upsertHistory = useCallback(
    (sid: string, msgs: ChatMessage[]) => {
      if (msgs.length === 0) {
        return;
      }
      setHistories((prev) => {
        const title = deriveTitle(msgs, t("newChat"));
        const now = new Date().toISOString();
        const idx = prev.findIndex((h) => h.id === sid);
        if (idx !== -1) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            messages: msgs,
            title,
            updatedAt: now,
          };
          return updated;
        }
        return [
          { id: sid, title, messages: msgs, createdAt: now, updatedAt: now },
          ...prev,
        ].slice(0, MAX_HISTORIES);
      });
    },
    [t],
  );

  const canChangeSession = useCallback(() => {
    if (isStreaming) {
      showNotification(t("notifications.waitForChat"), "warning");
      return false;
    }
    return true;
  }, [isStreaming, showNotification, t]);

  const newChat = useCallback(() => {
    if (!canChangeSession()) {
      return;
    }
    setMessages([]);
    setSessionId(generateSessionId());
  }, [canChangeSession]);

  const loadChatHistory = useCallback(
    (id: string) => {
      const h = histories.find((x) => x.id === id);
      if (!h || !canChangeSession()) {
        return;
      }
      setSessionId(h.id);
      setMessages(h.messages);
    },
    [canChangeSession, histories],
  );

  const deleteChatHistory = useCallback(
    (id: string) => {
      if (sessionId === id && !canChangeSession()) {
        return;
      }
      setHistories((prev) => prev.filter((h) => h.id !== id));
      if (sessionId === id) {
        setMessages([]);
        setSessionId(generateSessionId());
      }
    },
    [canChangeSession, sessionId],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text || isStreaming) {
        return;
      }

      let currentMsgs: ChatMessage[] = [
        ...messages,
        { type: "user", content: text },
      ];
      setMessages(currentMsgs);
      setIsStreaming(true);

      const controller = new AbortController();
      setStreamController(controller);

      try {
        if (mode === "quick") {
          currentMsgs = [
            ...currentMsgs,
            { type: "assistant", content: "", pending: true },
          ];
          setMessages(currentMsgs);
          const resp = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: sessionId, question: text }),
            signal: controller.signal,
          });
          const parsed = chatResponseSchema.safeParse(await resp.json());
          if (!parsed.success) {
            throw new Error(t("errors.invalidChatResponse"));
          }
          const answer = parsed.data.data?.answer;
          const a2ui = parsed.data.data?.a2ui;
          const references = parsed.data.data?.references;
          const reasoning = parsed.data.data?.reasoning;
          if (parsed.data.message === "OK" && answer) {
            currentMsgs = [
              ...currentMsgs.slice(0, -1),
              {
                type: "assistant",
                content: answer,
                ...(a2ui && a2ui.length > 0 ? { a2ui } : {}),
                ...(references && references.length > 0 ? { references } : {}),
                ...(reasoning ? { reasoning } : {}),
              },
            ];
            setMessages(currentMsgs);
          } else {
            throw new Error(parsed.data.message || tCommon("unknownError"));
          }
        } else {
          const resp = await fetch("/api/chat_stream", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: sessionId, question: text }),
            signal: controller.signal,
          });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const reader = resp.body?.getReader();
          if (!reader) {
            throw new Error(t("errors.noStreamBody"));
          }
          const decoder = new TextDecoder();
          let buffer = "";
          let full = "";
          let currentEvent = "";
          let dataLines: string[] = [];
          currentMsgs = [
            ...currentMsgs,
            { type: "assistant", content: "", pending: true },
          ];
          setMessages(currentMsgs);

          const dispatchEvent = () => {
            if (dataLines.length === 0) {
              currentEvent = "";
              return;
            }
            const payload = dataLines.join("\n");
            dataLines = [];
            const event = currentEvent;
            currentEvent = "";
            if (event === "message") {
              full += payload;
              const last = currentMsgs.at(-1);
              currentMsgs = [
                ...currentMsgs.slice(0, -1),
                {
                  type: "assistant" as const,
                  content: full,
                  ...(last?.a2ui ? { a2ui: last.a2ui } : {}),
                  ...(last?.references ? { references: last.references } : {}),
                  ...(last?.reasoning ? { reasoning: last.reasoning } : {}),
                  ...(last?.toolCalls ? { toolCalls: last.toolCalls } : {}),
                },
              ];
              setMessages(currentMsgs);
            } else if (event === "reasoning") {
              const last = currentMsgs.at(-1);
              currentMsgs = [
                ...currentMsgs.slice(0, -1),
                {
                  type: "assistant" as const,
                  content: last?.content ?? "",
                  ...(last?.pending ? { pending: true } : {}),
                  ...(last?.a2ui ? { a2ui: last.a2ui } : {}),
                  ...(last?.references ? { references: last.references } : {}),
                  reasoning: (last?.reasoning ?? "") + payload,
                  ...(last?.toolCalls ? { toolCalls: last.toolCalls } : {}),
                },
              ];
              setMessages(currentMsgs);
            } else if (event === "tool") {
              try {
                const parsedTool = toolEventSchema.safeParse(
                  JSON.parse(payload),
                );
                if (!parsedTool.success) {
                  throw new Error("payload is not a tool event");
                }
                const last = currentMsgs.at(-1);
                const tools = [...(last?.toolCalls ?? [])];
                const idx = tools.findIndex(
                  (tc) => tc.id === parsedTool.data.id,
                );
                if (idx === -1) {
                  tools.push(parsedTool.data);
                } else {
                  tools[idx] = { ...tools[idx], state: parsedTool.data.state };
                }
                currentMsgs = [
                  ...currentMsgs.slice(0, -1),
                  {
                    type: "assistant" as const,
                    content: last?.content ?? "",
                    ...(last?.pending ? { pending: true } : {}),
                    ...(last?.a2ui ? { a2ui: last.a2ui } : {}),
                    ...(last?.references
                      ? { references: last.references }
                      : {}),
                    ...(last?.reasoning ? { reasoning: last.reasoning } : {}),
                    toolCalls: tools,
                  },
                ];
                setMessages(currentMsgs);
              } catch (err) {
                console.error("invalid tool event payload:", err);
              }
            } else if (event === "references") {
              try {
                const parsedRefs = z
                  .array(chatReferenceSchema)
                  .safeParse(JSON.parse(payload));
                if (!parsedRefs.success) {
                  throw new Error("payload is not a references array");
                }
                const last = currentMsgs.at(-1);
                currentMsgs = [
                  ...currentMsgs.slice(0, -1),
                  {
                    type: "assistant" as const,
                    content: last?.content ?? "",
                    ...(last?.pending ? { pending: true } : {}),
                    ...(last?.a2ui ? { a2ui: last.a2ui } : {}),
                    references: parsedRefs.data,
                    ...(last?.reasoning ? { reasoning: last.reasoning } : {}),
                    ...(last?.toolCalls ? { toolCalls: last.toolCalls } : {}),
                  },
                ];
                setMessages(currentMsgs);
              } catch (err) {
                console.error("invalid references event payload:", err);
              }
            } else if (event === "a2ui") {
              try {
                const messages = z
                  .array(z.unknown())
                  .min(1)
                  .safeParse(JSON.parse(payload));
                if (!messages.success) {
                  throw new Error("payload is not a non-empty array");
                }
                const last = currentMsgs.at(-1);
                currentMsgs = [
                  ...currentMsgs.slice(0, -1),
                  {
                    type: "assistant" as const,
                    content: full,
                    a2ui: [...(last?.a2ui ?? []), ...messages.data],
                    ...(last?.references
                      ? { references: last.references }
                      : {}),
                    ...(last?.reasoning ? { reasoning: last.reasoning } : {}),
                    ...(last?.toolCalls ? { toolCalls: last.toolCalls } : {}),
                  },
                ];
                setMessages(currentMsgs);
              } catch (err) {
                console.error("invalid a2ui event payload:", err);
              }
            } else if (event === "error") {
              throw new Error(payload || t("streamError"));
            }
          };

          while (true) {
            if (controller.signal.aborted) {
              break;
            }
            const { done, value } = await reader.read();
            if (done) {
              break;
            }
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const rawLine of lines) {
              const line = rawLine.endsWith("\r")
                ? rawLine.slice(0, -1)
                : rawLine;
              if (line === "") {
                dispatchEvent();
                continue;
              }
              if (line.startsWith("id: ")) {
                continue;
              }
              if (line.startsWith("event: ")) {
                currentEvent = line.slice(7);
                continue;
              }
              if (line.startsWith("data: ")) {
                dataLines.push(line.slice(6));
              } else if (line === "data:") {
                dataLines.push("");
              }
            }
          }
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          return;
        }
        const msg = e instanceof Error ? e.message : String(e);
        const errorMsg: ChatMessage = {
          type: "assistant",
          content: t("errorPrefix", { message: msg }),
        };
        currentMsgs = currentMsgs.at(-1)?.pending
          ? [...currentMsgs.slice(0, -1), errorMsg]
          : [...currentMsgs, errorMsg];
        setMessages(currentMsgs);
      } finally {
        setStreamController(null);
        setIsStreaming(false);
        if (currentMsgs.at(-1)?.pending) {
          currentMsgs = currentMsgs.slice(0, -1);
          setMessages(currentMsgs);
        }
        if (!controller.signal.aborted && currentMsgs.length > 0) {
          upsertHistory(sessionId, currentMsgs);
        }
      }
    },
    [isStreaming, messages, mode, sessionId, t, tCommon, upsertHistory],
  );

  const ops = useTranslations("oncallOps");
  const [reportRevision, setReportRevision] = useState(0);
  const [diagnosing, setDiagnosing] = useState<string | null>(null);
  const [diagnoseProgress, setDiagnoseProgress] = useState<string[]>([]);
  const triggerAIOps = useCallback(
    async (alert?: { alert_name: string }): Promise<AIOpsResult | null> => {
      if (isStreaming) {
        return null;
      }
      // Targeted reports belong to the current conversation. Standalone runs start a new one.
      const runSessionId = alert ? sessionId : generateSessionId();
      const previous = alert ? messages : [];
      setDiagnosing(alert?.alert_name ?? null);
      setSessionId(runSessionId);
      setIsStreaming(true);
      const controller = new AbortController();
      setStreamController(controller);
      const progress: string[] = [];
      let currentMsgs: ChatMessage[] = [
        ...previous,
        { type: "assistant", content: "", pending: true, detail: [] },
      ];
      setMessages(currentMsgs);
      const updatePending = (panelLine: string) => {
        if (alert) {
          setDiagnoseProgress((lines) => [...lines.slice(-5), panelLine]);
        }
        const last = currentMsgs.at(-1);
        if (!last) {
          return;
        }
        currentMsgs = [
          ...currentMsgs.slice(0, -1),
          { ...last, detail: [...progress] },
        ];
        setMessages(currentMsgs);
      };
      try {
        const streamed = await runAiOpsStream(
          alert !== undefined ? { alert } : {},
          {
            onPlan: (steps) => {
              progress.push(t("aiops.planCreated", { count: steps.length }));
              steps.forEach((step, i) => progress.push(`${i + 1}. ${step}`));
              updatePending(ops("progressPlan", { count: steps.length }));
            },
            onStepStart: (index, step) => {
              progress.push(t("aiops.stepRunning", { index: index + 1, step }));
              updatePending(ops("progressStep", { index: index + 1, step }));
            },
            onStepDone: (index, output) => {
              progress.push(
                t("aiops.stepDone", {
                  index: index + 1,
                  output: output.slice(0, 400),
                }),
              );
              updatePending(ops("progressStepDone", { index: index + 1 }));
            },
            onReplan: (done, remaining) => {
              progress.push(
                done
                  ? t("aiops.replanDone")
                  : t("aiops.replanContinue", { count: remaining.length }),
              );
              updatePending(
                done
                  ? ops("progressReplanDone")
                  : ops("progressReplan", { count: remaining.length }),
              );
            },
          },
          controller.signal,
        );
        const detail =
          streamed.detail.length > 0 ? streamed.detail : [...progress];
        const finalMsg: ChatMessage = {
          type: "assistant",
          content: streamed.result,
          detail,
          ...(streamed.a2ui && streamed.a2ui.length > 0
            ? { a2ui: streamed.a2ui }
            : {}),
        };
        currentMsgs = [...currentMsgs.slice(0, -1), finalMsg];
        setMessages(currentMsgs);
        upsertHistory(runSessionId, currentMsgs);
        setReportRevision((revision) => revision + 1);
        return {
          result: streamed.result,
          detail,
          ...(streamed.a2ui && streamed.a2ui.length > 0
            ? { a2ui: streamed.a2ui }
            : {}),
        };
      } catch (e) {
        setMessages(previous);
        if (!controller.signal.aborted) {
          const error = e instanceof Error ? e.message : String(e);
          showNotification(
            alert
              ? ops("diagnoseFailedWithError", { error })
              : t("notifications.aiOpsFailed", { error }),
            "error",
          );
        }
        return null;
      } finally {
        setDiagnosing(null);
        setDiagnoseProgress([]);
        setStreamController(null);
        setIsStreaming(false);
      }
    },
    [isStreaming, messages, ops, sessionId, showNotification, t, upsertHistory],
  );

  const sendA2uiAction = useCallback(
    async (messageIndex: number, action: A2uiClientAction) => {
      if (isStreaming) {
        showNotification(t("notifications.waitForOperation"), "warning");
        return;
      }
      const target = messages[messageIndex];
      if (!target?.a2ui || target.a2ui.length === 0) {
        return;
      }
      setIsStreaming(true);
      try {
        const resp = await fetch("/api/a2ui_action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: {
              name: action.name,
              surfaceId: action.surfaceId,
              sourceComponentId: action.sourceComponentId,
              context: action.context,
            },
            a2ui: target.a2ui,
          }),
        });
        const parsed = a2uiActionResponseSchema.safeParse(await resp.json());
        if (!parsed.success) {
          throw new Error(t("errors.invalidA2uiActionResponse"));
        }
        const patch = parsed.data.data?.a2ui;
        if (parsed.data.message !== "OK" || !patch) {
          throw new Error(parsed.data.message || tCommon("unknownError"));
        }
        const nextMsgs = messages.map((m, i) =>
          i === messageIndex
            ? { ...m, a2ui: [...(m.a2ui ?? []), ...patch] }
            : m,
        );
        setMessages(nextMsgs);
        upsertHistory(sessionId, nextMsgs);
      } catch (e) {
        showNotification(
          t("notifications.actionFailed", {
            error: e instanceof Error ? e.message : String(e),
          }),
          "error",
        );
      } finally {
        setIsStreaming(false);
      }
    },
    [
      isStreaming,
      messages,
      sessionId,
      showNotification,
      t,
      tCommon,
      upsertHistory,
    ],
  );

  const uploadFile = useCallback(
    async (file: File): Promise<string | null> => {
      const allowed = [".txt", ".md", ".markdown", ".pdf", ".docx"];
      const name = file.name.toLowerCase();
      if (!allowed.some((ext) => name.endsWith(ext))) {
        showNotification(t("notifications.fileTypeUnsupported"), "error");
        return null;
      }
      if (file.size > 50 * 1024 * 1024) {
        showNotification(t("notifications.fileTooLarge"), "error");
        return null;
      }
      setIsStreaming(true);
      setOverlay({
        show: true,
        text: t("overlay.uploadText"),
        subtext: file.name,
      });
      try {
        const fd = new FormData();
        fd.append("file", file);
        const resp = await fetch("/api/upload", { method: "POST", body: fd });
        const parsed = uploadResponseSchema.safeParse(await resp.json());
        if (!parsed.success) {
          throw new Error(t("errors.invalidUploadResponse"));
        }
        if (parsed.data.message === "OK" && parsed.data.data !== undefined) {
          return t("uploadedToKnowledgeBase", { name: file.name });
        }
        throw new Error(parsed.data.message || t("errors.uploadFailed"));
      } catch (e) {
        showNotification(
          t("notifications.uploadFailed", {
            error: e instanceof Error ? e.message : String(e),
          }),
          "error",
        );
        return null;
      } finally {
        setIsStreaming(false);
        setOverlay({ show: false, text: "", subtext: "" });
      }
    },
    [showNotification, t],
  );

  const addMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  return useMemo(
    () => ({
      mode,
      setMode,
      sessionId,
      isStreaming,
      messages,
      addMessage,
      histories,
      overlay,
      showNotification,
      newChat,
      loadChatHistory,
      deleteChatHistory,
      sendMessage,
      sendA2uiAction,
      reportRevision,
      diagnosing,
      diagnoseProgress,
      triggerAIOps,
      uploadFile,
    }),
    [
      mode,
      sessionId,
      isStreaming,
      messages,
      addMessage,
      histories,
      overlay,
      showNotification,
      newChat,
      loadChatHistory,
      deleteChatHistory,
      sendMessage,
      sendA2uiAction,
      reportRevision,
      diagnosing,
      diagnoseProgress,
      triggerAIOps,
      uploadFile,
    ],
  );
}
