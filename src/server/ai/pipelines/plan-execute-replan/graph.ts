import {
  Annotation,
  END,
  START,
  StateGraph,
  getWriter,
} from "@langchain/langgraph";
import {
  generateText,
  Output,
  type LanguageModel,
  type LanguageModelUsage,
  type Tool,
} from "ai";
import { z } from "zod/v4";

import type { PlanExecuteEvent } from "./events";
import { executeStep, findUnknownToolReferences } from "./executor";

import { correctA2uiBlock } from "@/server/ai/a2ui/correct";
import { extractA2ui } from "@/server/ai/a2ui/extract";
import {
  A2UI_CLOSE_TAG,
  A2UI_OPEN_TAG,
  A2UI_PROMPT_SECTION,
} from "@/server/ai/a2ui/prompt";
import { providerOptions, quickModel, thinkModel } from "@/server/ai/models";
import { recordToolAudit } from "@/server/ai/tool-audit";
import { builtinTools } from "@/server/ai/tools";
import { getLogMcpTools } from "@/server/ai/tools/query-log";
import { observeGeneration } from "@/server/observability";

export const MAX_ITERATIONS = 20;

export const EXHAUSTED_RESULT = "Max iterations reached";

export const RECURSION_LIMIT = MAX_ITERATIONS * 25 + 25;

const overwrite = <T>(_left: T, right: T): T => right;

const OpsState = Annotation.Root({
  query: Annotation<string>(),
  alert: Annotation<Record<string, string> | null>({
    reducer: overwrite,
    default: () => null,
  }),
  runId: Annotation<string | null>({
    reducer: overwrite,
    default: () => null,
  }),
  plan: Annotation<string[]>({ reducer: overwrite, default: () => [] }),
  stepIndex: Annotation<number>({ reducer: overwrite, default: () => 0 }),
  detail: Annotation<string[]>({
    reducer: (left, right) => left.concat(right),
    default: () => [],
  }),
  iteration: Annotation<number>({ reducer: overwrite, default: () => 0 }),
  done: Annotation<boolean>({ reducer: overwrite, default: () => false }),
  report: Annotation<string>({ reducer: overwrite, default: () => "" }),
});

type OpsGraphState = typeof OpsState.State;
type OpsGraphUpdate = typeof OpsState.Update;

const planSchema = z.object({
  steps: z.array(z.string()).describe("Ordered steps to accomplish the task"),
});

const replanSchema = z.object({
  done: z.boolean().describe("Whether the overall task is complete"),
  remaining: z
    .array(z.string())
    .describe("Remaining steps if not done; empty when done"),
  summary: z.string().describe("Final report / summary when done"),
});

async function buildTools(): Promise<Record<string, Tool>> {
  const mcp = await getLogMcpTools();
  return { ...mcp, ...builtinTools };
}

function usageDetails(usage: LanguageModelUsage) {
  return {
    ...(usage.inputTokens !== undefined ? { input: usage.inputTokens } : {}),
    ...(usage.outputTokens !== undefined ? { output: usage.outputTokens } : {}),
    ...(usage.totalTokens !== undefined ? { total: usage.totalTokens } : {}),
  };
}

function modelIdOf(model: LanguageModel): string | undefined {
  if (typeof model === "string") {
    return model;
  }
  if ("modelId" in model && typeof model.modelId === "string") {
    return model.modelId;
  }
  return undefined;
}

function writeEvent(event: PlanExecuteEvent): void {
  getWriter()?.(event);
}

async function planner(state: OpsGraphState): Promise<OpsGraphUpdate> {
  const prompt = `Break down the following task into concrete steps.\n\nTask:\n${state.query}`;
  const result = await observeGeneration(
    "ai-ops.planner",
    async (generation) => {
      const res = await generateText({
        model: thinkModel,
        output: Output.object({ schema: planSchema }),
        prompt,
        providerOptions,
      });
      generation?.update({
        input: prompt,
        output: res.text,
        model: modelIdOf(thinkModel),
        usageDetails: usageDetails(res.usage),
      });
      return res;
    },
  );
  writeEvent({
    type: "plan_created",
    steps: result.output.steps,
  });
  return { plan: result.output.steps };
}

async function executor(state: OpsGraphState): Promise<OpsGraphUpdate> {
  const index = state.stepIndex;
  const step = state.plan[index];
  writeEvent({ type: "step_start", index, step });
  const tools = await buildTools();
  const unknown = findUnknownToolReferences(step, Object.keys(tools));
  if (unknown.length > 0) {
    const observation = `[skipped] step references undiscovered tool(s): ${unknown.join(", ")}; currently discovered tools: ${Object.keys(tools).join(", ") || "none"}.`;
    writeEvent({ type: "step_done", index, output: observation });
    return { stepIndex: index + 1, detail: [observation] };
  }
  const result = await observeGeneration(
    "ai-ops.execute-step",
    async (generation) => {
      const res = await executeStep(step, tools);
      generation?.update({
        input: step,
        output: res.text,
        model: modelIdOf(quickModel),
        usageDetails: usageDetails(res.usage),
      });
      return res;
    },
  );
  if (state.runId !== null) {
    const builtinNames = new Set(Object.keys(builtinTools));
    let turnIndex = 0;
    for (const audit of result.toolAudits) {
      recordToolAudit({
        sessionId: `aiops:${state.runId}`,
        turnIndex: turnIndex++,
        toolName: audit.toolName,
        source: builtinNames.has(audit.toolName) ? "builtin" : "mcp",
        input: audit.input,
        resultText: audit.resultText,
        status: audit.status,
        durationMs: 0,
      });
    }
  }
  writeEvent({ type: "step_done", index, output: result.text });
  return { stepIndex: index + 1, detail: [result.text] };
}

async function replanner(state: OpsGraphState): Promise<OpsGraphUpdate> {
  const prompt = `You are a replanning agent reviewing execution progress toward an objective. Analyze the completed steps and their outcomes to decide whether the objective is fully achieved or further action is required.

Task:
${state.query}

Original Plan:
${JSON.stringify({ steps: state.plan })}

Completed steps:
${state.plan.map((s, idx) => `${idx + 1}. ${s}`).join("\n")}

Results so far:
${state.detail.join("\n")}

Based on the progress above, determine whether the task is complete. If it is, provide a comprehensive final report in the summary field. If more work is needed, list only the remaining steps.`;
  const output = await observeGeneration(
    "ai-ops.replanner",
    async (generation) => {
      const res = await generateText({
        model: thinkModel,
        output: Output.object({ schema: replanSchema }),
        prompt,
        providerOptions,
      });
      generation?.update({
        input: prompt,
        output: res.text,
        model: modelIdOf(thinkModel),
        usageDetails: usageDetails(res.usage),
      });
      return res.output;
    },
  );
  writeEvent({
    type: "replan",
    done: output.done,
    remaining: output.remaining,
  });
  return {
    done: output.done,
    report: output.summary,
    plan: output.remaining,
    stepIndex: 0,
    iteration: state.iteration + 1,
  };
}

export const AIOPS_REPORT_REQUIRED_MARKERS = [
  "Alert Analysis Report",
  "Active Alerts",
  "Conclusion",
] as const;

const REPORT_FENCE_PATTERN =
  /^```(?:markdown|md)?[ \t]*\r?\n([\s\S]*)\r?\n```[ \t]*$/;

export function cleanMarkdownReport(content: string): string | null {
  let report = content.trim();
  const fenced = REPORT_FENCE_PATTERN.exec(report);
  if (fenced !== null) {
    report = fenced[1].trim();
  }
  if (report === "" || report.startsWith("{") || report.startsWith("[")) {
    return null;
  }
  if (
    !AIOPS_REPORT_REQUIRED_MARKERS.every((marker) => report.includes(marker))
  ) {
    return null;
  }
  return report;
}

function reportValue(
  alert: Record<string, string> | null,
  ...keys: string[]
): string {
  for (const key of keys) {
    const value = alert?.[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim().replace(/\|/g, "\\|");
    }
  }
  return "Not available";
}

const EVIDENCE_LINE_CHARS = 500;
const MAX_EVIDENCE_LINES = 20;

export function fallbackEvidenceLines(detail: string[]): string[] {
  const lines = detail.slice(0, MAX_EVIDENCE_LINES).map((item, i) => {
    const normalized = item.split(/\s+/).join(" ").trim();
    const summary =
      normalized.length <= EVIDENCE_LINE_CHARS
        ? normalized
        : `${normalized.slice(0, EVIDENCE_LINE_CHARS - 3)}...`;
    return `${i + 1}. ${summary === "" ? "(empty step output)" : summary}`;
  });
  return lines.length > 0
    ? lines
    : ["No tool evidence was obtained; log symptoms cannot be verified."];
}

export function fallbackReportContent(args: {
  alert: Record<string, string> | null;
  detail: string[];
}): string {
  const { alert, detail } = args;
  const alertName = reportValue(alert, "alert_name", "alertName", "name");
  const severity = reportValue(alert, "severity", "level");
  const service = reportValue(alert, "service", "target");
  const startsAt = reportValue(alert, "active_at", "startsAt", "startTime");
  const duration = reportValue(alert, "duration");
  const state = reportValue(alert, "state", "status");
  const evidenceLines = fallbackEvidenceLines(detail);
  const executionFailed = detail.length === 0;
  const alertList =
    alert === null
      ? "This is a general inspection diagnosis with no structured alert supplied; refer to the execution evidence below."
      : [
          "| Alert Name | Severity | Target Service | First Triggered At | Duration | State |",
          "|------------|----------|----------------|--------------------|----------|-------|",
          `| ${alertName} | ${severity} | ${service} | ${startsAt} | ${duration} | ${state} |`,
        ].join("\n");
  const executionLine = executionFailed
    ? "Diagnosis tool execution failed or produced no evidence; some conclusions cannot be verified."
    : "The diagnosis workflow completed.";
  const firstSuggestion = executionFailed
    ? "1. Inspect failed tool calls and restore data source connectivity."
    : "1. Continue collecting metrics and log evidence for the affected services.";
  return [
    "# Alert Analysis Report",
    "",
    "---",
    "",
    "## Active Alerts",
    "",
    alertList,
    "",
    "---",
    "",
    `## Alert Attribution 1 (Alert 1) - ${alertName}`,
    "",
    "### Alert Details",
    `- **Severity**: ${severity}`,
    `- **Affected Service**: ${service}`,
    `- **Duration**: ${duration}`,
    "",
    "### Symptom Description",
    "Only the diagnosis input and tool execution results below can be confirmed; no complete symptom metrics are available for independent verification.",
    "",
    "### Log Evidence",
    ...evidenceLines,
    "",
    "### Root Cause Conclusion",
    "Insufficient evidence to confirm a root cause.",
    "",
    "---",
    "",
    `## Handling Procedure 1 (Alert 1) - ${alertName}`,
    "",
    "### Investigation Steps Executed",
    ...evidenceLines,
    "",
    "### Recommended Actions",
    "This report is a deterministic fallback template: the model-generated report failed structural validation twice, so this report was assembled only from executed evidence without any unverified inference. Before changing system state, collect verifiable log and metric evidence and have the on-call operator confirm the remediation.",
    "",
    "### Expected Outcome",
    "Additional evidence can narrow the fault scope and verify whether follow-up remediation reduces the alert impact; no remediation has been executed yet.",
    "",
    "---",
    "",
    "## Conclusion",
    "",
    "### Overall Assessment",
    executionLine,
    "This report does not contain complete evidence sufficient to confirm a root cause and makes no unverified root-cause judgment.",
    "",
    "### Key Findings",
    `- ${executionLine}`,
    "- The model-generated final report failed required-heading validation; the deterministic evidence template was used instead.",
    "",
    "### Follow-up Recommendations",
    firstSuggestion,
    "2. Re-run the diagnosis after correlating new evidence with the alert trigger time.",
    "",
    "### Risk Assessment",
    `Alert severity is ${severity}; risk level cannot be further confirmed because impact scope and duration information is incomplete.`,
  ].join("\n");
}

async function regenerateReport(state: OpsGraphState): Promise<string> {
  const prompt = `You are finalizing an alert operations analysis report. The draft below failed required-structure validation. Rewrite it as clean Markdown that contains at least these headings: "# Alert Analysis Report", "## Active Alerts", "## Alert Attribution N (Alert N)", "## Handling Procedure N (Alert N)", "## Conclusion".

Hard rules:
- Use ONLY facts stated in the evidence; never invent tool results, metrics, or root causes.
- Where evidence is missing, state "Not available" / "Insufficient evidence" instead of guessing.
- Reply with the Markdown report only.

Task:
${state.query}

Collected evidence (executed step outputs):
${state.detail.join("\n\n")}

Draft report:
${state.report}`;
  const res = await observeGeneration(
    "ai-ops.report-retry",
    async (generation) => {
      const out = await generateText({
        model: thinkModel,
        prompt,
        providerOptions,
      });
      generation?.update({
        input: prompt,
        output: out.text,
        model: modelIdOf(thinkModel),
        usageDetails: usageDetails(out.usage),
      });
      return out;
    },
  );
  return res.text;
}

async function uiifyReport(result: string): Promise<unknown[] | undefined> {
  const system = `You render A2UI surfaces for an OnCall assistant.\n${A2UI_PROMPT_SECTION}`;
  const question = `Below is an alert operations analysis report. If it presents structured data worth visualizing (alert lists, metric series, tabular results), reply with ONLY one A2UI block wrapped between ${A2UI_OPEN_TAG} and ${A2UI_CLOSE_TAG}.

Rules:

- The report is the ONLY source: visualize facts it states, copied verbatim — NEVER invent data.
- Do not visualize intermediate execution chatter (e.g. current-time lookups) and never repeat the same data twice.
- Never render empty tables or placeholder rows like "(none)" or "—".
- Titles must be short noun phrases, not sentences; omit a Table caption when a heading already labels it.
- If the report has nothing structured to render (e.g. zero active alerts, prose-only conclusions), reply with the single word NONE.

Report:

${result}`;
  try {
    const gen = await observeGeneration("ai-ops.uiify", async (generation) => {
      const res = await generateText({
        model: thinkModel,
        system,
        prompt: question,
        providerOptions,
      });
      generation?.update({
        input: question,
        output: res.text,
        model: modelIdOf(thinkModel),
        usageDetails: usageDetails(res.usage),
      });
      return res;
    });
    const extracted = extractA2ui(gen.text);
    if (extracted.messages) {
      return extracted.messages;
    }
    if (!extracted.error) {
      return undefined;
    }
    return await correctA2uiBlock({
      model: thinkModel,
      system,
      history: [],
      question,
      rawAnswer: gen.text,
      error: extracted.error,
    });
  } catch (e) {
    console.error("[a2ui] ai_ops uiify failed:", e);
    return undefined;
  }
}

async function uiify(state: OpsGraphState): Promise<OpsGraphUpdate> {
  let report = cleanMarkdownReport(state.report);
  if (report === null && state.report.trim() !== "") {
    let retryText = "";
    try {
      retryText = await regenerateReport(state);
    } catch (e) {
      console.error("[ai-ops] report regeneration failed:", e);
    }
    report = cleanMarkdownReport(retryText);
  }
  if (report === null) {
    report = fallbackReportContent({
      alert: state.alert,
      detail: state.detail,
    });
  }
  const a2ui = await uiifyReport(report);
  writeEvent({
    type: "done",
    result: report,
    detail: state.detail,
    ...(a2ui ? { a2ui } : {}),
  });
  return {};
}

function exhausted(state: OpsGraphState): OpsGraphUpdate {
  writeEvent({
    type: "done",
    result: EXHAUSTED_RESULT,
    detail: state.detail,
  });
  return {};
}

function afterPlanner(state: OpsGraphState): "executor" | "exhausted" {
  return state.plan.length > 0 ? "executor" : "exhausted";
}

function afterExecutor(state: OpsGraphState): "executor" | "replanner" {
  return state.stepIndex < state.plan.length ? "executor" : "replanner";
}

function afterReplanner(
  state: OpsGraphState,
): "executor" | "uiify" | "exhausted" {
  if (state.done) {
    return "uiify";
  }
  if (state.iteration >= MAX_ITERATIONS || state.plan.length === 0) {
    return "exhausted";
  }
  return "executor";
}

export const opsGraph = new StateGraph(OpsState)
  .addNode("planner", planner)
  .addNode("executor", executor)
  .addNode("replanner", replanner)
  .addNode("uiify", uiify)
  .addNode("exhausted", exhausted)
  .addEdge(START, "planner")
  .addConditionalEdges("planner", afterPlanner, ["executor", "exhausted"])
  .addConditionalEdges("executor", afterExecutor, ["executor", "replanner"])
  .addConditionalEdges("replanner", afterReplanner, [
    "executor",
    "uiify",
    "exhausted",
  ])
  .addEdge("uiify", END)
  .addEdge("exhausted", END)
  .compile();
