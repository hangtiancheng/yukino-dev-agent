import { FileText } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";

import Markdown from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/features/dev-flow/components/page-header";
import { dfPost, useDevFlow } from "@/features/dev-flow/components/provider";
import ReportControls, {
  useReportDates,
} from "@/features/dev-flow/components/report-controls";
import { notify } from "@/lib/notify";

interface WeeklyReport {
  reportMarkdown: string;
  metrics: {
    issues: number;
    pullRequests: number;
    mergedPrs: number;
    openPrs: number;
    failedCi: number;
  };
  knowledgeDocId: string | null;
}

export default function DevFlowReportsPage() {
  const { repoId } = useDevFlow();
  const t = useTranslations("devFlow.reports");
  const dates = useReportDates();
  const { startDate, endDate } = dates;
  const [report, setReport] = useState<
    (WeeklyReport & { startDate: string; endDate: string }) | null
  >(null);
  const [generating, setGenerating] = useState(false);

  const generate = async () => {
    if (!repoId) {
      return;
    }
    if (startDate > endDate) {
      notify.error(t("invalidRange"));
      return;
    }
    setGenerating(true);
    setReport(null);
    try {
      const result = await dfPost<WeeklyReport>("/reports", {
        repoId,
        startDate,
        endDate,
      });
      setReport({ ...result, startDate, endDate });
      notify.success(t("generated"));
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl min-w-0 space-y-4 px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
      <PageHeader title={t("title")} />

      <Card>
        <CardContent>
          <ReportControls
            scope="report"
            dates={dates}
            generating={generating}
            disabled={!repoId}
            onGenerate={() => void generate()}
          />
        </CardContent>
      </Card>

      {generating ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-2/3 rounded-lg" />
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
      ) : report ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">
              {t("issuesCount", { count: report.metrics.issues })}
            </Badge>
            <Badge variant="secondary">
              {t("prsCount", { count: report.metrics.pullRequests })}
            </Badge>
            <Badge variant="secondary">
              {t("mergedCount", { count: report.metrics.mergedPrs })}
            </Badge>
            <Badge variant="secondary">
              {t("openPrsCount", { count: report.metrics.openPrs })}
            </Badge>
            <Badge
              variant={
                report.metrics.failedCi > 0 ? "destructive" : "secondary"
              }
            >
              {t("failedCiCount", { count: report.metrics.failedCi })}
            </Badge>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                <FileText className="size-4 text-muted-foreground" />
                {t("reportRange", {
                  start: report.startDate,
                  end: report.endDate,
                })}
                {report.knowledgeDocId ? (
                  <Badge variant="outline" className="ml-auto">
                    {t("savedToKb")}
                  </Badge>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Markdown content={report.reportMarkdown} />
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
