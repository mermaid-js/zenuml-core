import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { WEB_SEQUENCE_TEMPLATE_CSS } from "./web-sequence-templates";

/**
 * Web Sequence's bundled style templates (Blue, Black & White, starUML) are
 * user CSS over theme-default, not Core themes. The SVG view draws them as
 * theme-ws-blue, theme-ws-black-white and theme-ws-star-uml. The reference is
 * the HTML view with the template's CSS added, as Web Sequence renders it.
 */
const CODE = `title T
@Actor A
A->B.m() {
  B->C: hi
  B->B: self
  return r
}
==div==
if(x) {
  A->B: in
}`;

const THEMES = Object.keys(WEB_SEQUENCE_TEMPLATE_CSS);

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

/** The HTML view as Web Sequence shows a template: theme-default plus its CSS. */
const renderHtml = (page: Page, code: string, css: string) =>
  page.evaluate(
    async ({ code, css }) => {
      await (window as any).zenUml.render(code, {
        theme: "theme-default",
        mode: "static",
      });
      const style = document.createElement("style");
      style.textContent = css;
      document.head.appendChild(style);
      await document.fonts.ready;
    },
    { code, css },
  );

const renderSvg = (page: Page, code: string, theme: string) =>
  page.evaluate(
    async ({ code, theme }) => {
      await (window as any).zenUml.render(code, { theme, mode: "static" });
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

/** The colour translucent CSS colours paint, in order, over white. */
const overWhite = (layers: string[]) =>
  layers.reduce(
    (under, layer) => {
      const [r, g, b, a = 1] = layer.match(/[\d.]+/g)!.map(Number);
      return [r, g, b].map((c, i) => under[i] * (1 - a) + c * a);
    },
    [255, 255, 255],
  );

/** What the HTML view paints for each role. */
const htmlRoles = (page: Page) =>
  page.evaluate(() => {
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(selector)!);
    const participant = style('.participant[data-participant-id="B"]');
    const name = style(
      '.participant[data-participant-id="B"] .participant-name',
    );
    const occurrence = style(".occurrence");
    const lifeline = style('.lifeline[data-participant-id="B"] .line, .line');
    // The tab's base fill and the template's label tint compose inside the cut.
    const tab = style(".fragment .header .frame-tab");
    const sample = document.createElement("span");
    sample.style.color = tab.getPropertyValue("--tab-fill").trim();
    document.body.append(sample);
    const tabFill = getComputedStyle(sample).color;
    sample.remove();
    const divider = style(".divider .name");
    const selfHead = document.querySelector(
      ".message.self svg svg path, .message.self svg g path:last-child",
    )!;
    return {
      participantBg: participant.backgroundColor,
      participantBorder: participant.borderTopColor,
      participantBorderWidth: participant.borderTopWidth,
      participantShadow: participant.boxShadow,
      participantText: name.color,
      participantUnderline: name.textDecorationLine,
      lifeline: lifeline.backgroundImage.match(/rgba?\([^)]*\)/g)!.pop()!,
      messageArrow: style(".interaction.sync .message svg line").stroke,
      messageText: style(".interaction.sync .message .editable-span-base")
        .color,
      selfArrowFill: getComputedStyle(selfHead).fill,
      occurrenceBg: occurrence.backgroundColor,
      occurrenceBorder: occurrence.borderTopColor,
      occurrenceBorderWidth: occurrence.borderTopWidth,
      fragmentBorder: style(".fragment").borderTopColor,
      fragmentRadius: style(".fragment").borderTopLeftRadius,
      fragmentHeaderBg: [
        tabFill,
        style(".fragment .header .name").backgroundColor,
      ],
      fragmentHeaderText: style(".fragment .header label").color,
      fragmentCondition: style(".fragment .condition").color,
      dividerLine: style(".divider .left").borderTopColor,
      dividerBorder: divider.borderTopColor,
      dividerBg: divider.backgroundColor,
      dividerText: divider.color,
      dividerRadius: divider.borderTopLeftRadius,
      dividerShadow: divider.boxShadow,
    };
  });

/** The same roles in the SVG view's drawing. */
const svgRoles = (page: Page) =>
  page.evaluate(() => {
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(`.svg-view > svg ${selector}`)!);
    const box = style('g.participant[data-participant="B"] .participant-box');
    const label = style(
      'g.participant[data-participant="B"] .participant-label',
    );
    const dropShadow = (filter: string) =>
      /drop-shadow\((rgba?\([^)]*\)) (-?\d+)px (-?\d+)px/
        .exec(filter)
        ?.slice(1)
        .join(" ") ?? "none";
    const header = style(".fragment-header");
    const divider = style(".divider-bg");
    return {
      participantBg: box.fill,
      participantBorder: box.stroke,
      participantBorderWidth: box.strokeWidth,
      participantShadow: dropShadow(box.filter),
      participantText: label.fill,
      participantUnderline: label.textDecorationLine,
      lifeline: style(".lifeline").stroke,
      messageArrow: style(".message-line").stroke,
      messageText: style(".message-label").fill,
      selfArrowFill: style(".self-call .arrow-head").fill,
      occurrenceBg: style(".occurrence").fill,
      occurrenceBorder: style(".occurrence").stroke,
      occurrenceBorderWidth: style(".occurrence").strokeWidth,
      fragmentBorder: style(".fragment-border").stroke,
      // The rect is inset by half its stroke; a square corner stays 0.
      fragmentRadius: `${Math.ceil(parseFloat(style(".fragment-border").rx))}px`,
      fragmentHeaderBg: [
        header.fill
          .replace("rgb(", "rgba(")
          .replace(")", `, ${header.fillOpacity})`),
      ],
      fragmentHeaderText: style(".fragment-label").fill,
      fragmentCondition: style(".fragment-condition").fill,
      dividerLine: style(".divider-line").stroke,
      dividerBorder: divider.stroke,
      dividerBg: divider.fill,
      dividerText: style(".divider-label").fill,
      dividerRadius: `${parseFloat(divider.rx)}px`,
      dividerShadow: dropShadow(divider.filter),
    };
  });

for (const theme of THEMES) {
  test(`${theme}: the SVG view paints each role as Web Sequence's template does`, async ({
    browser,
  }) => {
    const html = await open(browser, "html");
    await renderHtml(html, CODE, WEB_SEQUENCE_TEMPLATE_CSS[theme]);
    const expected = await htmlRoles(html);
    const svg = await open(browser, "svg");
    await renderSvg(svg, CODE, theme);
    const actual = await svgRoles(svg);
    for (const role of Object.keys(expected) as (keyof typeof expected)[]) {
      const want = expected[role];
      if (role.endsWith("Shadow"))
        expect(actual[role], role).toBe(shadow(want as string));
      else if (role === "fragmentHeaderBg")
        // Translucent layers compared as the colour they paint over white.
        overWhite(actual[role] as string[]).forEach((c, i) =>
          expect(
            Math.abs(c - overWhite(want as string[])[i]),
            role,
          ).toBeLessThanOrEqual(1),
        );
      else expect(actual[role], role).toBe(want);
    }
    await html.context().close();
    await svg.context().close();
  });
}

// A host that keeps its HTML-view template CSS on the page (Web Sequence does)
// must not see it paint the SVG view's editing overlays. The templates also
// select else segments, par blocks and creations.
const LEAK_CODE = `${CODE}
if(y) {
  A->B: a
} else {
  A->C: b
}
par {
  A->B: p
  A->C: q
}
d = new D()`;

for (const theme of THEMES) {
  test(`${theme}: the template's HTML-view CSS paints nothing over the SVG view`, async ({
    browser,
  }) => {
    const page = await open(browser, "svg");
    await page.evaluate(
      async ({ code, theme, css }) => {
        await (window as any).zenUml.render(code, { theme });
        const style = document.createElement("style");
        style.textContent = css;
        document.head.appendChild(style);
        await document.fonts.ready;
      },
      { code: LEAK_CODE, theme, css: WEB_SEQUENCE_TEMPLATE_CSS[theme] },
    );
    await page.mouse.move(0, 0);
    const { PNG } = await import("pngjs");
    const view = page.locator(".svg-view");
    const shot = async () => PNG.sync.read(await view.screenshot()).data;
    const withOverlays = await shot();
    await page.addStyleTag({
      content: ".svg-overlays { visibility: hidden; }",
    });
    const drawingOnly = await shot();
    // Compositing alone moves an anti-aliased pixel by a level or two.
    const painted = withOverlays.filter(
      (value, i) => Math.abs(value - drawingOnly[i]) > 8,
    ).length;
    expect(painted).toBe(0);
    await page.context().close();
  });
}

/**
 * Element crops in each view: the HTML element's box, and the same size at
 * the SVG element's outer stroke edge. The
 * template's own CSS moves statements by 1 to 18 px in the HTML view
 * (spacing and 2px borders), which no theme can follow, so the crops are
 * aligned per element instead of per page.
 */
const CROPS = [
  [
    '.participant[data-participant-id="B"]',
    'g.participant[data-participant="B"] .participant-box',
  ],
  [
    '.participant[data-participant-id="C"]',
    'g.participant[data-participant="C"] .participant-box',
  ],
  [".occurrence", ".occurrence"],
  [".divider .name", ".divider-bg"],
] as const;

const PIXEL_CODE = `@Actor A
A->B.m() {
  B->C: hi
}
==divider==`;

/** Crop boxes: the HTML element's size, at each view's element corner. */
const cropBoxes = async (html: Page, svg: Page) => {
  type Box = { x: number; y: number; width: number; height: number };
  const boxes: [Box, Box][] = [];
  for (const [htmlSelector, svgSelector] of CROPS) {
    const a = (await html.locator(htmlSelector).first().boundingBox())!;
    // The rect's outer stroke edge: its box less half the stroke width.
    const b = await svg.evaluate((selector) => {
      const rect = document.querySelector(selector)!;
      const box = rect.getBoundingClientRect();
      const half = parseFloat(getComputedStyle(rect).strokeWidth) / 2;
      return { x: box.x - half, y: box.y - half };
    }, `.svg-view > svg ${svgSelector}`);
    const size = {
      width: Math.round(a.width),
      // An occurrence's height follows the statements; compare its top.
      height:
        htmlSelector === ".occurrence"
          ? Math.min(24, Math.round(a.height))
          : Math.round(a.height),
    };
    boxes.push([
      { x: Math.round(a.x), y: Math.round(a.y), ...size },
      { x: Math.round(b.x), y: Math.round(b.y), ...size },
    ]);
  }
  return boxes;
};

/** Share of crop pixels whose largest channel differs by more than 32. */
const differing = (a: Buffer[], b: Buffer[]) =>
  import("pngjs").then(({ PNG }) => {
    let count = 0;
    let total = 0;
    a.forEach((shot, n) => {
      const x = PNG.sync.read(shot);
      const y = PNG.sync.read(b[n]);
      expect([y.width, y.height]).toEqual([x.width, x.height]);
      for (let i = 0; i < x.data.length; i += 4) {
        let channel = 0;
        for (let c = 0; c < 3; c++)
          channel = Math.max(channel, Math.abs(x.data[i + c] - y.data[i + c]));
        if (channel > 32) count++;
      }
      total += x.width * x.height;
    });
    return count / total;
  });

const pixelPair = async (browser: Browser, css: string, theme: string) => {
  const html = await open(browser, "html");
  await renderHtml(html, PIXEL_CODE, css);
  const svg = await open(browser, "svg");
  await renderSvg(svg, PIXEL_CODE, theme);
  const boxes = await cropBoxes(html, svg);
  const result = [[], []] as [Buffer[], Buffer[]];
  for (const [a, b] of boxes) {
    result[0].push(await html.screenshot({ clip: a }));
    result[1].push(await svg.screenshot({ clip: b }));
  }
  await html.context().close();
  await svg.context().close();
  return result;
};

// The difference the SVG view keeps from the HTML view in theme-default,
// on the same crops, is the budget for each template. Chromium draws an SVG
// text underline 2px lower than an HTML one (text-underline-offset does not
// apply to SVG text): two 10px rows per name, about 0.5% of the crops.
test("each Web Sequence template differs from its HTML rendering no more than theme-default does", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const budget =
    (await differing(...(await pixelPair(browser, "", "theme-default")))) +
    0.005 +
    0.005;
  for (const theme of THEMES) {
    const css = WEB_SEQUENCE_TEMPLATE_CSS[theme];
    const ratio = await differing(...(await pixelPair(browser, css, theme)));
    const unported = await differing(
      ...(await pixelPair(browser, css, "theme-default")),
    );
    test.info().annotations.push({
      type: theme,
      description: `${(ratio * 100).toFixed(2)}% of crop pixels differ (budget ${(budget * 100).toFixed(2)}%; ${(unported * 100).toFixed(2)}% drawn in theme-default)`,
    });
    expect(ratio, theme).toBeLessThanOrEqual(budget);
  }
});
