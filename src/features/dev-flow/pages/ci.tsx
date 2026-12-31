import {
  Activity,
  ChevronRight,
  ExternalLink,
  Inbox,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CIDebugView } from "@/features/dev-flow/components/analysis-views";
import { CiConclusionBadge } from "@/features/dev-flow/components/badges";
import PageHeader from "@/features/dev-flow/components/page-header";
import {
  dfGet,
  dfPost,
  useDevFlow,
} from "@/features/dev-flow/components/provider";
import type { AnalysisRecord, CIDebug, RunSummary } from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

export default function DevFlowCiPage() {
  const { repoId } = useDevFlow();
  const t = useTranslations("devFlow.ci");
  const tc = useTranslations("common");
  const format = useFormatter();
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<RunSummary | null>(null);
  const [debug, setDebug] = useState<CIDebug | null>(null);
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugging, setDebugging] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!repoId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (filter === "failed") {
          params.set("conclusion", "failure");
        }
        const items = await dfGet<RunSummary[]>(
          `/repos/${repoId}/runs?${params.toString()}`,
        );
        if (cancelled) {
          return;
        }
        setRuns(items);
        setSelected((current) => {
          if (current && items.some((r) => r.id === current.id)) {
            return current;
          }
          return items[0] ?? null;
        });
      } catch (e) {
        if (cancelled) {
          return;
        }
        notify.error(e instanceof Error ? e.message : String(e));
        setRuns([]);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repoId, filter, reloadKey]);

  useEffect(() => {
    if (!selected) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setDebugLoading(true);
      try {
        const records = await dfGet<AnalysisRecord[]>(
          `/analyses?targetType=workflow_run&targetId=${selected.id}&limit=1`,
        );
        if (cancelled) {
          return;
        }
        setDebug(records.length > 0 ? (records[0].result as CIDebug) : null);
      } catch {
        if (!cancelled) {
          setDebug(null);
        }
      } finally {
        if (!cancelled) {
          setDebugLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const runDebug = async () => {
    if (!selected) {
      return;
    }
    setDebugging(true);
    try {
      const record = await dfPost<{ id: string; result: CIDebug }>(
        `/runs/${selected.id}/debug`,
      );
      setDebug(record.result);
      notify.success(t("analyzed"));
      setReloadKey((k) => k + 1);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDebugging(false);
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

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] gap-3 lg:grid-cols-[minmax(17rem,34%)_minmax(0,1fr)] lg:grid-rows-1 lg:gap-4">
        <Card className="flex min-h-0 flex-col py-0">
          <div className="p-3 pb-2">
            <Tabs value={filter} onValueChange={setFilter}>
              <TabsList className="w-full">
                <TabsTrigger value="all" className="flex-1">
                  {t("tabAll")}
                </TabsTrigger>
                <TabsTrigger value="failed" className="flex-1">
                  {t("tabFailed")}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <Separator />
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-1 p-2">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 rounded-lg" />
                ))
              ) : runs.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
                  <Inbox className="size-6" />
                  {t("empty")}
                </div>
              ) : (
                runs.map((run) => (
                  <Button
                    variant="ghost"
                    size="row"
                    key={run.id}
                    onClick={() => {
                      setSelected(run);
                    }}
                    className={`px-3 py-2 transition-colors ${
                      selected?.id === run.id
                        ? "border-primary/50 bg-primary/5"
                        : "border-transparent hover:bg-accent/50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {run.name}
                      </span>
                      <CiConclusionBadge
                        status={run.status}
                        conclusion={run.conclusion}
                      />
                      {run.latestAnalysis ? (
                        <Sparkles className="ml-auto size-3.5 shrink-0 text-primary" />
                      ) : null}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      {run.headBranch ? (
                        <span className="font-mono">{run.headBranch}</span>
                      ) : null}
                      <span>
                        ·{" "}
                        {run.githubCreatedAt
                          ? format.dateTime(
                              new Date(run.githubCreatedAt),
                              "short",
                            )
                          : "—"}
                      </span>
                      {run.hasLogs ? (
                        <Badge
                          variant="outline"
                          className="ml-auto text-[10px]"
                        >
                          {t("logs")}
                        </Badge>
                      ) : null}
                    </div>
                  </Button>
                ))
              )}
            </div>
          </ScrollArea>
        </Card>

        <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
          {!selected ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
                <Activity className="size-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {t("selectPrompt")}
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-foreground">
                        {selected.name}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <CiConclusionBadge
                          status={selected.status}
                          conclusion={selected.conclusion}
                        />
                        {selected.headBranch ? (
                          <span className="font-mono">
                            {selected.headBranch}
                          </span>
                        ) : null}
                        <span>
                          {selected.githubCreatedAt
                            ? format.dateTime(
                                new Date(selected.githubCreatedAt),
                                "short",
                              )
                            : "—"}
                        </span>
                        {selected.htmlUrl ? (
                          <a
                            href={selected.htmlUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            {t("viewOnGithub")}
                            <ExternalLink className="size-3" />
                          </a>
                        ) : null}
                      </div>
                    </div>
                    {selected.conclusion === "failure" ? (
                      <Button
                        onClick={() => {
                          void runDebug();
                        }}
                        disabled={debugging}
                      >
                        {debugging ? (
                          <RefreshCw className="animate-spin" />
                        ) : (
                          <Sparkles />
                        )}
                        {debugging
                          ? t("analyzing")
                          : debug
                            ? t("rerunDebug")
                            : t("debugWithAi")}
                      </Button>
                    ) : null}
                  </div>

                  {selected.jobs && selected.jobs.length > 0 ? (
                    <>
                      <Separator />
                      <div className="space-y-1.5">
                        {selected.jobs.map((job, i) => (
                          <Collapsible key={job.id ?? i}>
                            <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent/50">
                              <ChevronRight className="size-4 text-muted-foreground transition-transform in-data-[state=open]:rotate-90" />
                              <span className="text-sm text-foreground">
                                {job.name ?? t("jobFallback", { index: i + 1 })}
                              </span>
                              <CiConclusionBadge
                                status={job.status ?? "unknown"}
                                conclusion={job.conclusion ?? null}
                              />
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <div className="ml-6 space-y-1 border-l pl-3">
                                {(job.steps ?? []).map((step, j) => (
                                  <div
                                    key={j}
                                    className="flex items-center gap-2 py-0.5 text-xs"
                                  >
                                    <span
                                      className={`size-1.5 shrink-0 rounded-full ${
                                        step.conclusion === "success"
                                          ? "bg-emerald-500"
                                          : step.conclusion === "failure"
                                            ? "bg-red-500"
                                            : "bg-zinc-300 dark:bg-zinc-600"
                                      }`}
                                    />
                                    <span className="text-muted-foreground">
                                      {step.number ?? j + 1}.
                                    </span>
                                    <span className="text-foreground">
                                      {step.name}
                                    </span>
                                    {step.conclusion &&
                                    step.conclusion !== "success" ? (
                                      <Badge
                                        variant="outline"
                                        className="ml-auto text-[10px] capitalize"
                                      >
                                        {step.conclusion}
                                      </Badge>
                                    ) : null}
                                  </div>
                                ))}
                                {(job.steps ?? []).length === 0 ? (
                                  <p className="py-1 text-xs text-muted-foreground italic">
                                    {t("noSteps")}
                                  </p>
                                ) : null}
                              </div>
                            </CollapsibleContent>
                          </Collapsible>
                        ))}
                      </div>
                    </>
                  ) : null}
                </CardContent>
              </Card>

              {selected.conclusion === "failure" ? (
                debugLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-36 rounded-xl" />
                    <Skeleton className="h-28 rounded-xl" />
                  </div>
                ) : debug ? (
                  <CIDebugView debug={debug} />
                ) : null
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
