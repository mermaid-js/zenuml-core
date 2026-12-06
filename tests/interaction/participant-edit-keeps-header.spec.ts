import { expect, test, type Page } from "@playwright/test";

// An edit to one participant must change only that participant's
// declaration: groups, comments and blank lines in the header stay as written.

const lastCode = (page: Page) =>
  page.evaluate(() => (window as any).__lastContentChange ?? "");

const panel = (page: Page) => page.getByTestId("participant-style-panel");

const load = async (page: Page, dsl: string) => {
  await page.goto(`/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`);
  await expect(page.locator(".participant").first()).toBeVisible();
};

const setDisplayName = async (page: Page, id: string, value: string) => {
  const participant = page.locator(`.participant[data-participant-id="${id}"]`);
  const box = await participant.boundingBox();
  expect(box).toBeTruthy();
  await participant.click({ position: { x: 3, y: box!.height - 3 } });
  const input = panel(page).getByLabel("Display as", { exact: true });
  await input.fill(value);
  await input.press("Enter");
};

test.describe("a participant edit keeps the rest of the header", () => {
  test("display name on an inferred participant keeps a group", async ({
    page,
  }) => {
    await load(page, "group G { B }\nA->B: x\nA->C: y");
    await setDisplayName(page, "A", "Alice");
    await expect
      .poll(() => lastCode(page))
      .toBe("group G { B }\nA as Alice\nC\nA->B: x\nA->C: y");
    await expect(
      page.locator(".lifeline-group-container").first(),
    ).toBeVisible();
  });

  test("display name on a group member edits it inside the group", async ({
    page,
  }) => {
    await load(page, "group G { A }\nB\nA->B: x");
    await setDisplayName(page, "A", "Alice");
    await expect
      .poll(() => lastCode(page))
      .toBe("group G { A as Alice }\nB\nA->B: x");
  });
});
