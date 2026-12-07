import { test as base, type Page } from "@playwright/test";

/**
 * Which diagram view a test drives. The `svg-view` project sets `svg`: the
 * fixture pages (src/main-e2e.ts) and the workbench then draw the editable
 * SVG view of apps/workbench/svg-view instead of the HTML view.
 */
export type View = "html" | "svg";

export const test = base.extend<{ view: View }>({
  view: ["html", { option: true }],
  context: async ({ context, view }, uses) => {
    if (view === "svg")
      await context.addInitScript(() => {
        (window as any).__ZENUML_VIEW__ = "svg";
        try {
          localStorage.setItem("zenuml-workbench-svg-view", "true");
        } catch {
          // Opaque origins have no storage; the fixture pages need none.
        }
      });
    await uses(context);
  },
  page: async ({ page }, uses) => {
    page.on("console", (msg) => {
      const type = msg.type();
      if (type === "info" || type === "error") {
        console.log(`[Browser:${type}]  ${msg.text()}`);
      }
    });

    await uses(page);
  },
});

export { expect } from "@playwright/test";

/**
 * What the active view draws, for assertions about the drawing rather than
 * the editing controls: the HTML view draws with HTML elements, the SVG view
 * with the native SVG groups behind its overlays.
 */
export const drawn = (page: Page, view: View) => {
  const svg = view === "svg";
  const group = (name: string) =>
    page.locator(`g.participant[data-participant="${name}"]`);
  const html = (name: string) =>
    page.locator(`.participant[data-participant-id="${name}"]`);
  return {
    /** The participant's box, and the CSS property that holds its fill. */
    box: (name: string) =>
      svg ? group(name).locator(".participant-box") : html(name),
    fill: svg ? "fill" : "background-color",
    /** The participant's name, and the CSS property that holds its colour. */
    name: (name: string) =>
      svg ? group(name).locator(".participant-label") : html(name),
    ink: svg ? "fill" : "color",
    icon: (name: string) =>
      svg
        ? group(name).locator(".participant-icon")
        : html(name).locator("svg"),
    groups: page.locator(
      svg ? "g.participant-group" : ".lifeline-group-container",
    ),
  };
};
