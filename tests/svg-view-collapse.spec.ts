import type { Page } from "@playwright/test";
import { expect, test, type View } from "./fixtures";

/**
 * Collapse is view-only (ADR 0002) and stays live in a static render. The
 * SVG view collapses a fragment or a call as the HTML view does: the same
 * statements move up by the same amount, and the expand icon is drawn
 * where the HTML view shows it.
 */
const CODE = `A->B.call() {
  B->C: inner
  B->C: inner2
}
if(ok) {
  A->B: in alt
}
A->B: after`;

type Measure = { after: number; fragmentIcon?: Box; callIcon?: Box };
type Box = { x: number; y: number; width: number; height: number };

const render = async (page: Page, mode: string) => {
  await page.goto("/e2e/fixtures/insert-participant.html");
  await page.evaluate(
    async ({ code, mode }) => {
      await (window as any).zenUml.render(code, { mode });
      await document.fonts.ready;
    },
    { code: CODE, mode },
  );
  await expect(page.locator("div.fragment-alt")).toHaveCount(1);
};

/** Where the drawing puts the "after" message's label. */
const afterTop = async (page: Page, view: View) => {
  const label =
    view === "svg"
      ? page.locator("svg text.message-label", { hasText: "after" })
      : page.locator(".message .editable-span-base", { hasText: "after" });
  return (await label.boundingBox())!.y;
};

/**
 * The expand icons' strokes, relative to the fragment or call they belong
 * to: the HTML view's icon box and the drawn group differ in size, their
 * strokes must not.
 */
const icons = (page: Page, view: View) =>
  page.evaluate((view) => {
    const ink = (icon: string, owner: string) => {
      const root = document.querySelector(icon)!;
      const o = document.querySelector(owner)!.getBoundingClientRect();
      const boxes = [...root.querySelectorAll("line, polyline")].map((e) =>
        e.getBoundingClientRect(),
      );
      const x = Math.min(...boxes.map((b) => b.left));
      const y = Math.min(...boxes.map((b) => b.top));
      const width = Math.max(...boxes.map((b) => b.right)) - x;
      const height = Math.max(...boxes.map((b) => b.bottom)) - y;
      return { x: x - o.left, y: y - o.top, width, height };
    };
    return view === "svg"
      ? {
          fragmentIcon: ink(
            "svg g.fragment-alt .collapse-icon",
            "svg g.fragment-alt .fragment-border",
          ),
          callIcon: ink(
            "svg .collapse-icon.occurrence-icon",
            "svg rect.occurrence",
          ),
        }
      : {
          fragmentIcon: ink(
            "div.fragment-alt > .header .collapsible-header > span:last-child",
            "div.fragment-alt",
          ),
          callIcon: ink(
            ".occurrence-collapsible-header > span:last-child",
            "div.occurrence",
          ),
        };
  }, view);

const collapseBoth = async (page: Page) => {
  const alt = page.locator("div.fragment-alt");
  await alt.locator(":scope > .header").hover();
  await alt.locator(":scope > .header .collapse-button").click();
  await expect(alt.locator(":scope > .hidden")).toHaveCount(1);
  const call = page.locator('[data-el-type="occurrence"]').first();
  await call.hover();
  await call.locator(".occurrence-collapsible-header .collapse-button").click();
  await page.mouse.move(0, 0);
};

const measure = async (page: Page, view: View, mode: string) => {
  await render(page, mode);
  const expanded = await afterTop(page, view);
  await collapseBoth(page);
  // The collapsed fragment and call keep their header and returns only.
  await expect
    .poll(async () => expanded - (await afterTop(page, view)))
    .toBeGreaterThan(40);
  return {
    after: expanded - (await afterTop(page, view)),
    ...(await icons(page, view)),
  } satisfies Measure;
};

for (const mode of ["dynamic", "static"]) {
  test(`collapsing a fragment and a call moves the drawing as the HTML view does: ${mode}`, async ({
    browser,
  }) => {
    const results: Record<View, Measure> = {} as any;
    for (const view of ["html", "svg"] as const) {
      const context = await browser.newContext();
      if (view === "svg")
        await context.addInitScript(() => {
          (window as any).__ZENUML_VIEW__ = "svg";
        });
      const page = await context.newPage();
      results[view] = await measure(page, view, mode);
      await context.close();
    }
    const { html, svg } = results;
    expect(Math.abs(svg.after - html.after)).toBeLessThanOrEqual(1);
    for (const icon of ["fragmentIcon", "callIcon"] as const) {
      expect(Math.abs(svg[icon]!.x - html[icon]!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(svg[icon]!.y - html[icon]!.y)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(svg[icon]!.width - html[icon]!.width),
      ).toBeLessThanOrEqual(1);
    }
  });
}

test("a collapsed fragment expands again from its drawn icon", async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    (window as any).__ZENUML_VIEW__ = "svg";
  });
  const page = await context.newPage();
  await render(page, "static");
  await collapseBoth(page);
  // A press where the expand icon is drawn reaches the control over it.
  const icon = (await page
    .locator("svg g.fragment-alt .collapse-icon")
    .boundingBox())!;
  await page.mouse.click(icon.x + icon.width / 2, icon.y + icon.height / 2);
  await expect(page.locator("div.fragment-alt > .hidden")).toHaveCount(0);
  await expect(page.locator("svg g.fragment-alt .collapse-icon")).toHaveCount(
    0,
  );
  await expect(
    page.locator("svg text.message-label", { hasText: "in alt" }),
  ).toHaveCount(1);
  await context.close();
});

// The call's statements lie inside the HTML `.occurrence`, so hovering one
// reveals the call's collapse control; the SVG view's rows lie over the bar.
for (const view of ["html", "svg"] as const) {
  test(`hovering a statement of a call reveals its collapse control: ${view}`, async ({
    browser,
  }) => {
    const context = await browser.newContext();
    if (view === "svg")
      await context.addInitScript(() => {
        (window as any).__ZENUML_VIEW__ = "svg";
      });
    const page = await context.newPage();
    await render(page, "dynamic");
    const control = page.locator(
      ".occurrence-collapsible-header .collapse-button",
    );
    await expect(control).toBeHidden();
    // The message's label field: the SVG view lays it over the drawn label.
    await page
      .locator(".message .editable-span-base", { hasText: "inner2" })
      .hover();
    await expect(control).toBeVisible();
    await control.click();
    await expect(
      page.locator(
        view === "svg"
          ? "svg .occurrence-icon"
          : ".occurrence-collapsible-header > span:not(.hidden)",
      ),
    ).toHaveCount(1);
    await context.close();
  });
}

test("a static render's overlays paint nothing over the drawing", async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    (window as any).__ZENUML_VIEW__ = "svg";
  });
  const page = await context.newPage();
  await page.goto("/e2e/fixtures/insert-participant.html");
  await page.evaluate(async (code) => {
    await (window as any).zenUml.render(`title Orders\n${code}`, {
      mode: "static",
    });
    await document.fonts.ready;
  }, CODE);
  await page.mouse.move(0, 0);
  const { PNG } = await import("pngjs");
  const view = page.locator(".svg-view");
  const shot = async () => PNG.sync.read(await view.screenshot()).data;
  const withOverlays = await shot();
  await page.addStyleTag({ content: ".svg-overlays { visibility: hidden; }" });
  const drawingOnly = await shot();
  // Compositing alone moves an anti-aliased pixel by a level or two.
  const painted = withOverlays.filter(
    (value, i) => Math.abs(value - drawingOnly[i]) > 8,
  ).length;
  expect(painted).toBe(0);
  await context.close();
});
