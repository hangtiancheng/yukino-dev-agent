import assert from "node:assert/strict";

import { chromium } from "playwright";

import { baseUrl, pages } from "./pages";

import en from "@/messages/en.json";

const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 740, height: 360 },
];
const issues: string[] = [];
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ isMobile: true, hasTouch: true });
  page.on("pageerror", (error) => {
    issues.push(
      `${page.url()} at ${page.viewportSize()?.width}px: ${error.message}`,
    );
  });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const size = `${viewport.width}x${viewport.height}`;
    for (const path of pages) {
      const response = await page.goto(baseUrl + path, {
        waitUntil: "networkidle",
      });
      assert.ok(
        response?.ok(),
        `${path} at ${size}: HTTP ${response?.status()}`,
      );

      const overflow = await page.evaluate(() => {
        const elements = [
          document.documentElement,
          ...document.querySelectorAll(
            'header, main, [data-slot="sidebar-inset"]',
          ),
        ];
        return elements
          .filter((element) => element.scrollWidth > element.clientWidth + 1)
          .map(
            (element) =>
              `${element.tagName} ${element.scrollWidth}px > ${element.clientWidth}px`,
          );
      });
      for (const detail of overflow) {
        issues.push(`${path} at ${size}: ${detail}`);
      }

      if (path === "/dev-flow/chat") {
        const history = page.getByRole("button", {
          name: en.devFlow.agentChat.conversations,
          exact: true,
        });
        await history.waitFor({ state: "visible" });
        if (await history.isEnabled()) {
          await history.click();
          const dialog = page.getByRole("dialog");
          await dialog.waitFor({ state: "visible" });
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "hidden" });
        }
      }
    }
    console.log(`Checked ${pages.length} pages at ${size}`);
  }
} finally {
  await browser.close();
}
assert.deepEqual(issues, []);
