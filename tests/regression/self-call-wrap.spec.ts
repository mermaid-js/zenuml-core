import { test, expect, type Page } from "@playwright/test";

const LONG =
  "Check that every line is in stock and reserve the items for thirty minutes before the next step";
const cases: Record<string, string> = {
  async: `A B\nA->A: ${LONG}\nA->B: next\nnew C()`,
  sync: "A B\nA.run() {\n  validateCustomerOrder(customerId, shippingAddress, billingAddress, discountCode)\n}\nA->B: next\nnew C()",
  assigned:
    "A B\nA.run() {\n  total = calculateTotals(lines, taxRegion, currency, roundingMode) {\n    B.rates()\n  }\n}\nA->B: next\nnew C()",
  "in a fragment":
    "A B\nA.run() {\n  if (big) {\n    validateCustomerOrder(customerId, shippingAddress, billingAddress)\n  } else {\n    B.charge()\n  }\n}\nnew C()",
  CJK: `A B\nA->A: ${"校验库存并锁定商品然后写入审计日志".repeat(2)}\nA->B: next\nnew C()`,
};

const openHtml = async (page: Page, dsl: string) => {
  await page.goto(`/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`);
  await expect(page.locator(".wrapped-label")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};

for (const [name, dsl] of Object.entries(cases)) {
  test(`the HTML view and renderToSvg wrap a self-call alike (${name})`, async ({
    page,
  }) => {
    await page.goto("/e2e/fixtures/svg-test.html");
    await page.evaluate((c) => (window as any).__renderSvg(c), dsl);
    const svg = await page.evaluate(() => {
      const label = document.querySelector(".self-call text:has(tspan[dy])")!;
      const box = document.querySelector("#svg-output > svg")!;
      const lines = [...label.querySelectorAll("tspan[dy]")].map((line) =>
        line.textContent!.trim(),
      );
      const created = [...document.querySelectorAll(".participant-label")]
        .find((e) => e.textContent === "C")!
        .getBoundingClientRect();
      const top = box.getBoundingClientRect().top;
      const rect = box.getBoundingClientRect();
      return {
        lines,
        tops: [...label.querySelectorAll("tspan[dy]")].map(
          (line) =>
            created.top + created.height / 2 - line.getBoundingClientRect().top,
        ),
        width: rect.width,
        height: rect.height,
        created: created.top + created.height / 2 - top,
      };
    });
    await openHtml(page, dsl);
    const html = () =>
      page.evaluate(() => {
        const frame = document.querySelector(".frame")!.getBoundingClientRect();
        const box = document
          .querySelector('[data-participant-id="C"]')!
          .getBoundingClientRect();
        const arrow = document
          .querySelector('.creation[data-target="C"] > [data-type="creation"]')!
          .getBoundingClientRect();
        return {
          lines: [...document.querySelectorAll(".editable-span-line")].map(
            (line) => line.textContent!.trim(),
          ),
          tops: [...document.querySelectorAll(".editable-span-line")].map(
            (line) =>
              box.top + box.height / 2 - line.getBoundingClientRect().top,
          ),
          width: frame.width,
          height: frame.height,
          created: box.top + box.height / 2 - frame.top,
          arrow: arrow.top + arrow.height / 2 - frame.top,
        };
      });
    await expect
      .poll(async () => {
        const h = await html();
        return Math.abs(h.created - h.arrow);
      })
      .toBeLessThanOrEqual(0.5);
    const h = await html();
    expect(h.lines).toEqual(svg.lines);
    // Every line sits at the same height above the created box's centre.
    h.tops.forEach((top, i) =>
      expect(Math.abs(top - svg.tops[i])).toBeLessThanOrEqual(1.5),
    );
    expect(Math.abs(h.width - svg.width)).toBeLessThanOrEqual(2);
    // The workbench fixture opens a gap above the first statement; the
    // distance from the created box to the bottom has no such offset.
    expect(
      Math.abs(h.height - h.created - (svg.height - svg.created)),
    ).toBeLessThanOrEqual(2);
  });
}
