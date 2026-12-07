import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * Conf App's conditions for embedding the editable SVG view (2026-12-07).
 * Each test is one condition; its title starts with the condition number.
 */
test.use({ view: "svg" });

const CODE = `title Orders
@Actor Client
@Database DB
Client->API.place() {
  API->DB: save
  return ok
}
if(paid) {
  API->Client: receipt
}`;

const render = async (page: Page, config: object = {}) => {
  await page.goto("/e2e/fixtures/insert-participant.html");
  await page.evaluate(
    async ({ code, config }) => {
      await (window as any).zenUml.render(code, config);
    },
    { code: CODE, config },
  );
};

/** Channel values that differ by more than 8 between two PNG data URLs. */
const changed = (page: Page, a: string, b: string) =>
  page.evaluate(
    async (urls) => {
      const data = await Promise.all(
        urls.map(async (url) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext("2d")!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      if (data[0].length !== data[1].length) return -1;
      let count = 0;
      for (let i = 0; i < data[0].length; i++)
        if (Math.abs(data[0][i] - data[1][i]) > 8) count++;
      return count;
    },
    [a, b],
  );

test("1 a stable class marks the background, which can be made transparent", async ({
  page,
}) => {
  await render(page);
  const background = page.locator(".svg-view > svg rect.frame-background");
  await expect(background).toHaveCount(1);
  // Conf App blanks the background as it blanks .bg-skin-frame today.
  await page.addStyleTag({
    content: ".frame-background { fill: transparent !important; }",
  });
  const svg = page.locator(".svg-view > svg");
  const shot = await svg.screenshot({ omitBackground: true });
  const { PNG } = await import("pngjs");
  const png = PNG.sync.read(shot);
  const alpha = (x: number, y: number) =>
    png.data[(png.width * Math.round(y) + Math.round(x)) * 4 + 3];
  // Empty canvas inside the frame, right of the last participant.
  expect(alpha(png.width - 6, png.height - 6)).toBe(0);
  // The frame border stays.
  expect(alpha(png.width / 2, 0)).toBeGreaterThan(200);
  expect(alpha(0, png.height / 2)).toBeGreaterThan(200);
});

test("2 nothing from the overlays paints into a capture", async ({ page }) => {
  await render(page);
  await page.evaluate(() => document.fonts.ready);
  const zenUml = () => page.evaluate(() => (window as any).zenUml.getPng());
  await page.mouse.move(0, 0);
  const idle = await zenUml();

  // A capture of the live DOM, as Conf App takes it (html-to-image, no
  // filter): idle overlays must not change a pixel.
  const raw = (filtered = false) =>
    page.evaluate(async (filtered) => {
      const h2i = await import(
        // @ts-expect-error -- served by the dev server
        "/node_modules/html-to-image/es/index.js"
      );
      const node = document.querySelector<HTMLElement>(".zenuml")!;
      const filter = (n: HTMLElement) => !n.classList?.contains("hide-export");
      // Both sides of each comparison skip the web fonts the same way;
      // embedding them makes each capture take seconds.
      const options = { skipFonts: true, ...(filtered ? { filter } : {}) };
      return (await h2i.toCanvas(node, options)).toDataURL("image/png");
    }, filtered);
  const hidden = (on: boolean) =>
    page.evaluate((on) => {
      const overlays = document.querySelector<HTMLElement>(".svg-overlays")!;
      overlays.style.display = on ? "none" : "";
    }, on);
  for (const mode of ["static", "dynamic"]) {
    await page.evaluate(async (mode) => {
      const z = (window as any).zenUml;
      await z.render(z.code, { mode });
    }, mode);
    const live = await raw();
    await hidden(true);
    const drawingOnly = await raw();
    await hidden(false);
    expect(await changed(page, live, drawingOnly), mode).toBe(0);
  }
  await hidden(true);
  const drawingOnly = await raw();
  await hidden(false);

  // getPng and getSvg leave out hover and selection states.
  const participant = page.locator('.participant[data-participant-id="API"]');
  const box = (await participant.boundingBox())!;
  await participant.click({ position: { x: 3, y: box.height - 3 } });
  await expect(page.getByTestId("participant-style-panel")).toBeVisible();
  await page
    .locator(".svg-message-overlay .editable-span-base", { hasText: "save" })
    .hover();
  expect(await changed(page, await zenUml(), idle)).toBe(0);
  // A live capture taken while something is selected or hovered stays
  // clean once the host skips `.hide-export`, as getPng does.
  expect(await changed(page, await raw(true), drawingOnly)).toBe(0);
  const unfiltered = await changed(page, await raw(), drawingOnly);
  test.info().annotations.push({
    type: "unfiltered live capture while selected and hovered",
    description: `${unfiltered} channel values differ`,
  });
  const svg = await page.evaluate(() => (window as any).zenUml.getSvg());
  const markup = decodeURIComponent(svg.slice(svg.indexOf(",") + 1));
  expect(markup).not.toContain("svg-overlays");
  expect(markup).not.toContain("participant-style-panel");
});

test("3 the overlays work in view mode and under a scaled parent", async ({
  page,
}) => {
  await page.goto("/e2e/fixtures/insert-participant.html");
  // The host scales its container before it renders, as Conf App's
  // viewport does.
  await page.evaluate(async (code) => {
    const host = document.querySelector<HTMLElement>("#diagram")!;
    host.style.transform = "scale(0.5)";
    host.style.transformOrigin = "0 0";
    const w = window as any;
    w.hostEvents = [];
    // Conf App passes its callbacks on every render.
    w.hostRender = (code: string, config: object) =>
      w.zenUml.render(code, {
        onContentChange: () => w.hostEvents.push("content"),
        onThemeChange: () => w.hostEvents.push("theme"),
        ...config,
      });
    await w.hostRender(code, { mode: "static" });
  }, CODE);
  const events = () => page.evaluate(() => (window as any).hostEvents);
  // Overlays sit on what they control at any scale.
  const offsets = () =>
    page.evaluate(() =>
      ["Client", "API", "DB"].flatMap((name) => {
        const hit = document
          .querySelector(`.participant[data-participant-id="${name}"]`)!
          .getBoundingClientRect();
        const drawn = document
          .querySelector(
            `svg g.participant[data-participant="${name}"] .participant-box`,
          )!
          .getBoundingClientRect();
        return [
          hit.left - drawn.left,
          hit.top - drawn.top,
          hit.width - drawn.width,
        ].map(Math.abs);
      }),
    );
  for (const delta of await offsets()) expect(delta).toBeLessThanOrEqual(1);
  // View mode keeps collapse, at half scale.
  const alt = page.locator("div.fragment-alt");
  await alt.locator(":scope > .header").hover();
  await alt.locator(":scope > .header .collapse-button").click();
  await expect(alt.locator(":scope > .hidden")).toHaveCount(1);
  await expect(
    page.locator("svg text.message-label", { hasText: "receipt" }),
  ).toHaveCount(0);

  // Editing mode: the overlays still line up after the re-render, the
  // host's callbacks fire, and a theme switch (the host's toolbar calls
  // render with a theme) redraws the SVG.
  await page.evaluate(async (code) => {
    await (window as any).hostRender(code, { mode: "dynamic" });
  }, CODE);
  for (const delta of await offsets()) expect(delta).toBeLessThanOrEqual(1);
  const label = page.locator(".svg-message-overlay .editable-span-base", {
    hasText: "save",
  });
  await label.click();
  await expect(label).toHaveAttribute("contenteditable", "true");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("saved");
  await page.keyboard.press("Enter");
  await expect.poll(events).toContain("content");
  const fill = () =>
    page
      .locator('svg g.participant[data-participant="API"] .participant-box')
      .evaluate((e) => getComputedStyle(e).fill);
  const before = await fill();
  await page.evaluate(async () => {
    const w = window as any;
    await w.hostRender(w.zenUml.code, { theme: "theme-dark" });
  });
  await expect.poll(fill).not.toBe(before);
  await expect.poll(events).toContain("theme");
});

test("4 the svg has pixel width and height attributes", async ({ page }) => {
  await render(page);
  const size = await page
    .locator(".svg-view > svg")
    .evaluate((svg) => [svg.getAttribute("width"), svg.getAttribute("height")]);
  for (const value of size) expect(value).toMatch(/^\d+(\.\d+)?$/);
  const box = (await page.locator(".svg-view > svg").boundingBox())!;
  expect(Math.abs(box.width - Number(size[0]))).toBeLessThanOrEqual(1);
  expect(Math.abs(box.height - Number(size[1]))).toBeLessThanOrEqual(1);
});

test("5 each .participant overlay names its participant and covers its box", async ({
  page,
}) => {
  await render(page);
  for (const name of ["Client", "API", "DB"]) {
    const hit = (await page
      .locator(`.participant[data-participant-id="${name}"]`)
      .boundingBox())!;
    const drawn = (await page
      .locator(`svg g.participant[data-participant="${name}"] .participant-box`)
      .boundingBox())!;
    for (const key of ["x", "y", "width", "height"] as const)
      expect(
        Math.abs(hit[key] - drawn[key]),
        `${name} ${key}`,
      ).toBeLessThanOrEqual(1);
  }
});

test("6 the svg is complete when render() resolves", async ({ page }) => {
  // A cloud icon arrives late: render() must still wait for it.
  await page.route(/Kinesis/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto("/e2e/fixtures/insert-participant.html");
  const code =
    CODE.replace("@Actor", "@Kinesis Stream\n@Actor") +
    "\nAPI->Stream: publish";
  const markup = () =>
    page.evaluate(() => document.querySelector(".svg-view > svg")!.outerHTML);
  const drawn = await page.evaluate(async (code) => {
    await (window as any).zenUml.render(code, {});
    const svg = document.querySelector(".svg-view > svg")!;
    return {
      names: [...svg.querySelectorAll("g.participant")].map((g) =>
        g.getAttribute("data-participant"),
      ),
      icons: svg.querySelectorAll("g.participant .participant-icon").length,
      labels: [...svg.querySelectorAll("text.message-label")].map(
        (t) => t.textContent,
      ),
      markup: svg.outerHTML,
    };
  }, code);
  expect(drawn.names).toEqual(
    expect.arrayContaining(["Client", "API", "DB", "Stream"]),
  );
  expect(drawn.icons).toBe(3);
  expect(drawn.labels).toEqual(["place()", "save", "receipt", "publish"]);
  // Nothing redraws afterwards.
  await page.waitForTimeout(500);
  expect(await markup()).toBe(drawn.markup);
});

test("7 the .zenuml container keeps a single child div", async ({ page }) => {
  await render(page);
  const children = await page.evaluate(() =>
    [...document.querySelector(".zenuml")!.children].map((c) => c.tagName),
  );
  expect(children).toEqual(["DIV"]);
  // Conf App's viewport transforms the first `.zenuml > div` it finds; the
  // drawing and its overlays move together.
  const target = await page.evaluate(() => {
    const div = document.querySelector<HTMLElement>(".zenuml > div")!;
    div.style.transform = "translate(40px, 30px) scale(0.75)";
    div.style.transformOrigin = "0 0";
    return [".svg-view > svg", ".svg-overlays"].map((selector) =>
      div.contains(document.querySelector(selector)),
    );
  });
  expect(target).toEqual([true, true]);
  for (const name of ["Client", "API", "DB"]) {
    const hit = (await page
      .locator(`.participant[data-participant-id="${name}"]`)
      .boundingBox())!;
    const drawn = (await page
      .locator(`svg g.participant[data-participant="${name}"] .participant-box`)
      .boundingBox())!;
    for (const key of ["x", "y", "width", "height"] as const)
      expect(Math.abs(hit[key] - drawn[key]), `${name} ${key}`).toBeLessThan(1);
  }
});
