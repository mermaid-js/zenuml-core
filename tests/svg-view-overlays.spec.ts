import { PNG } from "pngjs";
import { expect, test } from "./fixtures";

/**
 * The editable SVG view lays HTML fields over the drawn text. Idle, they
 * must not change a pixel of the drawing; while one edits, only its own
 * text shows, not the drawn text under it.
 */
test.use({ view: "svg" });

const open = async (page: import("@playwright/test").Page) => {
  await page.goto("/e2e/fixtures/condition-title-guard.html");
  await expect(page.locator(".svg-view > svg")).toBeVisible();
  await expect(page.locator(".svg-condition .condition")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};

const workbenchCode = `title Plan
A
B
if(ready) {
  A->B: alpha
}`;

// The workbench loads the HTML view's styles in another order than the
// fixture pages, so an overlay rule can lose there and not here.
for (const page of ["fixture", "workbench"] as const) {
  test(`idle overlays leave the drawing unchanged: ${page}`, async ({
    page: p,
  }) => {
    if (page === "fixture") await open(p);
    else {
      await p.addInitScript(
        (code) => localStorage.setItem("zenuml-cm-code", code),
        workbenchCode,
      );
      await p.goto("/");
      await p.getByRole("button", { name: "DOM", exact: true }).click();
      await expect(p.locator(".html-stage .svg-condition")).toBeVisible();
      await p.evaluate(() => document.fonts.ready);
    }
    await p.mouse.move(0, 0);
    const view = p.locator(".svg-view").first();
    const withOverlays = await view.screenshot({ animations: "disabled" });
    await p.addStyleTag({
      content: ".svg-overlays { visibility: hidden !important; }",
    });
    const drawingOnly = await view.screenshot({ animations: "disabled" });
    // The transparent hit targets can shift antialiasing by a level or two
    // where they are composited over a stroke; nothing visible may change.
    const a = PNG.sync.read(withOverlays).data;
    const b = PNG.sync.read(drawingOnly).data;
    expect(a.length).toBe(b.length);
    let changed = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 8) changed++;
    expect(changed).toBe(0);
  });

  // The arrow's hit strip straddles the overlay's bottom edge, where the
  // drawn arrow is. The HTML view's `.message` rule must not shrink it.
  test(`each arrow hit lies on its drawn arrow: ${page}`, async ({
    page: p,
  }) => {
    if (page === "fixture") await p.goto("/e2e/fixtures/editable-label.html");
    else {
      await p.addInitScript(
        (code) => localStorage.setItem("zenuml-cm-code", code),
        workbenchCode,
      );
      await p.goto("/");
      await p.getByRole("button", { name: "DOM", exact: true }).click();
    }
    await expect(p.locator(".svg-message-overlay").first()).toBeVisible();
    const gaps = await p.evaluate(() =>
      [...document.querySelectorAll(".svg-message-overlay")].map((overlay) => {
        const arrow = overlay.querySelector(".svg-arrow-hit")!;
        return Math.abs(
          arrow.getBoundingClientRect().bottom -
            (overlay.getBoundingClientRect().bottom + 4),
        );
      }),
    );
    expect(gaps.length).toBeGreaterThan(0);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(1);
  });
}

for (const [name, field, drawn] of [
  ["title", ".svg-title .editable-span-base", "svg text.frame-title"],
  ["condition", ".svg-condition .condition", "svg .fragment-condition"],
  [
    "participant name",
    '.participant[data-participant-id="A"] .participant-name',
    'svg g.participant[data-participant="A"] .participant-label',
  ],
  [
    "message label",
    ".svg-message-overlay .editable-span-base >> nth=0",
    "svg .message-label >> nth=0",
  ],
] as const) {
  test(`the drawn ${name} hides while its field edits`, async ({ page }) => {
    await open(page);
    const input = page.locator(field).first();
    const text = page.locator(drawn).first();
    await expect(text).toBeVisible();
    await input.click();
    await expect(input).toHaveAttribute("contenteditable", "true");
    await expect(text).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.locator('[contenteditable="true"]')).toHaveCount(0);
    await expect(text).toBeVisible();
  });
}

test("the drawn name still hides after a colour preview", async ({ page }) => {
  await page.goto("/e2e/fixtures/insert-participant.html");
  const hit = page.locator('.participant[data-participant-id="A"]');
  const b = (await hit.boundingBox())!;
  await hit.click({ position: { x: 3, y: b.height - 3 } });
  const panel = page.getByTestId("participant-style-panel");
  await panel.getByRole("button", { name: /^Set color/ }).click();
  await page
    .getByRole("dialog", { name: "Participant colour", exact: true })
    .getByRole("button", { name: "Deep blue", exact: true })
    .hover();
  // Leaving the swatch restores the drawn participant it previewed.
  await page.mouse.move(600, 600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  const field = hit.locator(".participant-name");
  const text = page.locator(
    'svg g.participant[data-participant="A"] .participant-label',
  );
  await field.click();
  await expect(field).toHaveAttribute("contenteditable", "true");
  await expect(text).toBeHidden();
});

// clickMessageArrow presses 3 px from the right and 2 px from the bottom of
// a message. Where a label's box reaches that low (Linux font metrics do for
// "Response payload"), the press must still select the message.
test("the arrow takes a press at the bottom of every message", async ({
  page,
}) => {
  await page.goto("/e2e/fixtures/editable-label.html");
  await expect(page.locator(".svg-message-overlay").first()).toBeVisible();
  const hits = await page.evaluate(() =>
    [...document.querySelectorAll(".svg-message-overlay > .message")].map(
      (message) => {
        const box = message.getBoundingClientRect();
        // Grow the label as Linux metrics do, to the message's bottom.
        const label = message.querySelector<HTMLElement>(".svg-label-overlay");
        if (label)
          label.style.height = `${box.bottom - label.getBoundingClientRect().top}px`;
        const at = document.elementFromPoint(box.right - 3, box.bottom - 2);
        return at?.closest(".svg-arrow-hit") ? "arrow" : at?.className;
      },
    ),
  );
  expect(hits.length).toBeGreaterThan(0);
  expect(hits.every((hit) => hit === "arrow")).toBe(true);
});

// The native layout draws the first message 12 px into the first gap's
// zone. The pointer must still reach that message's reorder handle and
// start a drag, as it does in the HTML view.
test("the first message's reorder handle starts a drag", async ({ page }) => {
  const dsl = "A->B: first\nA->B: second\nA->B: third";
  await page.goto(`/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`);
  const label = page.locator("svg .message-label", { hasText: "first" });
  const t = (await label.boundingBox())!;
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
  const handle = page
    .locator(".svg-row")
    .first()
    .locator(".message-reorder-handle");
  const h = (await handle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2, { steps: 4 });
  await page.mouse.down();
  const last = (await page
    .locator("svg .message-label", { hasText: "third" })
    .boundingBox())!;
  await page.mouse.move(last.x + last.width / 2, last.y + last.height, {
    steps: 8,
  });
  await expect(page.locator('[data-reorder-state="dragging"]')).toHaveCount(1);
  await page.mouse.up();
});
