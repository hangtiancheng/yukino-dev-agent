import {
  Check,
  MessageSquareText,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { z } from "zod/v4";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type FeedbackTargetType =
  "chat_message" | "citation" | "diagnostic_step" | "diagnostic_report";
type FeedbackRating = "positive" | "negative";

const feedbackRecordSchema = z.object({
  id: z.string(),
  subjectId: z.string(),
  rating: z.enum(["positive", "negative"]),
  reason: z.string().nullable(),
  comment: z.string().nullable(),
  correction: z.string().nullable(),
});
type FeedbackRecord = z.infer<typeof feedbackRecordSchema>;

const listResponseSchema = z.object({
  data: z.object({ items: z.array(feedbackRecordSchema) }),
});
const saveResponseSchema = z.object({
  message: z.literal("OK"),
  data: feedbackRecordSchema,
});

interface FeedbackControlProps {
  targetType: FeedbackTargetType;
  targetId: string;
  subjectId?: string;
  sessionId?: string;
  compact?: boolean;
}

export default function FeedbackControl({
  targetType,
  targetId,
  subjectId,
  sessionId,
  compact = false,
}: FeedbackControlProps) {
  const t = useTranslations("chat.feedback");
  const unavailable = useTranslations("api.oncall")("feedbackUnavailable");
  const [current, setCurrent] = useState<FeedbackRecord | null>(null);
  const [pending, setPending] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [correction, setCorrection] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const params = new URLSearchParams({ targetType, targetId });
        const resp = await fetch(`/api/feedback?${params.toString()}`);
        const { items } = listResponseSchema.parse(await resp.json()).data;
        if (cancelled) {
          return;
        }
        const wantedSubject = subjectId ?? "";
        const record =
          items.find((item) => item.subjectId === wantedSubject) ?? null;
        setCurrent(record);
        if (record) {
          setReason(record.reason ?? "");
          setComment(record.comment ?? "");
          setCorrection(record.correction ?? "");
        }
      } catch {
        if (!cancelled) {
          setCurrent(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [targetType, targetId, subjectId]);

  const upsert = useCallback(
    async (rating: FeedbackRating) => {
      setPending(true);
      try {
        const resp = await fetch("/api/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetType,
            targetId,
            ...(subjectId !== undefined ? { subjectId } : {}),
            ...(sessionId !== undefined ? { sessionId } : {}),
            rating,
            ...(reason.trim() !== "" ? { reason: reason.trim() } : {}),
            ...(comment.trim() !== "" ? { comment: comment.trim() } : {}),
            ...(correction.trim() !== ""
              ? { correction: correction.trim() }
              : {}),
          }),
        });
        const saved = saveResponseSchema.parse(await resp.json());
        setCurrent(saved.data);
        if (rating === "negative") {
          setExpanded(true);
        }
        return true;
      } catch {
        toast.add({ title: unavailable, type: "error" });
        return false;
      } finally {
        setPending(false);
      }
    },
    [
      targetType,
      targetId,
      subjectId,
      sessionId,
      reason,
      comment,
      correction,
      unavailable,
    ],
  );

  const remove = useCallback(async () => {
    if (current === null) {
      return;
    }
    setPending(true);
    try {
      const response = await fetch(`/api/feedback/${current.id}`, {
        method: "DELETE",
      });
      if (!response.ok && response.status !== 404) {
        toast.add({ title: unavailable, type: "error" });
        return;
      }
      setCurrent(null);
      setExpanded(false);
      setReason("");
      setComment("");
      setCorrection("");
    } catch {
      toast.add({ title: unavailable, type: "error" });
    } finally {
      setPending(false);
    }
  }, [current, unavailable]);

  const saveDetails = useCallback(async () => {
    if (current === null) {
      return;
    }
    if (await upsert(current.rating)) {
      setExpanded(false);
    }
  }, [current, upsert]);

  const iconSize = compact ? "size-3" : "size-3.5";

  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <div className="flex items-center gap-0.5">
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "size-6 rounded-md",
            current?.rating === "positive" &&
              "bg-primary/10 text-primary hover:text-primary",
          )}
          title={t("helpful")}
          aria-pressed={current?.rating === "positive"}
          disabled={pending}
          onClick={() => void upsert("positive")}
        >
          <ThumbsUp className={iconSize} />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "size-6 rounded-md",
            current?.rating === "negative" &&
              "bg-destructive/10 text-destructive hover:text-destructive",
          )}
          title={t("needsImprovement")}
          aria-pressed={current?.rating === "negative"}
          disabled={pending}
          onClick={() => void upsert("negative")}
        >
          <ThumbsDown className={iconSize} />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-6 rounded-md"
          title={t("details")}
          aria-expanded={expanded}
          onClick={() => {
            setExpanded((v) => !v);
          }}
        >
          <MessageSquareText className={iconSize} />
        </Button>
        {current !== null && (
          <Button
            size="icon"
            variant="ghost"
            className="size-6 rounded-md text-muted-foreground"
            title={t("remove")}
            disabled={pending}
            onClick={() => void remove()}
          >
            <X className={iconSize} />
          </Button>
        )}
      </div>
      {expanded && (
        <div className="flex max-w-md flex-col gap-1.5 rounded-lg border border-border bg-card p-2">
          <Input
            value={reason}
            onChange={(e) => {
              setReason(e.target.value.slice(0, 80));
            }}
            placeholder={t("reasonPlaceholder")}
            className="h-7 bg-background px-2 md:text-xs"
          />
          <Textarea
            value={comment}
            onChange={(e) => {
              setComment(e.target.value.slice(0, 2000));
            }}
            placeholder={t("commentPlaceholder")}
            rows={2}
            className="min-h-12 resize-y bg-background px-2 py-1 md:text-xs"
          />
          <Textarea
            value={correction}
            onChange={(e) => {
              setCorrection(e.target.value.slice(0, 4000));
            }}
            placeholder={t("correctionPlaceholder")}
            rows={2}
            className="min-h-12 resize-y bg-background px-2 py-1 md:text-xs"
          />
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              className="h-6 gap-1 rounded-md px-2 text-xs"
              disabled={pending || current === null}
              onClick={() => void saveDetails()}
            >
              <Check className="size-3" />
              {t("save")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
