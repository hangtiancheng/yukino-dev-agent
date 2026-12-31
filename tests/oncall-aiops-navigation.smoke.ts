import assert from "node:assert/strict";

import { chromium } from "playwright";

import { baseUrl } from "./pages";

import en from "@/messages/en.json";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const finish = Promise.withResolvers<string>();
  let requests = 0;
  await page.route("**/api/ai_ops/stream", async (route) => {
    requests++;
    const result = await finish.promise;
    const frame = {
      type: "done",
      status: "success",
      result,
      detail: ["Checked alerts"],
    };
    await route.fulfill({
      contentType: "text/event-stream",
      body: `data: ${JSON.stringify(frame)}\n\n`,
    });
  });
  await page.route("**/api/feedback?*", (route) =>
    route.fulfill({ json: { message: "OK", data: { items: [] } } }),
  );
  const navigate = async (path: string) => {
    await page.locator(`header nav a[href="${path}"]`).click();
    await page.waitForURL(baseUrl + path);
  };
  await page.goto(baseUrl + "/", { waitUntil: "networkidle" });
  const trigger = page.getByRole("button", { name: "AI Ops", exact: true });
  await trigger.click();
  const thinking = page.getByText(en.chat.thinking);
  await thinking.waitFor();
  await navigate("/dev-flow");
  await navigate("/");
  await trigger.waitFor();
  assert.equal(
    await thinking.isVisible(),
    true,
    "AI Ops should still be running after returning",
  );
  assert.equal(await trigger.getAttribute("aria-disabled"), "true");

  await navigate("/knowledge");
  const report = "Background diagnosis complete";
  finish.resolve(report);
  await page.waitForFunction(
    (text) =>
      localStorage.getItem("yukino-dev-agent-chat-histories")?.includes(text),
    report,
  );
  await navigate("/");
  await page.getByText(report, { exact: true }).waitFor();
  await navigate("/dev-flow");
  await navigate("/");
  await page.getByText(report, { exact: true }).waitFor();
  assert.equal(requests, 1);
  await page
    .getByRole("button", { name: en.chat.newChat, exact: true })
    .first()
    .click();
  await page.getByText(en.chat.greeting).waitFor();
  await navigate("/knowledge");
  await navigate("/");
  await page.getByText(en.chat.greeting).waitFor();
  assert.equal(await page.getByText(report).count(), 0);

  const alert = {
    alert_name: "TestAlert",
    description: "",
    state: "firing",
    active_at: "",
    duration: "1m",
    service: "demo",
    severity: "warning",
    labels: {},
    annotations: {},
    context_url: "",
    fingerprint: "test",
    source: "fixture",
  };
  await page.route("**/api/active_alerts", (route) =>
    route.fulfill({ json: { message: "OK", data: { items: [alert] } } }),
  );
  const diagnosis = Promise.withResolvers<string>();
  await page.route("**/api/ai_ops/stream", async (route) => {
    requests++;
    assert.deepEqual(route.request().postDataJSON(), { alert });
    const result = await diagnosis.promise;
    const frame = { type: "done", status: "success", result, detail: [] };
    await route.fulfill({
      contentType: "text/event-stream",
      body: `data: ${JSON.stringify(frame)}\n\n`,
    });
  });
  await page.getByTitle(en.oncallOps.title).click();
  const diagnose = page.getByRole("button", { name: en.oncallOps.diagnose });
  await diagnose.click();
  await thinking.waitFor();
  await navigate("/knowledge");
  await navigate("/");
  await diagnose.waitFor();
  assert.equal(await diagnose.isDisabled(), true);
  await navigate("/dev-flow");
  diagnosis.resolve("Alert resolved");
  await page.waitForFunction(() =>
    localStorage
      .getItem("yukino-dev-agent-chat-histories")
      ?.includes("Alert resolved"),
  );
  await navigate("/");
  await page.getByText("Alert resolved", { exact: true }).waitFor();
  assert.equal(requests, 2);
  const reply = Promise.withResolvers<string>();
  await page.route("**/api/chat_stream", async (route) => {
    const text = await reply.promise;
    await route.fulfill({
      contentType: "text/event-stream",
      body: `event: message\ndata: ${text}\n\n`,
    });
  });
  await page.getByText(en.chat.modeStream, { exact: true }).click();
  const input = page.getByPlaceholder(en.chat.placeholder);
  await input.fill("Explain this alert");
  await input.press("Enter");
  await page
    .locator('[data-slot="bubble"]')
    .getByText("Explain this alert")
    .waitFor();
  await navigate("/knowledge");
  await navigate("/");
  assert.equal(await input.isDisabled(), true);
  reply.resolve("Explanation received");
  await page.getByText("Explanation received").waitFor();
  await page.getByText("Alert resolved", { exact: true }).waitFor();
} finally {
  await browser.close();
}
