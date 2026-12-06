import { expect, test, type Page } from "@playwright/test";
// Workbench: the preview re-renders 400 ms after an editor change. A press that
// starts before the re-render and ends after it must still select its target.
const participant = (page: Page, id: string) =>
  page.locator(`.html-stage .participant[data-participant-id="${id}"]`);
const corner = async (page: Page, id: string) => {
  const b = (await participant(page, id).boundingBox())!;
  return { x: 3, y: b.height - 3 };
};
const setCode = (page: Page, code: string) =>
  page.evaluate(
    (c) =>
      (document.querySelector(".CodeMirror") as any).CodeMirror.setValue(c),
    code,
  );
const panel = (page: Page) => page.getByTestId("participant-style-panel");

// `known` marks a press that is lost today, recorded as an expected failure.
// The same cases, driven through the library API, are in
// participant-click-after-edit.spec.ts with the reasons.
for (const [title, next, known] of [
  [
    "editor moves C into a group",
    "A\nB\ngroup G { C }\nA->C: Ping",
    "moving the pressed participant into a group loses the click",
  ],
  [
    "editor reorders participants",
    "C\nB\nA\nA->C: Ping",
    "a reorder during the press loses the click (also before this change)",
  ],
  ["editor restyles C", "A\nB\nC #93c5fd\nA->C: Ping", ""],
] as const) {
  test(`Workbench, press C while the ${title}`, async ({ page }) => {
    test.fail(!!known, `Known behaviour: ${known}`);
    await page.goto("/");
    await page.waitForFunction(() => document.querySelector(".CodeMirror"));
    await page.getByRole("button", { name: "DOM", exact: true }).click();
    await setCode(page, "A\nB\nC\nA->C: Ping");
    await expect(participant(page, "B")).toBeVisible();
    await page.waitForTimeout(600);
    await participant(page, "A").click({ position: await corner(page, "A") });
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant A",
    );
    await setCode(page, next);
    await participant(page, "C").hover({ position: await corner(page, "C") });
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C",
    );
  });
}
