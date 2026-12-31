import {
  CalendarClock,
  Check,
  CircleAlert,
  FolderGit2,
  HardDrive,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslations } from "use-intl";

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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/features/dev-flow/components/page-header";
import {
  dfDelete,
  dfPatch,
  DevFlowApiError,
  dfPost,
  useDevFlow,
} from "@/features/dev-flow/components/provider";
import { syncMessageKey } from "@/features/dev-flow/components/sync-message";
import type { RepoSummary } from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

type ReposTranslations = ReturnType<typeof useTranslations<"devFlow.repos">>;

type RepoRow = RepoSummary & {
  checkoutMode?: string;
  localPath?: string | null;
  cloneParentDir?: string | null;
};

function timeAgo(t: ReposTranslations, iso: string | null): string {
  if (!iso) {
    return t("never");
  }
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) {
    return t("justNow");
  }
  if (minutes < 60) {
    return t("minutesAgo", { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t("hoursAgo", { count: hours });
  }
  return t("daysAgo", { count: Math.floor(hours / 24) });
}

function TokenField({
  value,
  onChange,
}: {
  value: string;
  onChange: (token: string) => void;
}) {
  const t = useTranslations("devFlow.repos");
  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor="df-token">{t("connect.accessToken")}</FieldLabel>
      <Input
        id="df-token"
        type="password"
        autoComplete="new-password"
        spellCheck={false}
        placeholder="github_pat_… / ghp_…"
        maxLength={1024}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t("accessHelp")}
      </p>
    </Field>
  );
}

function AccessDialog({ repo, close }: { repo: RepoRow; close: () => void }) {
  const t = useTranslations("devFlow.repos");
  const { refreshRepos } = useDevFlow();
  const [token, setToken] = useState("");
  const [admin, setAdmin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function update(value: string | null) {
    setSaving(true);
    setError("");
    try {
      await dfPatch(`/repos/${repo.id}`, { token: value }, admin.trim());
      notify.success(t("accessUpdated"));
      close();
      await refreshRepos();
    } catch (e) {
      setError(e instanceof DevFlowApiError ? e.message : t("accessError"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) {
          close();
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" />
            {t("accessTitle")}
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {repo.fullName} · {repo.apiBaseUrl ?? "GitHub"}
          </DialogDescription>
        </DialogHeader>
        <TokenField value={token} onChange={setToken} />
        {repo.hasToken && (
          <Field>
            <FieldLabel htmlFor="df-admin">{t("accessAdmin")}</FieldLabel>
            <Input
              id="df-admin"
              type="password"
              autoComplete="off"
              value={admin}
              onChange={(e) => {
                setAdmin(e.target.value);
              }}
            />
          </Field>
        )}
        <p className="rounded-lg bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {t("accessFallback")}
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          {repo.hasToken && (
            <Button
              variant="destructive"
              disabled={saving || !admin.trim()}
              onClick={() => void update(null)}
            >
              {t("accessRemove")}
            </Button>
          )}
          <Button
            disabled={
              saving || !token.trim() || (repo.hasToken && !admin.trim())
            }
            onClick={() => void update(token.trim())}
          >
            {saving ? <RefreshCw className="animate-spin" /> : <Check />}
            {t("accessSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConnectDialog({
  open,
  onOpenChange,
  onConnected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnected: () => Promise<void>;
}) {
  const [owner, setOwner] = useState("");
  const [repo, setRepo] = useState("");
  const [mode, setMode] = useState<"github" | "local">("github");
  const [localPath, setLocalPath] = useState("");
  const [cloneParentDir, setCloneParentDir] = useState("");
  const [provider, setProvider] = useState<"github" | "github_compatible">(
    "github",
  );
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [token, setToken] = useState("");
  const [connecting, setConnecting] = useState(false);
  const t = useTranslations("devFlow.repos");
  const tc = useTranslations("common");

  const connect = async () => {
    if (mode === "local" && !localPath.trim()) {
      notify.error(t("connect.localPathRequired"));
      return;
    }
    if (mode === "github" && (!owner.trim() || !repo.trim())) {
      notify.error(t("connect.ownerRepoRequired"));
      return;
    }
    setConnecting(true);
    try {
      const result = await dfPost<{
        repoId: string;
        fullName: string;
        syncError: string | null;
        note?: string | null;
      }>("/repos", {
        ...(mode === "local"
          ? { localPath: localPath.trim() }
          : {
              owner: owner.trim(),
              repo: repo.trim(),
              provider,
              ...(provider === "github_compatible" && apiBaseUrl.trim()
                ? { apiBaseUrl: apiBaseUrl.trim() }
                : {}),
              ...(cloneParentDir.trim()
                ? { cloneParentDir: cloneParentDir.trim() }
                : {}),
            }),
        ...(token.trim() ? { token: token.trim() } : {}),
      });
      notify.success(t("connect.connected", { repo: result.fullName }));
      if (result.note) {
        notify.info(result.note);
      }
      if (result.syncError) {
        notify.error(t(syncMessageKey(result.syncError)));
      }
      onOpenChange(false);
      setOwner("");
      setRepo("");
      setLocalPath("");
      setCloneParentDir("");
      setToken("");
      await onConnected();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const key = syncMessageKey(message);
      notify.error(key === "syncIncomplete" ? message : t(key));
    } finally {
      setConnecting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("connect.title")}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <Field>
            <FieldLabel>{t("connect.mode")}</FieldLabel>
            <Select
              value={mode}
              onValueChange={(v) => {
                if (v !== null) {
                  setMode(v);
                }
              }}
            >
              <SelectTrigger aria-label={t("connect.mode")}>
                <SelectValue>
                  {mode === "local"
                    ? t("connect.modeLocal")
                    : t("connect.modeGithub")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="github">
                  {t("connect.modeGithub")}
                </SelectItem>
                <SelectItem value="local">{t("connect.modeLocal")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {mode === "local" ? (
            <Field>
              <FieldLabel htmlFor="df-local-path">
                {t("connect.localPath")}
              </FieldLabel>
              <Input
                id="df-local-path"
                placeholder={t("connect.localPathPlaceholder")}
                value={localPath}
                onChange={(e) => {
                  setLocalPath(e.target.value);
                }}
              />
            </Field>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="df-owner">
                    {t("connect.owner")}
                  </FieldLabel>
                  <Input
                    id="df-owner"
                    value={owner}
                    onChange={(e) => {
                      setOwner(e.target.value);
                    }}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="df-repo">
                    {t("connect.repository")}
                  </FieldLabel>
                  <Input
                    id="df-repo"
                    value={repo}
                    onChange={(e) => {
                      setRepo(e.target.value);
                    }}
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel>{t("connect.provider")}</FieldLabel>
                <Select
                  value={provider}
                  onValueChange={(v) => {
                    if (v !== null) {
                      setProvider(v);
                    }
                  }}
                >
                  <SelectTrigger aria-label={t("connect.provider")}>
                    <SelectValue>
                      {provider === "github"
                        ? t("connect.providerGithub")
                        : t("connect.providerCompatible")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="github">
                      {t("connect.providerGithub")}
                    </SelectItem>
                    <SelectItem value="github_compatible">
                      {t("connect.providerCompatible")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {provider === "github_compatible" ? (
                <Field>
                  <FieldLabel htmlFor="df-base">
                    {t("connect.apiBaseUrl")}
                  </FieldLabel>
                  <Input
                    id="df-base"
                    placeholder={t("connect.apiBaseUrlPlaceholder")}
                    value={apiBaseUrl}
                    onChange={(e) => {
                      setApiBaseUrl(e.target.value);
                    }}
                  />
                </Field>
              ) : null}
              <Field>
                <FieldLabel htmlFor="df-clone-parent">
                  {t("connect.cloneParentDir")}{" "}
                  <span className="text-muted-foreground">
                    {t("connect.optional")}
                  </span>
                </FieldLabel>
                <Input
                  id="df-clone-parent"
                  placeholder={t("connect.cloneParentDirPlaceholder")}
                  value={cloneParentDir}
                  onChange={(e) => {
                    setCloneParentDir(e.target.value);
                  }}
                />
              </Field>
            </>
          )}
          <TokenField value={token} onChange={setToken} />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {tc("cancel")}
          </Button>
          <Button
            onClick={() => {
              void connect();
            }}
            disabled={connecting}
          >
            {connecting ? <RefreshCw className="animate-spin" /> : <Plus />}
            {connecting ? t("connect.connecting") : t("connect.connect")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function DevFlowReposPage() {
  const { repos, reposLoading, refreshRepos, repoId, setRepoId } = useDevFlow();
  const t = useTranslations("devFlow.repos");
  const tc = useTranslations("common");
  const [accessRepo, setAccessRepo] = useState<RepoRow | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RepoSummary | null>(null);

  const sync = useCallback(
    async (repo: RepoSummary, git = false) => {
      setSyncingId(git ? `git:${repo.id}` : repo.id);
      try {
        if (git) {
          const result = await dfPost<{ commitSha: string | null }>(
            `/repos/${repo.id}/workspace`,
            {},
          );
          notify.success(
            t("gitSynced", {
              repo: repo.fullName,
              sha: result.commitSha?.slice(0, 8) ?? "HEAD",
            }),
          );
          return;
        }
        const result = await dfPost<{
          synced: {
            warning?: string;
            issues: number;
            pullRequests: number;
            workflowRuns: number;
          };
        }>(`/repos/${repo.id}/sync`, { limit: 30 });
        const report = result.synced.warning ? "info" : "success";
        notify[report](
          t("synced", {
            repo: repo.fullName,
            issues: result.synced.issues,
            prs: result.synced.pullRequests,
            runs: result.synced.workflowRuns,
          }),
          result.synced.warning
            ? t(syncMessageKey(result.synced.warning))
            : undefined,
        );
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        const key = syncMessageKey(message);
        notify.error(key === "syncIncomplete" ? message : t(key));
      } finally {
        setSyncingId(null);
        if (!git) {
          await refreshRepos();
        }
      }
    },
    [refreshRepos, t],
  );

  const remove = useCallback(async () => {
    if (!deleteTarget) {
      return;
    }
    try {
      await dfDelete(`/repos/${deleteTarget.id}`);
      notify.success(t("deleted", { repo: deleteTarget.fullName }));
      setDeleteTarget(null);
      await refreshRepos();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    }
  }, [deleteTarget, refreshRepos, t]);

  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4 px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
      <PageHeader
        title={t("title")}

        actions={
          <Button
            onClick={() => {
              setConnectOpen(true);
            }}
          >
            <Plus />
            {t("connectRepository")}
          </Button>
        }
      />

      {reposLoading ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : repos.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <FolderGit2 className="size-8 text-muted-foreground" />
            <p className="font-medium text-foreground">{t("noRepos")}</p>
            <Button
              onClick={() => {
                setConnectOpen(true);
              }}
            >
              <Plus />
              {t("connectRepository")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {repos.map((rawRepo) => {
            const repo: RepoRow = rawRepo;
            return (
              <Card
                key={repo.id}
                className={
                  repo.id === repoId
                    ? "border-primary/50 ring-1 ring-primary/20"
                    : ""
                }
              >
                <CardHeader>
                  <div className="flex flex-col items-start justify-between gap-2 sm:flex-row">
                    <div className="min-w-0">
                      <CardTitle className="text-base font-semibold wrap-anywhere">
                        {repo.fullName}
                      </CardTitle>
                      {repo.description ? (
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {repo.description}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 sm:max-w-[46%] sm:shrink-0 sm:justify-end">
                      {repo.id === repoId ? (
                        <Badge className="gap-1 bg-primary/10 text-primary">
                          <Check className="size-3" />
                          {t("selected")}
                        </Badge>
                      ) : (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setRepoId(repo.id);
                          }}
                        >
                          {t("select")}
                        </Button>
                      )}
                      {repo.checkoutMode === "local" ? (
                        <Badge variant="outline">
                          <HardDrive className="size-3" />
                          {t("localBadge")}
                        </Badge>
                      ) : null}
                      {repo.hasToken ? (
                        <Badge variant="outline">
                          <KeyRound className="size-3" />
                          {t("token")}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <Badge variant="secondary">
                      {t("issuesCount", { count: repo.counts.issues })}
                    </Badge>
                    <Badge variant="secondary">
                      {t("prsCount", { count: repo.counts.pullRequests })}
                    </Badge>
                    <Badge variant="secondary">
                      {t("runsCount", { count: repo.counts.workflowRuns })}
                    </Badge>
                    <Badge variant="secondary">
                      {t("docsCount", {
                        count: repo.counts.knowledgeDocuments,
                      })}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <CalendarClock className="size-3.5" />
                      {t("lastSync", { time: timeAgo(t, repo.lastSyncAt) })}
                    </span>
                    {repo.lastSyncError && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 text-amber-800 dark:text-amber-300">
                        <CircleAlert className="size-3" />
                        {t(syncMessageKey(repo.lastSyncError))}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 border-t pt-3 max-sm:[&>button]:h-9 max-sm:[&>button]:px-2">
                    {repo.checkoutMode !== "local" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void sync(repo, true)}
                        disabled={syncingId !== null}
                      >
                        <FolderGit2 />
                        {syncingId === `git:${repo.id}`
                          ? t("syncing")
                          : t("gitSync")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void sync(repo)}
                      disabled={syncingId !== null}
                    >
                      <RefreshCw
                        className={syncingId === repo.id ? "animate-spin" : ""}
                      />
                      {syncingId === repo.id ? t("syncing") : t("sync")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-accent-foreground"
                      onClick={() => {
                        setAccessRepo(repo);
                      }}
                    >
                      <KeyRound />
                      {t("access")}
                    </Button>
                    <Button
                      size="icon-sm"
                      aria-label={t("delete.title", { repo: repo.fullName })}
                      variant="ghost"
                      className="ml-auto text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => {
                        setDeleteTarget(repo);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {accessRepo && (
        <AccessDialog
          repo={accessRepo}
          close={() => {
            setAccessRepo(null);
          }}
        />
      )}
      {connectOpen && (
        <ConnectDialog
          open={connectOpen}
          onOpenChange={setConnectOpen}
          onConnected={refreshRepos}
        />
      )}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("delete.title", { repo: deleteTarget?.fullName ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("delete.description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>
              {tc("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
