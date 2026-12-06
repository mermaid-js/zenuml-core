import { expect, test } from "@playwright/test";

test("the editable SVG view replaces the DOM view and edits the DSL", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "DOM", exact: true }).click();
  const dom = page.locator(".html-panel");
  await expect(dom.locator(".sequence-diagram")).toBeVisible();

  await page.getByRole("button", { name: "More tools" }).click();
  const toggle = page.getByRole("switch", { name: "Editable SVG view" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  await expect(dom.locator(".svg-view > svg")).toBeVisible();
  await expect(dom.locator(".sequence-diagram")).toHaveCount(0);
  await page.screenshot({ path: "test-results/workbench-svg-view.png" });

  // Inline label editing writes back to the editor.
  const label = dom
    .locator(".svg-message-overlay .editable-span-base")
    .filter({ hasText: "Hello Bob!" })
    .first();
  await label.click();
  await expect(label).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("Hi Bob");
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() =>
        (document.querySelector(".CodeMirror") as any).CodeMirror.getValue(),
      ),
    )
    .toContain("Hi Bob");

  // The participant editor opens from the SVG hit target.
  await dom
    .locator('.svg-participant-hit[data-participant-id="Alice"]')
    .click();
  await expect(page.getByTestId("participant-style-panel")).toBeVisible();

  // The choice survives a reload, and switching it off restores the HTML view.
  await page.reload();
  await page.getByRole("button", { name: "DOM", exact: true }).click();
  await expect(dom.locator(".svg-view > svg")).toBeVisible();
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("switch", { name: "Editable SVG view" }).click();
  await expect(dom.locator(".sequence-diagram")).toBeVisible();
  await expect(dom.locator(".svg-view")).toHaveCount(0);
});
