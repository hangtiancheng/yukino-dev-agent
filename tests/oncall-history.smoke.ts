import assert from "node:assert/strict";

import { chromium } from "playwright";

import { baseUrl } from "./pages";

import en from "@/messages/en.json";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    const histories = ["Alpha", "Beta"].map((id) => ({
      id,
      title: id,
      createdAt: "",
      updatedAt: "",
      messages: [
        { type: "user", content: id },
        {
          type: "assistant",
          content: "Reply to " + id,
          references: [
            {
              title: "Runbook".repeat(15),
              source: "guide",
              score: 1,
              excerpt: "Example",
              knowledgeType: "sop",
            },
          ],
        },
      ],
    }));
    localStorage.setItem(
      "yukino-dev-agent-chat-histories",
      JSON.stringify([...histories, { invalid: true }]),
    );
  });
  await page.route("**/api/feedback**", (route) => {
    if (route.request().method() !== "GET") {
      return route.fulfill({
        status: 503,
        json: { message: "Unavailable", data: null },
      });
    }
    const record = {
      id: "record",
      subjectId: "",
      rating: "positive",
      reason: null,
      comment: null,
      correction: null,
    };
    return route.fulfill({
      json: { message: "OK", data: { items: [record] } },
    });
  });
  const reply = Promise.withResolvers<string>();
  await page.route("**/api/chat", async (route) => {
    const answer = await reply.promise;
    await route.fulfill({
      json: { message: "OK", data: { answer } },
    });
  });
  await page.goto(baseUrl + "/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Alpha").click();
  await page.getByText(en.chat.knowledgeTypes.sop, { exact: true }).waitFor();
  const feedback = en.chat.feedback;
  const remove = page.getByTitle(feedback.remove);
  await remove.waitFor();
  await page.getByTitle(feedback.details).click();
  const reason = page.getByPlaceholder(feedback.reasonPlaceholder);
  await reason.fill("Alpha only");
  await button(feedback.save).click();
  await page.getByText(en.api.oncall.feedbackUnavailable).first().waitFor();
  assert.equal(await reason.inputValue(), "Alpha only");
  await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "DELETE",
    ),
    remove.click(),
  ]);
  await remove.and(page.locator(":enabled")).waitFor();
  await button("Beta").click();
  await page.getByText("Reply to Beta").waitFor();
  assert.equal(await reason.count(), 0);
  const input = page.getByPlaceholder(en.chat.placeholder);
  await input.fill("Follow up");
  await input.press("Enter");
  await page.getByText(en.chat.thinking).waitFor();
  await button("Alpha").click();
  await page.getByText(en.chat.notifications.waitForChat).first().waitFor();
  assert.equal(await page.getByText("Reply to Beta").count(), 1);
  reply.resolve("Delayed reply");
  await page.getByText("Delayed reply").waitFor();
  await button("Alpha").click();
  await page.getByText("Reply to Alpha").waitFor();
  assert.equal(await page.getByText("Delayed reply").count(), 0);
  await page.setViewportSize({ width: 320, height: 568 });
  const source = page.getByLabel(en.chat.sources);
  assert.ok(await source.evaluate((el) => el.scrollWidth <= el.clientWidth));
} finally {
  await browser.close();
}
