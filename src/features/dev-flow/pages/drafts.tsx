import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Inbox,
  Play,
  RefreshCw,
  ScrollText,
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations, type Messages } from "use-intl";

import Markdown from "@/components/markdown";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DraftStatusBadge,
  RiskBadge,
} from "@/features/dev-flow/components/badges";
import PageHeader from "@/features/dev-flow/components/page-header";
import {
  DevFlowApiError,
  dfDelete,
  dfGet,
  dfPatch,
  useDevFlow,
} from "@/features/dev-flow/components/provider";
import type { ActionDraft } from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

type DraftTypeKey = keyof Messages["devFlow"]["drafts"]["type"];

interface AuditRow {
  id: string;
  userId: string | null;
  userName: string | null;
  repoId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  status: string;
  createdAt: string;
}

type AuditStatusKey = "statusSuccess" | "statusFailed" | "statusDenied";
const AUDIT_STATUS_KEYS: Record<string, AuditStatusKey | undefined> = {
  success: "statusSuccess",
  failed: "statusFailed",
  denied: "statusDenied",
};

const DRAFT_TYPE_KEYS: Record<string, DraftTypeKey | undefined> = {
  issue_comment: "issueComment",
  create_issue: "createIssue",
  close_issue: "closeIssue",
  add_labels: "addLabels",
  send_report: "sendReport",
} as const;

export default function DevFlowDraftsPage() {
  const { repoId } = useDevFlow();
  const t = useTranslations("devFlow.drafts");
  const tc = useTranslations("common");
  const format = useFormatter();
  const [drafts, setDrafts] = useState<ActionDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("pending_confirmation");
  const [selected, setSelected] = useState<ActionDraft | null>(null);
  const [acting, setActing] = useState(false);
  const [adminToken, setAdminToken] = useState("");
  const [executeTarget, setExecuteTarget] = useState<ActionDraft | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [auditOpen, setAuditOpen] = useState(false);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const draftTypeLabel = (draftType: string) => {
    const key = DRAFT_TYPE_KEYS[draftType];
    return key ? t(`type.${key}`) : draftType;
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (repoId) {
          params.set("repoId", repoId);
        }
        if (statusFilter !== "all") {
          params.set("status", statusFilter);
        }
        const items = await dfGet<ActionDraft[]>(
          `/drafts?${params.toString()}`,
        );
        if (cancelled) {
          return;
        }
        setDrafts(items);
        setSelected(
          (current) =>
            items.find((draft) => draft.id === current?.id) ?? items[0] ?? null,
        );
      } catch (e) {
        if (cancelled) {
          return;
        }
        notify.error(e instanceof Error ? e.message : String(e));
        setDrafts([]);
        setSelected(null);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repoId, statusFilter, reloadKey]);

  useEffect(() => {
    if (!auditOpen) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setAuditLoading(true);
      try {
        const params = new URLSearchParams({ limit: "50" });
        if (repoId) {
          params.set("repoId", repoId);
        }
        const items = await dfGet<AuditRow[]>(`/audit-logs?${params}`);
        if (cancelled) {
          return;
        }
        setAudits(items);
      } catch (e) {
        if (cancelled) {
          return;
        }
        notify.error(e instanceof Error ? e.message : String(e));
        setAudits([]);
      } finally {
        if (!cancelled) {
          setAuditLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auditOpen, repoId, reloadKey]);

  const act = async (draft: ActionDraft, action: "execute" | "reject") => {
    setActing(true);
    try {
      const result = await dfPatch<{
        status: string;
        errorMessage: string | null;
      }>(
        `/drafts/${draft.id}`,
        { action },
        action === "execute" ? adminToken.trim() : undefined,
      );
      if (action === "execute" && result.status === "failed") {
        notify.error(
          t("executionFailed", {
            message: result.errorMessage ?? tc("unknownError"),
          }),
        );
      } else if (action === "execute") {
        notify.success(
          draft.draftType === "send_report"
            ? t("reportRecorded")
            : t("executedOnGithub"),
        );
      } else {
        notify.success(t("draftRejected"));
      }
      setExecuteTarget(null);
      setAdminToken("");
      setReloadKey((k) => k + 1);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
      if (
        e instanceof DevFlowApiError &&
        (e.status === 404 || e.status === 409)
      ) {
        setExecuteTarget(null);
        setAdminToken("");
        setReloadKey((k) => k + 1);
      }
    } finally {
      setActing(false);
    }
  };

  const remove = async (draft: ActionDraft) => {
    try {
      await dfDelete(`/drafts/${draft.id}`);
      notify.success(t("draftDeleted"));
      setReloadKey((k) => k + 1);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
      if (
        e instanceof DevFlowApiError &&
        (e.status === 404 || e.status === 409)
      ) {
        setReloadKey((k) => k + 1);
      }
    }
  };

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col gap-3 px-3 py-4 sm:gap-4 sm:px-5 sm:py-5 lg:px-6">
      <PageHeader
        title={t("title")}

        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setReloadKey((k) => k + 1);
            }}
            disabled={loading}
          >
            <RefreshCw className={loading ? "animate-spin" : ""} />
            {tc("refresh")}
          </Button>
        }
      />

      <Tabs value={statusFilter} onValueChange={setStatusFilter}>
        <TabsList>
          <TabsTrigger value="pending_confirmation">
            {t("tabPending")}
          </TabsTrigger>
          <TabsTrigger value="executed">{t("tabExecuted")}</TabsTrigger>
          <TabsTrigger value="rejected">{t("tabRejected")}</TabsTrigger>
          <TabsTrigger value="failed">{t("tabFailed")}</TabsTrigger>
          <TabsTrigger value="all">{t("tabAll")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] gap-3 lg:grid-cols-[minmax(17rem,34%)_minmax(0,1fr)] lg:grid-rows-1 lg:gap-4">
        <div className="min-h-0 space-y-2 overflow-y-auto pr-1">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))
          ) : drafts.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                <Inbox className="size-7 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{t("empty")}</p>
              </CardContent>
            </Card>
          ) : (
            drafts.map((draft) => (
              <Button
                variant="ghost"
                size="row"
                key={draft.id}
                onClick={() => {
                  setSelected(draft);
                }}
                className={`rounded-xl px-4 py-3 transition-colors ${
                  selected?.id === draft.id
                    ? "border-primary/50 bg-primary/5"
                    : "border-border hover:bg-accent/50"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Badge variant="outline">
                    {draftTypeLabel(draft.draftType)}
                  </Badge>
                  {draft.targetNumber ? (
                    <span className="font-mono text-xs text-muted-foreground">
                      #{draft.targetNumber}
                    </span>
                  ) : null}
                  <DraftStatusBadge status={draft.status} />
                </div>
                <p className="mt-1.5 line-clamp-1 text-sm font-medium text-foreground">
                  {draft.title ||
                    draft.content?.slice(0, 80) ||
                    t("emptyDraft")}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {draft.repoFullName} ·{" "}
                  {format.dateTime(new Date(draft.createdAt), "medium")}
                </p>
              </Button>
            ))
          )}
        </div>

        <div className="min-h-0 overflow-y-auto pr-1">
          {!selected ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
                <ClipboardCheck className="size-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {t("selectPrompt")}
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">
                    {draftTypeLabel(selected.draftType)}
                  </Badge>
                  {selected.targetNumber ? (
                    <Badge variant="secondary">
                      {selected.targetType === "pull_request"
                        ? t("targetPr")
                        : t("targetIssue")}{" "}
                      #{selected.targetNumber}
                    </Badge>
                  ) : null}
                  {selected.labels.length > 0 ? (
                    <Badge variant="secondary">
                      {t("labels", { labels: selected.labels.join(", ") })}
                    </Badge>
                  ) : null}
                  <RiskBadge level={selected.riskLevel} />
                  <DraftStatusBadge status={selected.status} />
                </div>

                {selected.title ? (
                  <h2 className="text-lg font-semibold text-foreground">
                    {selected.title}
                  </h2>
                ) : null}
                {selected.content ? (
                  <>
                    <Separator />
                    <Markdown content={selected.content} />
                  </>
                ) : null}

                {selected.errorMessage ? (
                  <p className="rounded-md bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    {selected.errorMessage}
                  </p>
                ) : null}
                {selected.executionResult ? (
                  <pre className="overflow-x-auto rounded-md bg-muted/50 p-3 text-xs text-foreground">
                    {JSON.stringify(selected.executionResult, null, 2)}
                  </pre>
                ) : null}

                {selected.status === "pending_confirmation" ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button
                      onClick={() => {
                        setExecuteTarget(selected);
                      }}
                      disabled={acting}
                    >
                      <Play />
                      {selected.draftType === "send_report"
                        ? t("execute")
                        : t("executeOnGithub")}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => void act(selected, "reject")}
                      disabled={acting}
                    >
                      <XCircle />
                      {t("reject")}
                    </Button>
                    <Button
                      variant="ghost"
                      className="ml-auto text-muted-foreground hover:text-destructive"
                      onClick={() => void remove(selected)}
                    >
                      <Trash2 />
                      {tc("delete")}
                    </Button>
                  </div>
                ) : selected.status !== "executing" ? (
                  <div className="flex items-center gap-2 pt-2">
                    {selected.status === "executed" ? (
                      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                        <CheckCircle2 className="size-4 text-emerald-500" />
                        {t("executedAt", {
                          date: format.dateTime(
                            new Date(selected.updatedAt),
                            "medium",
                          ),
                        })}
                      </span>
                    ) : null}
                    <Button
                      variant="ghost"
                      className="ml-auto text-muted-foreground hover:text-destructive"
                      onClick={() => void remove(selected)}
                    >
                      <Trash2 />
                      {tc("delete")}
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Card>
        <CardContent>
          <Button
            variant="ghost"
            size="row"
            onClick={() => {
              setAuditOpen((open) => !open);
            }}
            className="flex gap-2 rounded-md hover:bg-accent/50"
          >
            {auditOpen ? (
              <ChevronDown className="size-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-4 text-muted-foreground" />
            )}
            <ScrollText className="size-4 text-muted-foreground" />
            <span className="text-sm font-medium text-foreground">
              {t("audit.title")}
            </span>
            <span className="ml-auto text-xs text-muted-foreground">
              {auditLoading ? "\u2026" : audits.length}
            </span>
          </Button>
          {auditOpen ? (
            <>
              <Separator className="my-3" />
              {auditLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 rounded-md" />
                  ))}
                </div>
              ) : audits.length === 0 ? (
                <p className="py-2 text-sm text-muted-foreground">
                  {t("audit.empty")}
                </p>
              ) : (
                <ul className="max-h-64 space-y-1 overflow-y-auto">
                  {audits.map((row) => {
                    const statusKey = AUDIT_STATUS_KEYS[row.status];
                    return (
                      <li
                        key={row.id}
                        className="flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent/40"
                      >
                        <span className="font-mono text-foreground">
                          {row.action}
                        </span>
                        <Badge
                          variant={
                            row.status === "success"
                              ? "secondary"
                              : row.status === "failed"
                                ? "destructive"
                                : "outline"
                          }
                        >
                          {statusKey ? t(`audit.${statusKey}`) : row.status}
                        </Badge>
                        {row.targetId ? (
                          <span className="max-w-40 truncate font-mono text-muted-foreground">
                            {row.targetType ?? ""}#{row.targetId.slice(0, 8)}
                          </span>
                        ) : null}
                        <span className="ml-auto text-muted-foreground">
                          {row.userName ?? row.repoId?.slice(0, 8) ?? "—"} ·{" "}
                          {format.dateTime(new Date(row.createdAt), "medium")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>

      <AlertDialog
        open={executeTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setExecuteTarget(null);
            setAdminToken("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("confirmTitle", {
                type: draftTypeLabel(executeTarget?.draftType ?? ""),
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {executeTarget?.draftType === "send_report"
                ? t("recordOnly")
                : executeTarget?.targetNumber
                  ? t("confirmDescriptionTarget", {
                      repo: executeTarget.repoFullName,
                      number: executeTarget.targetNumber,
                    })
                  : t("confirmDescriptionPlain", {
                      repo: executeTarget?.repoFullName ?? "",
                    })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="grid gap-2 text-sm">
            {t("executionToken")}
            <Input
              type="password"
              autoComplete="off"
              value={adminToken}
              onChange={(e) => {
                setAdminToken(e.target.value);
              }}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!adminToken.trim() || acting}
              onClick={() =>
                executeTarget && void act(executeTarget, "execute")
              }
            >
              {t("execute")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
