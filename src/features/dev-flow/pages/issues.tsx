import {
  CircleDot,
  ClipboardCheck,
  Inbox,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";

import Markdown from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IssueAnalysisView } from "@/features/dev-flow/components/analysis-views";
import { IssueStateBadge } from "@/features/dev-flow/components/badges";
import PageHeader from "@/features/dev-flow/components/page-header";
import {
  DevFlowApiError,
  dfGet,
  dfPost,
  useDevFlow,
} from "@/features/dev-flow/components/provider";
import type {
  AnalysisRecord,
  IssueAnalysis,
  IssueSummary,
} from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

interface SimilarIssueHit {
  itemId: string;
  number: number;
  title: string;
  url: string;
  state: string;
  score: number;
  excerpt: string;
}

export default function DevFlowIssuesPage() {
  const { repoId } = useDevFlow();
  const t = useTranslations("devFlow.issues");
  const tc = useTranslations("common");
  const [issues, setIssues] = useState<IssueSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [state, setState] = useState("open");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<IssueSummary | null>(null);
  const [analysis, setAnalysis] = useState<IssueAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [similarOpen, setSimilarOpen] = useState(false);
  const [similarHits, setSimilarHits] = useState<SimilarIssueHit[] | null>(
    null,
  );
  const [similarLoading, setSimilarLoading] = useState(false);
  const [similarError, setSimilarError] = useState<string | null>(null);

  useEffect(() => {
    if (!repoId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (state !== "all") {
          params.set("state", state);
        }
        if (query.trim()) {
          params.set("q", query.trim());
        }
        const items = await dfGet<IssueSummary[]>(
          `/repos/${repoId}/issues?${params.toString()}`,
        );
        if (cancelled) {
          return;
        }
        setIssues(items);
        setSelected((current) => {
          if (current && items.some((i) => i.id === current.id)) {
            return current;
          }
          return items[0] ?? null;
        });
      } catch (e) {
        if (cancelled) {
          return;
        }
        notify.error(e instanceof Error ? e.message : String(e));
        setIssues([]);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repoId, state, query, reloadKey]);

  useEffect(() => {
    if (!selected) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setAnalysisLoading(true);
      setSimilarOpen(false);
      setSimilarHits(null);
      setSimilarError(null);
      try {
        const records = await dfGet<AnalysisRecord[]>(
          `/analyses?targetType=issue&targetId=${selected.id}&limit=1`,
        );
        if (cancelled) {
          return;
        }
        setAnalysis(
          records.length > 0 ? (records[0].result as IssueAnalysis) : null,
        );
      } catch {
        if (!cancelled) {
          setAnalysis(null);
        }
      } finally {
        if (!cancelled) {
          setAnalysisLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const runAnalysis = async () => {
    if (!selected) {
      return;
    }
    setAnalyzing(true);
    try {
      const record = await dfPost<{ id: string; result: IssueAnalysis }>(
        `/issues/${selected.id}/analyze`,
      );
      setAnalysis(record.result);
      notify.success(t("triaged", { number: selected.number }));
      setReloadKey((k) => k + 1);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setAnalyzing(false);
    }
  };

  const findSimilar = async () => {
    if (!selected || similarLoading) {
      return;
    }
    if (similarOpen) {
      setSimilarOpen(false);
      return;
    }
    setSimilarOpen(true);
    setSimilarError(null);
    setSimilarLoading(true);
    try {
      const hits = await dfGet<SimilarIssueHit[]>(
        `/issues/${selected.id}/similar`,
      );
      setSimilarHits(hits);
    } catch (e) {
      setSimilarHits(null);
      if (e instanceof DevFlowApiError && e.status === 503) {
        setSimilarError(t("similar.unavailable"));
      } else {
        setSimilarError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setSimilarLoading(false);
    }
  };

  const createDraft = async (
    draftType: "issue_comment" | "close_issue",
    title: string,
    content: string,
  ) => {
    if (!selected || !repoId) {
      return;
    }
    try {
      await dfPost("/drafts", {
        repoId,
        draftType,
        targetType: "issue",
        targetNumber: selected.number,
        title,
        content,
        riskLevel: draftType === "close_issue" ? "high" : "medium",
      });
      notify.success(t("draftCreated"));
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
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
          <div className="space-y-3 p-3 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder={t("searchPlaceholder")}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                }}
              />
            </div>
            <Tabs value={state} onValueChange={setState}>
              <TabsList className="w-full">
                <TabsTrigger value="open" className="flex-1">
                  {t("tabOpen")}
                </TabsTrigger>
                <TabsTrigger value="closed" className="flex-1">
                  {t("tabClosed")}
                </TabsTrigger>
                <TabsTrigger value="all" className="flex-1">
                  {t("tabAll")}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <Separator />
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-1 p-2">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 rounded-lg" />
                ))
              ) : issues.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
                  <Inbox className="size-6" />
                  {t("empty")}
                </div>
              ) : (
                issues.map((issue) => (
                  <Button
                    variant="ghost"
                    size="row"
                    key={issue.id}
                    onClick={() => {
                      setSelected(issue);
                    }}
                    className={`px-3 py-2 transition-colors ${
                      selected?.id === issue.id
                        ? "border-primary/50 bg-primary/5"
                        : "border-transparent hover:bg-accent/50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        #{issue.number}
                      </span>
                      <IssueStateBadge state={issue.state} />
                      {issue.latestAnalysis ? (
                        <Sparkles className="ml-auto size-3.5 shrink-0 text-primary" />
                      ) : null}
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm leading-snug text-foreground">
                      {issue.title}
                    </p>
                    {issue.labels.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {issue.labels.slice(0, 4).map((label) => (
                          <Badge
                            key={label}
                            variant="outline"
                            className="text-[10px] font-normal"
                          >
                            {label}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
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
                <CircleDot className="size-8 text-muted-foreground" />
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
                    <div className="min-w-0">
                      <h2 className="text-lg leading-snug font-semibold text-foreground">
                        <span className="font-mono text-muted-foreground">
                          #{selected.number}
                        </span>{" "}
                        {selected.title}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <IssueStateBadge state={selected.state} />
                        {selected.author ? (
                          <span>
                            {t("byAuthor", { author: selected.author })}
                          </span>
                        ) : null}
                        {selected.assignees.length > 0 ? (
                          <span>
                            {t("assigned", {
                              assignees: selected.assignees.join(", "),
                            })}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        onClick={() => void findSimilar()}
                        disabled={similarLoading}
                      >
                        {similarLoading ? (
                          <RefreshCw className="animate-spin" />
                        ) : (
                          <Layers />
                        )}
                        {similarLoading
                          ? t("similar.searching")
                          : similarOpen
                            ? t("similar.hide")
                            : t("similar.button")}
                      </Button>
                      <Button
                        onClick={() => {
                          void runAnalysis();
                        }}
                        disabled={analyzing}
                      >
                        {analyzing ? (
                          <RefreshCw className="animate-spin" />
                        ) : (
                          <Sparkles />
                        )}
                        {analyzing
                          ? t("analyzing")
                          : analysis
                            ? t("rerunTriage")
                            : t("runTriage")}
                      </Button>
                    </div>
                  </div>
                  {selected.labels.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selected.labels.map((label) => (
                        <Badge key={label} variant="secondary">
                          {label}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  {selected.body ? (
                    <>
                      <Separator />
                      <Markdown content={selected.body} />
                    </>
                  ) : null}
                </CardContent>
              </Card>

              {similarOpen ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <Layers className="size-4 text-muted-foreground" />
                      {t("similar.title")}
                      {similarHits ? (
                        <Badge variant="secondary" className="ml-1">
                          {similarHits.length}
                        </Badge>
                      ) : null}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {similarLoading ? (
                      <div className="flex justify-center py-6">
                        <Spinner className="size-5" />
                      </div>
                    ) : similarError ? (
                      <p className="py-2 text-sm text-destructive">
                        {similarError}
                      </p>
                    ) : similarHits?.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground italic">
                        {t("similar.empty")}
                      </p>
                    ) : similarHits ? (
                      <div className="space-y-2">
                        {similarHits.map((hit) => (
                          <div
                            key={hit.itemId}
                            className="rounded-lg border border-border px-3 py-2"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={hit.url}
                                target="_blank"
                                rel="noreferrer"
                                className="shrink-0 font-mono text-xs text-primary hover:underline"
                              >
                                #{hit.number}
                              </a>
                              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                                {hit.title}
                              </span>
                              {hit.state ? (
                                <IssueStateBadge state={hit.state} />
                              ) : null}
                              <Badge
                                variant="outline"
                                className="shrink-0 font-mono text-[10px]"
                              >
                                {hit.score.toFixed(4)}
                              </Badge>
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                              {hit.excerpt}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}

              {analysisLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-40 rounded-xl" />
                  <Skeleton className="h-28 rounded-xl" />
                </div>
              ) : analysis ? (
                <>
                  <IssueAnalysisView analysis={analysis} />
                  <div className="flex flex-wrap gap-2">
                    {analysis.drafts.clarification_comment ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void createDraft(
                            "issue_comment",
                            t("clarificationTitle", {
                              number: selected.number,
                            }),
                            analysis.drafts.clarification_comment ?? "",
                          )
                        }
                      >
                        <ClipboardCheck />
                        {t("draftClarification")}
                      </Button>
                    ) : null}
                    {analysis.conclusion === "close" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void createDraft(
                            "close_issue",
                            t("closeTitle", { number: selected.number }),
                            analysis.conclusion_reason,
                          )
                        }
                      >
                        <ClipboardCheck />
                        {t("draftClose")}
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
