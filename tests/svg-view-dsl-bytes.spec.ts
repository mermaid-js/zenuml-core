import { expect, test, type Page } from "@playwright/test";

/**
 * The workbench's editable SVG view must emit the same onContentChange bytes
 * as the HTML view. Each step's expected sequence was recorded from the HTML
 * view; both views must reproduce it byte for byte.
 */
const RECORDED: Record<string, string[]> = {
  "participant/select A": [],
  "participant/empty none colour": [],
  "participant/empty none icon": [],
  "participant/set Blue": ["A #93c5fd\nC\nA->C: Ping"],
  "participant/set Database": [
    "A #93c5fd\nC\nA->C: Ping",
    "@Database A #93c5fd\nC\nA->C: Ping",
  ],
  "participant/display name UTF-8": [
    "A #93c5fd\nC\nA->C: Ping",
    "@Database A #93c5fd\nC\nA->C: Ping",
    '@Database A as "支付 Gateway" #93c5fd\nC\nA->C: Ping',
  ],
  "participant/rename": [
    "A #93c5fd\nC\nA->C: Ping",
    "@Database A #93c5fd\nC\nA->C: Ping",
    '@Database A as "支付 Gateway" #93c5fd\nC\nA->C: Ping',
    '@Database Billing as "支付 Gateway" #93c5fd\nC\nBilling->C: Ping',
  ],
  "participant/clear icon": [
    "A #93c5fd\nC\nA->C: Ping",
    "@Database A #93c5fd\nC\nA->C: Ping",
    '@Database A as "支付 Gateway" #93c5fd\nC\nA->C: Ping',
    '@Database Billing as "支付 Gateway" #93c5fd\nC\nBilling->C: Ping',
    'Billing as "支付 Gateway" #93c5fd\nC\nBilling->C: Ping',
  ],
  "participant/clear colour": [
    "A #93c5fd\nC\nA->C: Ping",
    "@Database A #93c5fd\nC\nA->C: Ping",
    '@Database A as "支付 Gateway" #93c5fd\nC\nA->C: Ping',
    '@Database Billing as "支付 Gateway" #93c5fd\nC\nBilling->C: Ping',
    'Billing as "支付 Gateway" #93c5fd\nC\nBilling->C: Ping',
    'Billing as "支付 Gateway"\nC\nBilling->C: Ping',
  ],
  "labels/sync Enter": [
    'title Editable label\nA."renamed()"{\n  SelfMessage\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
  ],
  "labels/self Enter": [
    'title Editable label\nA."renamed()"{\n  SelfMessage\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
  ],
  "labels/async blur UTF-8": [
    'title Editable label\nA."renamed()"{\n  SelfMessage\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
  ],
  "labels/creation Enter": [
    'title Editable label\nA."renamed()"{\n  SelfMessage\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create1)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
  ],
  "labels/return Enter": [
    'title Editable label\nA."renamed()"{\n  SelfMessage\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create1)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create1)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C:"response ok"\nC->D: Good to see you',
  ],
  "labels/Escape": [
    'title Editable label\nA."renamed()"{\n  SelfMessage\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create1)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create1)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C:"response ok"\nC->D: Good to see you',
  ],
  "labels/empty no-op": [
    'title Editable label\nA."renamed()"{\n  SelfMessage\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C: Hello Bob\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create1)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C: Response payload\nC->D: Good to see you',
    'title Editable label\nA."renamed()"{\n  "SelfMessage n"\n  new B(create1)\n  return x;\n}\nC->D: Hello Alice\nD->C:你好 Bob 🚀\nD-->C:"response ok"\nC->D: Good to see you',
  ],
};

const fixture = "/e2e/fixtures/";
const capture = async (page: Page) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.emitted = [];
    Object.defineProperty(w, "__lastContentChange", {
      get: () => w.emitted.at(-1),
      set: (code) => {
        w.emitted.push(code);
      },
    });
  });
};
const emits = (page: Page) =>
  page.evaluate(() => (window as any).emitted as string[]);
const panel = (page: Page) => page.getByTestId("participant-style-panel");
const select = async (page: Page, name: string) => {
  const p = page.locator(`.participant[data-participant-id="${name}"]`).first();
  const b = (await p.boundingBox())!;
  await p.click({ position: { x: 3, y: b.height - 3 } });
  await expect(panel(page)).toHaveAttribute(
    "aria-label",
    `Edit participant ${name}`,
  );
};
const pick = async (page: Page, kind: string, label: string) => {
  await panel(page)
    .getByRole("button", { name: new RegExp("Set " + kind) })
    .click();
  const picker = page.getByRole("dialog", {
    name: kind === "icon" ? "Participant type" : "Participant colour",
    exact: true,
  });
  await picker.getByRole("button", { name: label, exact: true }).click();
};
const draft = async (page: Page, field: string, value: string) => {
  const input = panel(page).getByLabel(field, { exact: true });
  await input.fill(value);
  await input.press("Enter");
};

const showSvgView = (page: Page) =>
  page.evaluate(async () => {
    const { setDiagramView } = await import("/src/diagramView.ts" as string);
    const { SvgView } = await import(
      "/apps/workbench/svg-view/SvgView.tsx" as string
    );
    setDiagramView(SvgView);
  });

for (const view of ["html", "svg"] as const) {
  test(`${view} view emits the recorded callback bytes`, async ({
    browser,
  }) => {
    const page = await browser.newPage();
    await capture(page);
    const steps = async (
      scenario: string,
      path: string,
      actions: [string, (page: Page, svg: boolean) => Promise<void>, number][],
    ) => {
      await page.goto(fixture + path);
      await expect(page.locator(".participant").first()).toBeVisible();
      await page.evaluate(() => ((window as any).emitted.length = 0));
      if (view === "svg") {
        await showSvgView(page);
        await expect(page.locator(".svg-view > svg")).toBeVisible();
      }
      for (const [action, perform, committed] of actions) {
        await perform(page, view === "svg");
        await expect.poll(() => emits(page)).toHaveLength(committed);
        const hex = (list: string[]) =>
          list.map((s) => Buffer.from(s, "utf8").toString("hex"));
        expect(hex(await emits(page)), action).toEqual(
          hex(RECORDED[`${scenario}/${action}`]),
        );
      }
    };
    const selectors = {
      sync: [
        ".interaction.sync .message .editable-span-base",
        ".svg-message-overlay.sync .editable-span-base",
      ],
      self: [
        ".self-invocation .editable-span-base",
        ".svg-message-overlay.sync .editable-span-base",
      ],
      async: [
        ".interaction.async .message .editable-span-base",
        ".svg-message-overlay.async .editable-span-base",
      ],
      creation: [
        ".interaction.creation .message .editable-span-base",
        ".svg-message-overlay.creation .editable-span-base",
      ],
      return: [
        ".interaction.return .message .editable-span-base",
        ".svg-message-overlay.return .editable-span-base",
      ],
    } as const;
    const labelEdit =
      (
        kind: keyof typeof selectors,
        initial: string,
        draftText: string,
        how = "Enter",
      ) =>
      async (p: Page, svg: boolean) => {
        const label = p
          .locator(selectors[kind][svg ? 1 : 0])
          .filter({ hasText: initial })
          .first();
        await label.click();
        await expect(label).toBeFocused();
        await p.keyboard.press("ControlOrMeta+A");
        if (draftText) await p.keyboard.insertText(draftText);
        else await p.keyboard.press("Backspace");
        if (how === "blur") await p.mouse.click(900, 550);
        else await p.keyboard.press(how);
        await expect(p.locator('[contenteditable="true"]')).toHaveCount(0);
      };
    await steps("participant", "insert-participant.html", [
      ["select A", (p) => select(p, "A"), 0],
      ["empty none colour", (p) => pick(p, "color", "No colour"), 0],
      ["empty none icon", (p) => pick(p, "icon", "No icon"), 0],
      ["set Blue", (p) => pick(p, "color", "Blue"), 1],
      ["set Database", (p) => pick(p, "icon", "Database"), 2],
      ["display name UTF-8", (p) => draft(p, "Display as", "支付 Gateway"), 3],
      ["rename", (p) => draft(p, "Name", "Billing"), 4],
      ["clear icon", (p) => pick(p, "icon", "No icon"), 5],
      ["clear colour", (p) => pick(p, "color", "No colour"), 6],
    ]);
    await steps("labels", "editable-label.html", [
      ["sync Enter", labelEdit("sync", "method()", "renamed()"), 1],
      ["self Enter", labelEdit("self", "SelfMessage", "SelfMessage n"), 2],
      [
        "async blur UTF-8",
        labelEdit("async", "Hello Bob", "你好 Bob 🚀", "blur"),
        3,
      ],
      ["creation Enter", labelEdit("creation", "create", "create1"), 4],
      [
        "return Enter",
        labelEdit("return", "Response payload", "response ok"),
        5,
      ],
      [
        "Escape",
        labelEdit("async", "Good to see you", "cancel me", "Escape"),
        5,
      ],
      ["empty no-op", labelEdit("async", "Good to see you", ""), 5],
    ]);
    await page.close();
  });
}
