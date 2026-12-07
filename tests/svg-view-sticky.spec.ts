import type { Browser } from "@playwright/test";
import { expect, test, type View } from "./fixtures";

/**
 * The participant header follows the page as it scrolls past (Participant
 * .tsx simulates CSS sticky). The SVG view moves the drawn boxes and their
 * overlays by the same amount, from the same scroll position on, and stops
 * them at the same place near the diagram's bottom.
 */
const CODE = [
  "A->B.start() {",
  "  new C",
  ...Array.from({ length: 14 }, (_, i) => `  B->C: step ${i}`),
  "}",
].join("\n");

// Before the trigger, at it, past it, and past the bottom stop (the page
// continues below the diagram).
const SCROLLS = [0, 40, 62, 63, 200, 450, 1200];

const tops = async (browser: Browser, view: View, mode: string) => {
  const context = await browser.newContext({
    viewport: { width: 800, height: 400 },
  });
  if (view === "svg")
    await context.addInitScript(() => {
      (window as any).__ZENUML_VIEW__ = "svg";
    });
  const page = await context.newPage();
  await page.goto("/e2e/fixtures/insert-participant.html");
  await page.evaluate(
    async ({ code, mode }) => {
      await (window as any).zenUml.render(code, { mode });
      const spacer = document.createElement("div");
      spacer.style.height = "2000px";
      document.body.append(spacer);
    },
    { code: CODE, mode },
  );
  await expect(
    page.locator('.participant[data-participant-id="C"]'),
  ).toHaveCount(1);
  const results: Record<string, number>[] = [];
  for (const scroll of SCROLLS) {
    await page.evaluate((y) => window.scrollTo(0, y), scroll);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollTop))
      .toBe(scroll);
    // The scroll listener re-renders the participants.
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))),
    );
    results.push(
      await page.evaluate((view) => {
        const out: Record<string, number> = {};
        for (const name of ["A", "B", "C"]) {
          const drawn =
            view === "svg"
              ? document.querySelector(
                  `svg g.participant[data-participant="${name}"] .participant-box`,
                )!
              : document.querySelector(
                  `.participant[data-participant-id="${name}"]`,
                )!;
          const hit = document.querySelector(
            `.participant[data-participant-id="${name}"]`,
          )!;
          out[name] = Math.round(drawn.getBoundingClientRect().top);
          out[`${name} control`] = Math.round(hit.getBoundingClientRect().top);
        }
        return out;
      }, view),
    );
  }
  await context.close();
  return results;
};

test("participants stay in view while the page scrolls, as in the HTML view", async ({
  browser,
}) => {
  const html = await tops(browser, "html", "dynamic");
  const svg = await tops(browser, "svg", "dynamic");
  // The HTML view does stick: the header moves once the page passes it.
  expect(html[4].A).toBeLessThan(20);
  expect(html[6].A).toBeLessThan(html[5].A);
  for (const [i, scroll] of SCROLLS.entries())
    for (const key of Object.keys(html[i]))
      expect(
        Math.abs(svg[i][key] - html[i][key]),
        `${key} at scroll ${scroll}: svg ${svg[i][key]}, html ${html[i][key]}`,
      ).toBeLessThanOrEqual(1);
});

test("participants do not stick in a static render", async ({ browser }) => {
  const svg = await tops(browser, "svg", "static");
  for (const [i, scroll] of SCROLLS.entries())
    expect(svg[i].A).toBe(svg[0].A - scroll);
});
