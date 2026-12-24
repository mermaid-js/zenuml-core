import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * A host that scales the diagram with a CSS transform (Conf App's viewport
 * does) must still see each text field over the drawn text it edits, in
 * Chromium and in WebKit. Runs in the `svg-field-scale` projects.
 */
test.use({ view: "svg" });

/** The drawn text's box in client pixels, from getBBox and getCTM up to its
 * <svg>, then the <svg>'s own box: WebKit's getBoundingClientRect on SVG
 * text and its getScreenCTM under a CSS transform are both unreliable. */
const drawnBox = (page: Page, selector: string, text: string) =>
  page.evaluate(
    ([selector, text]) => {
      const element = [...document.querySelectorAll(selector)].find((e) =>
        e.textContent?.includes(text),
      ) as SVGGraphicsElement | undefined;
      if (!element) throw new Error(`no drawn ${selector} "${text}"`);
      const svg = element.ownerSVGElement!;
      const bbox = element.getBBox();
      const m = element.getCTM()!;
      const a = new DOMPoint(bbox.x, bbox.y).matrixTransform(m);
      const z = new DOMPoint(
        bbox.x + bbox.width,
        bbox.y + bbox.height,
      ).matrixTransform(m);
      const r = svg.getBoundingClientRect();
      const scale = r.width / svg.viewBox.baseVal.width;
      return {
        x: r.left + a.x * scale,
        y: r.top + a.y * scale,
        width: (z.x - a.x) * scale,
        height: (z.y - a.y) * scale,
      };
    },
    [selector, text],
  );

/** The glyphs the editing field shows, in client pixels. */
const fieldTextBox = (page: Page) =>
  page.evaluate(() => {
    const span = document.querySelector(".editable-span-editing")!;
    const range = document.createRange();
    range.selectNodeContents(span);
    const r = range.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });

const centre = (b: {
  x: number;
  y: number;
  width: number;
  height: number;
}) => ({
  x: b.x + b.width / 2,
  y: b.y + b.height / 2,
});

const cases = [
  {
    name: "message label",
    selector: "svg text.message-label",
    // A sync label: an async one draws the source's leading space, which
    // the field trims, and that shifts the drawn centre by half a space.
    text: "method()",
  },
  { name: "title", selector: "svg text.frame-title", text: "Editable label" },
];

for (const scale of [1, 0.75])
  for (const { name, selector, text } of cases)
    test(`the ${name} field sits on the drawn text at scale ${scale}`, async ({
      page,
    }) => {
      await page.goto("/e2e/fixtures/editable-label.html");
      await expect(page.locator(".svg-view > svg")).toBeVisible();
      await page.evaluate(async (scale) => {
        const host = document.querySelector<HTMLElement>("#diagram")!;
        host.style.transform = `scale(${scale})`;
        host.style.transformOrigin = "0 0";
        await document.fonts.ready;
        // The host renders into its scaled container, as Conf App does: new
        // code, so the view draws and measures again under the scale.
        const z = (window as any).zenUml;
        await z.render(`${z.code}\n`, {});
      }, scale);
      await page.waitForTimeout(300);
      const drawn = await drawnBox(page, selector, text);
      const at = centre(drawn);
      await page.mouse.click(at.x, at.y);
      await expect(page.locator(".editable-span-editing")).toBeVisible();
      const field = await fieldTextBox(page);
      const shown = centre(field);
      // Centres, not widths: HTML and SVG text measure the same glyphs up to 2.5 px
      // apart with Linux fonts, which is not where the field sits.
      expect(Math.abs(shown.x - at.x), "centre x").toBeLessThanOrEqual(2);
      expect(Math.abs(shown.y - at.y), "centre y").toBeLessThanOrEqual(2);
    });
