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
  await page.goto(new URL("exam/", site).href);
  for (const band of ["A", "B", "C"]) {
    await page.getByRole("button", { name: new RegExp("^Band " + band) }).click();
    await page.getByRole("link", { name: new RegExp("^" + band + "-80") }).waitFor();
    assert.equal(await page.locator('a[href*="forms/run"]').count(), 80);
  }
  const cat = page.getByRole("button", { name: /^CAT/ });
  await cat.click();
  await page.getByRole("dialog").getByText("Hủy").click();
  await cat.click();
  await page.getByRole("dialog").getByText("Bắt đầu", { exact: true }).click();
  await page.getByTestId("item").locator("audio").first().waitFor({ state: "attached" });
  assert.equal(await page.locator('[data-exam-active] h1').innerText(), "Câu 1");
  assert.equal(await page.getByText(/Band [ABC]|đối chiếu|Phiên âm|trong đề gốc/).count(), 0);
  assert.equal(await page.getByRole("navigation").count(), 0);
  console.log("CAT starts with listening", await page.getByTestId("item").getAttribute("data-item-id"));
  await page.getByTestId("option-0").click();
  await page.getByRole("button", { name: "Trả lời" }).click();
  await page.getByRole("heading", { name: "Câu 2", exact: true }).waitFor();
  await page.getByTestId("item").locator("audio").first().waitFor({ state: "attached" });
  await page.goto(new URL("exam/?band=A", site).href);
  await page.getByRole("link", { name: /^A-01/ }).click();
  await page.getByRole("button", { name: "Bắt đầu", exact: true }).click();
  const item = page.getByTestId("item");
  await item.waitFor();
  await item.locator("img").first().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('[data-testid="item"] img')?.naturalWidth > 0);
  const play = item.getByRole("button", { name: "Nghe câu hỏi" });
  if (await play.isVisible() && await play.isEnabled()) await play.click({ timeout: 2000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector("audio")?.currentTime > 0.1);
  const media = await item.locator("audio,img").evaluateAll(nodes => nodes.map(n => n.currentSrc));
  for (const url of media) assert.ok(url.startsWith(new URL("media/", site).href), url);
  console.log("OK", site.href, worker, await item.getAttribute("data-item-id"), media);
} finally {
  await browser.close();
}
