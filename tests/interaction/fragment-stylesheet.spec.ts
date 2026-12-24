import { test, expect } from "../fixtures";

const REFERENCE = "LongReferenceContentThatExtendsPastBothParticipantBoxes";
const FRAGMENTS = `A B
ref(${REFERENCE}, A, B)
if (authorized) {
  A->B: dispatch
}
while (pending) {
  B->A: retry
}`;

for (const dpr of [1, 2]) {
  test.describe(`fragment tabs at DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr });

    for (const theme of ["default", "theme-dark"] as const) {
      for (const enableNumbering of [true, false]) {
        test(`Ref matches Alt and Loop in ${theme} with numbering ${enableNumbering}`, async ({
          page,
          view,
        }, testInfo) => {
          await page.goto("/e2e/tools/stroke-examples.html");
          await page.waitForFunction(
            () => (window as any).__strokeExamples?.ready,
          );
          await page.evaluate(
            async ({ code, theme, enableNumbering, view }) => {
              const { default: ZenUml } = await import("/src/core.tsx");
              const host = document.createElement("div");
              host.id = "fragment-tab-live";
              document.body.prepend(host);
              if (view === "svg") {
                const { setDiagramView } = await import("/src/diagramView.ts");
                const { SvgView } = await import(
                  "/apps/workbench/svg-view/SvgView.tsx"
                );
                setDiagramView(SvgView);
              }
              const options = {
                ...(theme === "theme-dark" && { theme }),
                enableNumbering,
              };
              await new ZenUml(host).render(code, options);
              await document.fonts.ready;
              if (view === "html") {
                const { renderToSvg } = await import("/src/svg/renderToSvg.ts");
                const exported = document.createElement("div");
                exported.id = "fragment-tab-export";
                host.after(exported);
                exported.innerHTML = renderToSvg(code, options).svg;
              }
            },
            { code: FRAGMENTS, theme, enableNumbering, view },
          );

          const measure = async (hostId: string, svg: boolean) => {
            const host = page.locator(`#${hostId}`);
            const tabs = [];
            for (const kind of ["ref", "alt", "loop"]) {
              const frame = host.locator(`.fragment-${kind}`);
              const tab = frame.locator(
                svg ? ".fragment-header" : ":scope > .header .frame-tab",
              );
              const icon = frame.locator(
                svg ? ".fragment-icon" : ".frame-tab .name > span > svg",
              );
              const title = frame.locator(
                svg ? ".fragment-label" : ".frame-tab label",
              );
              const badge = frame.locator(
                svg ? ".fragment-number-bg" : ".fragment-number",
              );
              const label = svg ? frame.locator(".fragment-number") : badge;
              await expect(title).toHaveText(kind, { ignoreCase: true });
              if (enableNumbering)
                await expect(label).toHaveText(String(tabs.length + 1));
              else await expect(label).toBeHidden();
              const box = (await tab.boundingBox())!;
              const frameBox = (await (
                svg ? frame.locator(":scope > .fragment-border") : frame
              ).boundingBox())!;
              const iconBox = (await icon.boundingBox())!;
              const titleBox = (await title.boundingBox())!;
              const badgeBox = enableNumbering
                ? (await badge.boundingBox())!
                : null;
              const style = await tab.evaluate((element) => {
                const css = getComputedStyle(element);
                if (element instanceof SVGPathElement) {
                  const rule = element.nextElementSibling as SVGPathElement;
                  const left = rule.getPointAtLength(rule.getTotalLength());
                  const { width } = rule.getBBox();
                  const diagonalEnd = rule.getPointAtLength(
                    rule.getTotalLength() - width + 10,
                  );
                  const diagonalStart = rule.getPointAtLength(
                    rule.getTotalLength() - width + 10 - Math.sqrt(200),
                  );
                  // Read the straight and diagonal segments from the rendered rule path.
                  return {
                    cut: [
                      Math.round(diagonalStart.x - diagonalEnd.x),
                      Math.round(diagonalEnd.y - diagonalStart.y),
                    ],
                    rule: [
                      getComputedStyle(rule).stroke,
                      getComputedStyle(rule).strokeWidth,
                    ],
                    fill: css.fill,
                    bottom: Number((left.y - element.getBBox().y).toFixed(2)),
                  };
                }
                return {
                  cut: css.clipPath,
                  rule: [
                    css.getPropertyValue("--tab-rule").trim(),
                    css.backgroundSize,
                  ],
                  fill: css.getPropertyValue("--tab-fill").trim(),
                };
              });
              expect(box.height).toBeCloseTo(25, 1);
              expect(box.x - frameBox.x).toBeCloseTo(1, 1);
              expect(box.y - frameBox.y).toBeCloseTo(1, 1);
              expect(box.x + box.width).toBeLessThan(
                frameBox.x + frameBox.width,
              );
              expect(iconBox.x + iconBox.width).toBeLessThanOrEqual(titleBox.x);
              expect(
                box.x + box.width - titleBox.x - titleBox.width,
              ).toBeGreaterThanOrEqual(10);
              if (badgeBox)
                expect(badgeBox.x + badgeBox.width).toBeLessThan(iconBox.x);
              const center = (part: { y: number; height: number }) =>
                Number((part.y + part.height / 2 - box.y).toFixed(2));
              tabs.push({
                kind,
                height: box.height,
                icon: center(iconBox),
                title: center(titleBox),
                badge: badgeBox && center(badgeBox),
                style,
              });
              if (kind === "ref") {
                const body = frame.getByText(REFERENCE, { exact: true });
                const bodyBox = (await body.boundingBox())!;
                expect(bodyBox.y).toBeGreaterThan(box.y + box.height);
                expect(bodyBox.x).toBeGreaterThan(frameBox.x);
                expect(bodyBox.x + bodyBox.width).toBeLessThanOrEqual(
                  frameBox.x + frameBox.width,
                );
              }
            }
            for (const tab of tabs) {
              expect(tab.icon).toBeCloseTo(tabs[1].icon, 1);
              expect(tab.title).toBeCloseTo(tabs[1].title, 1);
              expect(tab.badge).toEqual(tabs[1].badge);
              expect(tab.style).toEqual(tabs[1].style);
              if (svg) {
                expect(tab.style.cut).toEqual([10, 10]);
                expect(tab.style.rule[1]).toBe("1px");
                expect(tab.style.bottom).toBeCloseTo(24.5, 1);
              } else {
                expect(tab.style.cut).toBe(
                  "polygon(0px 0px, 100% 0px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0px 100%)",
                );
                expect(tab.style.rule[1]).toContain("1px");
              }
            }
            await testInfo.attach(hostId, {
              body: await host.screenshot(),
              contentType: "image/png",
            });
            return tabs;
          };

          const measurements = {
            live: await measure("fragment-tab-live", view === "svg"),
          };
          await testInfo.attach("geometry", {
            body: JSON.stringify(
              view === "html"
                ? {
                    ...measurements,
                    export: await measure("fragment-tab-export", true),
                  }
                : measurements,
            ),
            contentType: "application/json",
          });
        });
      }
    }
  });
}

test("title and fragment tabs fit their content in both renderers", async ({
  page,
}) => {
  await page.goto("/e2e/tools/stroke-examples.html");
  await page.waitForFunction(() => (window as any).__strokeExamples?.ready);
  const code =
    "title Order checkout\nif (hasItems) {\nCheckout->Payments: authorize\n}";
  const sizes = await page.evaluate(async (code) => {
    const { default: ZenUml } = await import("/src/core.tsx");
    const { renderToSvg } = await import("/src/svg/renderToSvg.ts");
    const dom = document.createElement("div");
    dom.id = "frame-tabs-dom";
    const svg = document.createElement("div");
    document.body.append(dom, svg);
    await new ZenUml(dom).render(code, { theme: "theme-dark" });
    await document.fonts.ready;
    svg.innerHTML = renderToSvg(code, { theme: "theme-dark" }).svg;

    const title = dom.querySelector(".title.frame-tab")!;
    const tab = dom.querySelector(
      ".fragment-alt > .header > .collapsible-header > .frame-tab",
    )!;
    const size = (element: Element) => element.getBoundingClientRect().width;
    return {
      titleWidth: size(title),
      fragmentTabWidth: size(tab),
      frameWidth: size(dom.querySelector(".frame")!),
      fragmentWidth: size(dom.querySelector(".fragment-alt")!),
      titlePadding: getComputedStyle(title).paddingRight,
      fragmentCut: getComputedStyle(tab).getPropertyValue("--tab-cut").trim(),
      fragmentFill: getComputedStyle(tab).getPropertyValue("--tab-fill").trim(),
      ruleColor: getComputedStyle(tab).getPropertyValue("--tab-rule").trim(),
      svgTitleWidth: size(svg.querySelector(".frame-header-bg")!),
      svgFragmentWidth: size(svg.querySelector(".fragment-header")!),
      svgRuleColor: getComputedStyle(
        svg.querySelector(".fragment-header-rule")!,
      ).stroke,
    };
  }, code);
  expect(sizes.titleWidth).toBeLessThan(sizes.frameWidth);
  expect(sizes.fragmentTabWidth).toBeLessThan(sizes.fragmentWidth);
  expect(sizes.titlePadding).toBe("14px");
  expect(sizes.fragmentCut).toBe("10px");
  expect(sizes.fragmentFill).toBe("#e9e9e9");
  expect(sizes.ruleColor).toBe("#000000");
  expect(sizes.svgRuleColor).toBe("rgb(0, 0, 0)");
  expect(Math.abs(sizes.titleWidth - sizes.svgTitleWidth)).toBeLessThan(1);
  expect(
    Math.abs(sizes.fragmentTabWidth - sizes.svgFragmentWidth),
  ).toBeLessThan(1);

  const fragment = page.locator("#frame-tabs-dom .fragment-alt");
  await fragment.locator(":scope > .header").hover();
  await fragment.locator(".collapse-button").click();
  await expect(fragment.locator(":scope > .hidden")).toHaveCount(1);
  const collapsedTab = await fragment
    .locator(":scope > .header > .collapsible-header > .frame-tab")
    .boundingBox();
  expect(collapsedTab?.width).toBe(sizes.fragmentTabWidth);

  await page.emulateMedia({ forcedColors: "active" });
  const title = page.locator("#frame-tabs-dom .title.frame-tab");
  await expect(title).toHaveCSS("forced-color-adjust", "none");
  await expect(
    fragment.locator(":scope > .header > .collapsible-header > .frame-tab"),
  ).toHaveCSS("forced-color-adjust", "none");
  await expect(title.locator(":scope > span")).toHaveCSS(
    "forced-color-adjust",
    "auto",
  );
});
