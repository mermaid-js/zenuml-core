import { expect, test, type Page } from "@playwright/test";

/**
 * useIntersectionTop lays invisible detectors over the page to learn which
 * part of the frame the outer page shows. They must not add scrollable space,
 * and the participants must follow the outer page's scroll.
 */
const CODE = [
  "A->B.start() {",
  "  new C",
  ...Array.from({ length: 24 }, (_, i) => `  B->C: step ${i}`),
  "}",
].join("\n");
const FIXTURE = "/e2e/fixtures/insert-participant.html";

const overflow = (page: Page) =>
  page.evaluate(() => {
    const { scrollHeight, clientHeight, scrollWidth, clientWidth } =
      document.documentElement;
    return [scrollWidth - clientWidth, scrollHeight - clientHeight];
  });

test("a diagram that its host scales down leaves no scrollable space", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 605 });
  await page.goto(FIXTURE);
  await page.evaluate(async (code) => {
    await (window as any).zenUml.render(code, { mode: "dynamic" });
  }, CODE);
  await expect(page.locator(".participant").last()).toBeVisible();
  // The diagram is taller than the page before the host scales it.
  expect((await overflow(page))[1]).toBeGreaterThan(200);
  await expect(page.locator(".zenuml-intersection-detector")).toHaveCount(10);

  await page.evaluate(() => {
    const host = document.getElementById("diagram")!;
    const { height } = host.getBoundingClientRect();
    host.style.cssText = `transform: scale(0.4); transform-origin: 0 0; height: ${height * 0.4}px; overflow: visible`;
    // The viewport of the host clips what the scaled box no longer shows.
    const clip = document.createElement("div");
    clip.style.cssText = `overflow: hidden; height: ${height * 0.4}px`;
    host.replaceWith(clip);
    clip.append(host);
  });
  expect(await overflow(page)).toEqual([0, 0]);
});

test("a diagram that fits the page leaves no scrollable space", async ({
  page,
}) => {
  // Not a multiple of ten: ten equal detectors were rounded up past it.
  await page.setViewportSize({ width: 803, height: 603 });
  await page.goto(FIXTURE);
  await expect(page.locator(".zenuml-intersection-detector")).toHaveCount(10);
  expect(await overflow(page)).toEqual([0, 0]);
});

/** Where the frame's participants are on screen, for each outer scroll. */
const headerTops = async (page: Page, initialHeight: number) => {
  await page.setViewportSize({ width: 900, height: 400 });
  await page.route("**/outer.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><body style="margin:0"><div style="height:300px"></div>
        <iframe src="${FIXTURE}" style="border:0;display:block;width:800px;height:${initialHeight}px"></iframe>
        <div style="height:2000px"></div>`,
    }),
  );
  await page.goto("/outer.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.locator(".participant").first()).toBeVisible();
  await page
    .frames()[1]
    .evaluate(
      (code) => (window as any).zenUml.render(code, { mode: "dynamic" }),
      CODE,
    );
  await expect(
    frame.locator('.participant[data-participant-id="C"]'),
  ).toHaveCount(1);
  // The host fits the frame to its content, as an auto-height macro does.
  const height = await page
    .frames()[1]
    .evaluate(() => document.getElementById("diagram")!.scrollHeight);
  await page.evaluate((height) => {
    document.querySelector("iframe")!.style.height = `${height}px`;
  }, height);
  const tops: number[] = [];
  for (const y of [0, 200, 320, 400, 640, 700, 900, 640, 400, 0]) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(150);
    const box = await frame
      .locator('.participant[data-participant-id="A"]')
      .boundingBox();
    tops.push(Math.round(box!.y));
  }
  return tops;
};

for (const [name, initialHeight] of [
  ["a frame as tall as its content", 1600],
  ["a frame that grows after the diagram is drawn", 150],
] as const) {
  test(`participants follow the outer page's scroll in ${name}`, async ({
    page,
  }) => {
    const tops = await headerTops(page, initialHeight);
    expect(tops).toEqual([370, 170, 50, 9, 9, 9, 9, 9, 9, 370]);
  });
}
