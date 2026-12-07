import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * The legacy themes the HTML view styles with SCSS (theme-blue,
 * theme-black-white, theme-star-uml and blue-river) draw the same colours,
 * shadows and corners in the SVG view. Many of their old rules target DOM
 * the HTML view no longer has (the lifeline, the arrows and the divider
 * rails); the SVG view matches what the HTML view paints, not the SCSS.
 */
const CODE = `title T
@Actor A
A->B.m() {
  B->C: hi
  return r
}
==div==
if(x) {
  A->B: in
}`;

const open = async (browser: Browser, view: "html" | "svg") => {
  const context = await browser.newContext();
  if (view === "svg")
    await context.addInitScript(() => {
      (window as any).__ZENUML_VIEW__ = "svg";
    });
  const page = await context.newPage();
  await page.goto("/e2e/fixtures/insert-participant.html");
  return page;
};

const render = (page: Page, code: string, theme: string) =>
  page.evaluate(
    async ({ code, theme }) => {
      await (window as any).zenUml.render(code, { theme });
      await document.fonts.ready;
    },
    { code, theme },
  );

/** A hard CSS box shadow and the SVG drop-shadow it becomes, as one string. */
const shadow = (value: string) => {
  const match = /(rgba?\([^)]*\)) (-?\d+)px (-?\d+)px 0px/.exec(value);
  if (!match || /rgba\([^)]*, 0\)/.test(match[1])) return "none";
  return `${match[1]} ${match[2]} ${match[3]}`;
};

/**
 * What the SVG view does not match, by theme. blue-river draws each
 * fragment label white on a clipped purple tab in a 68 px header (a layout
 * change, not a colour); the SVG view keeps the 25 px header and its label
 * colour.
 */
const NOT_MATCHED: Record<string, string[]> = {
  "blue-river": ["fragmentHeaderText"],
};

/** What the HTML view paints for each role. */
const htmlRoles = (page: Page) =>
  page.evaluate(() => {
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(selector)!);
    const participant = style('.participant[data-participant-id="B"]');
    const occurrence = style(".occurrence");
    const lifeline = style('.lifeline[data-participant-id="B"] .line, .line');
    return {
      participantBg: participant.backgroundColor,
      participantBorder: participant.borderTopColor,
      participantText: participant.color,
      participantShadow: participant.boxShadow,
      participantRadius: parseFloat(participant.borderTopLeftRadius),
      lifeline: lifeline.backgroundImage.match(/rgba?\([^)]*\)/g)!.pop()!,
      messageArrow: style(".interaction.sync .message svg line").stroke,
      messageText: style(".interaction.sync .message .editable-span-base")
        .color,
      occurrenceBg: occurrence.backgroundColor,
      occurrenceBorder: occurrence.borderTopColor,
      occurrenceShadow: occurrence.boxShadow,
      fragmentBorder: style(".fragment").borderTopColor,
      fragmentHeaderText: style(".fragment .header label").color,
      dividerLine: style(".divider .left").borderTopColor,
      dividerBorder: style(".divider .name").borderTopColor,
      dividerBg: style(".divider .name").backgroundColor,
      dividerText: style(".divider .name").color,
      dividerShadow: style(".divider .name").boxShadow,
      frameBorder: style(".frame").borderTopColor,
      title: style(".header .title, .header").color,
    };
  });

/** The same roles in the SVG view's drawing. */
const svgRoles = (page: Page) =>
  page.evaluate(() => {
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(`.svg-view > svg ${selector}`)!);
    const box = style('g.participant[data-participant="B"] .participant-box');
    const dropShadow = (filter: string) =>
      /drop-shadow\((rgba?\([^)]*\)) (-?\d+)px (-?\d+)px/
        .exec(filter)
        ?.slice(1)
        .join(" ") ?? "none";
    return {
      participantBg: box.fill,
      participantBorder: box.stroke,
      participantText: style(
        'g.participant[data-participant="B"] .participant-label',
      ).fill,
      participantShadow: dropShadow(box.filter),
      // The rect is inset by half its stroke.
      participantRadius: parseFloat(box.rx) + 0.5,
      lifeline: style(".lifeline").stroke,
      messageArrow: style(".message-line").stroke,
      messageText: style(".message-label").fill,
      occurrenceBg: style(".occurrence").fill,
      occurrenceBorder: style(".occurrence").stroke,
      occurrenceShadow: dropShadow(style(".occurrence").filter),
      fragmentBorder: style(".fragment-border").stroke,
      fragmentHeaderText: style(".fragment-label").fill,
      dividerLine: style(".divider-line").stroke,
      dividerBorder: style(".divider-bg").stroke,
      dividerBg: style(".divider-bg").fill,
      dividerText: style(".divider-label").fill,
      dividerShadow: dropShadow(style(".divider-bg").filter),
      frameBorder: style(".frame-border-outer").fill,
      title: style(".frame-title").fill,
    };
  });

/** Pixels whose largest channel differs by more than 32. */
const differing = (a: Buffer, b: Buffer) =>
  import("pngjs").then(({ PNG }) => {
    const x = PNG.sync.read(a);
    const y = PNG.sync.read(b);
    expect([y.width, y.height]).toEqual([x.width, x.height]);
    let count = 0;
    for (let i = 0; i < x.data.length; i += 4) {
      let channel = 0;
      for (let c = 0; c < 3; c++)
        channel = Math.max(channel, Math.abs(x.data[i + c] - y.data[i + c]));
      if (channel > 32) count++;
    }
    return count / (x.width * x.height);
  });

const shots = async (browser: Browser, code: string, theme: string) => {
  const html = await open(browser, "html");
  await render(html, code, theme);
  const svg = await open(browser, "svg");
  await render(svg, code, theme);
  await html.mouse.move(0, 0);
  await svg.mouse.move(0, 0);
  // The HTML frame and the SVG drawing occupy the same box.
  const clip = async (page: Page, selector: string) =>
    page.screenshot({ clip: (await page.locator(selector).boundingBox())! });
  const result = [
    await clip(html, ".frame"),
    await clip(svg, ".svg-view > svg"),
  ] as const;
  await html.context().close();
  await svg.context().close();
  return result;
};

const THEMES = [
  "theme-blue",
  "theme-black-white",
  "theme-star-uml",
  "blue-river",
  // The HTML view's SCSS selects `.blue-river`, so this name draws the
  // unthemed base; the SVG view draws the same.
  "theme-blue-river",
];

for (const theme of THEMES) {
  test(`${theme}: the SVG view paints each role as the HTML view does`, async ({
    browser,
  }) => {
    const html = await open(browser, "html");
    await render(html, CODE, theme);
    const expected = await htmlRoles(html);
    const svg = await open(browser, "svg");
    await render(svg, CODE, theme);
    const actual = await svgRoles(svg);
    for (const role of Object.keys(expected) as (keyof typeof expected)[]) {
      if (NOT_MATCHED[theme]?.includes(role)) continue;
      const want = expected[role];
      const got = actual[role];
      if (role.endsWith("Shadow"))
        expect(got, role).toBe(shadow(want as string));
      else if (role === "participantRadius")
        expect(got, role).toBeCloseTo(want as number, 1);
      else expect(got, role).toBe(want);
    }
    await html.context().close();
    await svg.context().close();
  });
}

// The pixel difference the SVG view keeps from the HTML view in its default
// theme (text rasterisation and sub-pixel rules) is the budget for each
// legacy theme.
test("each legacy theme differs from the HTML view no more than theme-default does", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const code = CODE.replace(/if\(x\) \{\n {2}A->B: in\n\}/, "A->B: in");
  const [baseHtml, baseSvg] = await shots(browser, code, "theme-default");
  const budget = (await differing(baseHtml, baseSvg)) + 0.002;
  for (const theme of THEMES) {
    const [html, svg] = await shots(browser, code, theme);
    const ratio = await differing(html, svg);
    test.info().annotations.push({
      type: theme,
      description: `${(ratio * 100).toFixed(2)}% of pixels differ (budget ${(budget * 100).toFixed(2)}%)`,
    });
    expect(ratio, theme).toBeLessThanOrEqual(budget);
  }
});
