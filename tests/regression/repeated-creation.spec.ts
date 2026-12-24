import { test, expect } from "../fixtures";

// `new Job()` written twice names one participant. Its box sits on the first
// «create» arrow; the box is already there when the second one is drawn, so
// that arrow ends on the lifeline (or on the bar that is active there), as
// any later message to Job does.
const cases: Record<string, { dsl: string; rtl?: boolean; layers?: number }> = {
  "left to right": {
    dsl: "Client\nClient.start() {\n  new Job()\n  new Job()\n}",
  },
  "right to left": {
    dsl: "Job Client\nClient.start() {\n  new Job()\n  new Job()\n}",
    rtl: true,
  },
  "in two branches": {
    dsl: "Client\nif (urgent) {\n  new Job(high)\n} else {\n  new Job(low)\n}",
  },
  "while the first is active": {
    dsl: "Client\nnew Job() {\n  Client.run() {\n    new Job()\n  }\n}",
    layers: 1,
  },
};

for (const [name, { dsl, rtl, layers = 0 }] of Object.entries(cases)) {
  test(`both «create» arrows reach the participant (${name})`, async ({
    page,
  }) => {
    await page.goto(
      `/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`,
    );
    const arrows = page.locator(
      '.creation[data-target="Job"] > [data-type="creation"] > .message',
    );
    await expect(arrows).toHaveCount(2);
    const gaps = () =>
      page.evaluate((rightToLeft) => {
        const box = document
          .querySelector('[data-participant-id="Job"]')!
          .getBoundingClientRect();
        const centre = box.left + box.width / 2;
        const tips = [
          ...document.querySelectorAll(
            '.creation[data-target="Job"] > [data-type="creation"] > .message',
          ),
        ].map((arrow) => {
          const rect = arrow.getBoundingClientRect();
          return rightToLeft ? rect.left : rect.right;
        });
        const side = rightToLeft ? 1 : -1;
        return [
          Math.abs(tips[0] - (centre + (side * box.width) / 2)),
          (tips[1] - centre) * side,
        ];
      }, rtl);
    await expect.poll(async () => (await gaps())[0]).toBeLessThanOrEqual(2);
    const wall = layers * 7;
    expect(Math.abs((await gaps())[1] - wall)).toBeLessThanOrEqual(1.5);
  });
}
