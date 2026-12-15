import { expect, test } from "@playwright/test";

// README screenshots from the TEST-ONLY fixture DB (playwright.config seeds e2e/fixture-manifest.json),
// so no real exam content can appear. Run: SCREENSHOTS=1 npx playwright test screenshots (from app/).
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to regenerate docs/screenshots");

const OUT = "../docs/screenshots";

test("capture home, exam item, dashboard, review", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/exam");
  await page.getByRole("button", { name: /^CAT/ }).click();
  await page.getByRole("button", { name: "Bắt đầu" }).click();

  for (let i = 0; i < 4; i++) {
    const id = await page.getByTestId("item").getAttribute("data-item-id");
    await page.getByRole("button", { name: "Đánh dấu câu này" }).click();
    await page.getByTestId("option-0").click();
    await page.getByRole("button", { name: "Trả lời" }).click();
    await expect(page.getByTestId("item")).toBeVisible();
    await expect(page.getByTestId("item")).not.toHaveAttribute("data-item-id", id!);
  }
  await expect(page.getByTestId("item")).toContainText(/TEST ITEM \d/);
  await page.getByTestId("option-1").click();
  await page.screenshot({ path: `${OUT}/exam.png`, fullPage: true });

  await page.goto("/");
  await expect(page.getByRole("link", { name: "Tiếp tục" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/home.png`, fullPage: true });

  await page.getByRole("link", { name: "Tiếp tục" }).click();
  await page.getByRole("button", { name: "Nộp bài" }).click();
  await expect(page.getByRole("heading", { name: "Kết quả bài thi" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByTestId("mistakes")).toContainText(/TEST ITEM \d/);
  await page.screenshot({ path: `${OUT}/dashboard.png`, fullPage: true });

  await page.goto("/review");
  await page.getByTestId("review-item").getByRole("radio").first().click();
  await page.getByRole("button", { name: "Trả lời" }).click();
  await page.screenshot({ path: `${OUT}/review.png`, fullPage: true });
});
