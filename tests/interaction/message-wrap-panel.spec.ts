import { test, expect } from "../fixtures";
import { clickMessageArrow } from "./clickMessageArrow";

test.describe("Message Wrap Panel", () => {
  test("wraps an async message with alt and focuses the condition", async ({
    page,
  }) => {
    await page.goto("/e2e/fixtures/editable-label.html");
    await expect(
      page.locator(".sequence-diagram .participant").first(),
    ).toBeVisible({
      timeout: 5000,
    });

    const asyncMessage = page
      .locator(".interaction.async .message")
      .filter({ hasText: "Hello Bob" });
    await clickMessageArrow(asyncMessage);

    await page.getByTestId("message-wrap-menu").click();
    const wrapButton = page.getByTestId("message-wrap-alt");
    await expect(wrapButton).toBeVisible();
    await wrapButton.click();

    const condition = page.locator("div.fragment-alt .condition").first();
    await expect(condition).toHaveAttribute("contenteditable", "true");
    await expect(page.getByTestId("message-wrap-menu")).toHaveCount(0);
    await page.keyboard.type("approved");
    await page.keyboard.press("Enter");

    await expect(page.locator("div.fragment-alt")).toBeVisible({
      timeout: 10000,
    });
    await expect
      .poll(() =>
        page.evaluate(() => (window as any).__lastContentChange ?? null),
      )
      .toContain("if(approved) {\n  D->C: Hello Bob\n}");
  });

  test("wraps an async message with loop and focuses the condition", async ({
    page,
  }) => {
    await page.goto("/e2e/fixtures/editable-label.html");
    await expect(
      page.locator(".sequence-diagram .participant").first(),
    ).toBeVisible({
      timeout: 5000,
    });

    const asyncMessage = page
      .locator(".interaction.async .message")
      .filter({ hasText: "Hello Bob" });
    await clickMessageArrow(asyncMessage);

    await page.getByTestId("message-wrap-menu").click();
    const wrapButton = page.getByTestId("message-wrap-loop");
    await expect(wrapButton).toBeVisible();
    await wrapButton.click();

    const condition = page.locator("div.fragment-loop .condition").first();
    await expect(condition).toHaveAttribute("contenteditable", "true");
    await page.keyboard.type("hasMore");
    await page.keyboard.press("Enter");

    await expect(page.locator("div.fragment-loop")).toBeVisible({
      timeout: 10000,
    });
    await expect
      .poll(() =>
        page.evaluate(() => (window as any).__lastContentChange ?? null),
      )
      .toContain("loop(hasMore) {\n  D->C: Hello Bob\n}");
  });

  test("wraps an async message with opt and focuses the condition", async ({
    page,
  }) => {
    await page.goto("/e2e/fixtures/editable-label.html");
    await expect(
      page.locator(".sequence-diagram .participant").first(),
    ).toBeVisible({
      timeout: 5000,
    });

    const asyncMessage = page
      .locator(".interaction.async .message")
      .filter({ hasText: "Hello Bob" });
    await clickMessageArrow(asyncMessage);

    await page.getByTestId("message-wrap-menu").click();
    const wrapButton = page.getByTestId("message-wrap-opt");
    await expect(wrapButton).toBeVisible();
    await wrapButton.click();

    const condition = page.locator(".opt .condition").first();
    await expect(condition).toHaveAttribute("contenteditable", "true");
    await page.keyboard.type("optional");
    await page.keyboard.press("Enter");

    await expect(page.locator(".opt")).toBeVisible({ timeout: 10000 });
    await expect
      .poll(() =>
        page.evaluate(() => (window as any).__lastContentChange ?? null),
      )
      .toContain("opt(optional) {\n  D->C: Hello Bob\n}");
  });

  test("wraps an async message with par and focuses the condition", async ({
    page,
  }) => {
    await page.goto("/e2e/fixtures/editable-label.html");
    await expect(
      page.locator(".sequence-diagram .participant").first(),
    ).toBeVisible({
      timeout: 5000,
    });

    const asyncMessage = page
      .locator(".interaction.async .message")
      .filter({ hasText: "Hello Bob" });
    await clickMessageArrow(asyncMessage);

    await page.getByTestId("message-wrap-menu").click();
    const wrapButton = page.getByTestId("message-wrap-par");
    await expect(wrapButton).toBeVisible();
    await wrapButton.click();

    const condition = page.locator("div.fragment-par .condition").first();
    await expect(condition).toHaveAttribute("contenteditable", "true");
    await page.keyboard.type("parallel");
    await page.keyboard.press("Enter");

    await expect(page.locator("div.fragment-par")).toBeVisible({
      timeout: 10000,
    });
    await expect
      .poll(() =>
        page.evaluate(() => (window as any).__lastContentChange ?? null),
      )
      .toContain("par(parallel) {\n  D->C: Hello Bob\n}");
  });
});
