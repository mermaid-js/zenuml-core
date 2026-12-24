import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";

/**
 * Leaving a label without editing it must not write the DSL back: labels are
 * drawn from formatted text, so what the browser reads from the DOM is not
 * the source. A real edit replaces the label only, not the space around it.
 */
const render = async (page: Page, code: string) => {
  await page.goto("/e2e/fixtures/insert-participant.html");
  await page.waitForFunction(() => (window as any).zenUml);
  await page.evaluate(async (code) => {
    const w = window as any;
    w.emitted = [];
    await w.zenUml.render(code, {
      mode: "dynamic",
      onContentChange: (next: string) => w.emitted.push(next),
    });
  }, code);
};
const emitted = (page: Page) =>
  page.evaluate(() => (window as any).emitted as string[]);

const SPAN = ".editable-span-base";
const message = (type: string) => `.interaction.${type} .message ${SPAN}`;

/** [label, DSL, selector, the DSL after typing "!" at the end of the label] */
const LABELS: [string, string, string, string][] = [
  [
    "async message",
    "A->B:  say   hello  \nB->C: next",
    `${message("async")} >> nth=0`,
    "A->B:  say hello!  \nB->C: next",
  ],
  [
    "async message without spaces around it",
    "A->B:hello\nB->C: next",
    `${message("async")} >> nth=0`,
    "A->B:hello!\nB->C: next",
  ],
  [
    "async message with an emoji",
    "A->B: [rocket]  go   now",
    message("async"),
    "A->B: 🚀 go now!",
  ],
  [
    "sync message",
    "A->B.pay( a ,  b )\nB->C: next",
    message("sync"),
    'A->B."pay(a,b)!"\nB->C: next',
  ],
  [
    "quoted sync message",
    'A->B."pay   now"\nB->C: next',
    message("sync"),
    'A->B."pay now!"\nB->C: next',
  ],
  [
    "sync self call",
    "A.run() {\n  check( a ,  b )\n}",
    `.self-invocation ${SPAN}`,
    'A.run() {\n  "check(a,b)!"\n}',
  ],
  [
    "async self call",
    "A->A:  think   twice  \nA->B: next",
    `.self-invocation ${SPAN}`,
    "A->A:  think twice!  \nA->B: next",
  ],
  [
    "return",
    'A->B.pay() {\n  return   "all   paid"\n}',
    message("return"),
    'A->B.pay() {\n  return   "all paid!"\n}',
  ],
  [
    "async return",
    "A->B: ask\nB-->A:  all   done  \nA->C: next",
    message("return"),
    'A->B: ask\nB-->A:  "all done!"  \nA->C: next',
  ],
  [
    "assignment",
    'A->B: go\n"my   bill"  =  A->B.pay()',
    `.assignment-return-label ${SPAN}`,
    'A->B: go\n"my bill!"  =  A->B.pay()',
  ],
  [
    "creation",
    "A.run() {\n  new Cart( a ,  b )\n}",
    message("creation"),
    'A.run() {\n  new Cart( "a,b!" )\n}',
  ],
  [
    "title",
    "title   Order   flow  \nA->B: go",
    `.title ${SPAN}`,
    "title   Order flow!  \nA->B: go",
  ],
  [
    "fragment condition",
    "if( paid   now ) {\n  A->B: go\n}",
    `.condition${SPAN}`,
    'if( "paid now!" ) {\n  A->B: go\n}',
  ],
  [
    "ref",
    'A->B: go\nref( "see   more" , A, B)',
    `.fragment-ref ${SPAN}`,
    'A->B: go\nref( "see more!" , A, B)',
  ],
  [
    "participant name",
    '"Web   Shop"\nB\n"Web   Shop"->B:  go',
    `.participant ${SPAN} >> nth=0`,
    '"Web Shop!"\nB\n"Web Shop!"->B:  go',
  ],
];

/** The workbench's SVG view draws these without an editing control. */
const HTML_ONLY = ["assignment", "ref"];
/** The SVG view's title field keeps repeated spaces visible, so an edit does. */
const SVG_EDITED: Record<string, string> = {
  title: "title   Order   flow!  \nA->B: go",
};

const LEAVE: Record<string, (page: Page) => Promise<void>> = {
  "a click elsewhere": (page) => page.mouse.click(1150, 780),
  Enter: (page) => page.keyboard.press("Enter"),
  Tab: (page) => page.keyboard.press("Tab"),
  Escape: (page) => page.keyboard.press("Escape"),
};

const open = async (page: Page, selector: string) => {
  const label = page.locator(selector);
  await label.click();
  await expect(label).toHaveAttribute("contenteditable", "true");
  await expect(label).toBeFocused();
  return label;
};

for (const [name, code, selector, edited] of LABELS) {
  test(`${name}: leaving without an edit emits nothing`, async ({
    page,
    view,
  }) => {
    test.skip(view === "svg" && HTML_ONLY.includes(name), "not editable");
    await render(page, code);
    for (const [way, leave] of Object.entries(LEAVE)) {
      const label = await open(page, selector);
      await leave(page);
      await expect(label).not.toHaveAttribute("contenteditable", "true");
      expect.soft(await emitted(page), way).toEqual([]);
    }
  });

  test(`${name}: an edit replaces the label only`, async ({ page, view }) => {
    test.skip(view === "svg" && HTML_ONLY.includes(name), "not editable");
    await render(page, code);
    await open(page, selector);
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await page.keyboard.press("Enter");
    await expect
      .poll(() => emitted(page))
      .toEqual([(view === "svg" && SVG_EDITED[name]) || edited]);
  });
}

test("a wrapped self-call label left without an edit emits nothing", async ({
  page,
}) => {
  const text = `Check   that every line ${"is in stock and ".repeat(6)}reserved`;
  await render(page, `A B\nA->A:  ${text}  \nA->B: next`);
  const label = page.locator(`.wrapped-label ${SPAN}`);
  for (const [way, leave] of Object.entries(LEAVE)) {
    await label.locator(".editable-span-line").last().click();
    await expect(label).toHaveAttribute("contenteditable", "true");
    await leave(page);
    await expect(label.locator(".editable-span-line")).not.toHaveCount(0);
    expect.soft(await emitted(page), way).toEqual([]);
  }
});

test("typing and deleting the same text emits nothing", async ({ page }) => {
  await render(page, "A->B:  say   hello  ");
  const label = await open(page, message("async"));
  await page.keyboard.press("End");
  await page.keyboard.type(" x");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await expect(label).not.toHaveAttribute("contenteditable", "true");
  expect(await emitted(page)).toEqual([]);
});

test("a divider has no label to edit", async ({ page }) => {
  await render(page, "A->B: go\n==  part   two  ==\nB->A: back");
  await page.getByText("part two").last().click({ force: true });
  await expect(page.locator("[contenteditable=true]")).toHaveCount(0);
  expect(await emitted(page)).toEqual([]);
});
