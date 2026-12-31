import {
  BookOpen,
  Database,
  Eye,
  FileUp,
  History,
  MessageCircleQuestion,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";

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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { DocStatusBadge } from "@/features/dev-flow/components/badges";
import PageHeader from "@/features/dev-flow/components/page-header";
import {
  DevFlowApiError,
  dfDelete,
  dfGet,
  dfPost,
  dfUpload,
  useDevFlow,
} from "@/features/dev-flow/components/provider";
import type { KnowledgeCitation, KnowledgeDoc } from "@/lib/dev-flow/types";
import { notify } from "@/lib/notify";

type KbRetrievalMethod = "hybrid" | "dense" | "bm25";

interface KnowledgeConfig {
  retrievalMethod: KbRetrievalMethod;
  rerankEnabled: boolean;
  topK: number;
  scoreThresholdEnabled: boolean;
  scoreThreshold: number;
  chunkSize: number;
  chunkOverlap: number;
}

interface RetrievalTestResult {
  docId: string;
  docName: string;
  chunkIndex: number;
  sourceType?: string;
  sectionTitle?: string;
  rankReason?: string;
  score: number;
  excerpt: string;
}

interface RetrievalTestRun {
  id: string;
  query: string;
  resultCount: number;
  durationMs: number;
  createdAt: string;
}

interface RetrievalTestRunDetail extends RetrievalTestRun {
  results: RetrievalTestResult[];
}

interface KnowledgeChunkPreview {
  id: string;
  position: number;
  title: string;
  content: string;
  characterCount: number;
}

type ContentSourceType = "issue" | "pull_request" | "workflow_run";

interface ContentIndexResult {
  repoId: string;
  itemCount: number;
  chunkCount: number;
  byType: Record<ContentSourceType, { items: number; chunks: number }>;
  durationMs: number;
}

const SOURCE_TYPE_KEYS = {
  upload: "upload",
  weekly_report: "weeklyReport",
} as const;

function isSourceTypeKey(
  value: string,
): value is keyof typeof SOURCE_TYPE_KEYS {
  return value in SOURCE_TYPE_KEYS;
}

const RETRIEVAL_METHODS: KbRetrievalMethod[] = ["hybrid", "dense", "bm25"];

const METHOD_KEYS: Record<KbRetrievalMethod, "hybrid" | "dense" | "bm25"> = {
  hybrid: "hybrid",
  dense: "dense",
  bm25: "bm25",
};

const CONTENT_TYPE_ORDER: ContentSourceType[] = [
  "issue",
  "pull_request",
  "workflow_run",
];

const CONTENT_TYPE_KEYS: Record<
  ContentSourceType,
  "issue" | "pullRequest" | "workflowRun"
> = {
  issue: "issue",
  pull_request: "pullRequest",
  workflow_run: "workflowRun",
};

async function dfPut<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/dev-flow${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
    data?: T;
  } | null;
  if (!response.ok) {
    throw new DevFlowApiError(
      payload?.message || `${response.status} ${response.statusText}`,
      response.status,
    );
  }
  return payload?.data as T;
}

export default function DevFlowKnowledgePage() {
  const { repoId } = useDevFlow();
  const t = useTranslations("devFlow.knowledge");
  const tb = useTranslations("devFlow.badges");
  const tc = useTranslations("common");
  const format = useFormatter();
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeDoc | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [previewDoc, setPreviewDoc] = useState<KnowledgeDoc | null>(null);
  const [previewChunks, setPreviewChunks] = useState<KnowledgeChunkPreview[]>(
    [],
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);

  const [testQuery, setTestQuery] = useState("");
  const [testTopK, setTestTopK] = useState(5);
  const [testResults, setTestResults] = useState<RetrievalTestResult[] | null>(
    null,
  );
  const [testDuration, setTestDuration] = useState<number | null>(null);
  const [testHistory, setTestHistory] = useState<RetrievalTestRun[]>([]);
  const [testing, setTesting] = useState(false);

  const [config, setConfig] = useState<KnowledgeConfig | null>(null);
  const [configSaving, setConfigSaving] = useState(false);

  const [indexCounts, setIndexCounts] = useState<Record<
    ContentSourceType,
    number
  > | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [indexResult, setIndexResult] = useState<ContentIndexResult | null>(
    null,
  );
  const [indexing, setIndexing] = useState(false);

  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [citations, setCitations] = useState<KnowledgeCitation[]>([]);
  const [asking, setAsking] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!repoId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setDocsLoading(true);
      setTestResults(null);
      setTestDuration(null);
      setAnswer(null);
      setCitations([]);
      try {
        const items = await dfGet<KnowledgeDoc[]>(
          `/knowledge?repoId=${repoId}`,
        );
        if (!cancelled) {
          setDocs(items);
        }
      } catch (e) {
        if (!cancelled) {
          notify.error(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!cancelled) {
          setDocsLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repoId, reloadKey]);

  useEffect(() => {
    if (!repoId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setConfig(null);
      setIndexResult(null);
      const [configRes, historyRes, indexRes] = await Promise.allSettled([
        dfGet<{ config: KnowledgeConfig; stored: boolean }>(
          `/knowledge/config?repoId=${repoId}`,
        ),
        dfGet<RetrievalTestRun[]>(
          `/knowledge/retrieval-tests?repoId=${repoId}&limit=20`,
        ),
        dfGet<{ chunksByType: Record<ContentSourceType, number> }>(
          `/content-index?repoId=${repoId}`,
        ),
      ]);
      if (cancelled) {
        return;
      }
      if (configRes.status === "fulfilled") {
        setConfig(configRes.value.config);
      }
      setTestHistory(historyRes.status === "fulfilled" ? historyRes.value : []);
      if (indexRes.status === "fulfilled") {
        setIndexCounts(indexRes.value.chunksByType);
        setIndexError(null);
      } else {
        setIndexCounts(null);
        setIndexError(
          indexRes.reason instanceof Error
            ? indexRes.reason.message
            : String(indexRes.reason),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const loadDocsAfterChange = async () => {
    setReloadKey((k) => k + 1);
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !repoId) {
      return;
    }
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.set("repoId", repoId);
        form.set("file", file);
        const result = await dfUpload<{
          status: string;
          chunkCount: number;
          existingName?: string;
        }>("/knowledge", form);
        if (result.status === "skipped") {
          notify.error(
            t("alreadyUploaded", { name: result.existingName ?? file.name }),
          );
        } else {
          notify.success(
            t("indexed", { name: file.name, chunks: result.chunkCount }),
          );
        }
      }
      await loadDocsAfterChange();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const removeDoc = async () => {
    if (!deleteTarget) {
      return;
    }
    try {
      await dfDelete(`/knowledge/${deleteTarget.id}`);
      notify.success(t("deleted", { name: deleteTarget.name }));
      setDeleteTarget(null);
      await loadDocsAfterChange();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    }
  };

  const retryDoc = async (doc: KnowledgeDoc) => {
    setRetryingId(doc.id);
    try {
      const result = await dfPost<{ status: string; chunkCount: number }>(
        `/knowledge/${doc.id}/retry`,
        {},
      );
      notify.success(
        t("retried", { name: doc.name, chunks: result.chunkCount }),
      );
      await loadDocsAfterChange();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRetryingId(null);
    }
  };

  const openChunkPreview = async (doc: KnowledgeDoc) => {
    setPreviewDoc(doc);
    setPreviewChunks([]);
    setPreviewLoading(true);
    try {
      const res = await dfGet<{
        chunks: KnowledgeChunkPreview[];
      }>(`/knowledge/${doc.id}/chunks`);
      setPreviewChunks(res.chunks);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
      setPreviewDoc(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const createNote = async () => {
    if (!repoId) {
      return;
    }
    if (!noteTitle.trim() && !noteContent.trim()) {
      notify.error(t("noteNeedsContent"));
      return;
    }
    setNoteSaving(true);
    try {
      const result = await dfPost<{ status: string; chunkCount: number }>(
        "/knowledge/notes",
        { repoId, title: noteTitle.trim(), content: noteContent.trim() },
      );
      notify.success(t("noteCreated", { chunks: result.chunkCount }));
      setNoteOpen(false);
      setNoteTitle("");
      setNoteContent("");
      await loadDocsAfterChange();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setNoteSaving(false);
    }
  };

  const runTest = async () => {
    if (!repoId || !testQuery.trim()) {
      return;
    }
    setTesting(true);
    try {
      const run = await dfPost<RetrievalTestRunDetail>(
        "/knowledge/retrieval-tests",
        {
          repoId,
          query: testQuery.trim(),
          topK: testTopK,
        },
      );
      setTestResults(run.results);
      setTestDuration(run.durationMs);
      setTestHistory((current) =>
        [
          {
            id: run.id,
            query: run.query,
            resultCount: run.resultCount,
            durationMs: run.durationMs,
            createdAt: run.createdAt,
          },
          ...current,
        ].slice(0, 20),
      );
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  const saveConfig = async () => {
    if (!repoId || !config) {
      return;
    }
    if (config.chunkOverlap >= config.chunkSize) {
      return;
    }
    setConfigSaving(true);
    try {
      const result = await dfPut<{
        config: KnowledgeConfig;
        stored: boolean;
      }>("/knowledge/config", { repoId, ...config });
      setConfig(result.config);
      notify.success(t("config.saved"));
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setConfigSaving(false);
    }
  };

  const rebuildIndex = async () => {
    if (!repoId) {
      return;
    }
    setIndexing(true);
    try {
      const result = await dfPost<ContentIndexResult>("/content-index", {
        repoId,
      });
      setIndexResult(result);
      setIndexCounts({
        issue: result.byType.issue.chunks,
        pull_request: result.byType.pull_request.chunks,
        workflow_run: result.byType.workflow_run.chunks,
      });
      setIndexError(null);
      notify.success(
        t("contentIndex.result", {
          items: result.itemCount,
          chunks: result.chunkCount,
          ms: result.durationMs,
        }),
      );
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setIndexing(false);
    }
  };

  const ask = async () => {
    if (!repoId || !question.trim()) {
      return;
    }
    setAsking(true);
    try {
      const result = await dfPost<{
        answer: string;
        citations: KnowledgeCitation[];
      }>("/knowledge/ask", { repoId, question: question.trim(), topK: 5 });
      setAnswer(result.answer);
      setCitations(result.citations);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setAsking(false);
    }
  };

  const overlapInvalid =
    config !== null && config.chunkOverlap >= config.chunkSize;

  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4 px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
      <PageHeader title={t("title")} />

      {!repoId ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <BookOpen className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("connectFirst")}</p>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="documents">
          <TabsList>
            <TabsTrigger value="documents">
              <Upload className="size-3.5" />
              {t("tabDocuments")}
            </TabsTrigger>
            <TabsTrigger value="retrieval">
              <Search className="size-3.5" />
              {t("tabRetrieval")}
            </TabsTrigger>
            <TabsTrigger value="qa">
              <MessageCircleQuestion className="size-3.5" />
              {t("tabQa")}
            </TabsTrigger>
            <TabsTrigger value="settings">
              <Settings2 className="size-3.5" />
              {t("tabSettings")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="documents" className="mt-4 space-y-4">
            <Card
              className="border-dashed"
              onDragOver={(e) => {
                e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                void handleUpload(e.dataTransfer.files);
              }}
            >
              <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <FileUp className="size-6" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {t("dropTitle")}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("dropHint")}
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleUpload(e.target.files)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    <Upload />
                    {uploading ? t("indexing") : t("uploadButton")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setNoteOpen(true);
                    }}
                    disabled={!repoId}
                  >
                    <StickyNote />
                    {t("createNote")}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {docsLoading || docs.length > 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">
                    {t("documents")}{" "}
                    <Badge variant="secondary" className="ml-1">
                      {docs.length}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {docsLoading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <Skeleton key={i} className="h-12 rounded-lg" />
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {docs.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-accent/40"
                        >
                          <BookOpen className="size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {doc.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {t("docMeta", {
                                source: isSourceTypeKey(doc.sourceType)
                                  ? tb(
                                      `sourceType.${SOURCE_TYPE_KEYS[doc.sourceType]}`,
                                    )
                                  : doc.sourceType.replaceAll("_", " "),
                                chars: doc.charCount.toLocaleString(),
                                chunks: doc.chunkCount,
                                date: format.dateTime(
                                  new Date(doc.createdAt),
                                  "date",
                                ),
                              })}
                            </p>
                            {doc.errorMessage ? (
                              <p className="mt-0.5 truncate text-xs text-destructive">
                                {doc.errorMessage}
                              </p>
                            ) : null}
                          </div>
                          <DocStatusBadge status={doc.status} />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="shrink-0 text-muted-foreground"
                            title={t("previewChunks")}
                            onClick={() => void openChunkPreview(doc)}
                          >
                            <Eye className="size-4" />
                          </Button>
                          {doc.status === "failed" ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="shrink-0 text-muted-foreground"
                              title={t("retry")}
                              disabled={retryingId === doc.id}
                              onClick={() => void retryDoc(doc)}
                            >
                              <RotateCw
                                className={
                                  retryingId === doc.id
                                    ? "size-4 animate-spin"
                                    : "size-4"
                                }
                              />
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="shrink-0 text-muted-foreground hover:text-destructive"
                            onClick={() => {
                              setDeleteTarget(doc);
                            }}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          <TabsContent value="retrieval" className="mt-4 space-y-4">
            <Card>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-52 flex-1 space-y-1.5">
                    <Label htmlFor="retrieval-query">{t("query")}</Label>
                    <Input
                      id="retrieval-query"
                      placeholder={t("queryPlaceholder")}
                      value={testQuery}
                      onChange={(e) => {
                        setTestQuery(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void runTest();
                        }
                      }}
                    />
                  </div>
                  <div className="w-24 space-y-1.5">
                    <Label htmlFor="retrieval-topk">{t("topK")}</Label>
                    <Input
                      id="retrieval-topk"
                      type="number"
                      min={1}
                      max={20}
                      value={testTopK}
                      onChange={(e) => {
                        setTestTopK(Number(e.target.value) || 5);
                      }}
                    />
                  </div>
                  <Button onClick={() => void runTest()} disabled={testing}>
                    <Search />
                    {testing ? t("searching") : t("runTest")}
                  </Button>
                </div>
                {testDuration !== null && testResults ? (
                  <p className="text-xs text-muted-foreground">
                    {t("hitsSummary", {
                      count: testResults.length,
                      ms: testDuration,
                    })}
                  </p>
                ) : null}
              </CardContent>
            </Card>

            {testResults ? (
              testResults.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="py-10 text-center text-sm text-muted-foreground">
                    {t("noHits")}
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("test.colDoc")}</TableHead>
                          <TableHead>{t("test.colSection")}</TableHead>
                          <TableHead className="text-right">
                            {t("test.colScore")}
                          </TableHead>
                          <TableHead>{t("test.colExcerpt")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {testResults.map((hit, i) => (
                          <TableRow key={`${hit.docId}-${hit.chunkIndex}-${i}`}>
                            <TableCell className="max-w-44">
                              <span className="block truncate text-sm font-medium text-foreground">
                                {hit.docName}
                              </span>
                            </TableCell>
                            <TableCell className="max-w-40 text-muted-foreground">
                              <span className="block truncate text-xs">
                                {hit.sectionTitle ??
                                  t("chunk", { index: hit.chunkIndex })}
                              </span>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs">
                              {hit.score.toFixed(4)}
                            </TableCell>
                            <TableCell className="max-w-96 text-muted-foreground">
                              <p className="line-clamp-2 text-xs whitespace-pre-wrap">
                                {hit.excerpt}
                              </p>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <History className="size-4 text-muted-foreground" />
                  {t("test.history")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {testHistory.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground italic">
                    {t("test.historyEmpty")}
                  </p>
                ) : (
                  <div className="space-y-1">
                    {testHistory.map((run) => (
                      <Button
                        variant="ghost"
                        size="row"
                        key={run.id}
                        type="button"
                        title={t("test.historyFill")}
                        onClick={() => {
                          setTestQuery(run.query);
                        }}
                        className="flex gap-3 px-3 py-2 hover:bg-accent/40"
                      >
                        <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                          {run.query}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {t("test.runMeta", {
                            count: run.resultCount,
                            ms: run.durationMs,
                          })}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {format.dateTime(new Date(run.createdAt), "short")}
                        </span>
                      </Button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="qa" className="mt-4 space-y-4">
            <Card>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="qa-question">{t("question")}</Label>
                  <Textarea
                    id="qa-question"
                    rows={3}
                    placeholder={t("questionPlaceholder")}
                    value={question}
                    onChange={(e) => {
                      setQuestion(e.target.value);
                    }}
                  />
                </div>
                <Button onClick={() => void ask()} disabled={asking}>
                  {asking ? (
                    <Sparkles className="animate-pulse" />
                  ) : (
                    <MessageCircleQuestion />
                  )}
                  {asking ? t("thinking") : t("ask")}
                </Button>
              </CardContent>
            </Card>

            {answer ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">{t("answer")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Markdown content={answer} />
                  {citations.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        {t("sources")}
                      </p>
                      {citations.map((citation) => (
                        <div
                          key={citation.index}
                          className="rounded-md border border-border px-3 py-2"
                        >
                          <div className="flex items-center gap-2 text-xs">
                            <Badge variant="secondary">
                              [{citation.index}]
                            </Badge>
                            <span className="font-medium text-foreground">
                              {citation.docName}
                            </span>
                            <span className="ml-auto font-mono text-muted-foreground">
                              {citation.score.toFixed(4)}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {citation.snippet}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          <TabsContent value="settings" className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <SlidersHorizontal className="size-4 text-muted-foreground" />
                  {t("config.title")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {config === null ? (
                  <div className="space-y-2">
                    <Skeleton className="h-16 rounded-lg" />
                    <Skeleton className="h-16 rounded-lg" />
                  </div>
                ) : (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="kb-method">
                          {t("config.methodLabel")}
                        </Label>
                        <Select
                          value={config.retrievalMethod}
                          onValueChange={(v) => {
                            const next = RETRIEVAL_METHODS.find((m) => m === v);
                            if (next) {
                              setConfig({ ...config, retrievalMethod: next });
                            }
                          }}
                        >
                          <SelectTrigger id="kb-method">
                            <SelectValue>
                              {t(
                                `config.method.${METHOD_KEYS[config.retrievalMethod]}`,
                              )}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {RETRIEVAL_METHODS.map((method) => (
                              <SelectItem key={method} value={method}>
                                {t(`config.method.${METHOD_KEYS[method]}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="kb-topk">{t("topK")}</Label>
                        <Input
                          id="kb-topk"
                          type="number"
                          min={1}
                          max={20}
                          value={config.topK}
                          onChange={(e) => {
                            setConfig({
                              ...config,
                              topK: Number(e.target.value) || config.topK,
                            });
                          }}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="kb-chunk-size">
                          {t("config.chunkSize")}
                        </Label>
                        <Input
                          id="kb-chunk-size"
                          type="number"
                          min={100}
                          max={8000}
                          value={config.chunkSize}
                          onChange={(e) => {
                            setConfig({
                              ...config,
                              chunkSize:
                                Number(e.target.value) || config.chunkSize,
                            });
                          }}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="kb-chunk-overlap">
                          {t("config.chunkOverlap")}
                        </Label>
                        <Input
                          id="kb-chunk-overlap"
                          type="number"
                          min={0}
                          max={4000}
                          value={config.chunkOverlap}
                          onChange={(e) => {
                            setConfig({
                              ...config,
                              chunkOverlap:
                                Number(e.target.value) || config.chunkOverlap,
                            });
                          }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {t("config.rerank")}
                        </p>
                      </div>
                      <Switch
                        aria-label={t("config.rerank")}
                        checked={config.rerankEnabled}
                        onCheckedChange={(checked) => {
                          setConfig({ ...config, rerankEnabled: checked });
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          {t("config.scoreThreshold")}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Input
                          aria-label={t("config.scoreThreshold")}
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={config.scoreThreshold}
                          disabled={!config.scoreThresholdEnabled}
                          onChange={(e) => {
                            setConfig({
                              ...config,
                              scoreThreshold: Math.min(
                                1,
                                Math.max(0, Number(e.target.value) || 0),
                              ),
                            });
                          }}
                          className="h-8 w-20 text-xs"
                        />
                        <Switch
                          aria-label={t("config.scoreThreshold")}
                          checked={config.scoreThresholdEnabled}
                          onCheckedChange={(checked) => {
                            setConfig({
                              ...config,
                              scoreThresholdEnabled: checked,
                            });
                          }}
                        />
                      </div>
                    </div>
                    {overlapInvalid ? (
                      <p className="text-xs text-destructive">
                        {t("config.overlapInvalid")}
                      </p>
                    ) : null}
                    <Button
                      onClick={() => void saveConfig()}
                      disabled={configSaving || overlapInvalid}
                    >
                      {configSaving ? (
                        <RefreshCw className="animate-spin" />
                      ) : (
                        <Save />
                      )}
                      {configSaving ? t("config.saving") : t("config.save")}
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Database className="size-4 text-muted-foreground" />
                  {t("contentIndex.title")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {indexError ? (
                  <p className="text-xs text-destructive">{indexError}</p>
                ) : indexCounts ? (
                  <div className="flex flex-wrap gap-2">
                    {CONTENT_TYPE_ORDER.map((type) => (
                      <Badge
                        key={type}
                        variant="secondary"
                        className="gap-1.5 text-xs"
                      >
                        {t(`contentIndex.type.${CONTENT_TYPE_KEYS[type]}`)}
                        <span className="font-mono">{indexCounts[type]}</span>
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <Skeleton className="h-8 w-64 rounded-lg" />
                )}
                {indexCounts &&
                CONTENT_TYPE_ORDER.every((type) => indexCounts[type] === 0) &&
                !indexError ? (
                  <p className="text-xs text-muted-foreground italic">
                    {t("contentIndex.empty")}
                  </p>
                ) : null}
                {indexResult ? (
                  <p className="text-xs text-muted-foreground">
                    {t("contentIndex.result", {
                      items: indexResult.itemCount,
                      chunks: indexResult.chunkCount,
                      ms: indexResult.durationMs,
                    })}
                  </p>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => void rebuildIndex()}
                  disabled={indexing}
                >
                  {indexing ? (
                    <RefreshCw className="animate-spin" />
                  ) : (
                    <Database />
                  )}
                  {indexing
                    ? t("contentIndex.rebuilding")
                    : t("contentIndex.rebuild")}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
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
              {t("deleteTitle", { name: deleteTarget?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void removeDoc()}>
              {tc("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={previewDoc !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewDoc(null);
          }
        }}
      >
        <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="pr-6 wrap-anywhere">
              {t("chunksTitle", { name: previewDoc?.name ?? "" })}
            </DialogTitle>
          </DialogHeader>
          {previewLoading ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-lg" />
              ))}
            </div>
          ) : previewChunks.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground italic">
              {t("noChunks")}
            </p>
          ) : (
            <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
              {previewChunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="rounded-md border border-border px-3 py-2"
                >
                  <div className="mb-1 flex items-center gap-2 text-xs">
                    <Badge variant="secondary">#{chunk.position}</Badge>
                    <span className="truncate font-medium text-foreground">
                      {chunk.title}
                    </span>
                    <span className="ml-auto shrink-0 font-mono text-muted-foreground">
                      {t("chunkChars", { chars: chunk.characterCount })}
                    </span>
                  </div>
                  <pre className="text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground">
                    {chunk.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={noteOpen}
        onOpenChange={(open) => {
          if (!open) {
            setNoteOpen(false);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("createNote")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="note-title">{t("noteTitleLabel")}</Label>
              <Input
                id="note-title"
                value={noteTitle}
                onChange={(e) => {
                  setNoteTitle(e.target.value);
                }}
              />
            </div>
            <Textarea
              placeholder={t("noteContentPlaceholder")}
              rows={6}
              value={noteContent}
              onChange={(e) => {
                setNoteContent(e.target.value);
              }}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setNoteOpen(false);
                }}
              >
                {tc("cancel")}
              </Button>
              <Button onClick={() => void createNote()} disabled={noteSaving}>
                <Save />
                {t("createNote")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
