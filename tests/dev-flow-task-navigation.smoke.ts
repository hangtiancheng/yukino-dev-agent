import assert from "node:assert/strict";

import { chromium } from "playwright";

import { baseUrl } from "./pages";

import en from "@/messages/en.json";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const chat = en.devFlow.agentChat;
  const workflow = en.devFlow.workflowRuns;
  const answer = Promise.withResolvers<string>();
  const memo = Promise.withResolvers<string>();
  const spec = { goal: "Check CI", claims: [] };
  const stopped = Promise.withResolvers<string>();
  let chatRequests = 0;
  let executions = 0;
  let reply = "";
  await page.route("**/api/dev-flow/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(
      "/api/dev-flow".length,
    );
    const ok = (data: unknown) =>
      route.fulfill({ json: { message: "OK", data } });
    if (path === "/repos") {
      return ok(
        ["alpha", "beta"].map((id) => ({ id, fullName: "demo/" + id })),
      );
    }
    if (path.endsWith("/conversations")) {
      return ok([
        { id: path.split("/")[2], title: "Session", messageCount: 0 },
      ]);
    }
    if (path.endsWith("/messages")) {
      return ok(
        reply && path.includes("alpha")
          ? [{ id: "a", role: "assistant", content: reply, meta: {} }]
          : [],
      );
    }
    if (path === "/chat") {
      chatRequests++;
      if (chatRequests === 2) {
        const late = await stopped.promise;
        return route.fulfill({
          contentType: "text/event-stream",
          body: `event: message\ndata: ${late}\n\n`,
        });
      }
      reply = await answer.promise;
      const done = {
        conversationId: "alpha",
        userMessageId: "u",
        assistantMessageId: "a",
      };
      return route.fulfill({
        contentType: "text/event-stream",
        body: `event: message\ndata: ${reply}\n\nevent: done\ndata: ${JSON.stringify(done)}\n\n`,
      });
    }
    if (path === "/chat/plan") {
      return ok({ runId: "run", spec, violations: [], tasks: [] });
    }
    if (path === "/chat/plan/execute") {
      executions++;
      const result = await memo.promise;
      return route.fulfill({
        contentType: "text/event-stream",
        body: `event: memo\ndata: ${JSON.stringify({ answer: result })}\n\nevent: done\ndata: {}\n\n`,
      });
    }
    if (path === "/workflow-runs/run") {
      return ok({
        id: "run",
        spec,
        tasks: [],
        finalAnswer: "CI investigated",
        status: "success",
        createdAt: new Date().toISOString(),
      });
    }
    if (path.endsWith("/recommendations")) {
      return ok({ suggestions: [] });
    }
    if (path.endsWith("/memory") || path.endsWith("/stats")) {
      return ok(null);
    }
    return ok([]);
  });
  const visit = async (path: string) => {
    await page.locator(`a[href="${path}"]`).first().click();
    await page.waitForURL(baseUrl + path);
  };
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const choose = async (repo: string) => {
    await page.getByLabel(en.devFlow.selectRepo).click();
    await page.getByRole("option", { name: "demo/" + repo }).click();
  };
  await page.goto(baseUrl + "/dev-flow/chat", { waitUntil: "networkidle" });
  const input = page.getByPlaceholder(chat.inputPlaceholder);
  await input.fill("Explain this failure");
  await input.press("Enter");
  await button(chat.stop).waitFor();
  await visit("/dev-flow/workflow-runs");
  const goal = page.getByPlaceholder(workflow.goalPlaceholder);
  await goal.fill(spec.goal);
  await button(workflow.plan).click();
  await button(workflow.execute).click();
  await page.getByText(spec.goal, { exact: true }).first().waitFor();
  await visit("/knowledge");
  await visit("/dev-flow");
  await visit("/dev-flow/chat");
  await button(chat.stop).waitFor();
  await page.getByText("Explain this failure").waitFor();
  await choose("beta");
  await button(chat.send).waitFor();
  assert.equal(await page.getByText("Explain this failure").count(), 0);
  await visit("/dev-flow/workflow-runs");
  assert.equal(await goal.inputValue(), "");
  await choose("alpha");
  await page.getByText(spec.goal, { exact: true }).first().waitFor();
  assert.equal(await goal.isDisabled(), true);
  answer.resolve("Original reply");
  memo.resolve("CI investigated");
  await page.getByText("CI investigated").first().waitFor();
  await visit("/dev-flow/chat");
  await page.getByText("Original reply").waitFor();
  assert.equal(chatRequests, 1);
  assert.equal(executions, 1);
  await input.fill("Cancel this request");
  await button(chat.send).click();
  await button(chat.stop).waitFor();
  await visit("/dev-flow/workflow-runs");
  await page.getByText("CI investigated").first().waitFor();
  assert.equal(await button(workflow.execute).isDisabled(), true);
  await visit("/dev-flow/chat");
  await button(chat.stop).click();
  await button(chat.send).waitFor();
  stopped.resolve("Cancelled reply");
  await input.fill("Try again");
  await button(chat.send).click();
  await page.getByText("Original reply", { exact: true }).last().waitFor();
  await button(chat.send).waitFor();
  assert.equal(await page.getByText("Cancelled reply").count(), 0);
  assert.equal(chatRequests, 3);
} finally {
  await browser.close();
}
