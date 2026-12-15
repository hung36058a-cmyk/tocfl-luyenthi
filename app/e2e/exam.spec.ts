import { expect, test, type Page } from "@playwright/test";

// Static PWA e2e (no server, no API routes). The webServer builds the export from
// e2e/fixture-manifest.json (TEST-ONLY placeholder content) and serves out/ as static files.

async function answerCurrent(page: Page, answerIndex: number, keyboard = false): Promise<string> {
  const item = page.getByTestId("item");
  await expect(item).toBeVisible();
  const id = (await item.getAttribute("data-item-id"))!;
  const option = page.getByTestId(`option-${answerIndex}`);
  if (keyboard) await page.keyboard.press(String(answerIndex + 1));
  else await option.click();
  await expect(option).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Trả lời" }).click();
  await expect(item).not.toHaveAttribute("data-item-id", id);
  await expect(page.getByText("Đáp án đúng", { exact: true })).toHaveCount(0);
  return id;
}

test("adaptive exam: answer, resume after close, finish, history", async ({ browser }) => {
  const context = await browser.newContext();
  let page = await context.newPage();
  await page.goto("/exam");
  await page.getByRole("button", { name: "Bắt đầu" }).click();

  const answered: string[] = [];
  for (let i = 0; i < 3; i++) answered.push(await answerCurrent(page, i, i === 0));
  const fourth = await page.getByTestId("item").getAttribute("data-item-id");
  expect(answered).not.toContain(fourth);
  await expect(page.getByTestId("item")).toContainText(/TEST ITEM \d/);
  await page.close();

  // Reopen in the same context: localStorage + IndexedDB survive, so resume works offline-first.
  page = await context.newPage();
  await page.goto("/");
  await expect(page.getByText("Đã trả lời 3 câu.")).toBeVisible();
  await expect(page.getByTestId("score")).toContainText(/Band [ABC]/);
  await page.getByRole("link", { name: "Tiếp tục" }).click();
  await expect(page.getByTestId("item")).toHaveAttribute("data-item-id", fourth!);

  // Finish and check history.
  await page.getByRole("button", { name: "Nộp/Dừng" }).click();
  await expect(page.getByRole("heading", { name: "Kết quả bài thi" })).toBeVisible();
  await expect(page.getByText("Chi tiết kỹ thuật")).toBeVisible();
  await page.getByRole("link", { name: "Về tổng quan" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("history").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Bắt đầu bài thi" })).toBeVisible();
  await context.close();
});

test("dashboard shows overall + mistakes; review reschedules a card", async ({ page }) => {
  await page.goto("/exam");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  // Always pick option A (index 0). Engine order is deterministic (seed 1): items 1, 8, 7, 6 ->
  // answers 1, 0, 3, 2, so A is wrong on 1, 7, 6 (3 mistakes).
  for (let i = 0; i < 4; i++) await answerCurrent(page, 0);

  // Finish so the snapshot + review cards are durably persisted before dashboard reads them.
  await page.getByRole("button", { name: "Nộp/Dừng" }).click();
  await expect(page.getByRole("heading", { name: "Kết quả bài thi" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByTestId("overall")).toContainText(/Band [ABC]/);
  await expect(page.getByTestId("tag-table").getByRole("listitem").first()).toBeVisible();
  await expect(page.getByTestId("heatmap")).toContainText("Band B");
  const mistakes = page.getByTestId("mistakes").getByRole("listitem");
  await expect(mistakes.first()).toContainText(/TEST ITEM \d/);
  expect(await mistakes.count()).toBeGreaterThanOrEqual(2);

  await mistakes.first().getByRole("link").click();
  await expect(page.getByTestId("session-detail").getByRole("listitem").first()).toContainText(/Đúng|Sai/);

  await page.goto("/review");
  const due = page.getByTestId("due-count");
  const before = Number((await due.textContent())!.match(/\d+/)![0]);
  await page.getByTestId("review-item").getByRole("radio").first().click();
  await page.getByRole("button", { name: "Trả lời" }).click();
  await expect(page.getByText(/Đáp án đúng là/)).toBeVisible();
  await page.getByRole("combobox").selectOption("đoán");
  await page.getByRole("button", { name: "Được" }).click();
  if (before > 1) await expect(due).toContainText(`Còn ${before - 1} thẻ`);
  else await expect(page.getByText("Không còn thẻ nào đến hạn")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByTestId("mistakes")).toContainText("đoán");
});
