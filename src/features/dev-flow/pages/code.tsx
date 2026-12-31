import {
  Database,
  FolderGit2,
  GitBranch,
  RefreshCw,
  Search,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import CodeIcon, {
  codeIconName,
} from "@/features/dev-flow/components/code-icon";
import FileTree from "@/features/dev-flow/components/file-tree";
import FileViewer from "@/features/dev-flow/components/file-viewer";
import PageHeader from "@/features/dev-flow/components/page-header";
import {
  dfGet,
  dfPost,
  useDevFlow,
} from "@/features/dev-flow/components/provider";
import type {
  CodeSearchHit,
  FileContent,
  ProjectIndexState,
  WorkspaceStatus,
} from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 8) : "—";
}

const INDEX_STATUS_KEYS = {
  idle: "idle",
  building: "building",
  ready: "ready",
  failed: "failed",
} as const;

function isIndexStatusKey(
  value: string,
): value is keyof typeof INDEX_STATUS_KEYS {
  return value in INDEX_STATUS_KEYS;
}

export default function DevFlowCodePage() {
  const { repoId } = useDevFlow();
  return <CodeWorkspace key={repoId} />;
}

function CodeWorkspace() {
  const { repoId, repo } = useDevFlow();
  const t = useTranslations("devFlow.code");
  const tb = useTranslations("devFlow.badges");

  const [workspace, setWorkspace] = useState<WorkspaceStatus | null>(null);
  const [indexState, setIndexState] = useState<ProjectIndexState | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [cloning, setCloning] = useState(false);
  const [indexing, setIndexing] = useState(false);

  const [tab, setTab] = useState("browse");
  const [treeVersion, setTreeVersion] = useState(0);
  const [file, setFile] = useState<{
    content: FileContent;
    line?: number;
    id: number;
  } | null>(null);
  const requestId = useRef(0);
  const [searched, setSearched] = useState(false);
  const [fileLoading, setFileLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<CodeSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!repoId) {
        setWorkspace(null);
        setIndexState(null);
        setStatusLoading(false);
        return;
      }
      setStatusLoading(true);
      setFile(null);
      setSearchResults([]);
      try {
        const [ws, idx] = await Promise.all([
          dfGet<WorkspaceStatus>(`/repos/${repoId}/workspace`),
          dfGet<ProjectIndexState>(`/repos/${repoId}/project-index`),
        ]);
        if (cancelled) {
          return;
        }
        setWorkspace(ws);
        setIndexState(idx);
      } catch {
        if (!cancelled) {
          setWorkspace(null);
          setIndexState(null);
        }
      } finally {
        if (!cancelled) {
          setStatusLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const closeFile = () => {
    requestId.current++;
    setFile(null);
    setFileLoading(false);
  };
  const openFile = async (path: string, line?: number) => {
    const id = ++requestId.current;
    setFileLoading(true);
    try {
      const content = await dfGet<FileContent>(
        `/repos/${repoId}/workspace/file?path=${encodeURIComponent(path)}`,
      );
      if (id === requestId.current) {
        setFile({ content, line, id });
      }
    } catch (e) {
      if (id === requestId.current) {
        notify.error(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (id === requestId.current) {
        setFileLoading(false);
      }
    }
  };

  const handleClone = async () => {
    if (!repoId) {
      return;
    }
    setCloning(true);
    try {
      const ws = await dfPost<WorkspaceStatus>(
        `/repos/${repoId}/workspace`,
        {},
      );
      closeFile();
      setTreeVersion((n) => n + 1);
      setSearchResults([]);
      setSearched(false);
      setWorkspace(ws);
      notify.success(
        t("codeReady", {
          branch: ws.branch ?? "default",
          sha: shortSha(ws.commitSha),
        }),
      );
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCloning(false);
    }
  };

  const handleIndex = async () => {
    if (!repoId) {
      return;
    }
    setIndexing(true);
    try {
      const result = await dfPost<{
        fileCount: number;
        chunkCount: number;
        fingerprint: string;
      }>(`/repos/${repoId}/project-index`, {});
      notify.success(
        t("indexedDocs", {
          files: result.fileCount,
          chunks: result.chunkCount,
        }),
      );
      const idx = await dfGet<ProjectIndexState>(
        `/repos/${repoId}/project-index`,
      );
      setIndexState(idx);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
      const idx = await dfGet<ProjectIndexState>(
        `/repos/${repoId}/project-index`,
      ).catch(() => null);
      if (idx) {
        setIndexState(idx);
      }
    } finally {
      setIndexing(false);
    }
  };

  const handleSnooze = async () => {
    if (!repoId) {
      return;
    }
    try {
      await dfPost<unknown>(`/repos/${repoId}/project-index`, {
        action: "snooze",
        days: 7,
      });
      const idx = await dfGet<ProjectIndexState>(
        `/repos/${repoId}/project-index`,
      );
      setIndexState(idx);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSearch = async () => {
    const query = searchQuery.trim();
    if (!query || !repoId) {
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const result = await dfPost<{
        query: string;
        count: number;
        hits: CodeSearchHit[];
      }>(`/repos/${repoId}/workspace/search`, { query, limit: 20 });
      setSearched(true);
      setSearchResults(result.hits);
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : String(e));
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const cloned = workspace?.cloned ?? false;
  const indexStatusValue = indexState?.status ?? "idle";

  return (
    <div className="mx-auto max-w-[1440px] min-w-0 space-y-4 px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
      <PageHeader
        title={t("title")}
        actions={
          <>
            <Button
              onClick={() => void handleClone()}
              disabled={cloning || !repoId || statusLoading}
              size="sm"
              variant={cloned ? "outline" : "default"}
            >
              {cloning ? <Spinner /> : <RefreshCw />}
              {cloned ? t("refreshCheckout") : t("cloneCode")}
            </Button>
            <Button
              onClick={() => void handleIndex()}
              disabled={indexing || !repoId || statusLoading}
              size="sm"
              variant="outline"
            >
              {indexing ? <Spinner /> : <Database />}
              {indexState?.status === "ready"
                ? t("reindexDocs")
                : t("indexDocs")}
            </Button>
          </>
        }
      />
      {statusLoading ? (
        <Skeleton className="h-10" />
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <FolderGit2 className="size-4 shrink-0 text-primary" />
            <span className="truncate text-sm font-medium">
              {repo?.name ?? t("workspaceCheckout")}
            </span>
            {cloned ? (
              <>
                <Badge variant="secondary" className="max-w-36 gap-1">
                  <GitBranch className="size-3" />
                  <span className="truncate">{workspace?.branch}</span>
                </Badge>
                <span className="font-mono text-muted-foreground">
                  {shortSha(workspace?.commitSha ?? null)}
                </span>
              </>
            ) : (
              t("notCloned")
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
            <Database className="size-3.5" aria-label={t("projectDocIndex")} />
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge
                variant={
                  indexState?.status === "ready"
                    ? "secondary"
                    : indexState?.status === "building"
                      ? "default"
                      : indexState?.status === "failed"
                        ? "destructive"
                        : "outline"
                }
              >
                {isIndexStatusKey(indexStatusValue)
                  ? tb(`indexStatus.${INDEX_STATUS_KEYS[indexStatusValue]}`)
                  : indexStatusValue}
              </Badge>
              <span>
                {t("docsChunks", {
                  files: indexState?.fileCount ?? 0,
                  chunks: indexState?.chunkCount ?? 0,
                })}
              </span>
              {indexState?.stale ? (
                <>
                  <Badge variant="outline">{tb("stale")}</Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs"
                    onClick={() => {
                      void handleSnooze();
                    }}
                  >
                    {t("snooze")}
                  </Button>
                </>
              ) : null}
              {indexState?.snoozed ? (
                <Badge variant="outline" className="text-[10px]">
                  {t("snoozedUntil", {
                    until: indexState.snoozedUntil
                      ? String(indexState.snoozedUntil).slice(0, 10)
                      : "",
                  })}
                </Badge>
              ) : null}
            </div>
            {indexState?.summary?.techStack &&
            indexState.summary.techStack.length > 0 ? (
              <div className="hidden flex-wrap gap-1 xl:flex">
                {indexState.summary.techStack.slice(0, 4).map((tech) => (
                  <Badge key={tech} variant="outline" className="text-[10px]">
                    {tech}
                  </Badge>
                ))}
              </div>
            ) : null}
            {indexState?.status === "failed" && indexState.errorMessage ? (
              <p className="text-xs wrap-break-word text-destructive">
                {indexState.errorMessage.slice(0, 160)}
              </p>
            ) : null}
          </div>
        </div>
      )}
      {cloned && (
        <div
          className={`grid h-[clamp(25rem,calc(100dvh-16rem),64rem)] min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-xl border border-[#ccd0da] bg-[#e6e9ef] text-[#4c4f69] dark:border-[#45475a] dark:bg-[#181825] dark:text-[#cdd6f4] ${file || fileLoading ? "lg:grid-cols-[minmax(17rem,26%)_minmax(0,1fr)]" : "grid-cols-1"}`}
        >
          <Tabs
            value={tab}
            onValueChange={setTab}
            className={`min-h-0 min-w-0 gap-0 ${file || fileLoading ? "hidden border-r border-[#ccd0da] lg:flex dark:border-[#313244]" : ""}`}
          >
            <div className="flex h-12 shrink-0 items-center border-b border-[#ccd0da] px-2 dark:border-[#313244]">
              <TabsList variant="line">
                <TabsTrigger value="browse">
                  <CodeIcon name="folder-open" />
                  {t("tabBrowse")}
                </TabsTrigger>
                <TabsTrigger value="search">
                  <CodeIcon name="search" />
                  {t("tabSearch")}
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent
              value="search"
              className="min-h-0 space-y-2 overflow-auto p-2"
            >
              <div className="flex gap-2">
                <Input
                  placeholder={t("searchPlaceholder")}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearched(false);
                    setSearchResults([]);
                    setSearchError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      void handleSearch();
                    }
                  }}
                  className="flex-1"
                />
                <Button
                  size="icon"
                  aria-label={t("search")}
                  onClick={() => void handleSearch()}
                  disabled={searching || !searchQuery.trim()}
                >
                  {searching ? (
                    <Spinner className="size-4" />
                  ) : (
                    <Search className="size-4" />
                  )}
                </Button>
              </div>

              {searchError ? (
                <p className="text-sm text-destructive">{searchError}</p>
              ) : null}

              {searching ? (
                <div className="flex justify-center py-10">
                  <Spinner className="size-5" />
                </div>
              ) : searchResults.length > 0 ? (
                <div className="space-y-2">
                  {searchResults.map((hit, i) => (
                    <Button
                      variant="ghost"
                      size="row"
                      key={`${hit.path}:${hit.line}:${i}`}
                      onClick={() => void openFile(hit.path, hit.line)}
                      aria-current={
                        file?.content.path === hit.path &&
                        file.line === hit.line
                          ? "true"
                          : undefined
                      }
                      className="border-border bg-card p-3 transition-colors hover:bg-accent/50 aria-current:border-primary/40 aria-current:bg-primary/5"
                    >
                      <div className="flex items-center gap-2">
                        <CodeIcon name={codeIconName(hit.path)} />
                        <Badge
                          variant="outline"
                          className="min-w-0 truncate font-mono text-[11px]"
                        >
                          {hit.path}:{hit.line}
                        </Badge>
                        <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                          {t("score", { score: hit.score.toFixed(2) })}
                        </span>
                      </div>
                      <pre className="mt-2 overflow-x-auto font-mono text-xs whitespace-pre text-foreground">
                        {hit.snippet}
                      </pre>
                    </Button>
                  ))}
                </div>
              ) : searched && !searchError ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {t("noMatches")}
                </p>
              ) : null}
            </TabsContent>

            <TabsContent
              value="browse"
              keepMounted
              className="min-h-0 overflow-auto"
            >
              <FileTree
                key={treeVersion}
                name={repo?.name ?? t("tabBrowse")}
                repoId={repoId}
                selected={file?.content.path}
                onOpen={(path) => void openFile(path)}
              />
            </TabsContent>
          </Tabs>

          {fileLoading ? (
            <div className="grid place-items-center">
              <Spinner />
            </div>
          ) : file ? (
            <FileViewer
              key={file.id}
              file={file.content}
              line={file.line}
              onClose={closeFile}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
