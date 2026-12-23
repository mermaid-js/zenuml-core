import { test, expect } from "../fixtures";

const LONG =
  "Check that every line is in stock and reserve the items for thirty minutes before the next step";
const DSL = `A B\nA->A: ${LONG}\nA->B: next`;

test("a wrapped self-call label edits as one text and restores its lines", async ({
  page,
}) => {
  await page.goto(`/e2e/fixtures/creation.html?dsl=${encodeURIComponent(DSL)}`);
  const label = page.locator(".wrapped-label .editable-span-base");
  const next = page.locator('.interaction[data-signature$="next"]');
  await expect(label.locator(".editable-span-line").first()).toBeVisible();
  const before = await next.boundingBox();
  // On the last line: the caret stays in the label.
  const box = (await label
    .locator(".editable-span-line")
    .last()
    .boundingBox())!;
  await page.mouse.click(box.x + 10, box.y + box.height / 2);
  await expect(label).toHaveAttribute("contenteditable", "true");
  await expect(label.locator(".editable-span-line")).toHaveCount(0);
  expect((await label.textContent())!.trim()).toBe(LONG);
  expect((await next.boundingBox())!.y).toBeCloseTo(before!.y, 0);
  await page.keyboard.type("zz");
  expect(await label.textContent()).toContain("zz");
  await page.keyboard.press("Escape");
  await expect(label.locator(".editable-span-line")).not.toHaveCount(0);
  expect((await label.textContent())!.trim()).toBe(LONG);

  await label.locator(".editable-span-line").last().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("short");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => (window as any).__lastContentChange))
    .toMatch(/A->A: ?short\nA->B: next/);
  await expect(page.locator(".wrapped-label")).toHaveCount(0);
});
