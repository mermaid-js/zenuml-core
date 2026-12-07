import { expect, test } from "./fixtures";

/**
 * After a text edit ends with Enter or Escape, the keyboard focus stays on
 * the field that was edited, as in the HTML view, even when the commit
 * redraws the overlays: a keyboard user continues from where they were.
 */
test.use({ view: "svg" });

const cases = [
  {
    fixture: "editable-label.html",
    field: ".svg-label-overlay .editable-span-base",
    text: "method()",
  },
  {
    fixture: "editable-label.html",
    field: ".svg-label-overlay .editable-span-base",
    text: "create",
  },
  {
    fixture: "editable-label.html",
    field: ".svg-label-overlay .editable-span-base",
    text: "SelfMessage",
  },
  {
    fixture: "editable-label.html",
    field: ".svg-label-overlay .editable-span-base",
    text: "Hello Bob",
  },
  {
    fixture: "condition-title-guard.html",
    field: ".svg-condition .editable-span-base",
    text: "ready",
  },
];

for (const { fixture, field, text } of cases)
  for (const key of ["Enter", "Escape"])
    test(`${key} on "${text}" leaves the focus on its field`, async ({
      page,
    }) => {
      await page.goto(`/e2e/fixtures/${fixture}`);
      await expect(page.locator(".svg-view > svg")).toBeVisible();
      await page.locator(field).filter({ hasText: text }).first().click();
      await expect(page.locator(".editable-span-editing")).toBeFocused();
      // Where the caret lands differs by engine (End does not move it in
      // WebKit on macOS); the text minus the typed letter names the field.
      await page.keyboard.type("Q");
      await page.keyboard.press(key);
      const focused = page.locator(`${field}:focus`);
      await expect(focused).toHaveCount(1);
      const shown = (await focused.textContent()) ?? "";
      expect(shown.replace("Q", "").trim()).toBe(text);
      expect(shown.includes("Q")).toBe(key === "Enter");
    });
