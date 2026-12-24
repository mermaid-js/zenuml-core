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
    // The same step separates every two lines, the first two included.
    const steps = await page.evaluate(() => {
      const label = document.querySelector(".wrapped-label")!;
      const range = document.createRange();
      const base = label.querySelector(".editable-span-base")!;
      range.selectNodeContents(base.firstChild!);
      const tops = [
        range.getBoundingClientRect().top,
        ...[...label.querySelectorAll(".editable-span-line")].map(
          (line) => line.getBoundingClientRect().top,
        ),
      ];
      return tops.slice(1).map((top, i) => top - tops[i]);
    });
    for (const step of steps) expect(Math.abs(step - 20)).toBeLessThan(0.6);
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

for (const [kind, call] of [
  ["sync", (label: string) => `A B\nA.run() {\n  ${label}\n}\nA->B: next`],
  ["async", (label: string) => `A B\nA->A: ${label}\nA->B: next`],
] as const) {
  test(`the first line of a wrapped ${kind} label sits where a one-line label does`, async ({
    page,
  }) => {
    const firstLine = async (label: string) => {
      await page.goto(
        `/e2e/fixtures/creation.html?dsl=${encodeURIComponent(call(label))}`,
      );
      await page.evaluate(() => document.fonts.ready);
      const text = page.locator(".self .label .editable-span-base").last();
      await expect(text).toBeVisible();
      return text.evaluate((span) => {
        const message = span.closest(".message")!;
        const range = document.createRange();
        range.selectNodeContents(span.firstChild!);
        const arrow = message.querySelector("svg.arrow")!;
        return {
          top:
            range.getBoundingClientRect().top -
            message.getBoundingClientRect().top,
          arrow:
            arrow.getBoundingClientRect().top -
            message.getBoundingClientRect().top,
          further: span.querySelectorAll(".editable-span-line").length,
        };
      });
    };
    const short = await firstLine("check()");
    const long = await firstLine(
      "validateCustomerOrder(customerId, shippingAddress, billingAddress, discountCode)",
    );
    expect(short.further).toBe(0);
    expect(long.further).toBeGreaterThan(0);
    expect(long.top).toBe(short.top);
    expect(long.arrow).toBe(short.arrow + 20 * long.further);
  });
}

/** The rows of a self-call's label: their text, and where each one is. */
const rowsOf = (label: Element) => {
  const rows: { text: string; top: number; left: number; right: number }[] = [];
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    const box = range.getBoundingClientRect();
    const text = walker.currentNode.textContent!.trim();
    if (!text) continue;
    const row = rows.find(({ top }) => Math.abs(top - box.top) < 6);
    if (row) {
      row.text += text;
      row.right = Math.max(row.right, box.right);
    } else rows.push({ text, top: box.top, left: box.left, right: box.right });
  }
  return rows;
};

for (const [name, assigned] of Object.entries({
  "and a short call":
    "theVeryLongResultVariableNameForEveryRegion = load(regions)",
  "and a long call":
    "theVeryLongResultVariableNameForEveryRegion = computeTheMonthlyTotals(regions, months)",
})) {
  test(`both renderers wrap a long assignee before the next lifeline (${name})`, async ({
    page,
  }) => {
    const dsl = `A B\nA.run() {\n  ${assigned}\n}\nA->B: next`;
    await page.goto("/e2e/fixtures/svg-test.html");
    await page.evaluate((c) => (window as any).__renderSvg(c), dsl);
    const svg = await page
      .locator(".self-call > text.message-label")
      .evaluate(rowsOf);
    await openHtml(page, dsl);
    const html = await page.locator(".wrapped-label").evaluate(rowsOf);
    expect(html.length).toBeGreaterThan(1);
    expect(html.map(({ text }) => text)).toEqual(svg.map(({ text }) => text));
    html.forEach((row, i) => {
      expect(Math.abs(row.left - html[0].left)).toBeLessThan(0.6);
      expect(
        Math.abs(row.top - html[0].top - (svg[i].top - svg[0].top)),
      ).toBeLessThan(0.6);
    });
    const next = await page
      .locator('.lifeline[data-lifeline-id="B"], #B.lifeline')
      .first()
      .evaluate((e) => {
        const box = (e.querySelector(".line") ?? e).getBoundingClientRect();
        return box.left + box.width / 2;
      });
    for (const row of html) expect(row.right).toBeLessThan(next);
  });
}

const nested = (depth: number, body: string) =>
  `A B\nA->B.run() {\n${"open() {\n".repeat(depth)}${body}\n${"}\n".repeat(depth + 1)}`;
const CALL = "recordLedgerEntry(invoiceNumber)";
for (const [name, dsl] of Object.entries({
  "one activation bar": nested(0, CALL),
  "three activation bars": nested(2, CALL),
  "an assignee": nested(1, `entry = ${CALL}`),
  "a fragment": nested(0, `if (approved) {\n${CALL}\n}`),
  "nested fragments": nested(
    1,
    `while (open) {\nif (approved) {\n${CALL}\n}\n}`,
  ),
})) {
  test(`the borders contain a self-call label of the last participant (${name})`, async ({
    page,
  }) => {
    await page.goto("/e2e/fixtures/svg-test.html");
    await page.evaluate((c) => (window as any).__renderSvg(c), dsl);
    const svgWidth = await page
      .locator("#svg-output > svg")
      .evaluate((svg) => svg.getBoundingClientRect().width);
    await page.goto(
      `/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`,
    );
    const label = page
      .locator(".message.self .label")
      .filter({ hasText: CALL });
    await expect(label).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() =>
        page.evaluate(
          () => document.querySelector(".frame")!.getBoundingClientRect().width,
        ),
      )
      .toBeCloseTo(svgWidth, 0);
    const [row] = await label.evaluate(rowsOf);
    const borders = await label.evaluate((element) => {
      const right = (e: Element) => e.getBoundingClientRect().right;
      const around: number[] = [];
      let fragment = element.closest(".fragment");
      while (fragment) {
        around.push(right(fragment));
        fragment = fragment.parentElement!.closest(".fragment");
      }
      return [...around, right(document.querySelector(".frame")!)];
    });
    // Each border is outside the label and outside the one it encloses.
    borders.reduce((inside, border) => {
      expect(border - inside).toBeGreaterThan(2);
      return border;
    }, row.right);
  });
}
