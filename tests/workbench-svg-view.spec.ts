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
  // The SVG view keeps the shell class; the HTML drawing is gone.
  await expect(dom.locator(".sequence-diagram:not(.svg-view)")).toHaveCount(0);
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

  // Title and participant names edit in place over the drawing.
  const code = () =>
    page.evaluate(() =>
      (document.querySelector(".CodeMirror") as any).CodeMirror.getValue(),
    );
  const title = dom.locator(".title .editable-span-base");
  await title.click();
  await expect(title).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("Workbench title");
  await page.keyboard.press("Enter");
  await expect.poll(code).toContain("title Workbench title");
  const name = dom.locator(
    '.participant[data-participant-id="Bob"] .participant-name',
  );
  await name.click();
  await expect(name).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("Robert");
  await page.keyboard.press("Enter");
  await expect.poll(code).toContain("Robert");

  // The participant editor opens from the SVG hit target.
  // Its centre is the name field and its top corners sit under the "+"
  // buttons, as on the HTML view; press the bottom-left corner.
  const alice = dom.locator(
    '.svg-participant-hit[data-participant-id="Alice"]',
  );
  const box = (await alice.boundingBox())!;
  await alice.click({ position: { x: 3, y: box.height - 3 } });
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

test("a badge says SVG view while the editable SVG view is on", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "DOM", exact: true }).click();
  const dom = page.locator(".html-panel");
  const badge = dom.getByText("SVG view", { exact: true });
  await expect(dom.locator(".sequence-diagram")).toBeVisible();
  await expect(badge).toBeHidden();
  await page.screenshot({ path: "test-results/workbench-badge-off.png" });

  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("switch", { name: "Editable SVG view" }).click();
  await page.keyboard.press("Escape");
  await expect(dom.locator(".svg-view > svg")).toBeVisible();
  await expect(badge).toBeVisible();
  expect((await badge.boundingBox())!.height).toBeGreaterThan(12);
  // The badge sits outside the diagram, so exports and the drawing stay clean.
  await expect(dom.locator(".zenuml").getByText("SVG view")).toHaveCount(0);
  await page.screenshot({ path: "test-results/workbench-badge-on.png" });

  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("switch", { name: "Editable SVG view" }).click();
  await page.keyboard.press("Escape");
  await expect(badge).toBeHidden();
});
