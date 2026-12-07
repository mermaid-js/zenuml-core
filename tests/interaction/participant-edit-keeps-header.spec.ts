import type { Page } from "@playwright/test";
import { drawn, expect, test } from "../fixtures";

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
    view,
  }) => {
    await load(page, "group G { B }\nA->B: x\nA->C: y");
    await setDisplayName(page, "A", "Alice");
    await expect
      .poll(() => lastCode(page))
      .toBe("group G { B }\nA as Alice\nC\nA->B: x\nA->C: y");
    await expect(drawn(page, view).groups.first()).toBeVisible();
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

// The diagram draws a participant declared twice at the top level from the
// first declaration. The panel shows that declaration and an edit changes it,
// so what the panel says, the code and the picture agree.
test.describe("a participant declared twice at the top level", () => {
  const box = (page: Page) =>
    page.locator('.participant[data-participant-id="A"]');
  const slot = (page: Page, name: "color" | "icon") =>
    panel(page).getByRole("button", { name: new RegExp(`^Set ${name}`) });
  const open = async (page: Page) => {
    const bounds = await box(page).boundingBox();
    expect(bounds).toBeTruthy();
    await box(page).click({ position: { x: 3, y: bounds!.height - 3 } });
  };

  test("a colour set on the panel colours the drawn box", async ({
    page,
    view,
  }) => {
    await load(page, "A\nB\nA #ff0000\nA->B: x");
    await open(page);
    await expect(slot(page, "color")).toHaveAttribute(
      "aria-label",
      "Set color (none)",
    );
    await slot(page, "color").click();
    await page
      .getByRole("dialog", { name: "Participant colour", exact: true })
      .getByRole("button", { name: "Blue", exact: true })
      .click();
    await expect
      .poll(() => lastCode(page))
      .toBe("A #93c5fd\nB\nA #ff0000\nA->B: x");
    const { box: drawnBox, fill } = drawn(page, view);
    await expect(drawnBox("A")).toHaveCSS(fill, "rgb(147, 197, 253)");
    await expect(slot(page, "color")).toHaveAttribute(
      "aria-label",
      "Set color (Blue)",
    );
  });

  test("an icon set on the panel is drawn", async ({ page, view }) => {
    await load(page, "A\nB\n@Database A\nA->B: x");
    await open(page);
    await expect(slot(page, "icon")).toHaveAttribute("aria-label", "Set icon");
    await slot(page, "icon").click();
    await page
      .getByRole("dialog", { name: "Participant type", exact: true })
      .getByRole("button", { name: "Database", exact: true })
      .click();
    await expect
      .poll(() => lastCode(page))
      .toBe("@Database A\nB\n@Database A\nA->B: x");
    await expect(drawn(page, view).icon("A")).toHaveCount(1);
    await expect(slot(page, "icon")).toHaveAttribute(
      "aria-label",
      "Set icon (Database)",
    );
  });
});
