import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * The workbench's editable SVG view must emit the same onContentChange bytes
 * as the HTML view. Each step's expected sequence was recorded from the HTML
 * view (svg-view-dsl-bytes.json); both views must reproduce it byte for byte.
 */
// Playwright runs from the repository root (playwright.config.ts).
const recordingFile = "tests/svg-view-dsl-bytes.json";
const RECORDED: Record<string, string[]> = JSON.parse(
  readFileSync(recordingFile, "utf8"),
);
/**
 * RECORD_DSL_BYTES=1 replays the HTML view only and writes what it emits to
 * the recording, instead of checking it. The SVG view never writes it.
 */
const recording = process.env.RECORD_DSL_BYTES === "1";
const recorded: Record<string, string[]> = {};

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
    test.skip(recording && view === "svg", "recording takes the HTML view");
    const page = await browser.newPage();
    await capture(page);
    const steps = async (
      scenario: string,
      path: string,
      actions: [string, (page: Page, svg: boolean) => Promise<void>, number][],
      ready = ".participant",
    ) => {
      await page.goto(fixture + path);
      await expect(page.locator(ready).first()).toBeVisible();
      await page.evaluate(() => ((window as any).emitted.length = 0));
      if (view === "svg") {
        await showSvgView(page);
        await expect(page.locator(".svg-view > svg")).toBeVisible();
      }
      for (const [action, perform, committed] of actions) {
        await perform(page, view === "svg");
        await expect.poll(() => emits(page)).toHaveLength(committed);
        if (recording) {
          recorded[`${scenario}/${action}`] = await emits(page);
          continue;
        }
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
    /** Edits a field both views draw under the same selector. */
    const textEdit =
      (selector: string, draftText: string, how = "Enter") =>
      async (p: Page) => {
        const field = p.locator(selector).first();
        await field.click();
        await expect(field).toHaveAttribute("contenteditable", "true");
        await p.keyboard.press("ControlOrMeta+A");
        await p.keyboard.insertText(draftText);
        if (how === "blur") await p.mouse.click(900, 550);
        else await p.keyboard.press(how);
        await expect(p.locator('[contenteditable="true"]')).toHaveCount(0);
      };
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
    const title = ".title .editable-span-base";
    const condition = ".condition.editable-span-base";
    const name = (id: string) =>
      `.participant[data-participant-id="${id}"] .participant-name`;
    await steps("text", "condition-title-guard.html", [
      ["title Enter UTF-8", textEdit(title, "Plan 计划 🚀"), 1],
      ["condition Enter", textEdit(condition, "is ready"), 2],
      ["condition blur", textEdit(condition, "ok", "blur"), 3],
      ["participant Enter", textEdit(name("A"), "Alpha Ω"), 4],
      ["participant Escape", textEdit(name("B"), "Beta", "Escape"), 4],
    ]);
    await steps("title", "insert-participant.html", [
      ["add title", textEdit(title, "New title"), 1],
    ]);
    const box = async (p: Page, selector: string) =>
      (await p.locator(selector).first().boundingBox())!;
    const centre = (b: {
      x: number;
      y: number;
      width: number;
      height: number;
    }) => [b.x + b.width / 2, b.y + b.height / 2] as const;
    const insertParticipant = (testId: string) => async (p: Page) => {
      await p.getByTestId(testId).click();
      await expect(p.getByTestId(testId)).toBeVisible();
    };
    /** Drags from `[x, y]` to the middle of participant `to`. */
    const dragTo = async (
      p: Page,
      from: readonly [number, number],
      to: string,
    ) => {
      const target = await box(p, `.participant[data-participant-id="${to}"]`);
      await p.mouse.move(...from);
      await p.mouse.down();
      await p.mouse.move(target.x + target.width / 2, from[1] + 8, {
        steps: 8,
      });
      await expect(p.getByTestId(`message-create-target-${to}`)).toBeVisible();
      await p.mouse.up();
      await expect(p.locator(".editable-span-editing")).toHaveCount(1);
      await p.keyboard.press("Escape");
    };
    const gapDrag =
      (gap: number, from: string, to: string) => async (p: Page) => {
        const zone = await box(p, `[data-testid="message-gap-hover-${gap}"]`);
        const source = await box(
          p,
          `.participant[data-participant-id="${from}"]`,
        );
        await p.mouse.move(
          source.x + source.width / 2,
          zone.y + zone.height / 2,
        );
        const handle = await box(
          p,
          `[data-testid="message-create-handle-${gap}-${from}"]`,
        );
        await dragTo(p, centre(handle), to);
      };
    const occurrenceDrag = (owner: string, to: string) => async (p: Page) => {
      const bar = await box(
        p,
        `[data-el-type="occurrence"][data-belongs-to="${owner}"]`,
      );
      await dragTo(p, centre(bar), to);
    };
    await steps("insert participant", "insert-participant.html", [
      ["between", insertParticipant("participant-insert-button-0"), 1],
      ["prepend", insertParticipant("participant-prepend-button"), 2],
      ["append", insertParticipant("participant-append-button"), 3],
    ]);
    await steps("create message", "create-message.html", [
      ["gap 0 A to C", gapDrag(0, "A", "C"), 1],
      ["occurrence B to C", occurrenceDrag("B", "C"), 2],
      ["end gap C to A", gapDrag(2, "C", "A"), 3],
    ]);
    await steps(
      "empty",
      "empty-diagram.html",
      [["prompt", (p) => p.getByTestId("empty-diagram-prompt").click(), 1]],
      '[data-testid="empty-diagram-prompt"]',
    );
    /** The row of the message labelled `text`, innermost first. */
    const rowOf = (p: Page, text: string) =>
      p
        .locator(".statement-container .message")
        .filter({ hasText: text })
        .first()
        .locator(
          "xpath=ancestor::div[contains(@class,'statement-container')][1]",
        );
    const reorder =
      (text: string, target: string, place: "before" | "after") =>
      async (p: Page) => {
        const message = p
          .locator(".statement-container .message")
          .filter({ hasText: text })
          .first();
        await message.hover();
        await message
          .getByRole("button", { name: "Drag to reorder message" })
          .hover();
        await p.mouse.down();
        const row = (await rowOf(p, target).boundingBox())!;
        const y = place === "before" ? row.y + 2 : row.y + row.height - 2;
        await p.mouse.move(row.x + row.width / 2, y, { steps: 12 });
        await p.mouse.up();
      };
    const divider = (gap: number) => async (p: Page) => {
      await p.getByTestId(`message-gap-hover-${gap}`).first().click({
        button: "right",
        force: true,
      });
      await p.getByTestId(`divider-insert-${gap}`).click();
    };
    const reorderCode = `A->B: first
if(ok) {
  A->B: second
  A->C: third
}
A->C: last`;
    await steps(
      "reorder",
      `creation.html?dsl=${encodeURIComponent(reorderCode)}`,
      [
        ["within a fragment", reorder("third", "second", "before"), 1],
        ["out of a fragment", reorder("second", "last", "after"), 2],
        ["into a fragment", reorder("first", "third", "after"), 3],
        ["divider from the gap menu", divider(1), 4],
      ],
    );
    if (recording)
      writeFileSync(recordingFile, JSON.stringify(recorded, null, 2) + "\n");
    await page.close();
  });
}
