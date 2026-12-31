import { Link, type LinkOptions } from "@tanstack/react-router";
import {
  Activity,
  BookOpen,
  CircleDot,
  ClipboardCheck,
  FolderGit2,
  GitPullRequest,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/features/dev-flow/components/page-header";
import {
  dfGet,
  dfPost,
  useDevFlow,
} from "@/features/dev-flow/components/provider";
import { syncMessageKey } from "@/features/dev-flow/components/sync-message";
import type { DevFlowStats } from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

const ISSUE_STATE_KEYS: Record<string, "open" | "closed" | undefined> = {
  open: "open",
  closed: "closed",
} as const;

const PR_STATE_KEYS: Record<string, "open" | "closed" | "merged" | undefined> =
  {
    open: "open",
    closed: "closed",
    merged: "merged",
  } as const;

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  to,
}: {
  icon: typeof CircleDot;
  label: string;
  value: number;
  hint?: string;
  to?: LinkOptions["to"];
}) {
  const body = (
    <div className="group/stat relative h-full bg-card px-5 py-5 transition-colors hover:bg-accent/40">
      <Icon
        className="absolute top-5 right-4 size-4 text-muted-foreground"
        strokeWidth={1.75}
      />
      <div className="min-w-0">
        <div className="pr-5 text-3xl leading-none font-semibold tracking-tight text-foreground tabular-nums">
          {value}
        </div>
        <div className="mt-3 text-xs text-muted-foreground">
          {label}
          {hint ? <span className="mt-1 block text-[11px]">{hint}</span> : null}
        </div>
      </div>
    </div>
  );
  return to ? (
    <Link
      to={to}
      className="outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {body}
    </Link>
  ) : (
    body
  );
}

export default function DevFlowDashboard() {
  const { repoId, repos, reposLoading, refreshRepos } = useDevFlow();
  const t = useTranslations("devFlow.dashboard");
  const tr = useTranslations("devFlow.repos");
  const tb = useTranslations("devFlow.badges");
  const tc = useTranslations("common");
  const [stats, setStats] = useState<DevFlowStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const data = await dfGet<DevFlowStats>(
          repoId ? `/stats?repoId=${repoId}` : "/stats",
        );
        if (!cancelled) {
          setStats(data);
        }
      } catch {
        if (!cancelled) {
          setStats(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repoId, reloadKey]);

  const handleSync = async () => {
    if (!repoId) {
      return;
    }
    setSyncing(true);
    try {
      const result = await dfPost<{
        synced: {
          warning?: string;
          issues: number;
          pullRequests: number;
          workflowRuns: number;
        };
      }>(`/repos/${repoId}/sync`, { limit: 30 });
      const report = result.synced.warning ? "info" : "success";
      notify[report](
        t("synced", {
          issues: result.synced.issues,
          prs: result.synced.pullRequests,
          runs: result.synced.workflowRuns,
        }),
        result.synced.warning
          ? tr(syncMessageKey(result.synced.warning))
          : undefined,
      );
      await refreshRepos();
      setReloadKey((k) => k + 1);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const key = syncMessageKey(message);
      notify.error(key === "syncIncomplete" ? message : tr(key));
    } finally {
      setSyncing(false);
    }
  };

  if (!reposLoading && repos.length === 0) {
    return (
      <div className="mx-auto max-w-5xl min-w-0 space-y-4 px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
        <PageHeader title={t("title")} />
        <Empty className="rounded-xl border border-dashed border-border py-16">
          <EmptyMedia variant="icon">
            <FolderGit2 />
          </EmptyMedia>
          <EmptyTitle>{t("noReposTitle")}</EmptyTitle>
          <EmptyContent>
            <Link to="/dev-flow/repos">
              <Button>
                <Sparkles className="size-4" />
                {t("connectFirst")}
              </Button>
            </Link>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4 px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
      <PageHeader
        title={t("title")}
        actions={
          <Button
            onClick={() => {
              void handleSync();
            }}
            disabled={syncing || !repoId}
            variant="outline"
          >
            <RefreshCw className={syncing ? "animate-spin" : ""} />
            {t("syncNow")}
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : !stats ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {tc("somethingWentWrong")}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setReloadKey((key) => key + 1);
              }}
            >
              <RefreshCw />
              {tc("retry")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 xl:grid-cols-6">
            <StatCard
              icon={CircleDot}
              label={t("openIssues")}
              value={stats.openIssues}
              hint={t("closedCount", { count: stats.closedIssues })}
              to="/dev-flow/issues"
            />
            <StatCard
              icon={GitPullRequest}
              label={t("openPrs")}
              value={stats.openPrs}
              hint={t("mergedCount", { count: stats.mergedPrs })}
              to="/dev-flow/pulls"
            />
            <StatCard
              icon={Activity}
              label={t("failedRuns")}
              value={stats.failedRuns}
              hint={t("totalCount", { count: stats.totalRuns })}
              to="/dev-flow/ci"
            />
            <StatCard
              icon={BookOpen}
              label={t("knowledgeDocs")}
              value={stats.knowledgeDocs}
              to="/dev-flow/knowledge"
            />
            <StatCard
              icon={ClipboardCheck}
              label={t("pendingDrafts")}
              value={stats.pendingDrafts}
              to="/dev-flow/drafts"
            />
            <StatCard
              icon={Sparkles}
              label={t("aiAnalyses")}
              value={stats.analyses}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t("recentIssues")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {stats.recentIssues.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("noIssues")}
                  </p>
                ) : (
                  stats.recentIssues.map((issue) => {
                    const stateKey = ISSUE_STATE_KEYS[issue.state];
                    return (
                      <Link
                        key={issue.id}
                        to="/dev-flow/issues"
                        className="block rounded-md px-2 py-1.5 transition-colors hover:bg-accent/50"
                      >
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            #{issue.number}
                          </span>
                          <span className="truncate text-sm text-foreground">
                            {issue.title}
                          </span>
                          <Badge
                            variant={
                              issue.state === "open" ? "default" : "secondary"
                            }
                            className="ml-auto shrink-0"
                          >
                            {stateKey
                              ? tb(`issueState.${stateKey}`)
                              : issue.state}
                          </Badge>
                        </div>
                      </Link>
                    );
                  })
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t("recentPrs")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {stats.recentPrs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("noPrs")}</p>
                ) : (
                  stats.recentPrs.map((pr) => {
                    const stateKey = PR_STATE_KEYS[pr.state];
                    return (
                      <Link
                        key={pr.id}
                        to="/dev-flow/pulls"
                        className="block rounded-md px-2 py-1.5 transition-colors hover:bg-accent/50"
                      >
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            #{pr.number}
                          </span>
                          <span className="truncate text-sm text-foreground">
                            {pr.title}
                          </span>
                          <Badge
                            variant="secondary"
                            className="ml-auto shrink-0"
                          >
                            {stateKey ? tb(`prState.${stateKey}`) : pr.state}
                          </Badge>
                        </div>
                      </Link>
                    );
                  })
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t("failedRuns")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {stats.recentFailedRuns.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("noFailedRuns")}
                  </p>
                ) : (
                  stats.recentFailedRuns.map((run) => (
                    <Link
                      key={run.id}
                      to="/dev-flow/ci"
                      className="block rounded-md px-2 py-1.5 transition-colors hover:bg-accent/50"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm text-foreground">
                          {run.name}
                        </span>
                        {run.headBranch ? (
                          <Badge
                            variant="outline"
                            className="ml-auto shrink-0 font-mono text-xs"
                          >
                            {run.headBranch}
                          </Badge>
                        ) : null}
                      </div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
