import { chromium } from "playwright";
import assert from "node:assert/strict";

const site = new URL(process.argv[2]);
if (!site.pathname.endsWith("/")) site.pathname += "/";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  page.on("response", r => { if (r.status() >= 400) console.error(r.status(), r.url()); });
  const response = await page.goto(site.href);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => navigator.serviceWorker?.controller?.state === "activated");
  const worker = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return [reg.scope, reg.active.scriptURL];
  });
  assert.deepEqual(worker, [site.href, new URL("sw.js", site).href]);
  await page.goto(new URL("forms/run/?id=A-01", site).href);
  await page.getByRole("button", { name: "Bắt đầu", exact: true }).click();
  const item = page.getByTestId("item");
  await item.waitFor();
  await item.locator("img").first().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('[data-testid="item"] img')?.naturalWidth > 0);
  await item.getByRole("button", { name: "Nghe câu hỏi" }).click();
  await page.waitForFunction(() => document.querySelector("audio")?.currentTime > 0.1);
  const media = await item.locator("audio,img").evaluateAll(nodes => nodes.map(n => n.currentSrc));
  for (const url of media) assert.ok(url.startsWith(new URL("media/", site).href), url);
  console.log("OK", site.href, worker, await item.getAttribute("data-item-id"), media);
} finally {
  await browser.close();
}
