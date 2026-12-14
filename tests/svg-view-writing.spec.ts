import { expect, test, type View } from "./fixtures";

/**
 * ADR 0009: with `enableWritingAnimation` on, the writing gate holds an
 * incomplete line and the diagram draws the text without it until the line
 * completes or input stops. Writing motion stays off. The SVG view draws
 * what the HTML view draws, and animates nothing.
 */
for (const view of ["html", "svg"] as const satisfies View[]) {
  test.describe(view, () => {
    test.use({ view });

    test("an incomplete line is held, then drawn, with no motion", async ({
      page,
    }) => {
      const participant = (name: string) =>
        view === "svg"
          ? page.locator(`svg g.participant[data-participant="${name}"]`)
          : page.locator(`.participant[data-participant-id="${name}"]`);
      await page.goto("/e2e/fixtures/insert-participant.html");
      await page.evaluate(async () => {
        await (window as any).zenUml.render("A.m()", {
          enableWritingAnimation: true,
        });
      });
      await expect(participant("A")).toHaveCount(1);
      // Not awaited: the render resolves only once the held line is drawn.
      await page.evaluate(() => {
        (window as any).__typed = (window as any).zenUml.render(
          "A.m()\nA->Bob",
          {},
        );
      });
      // Held: a message to a name not on screen waits for the dwell, at
      // least 250 ms (DWELL_MIN) after the last input.
      await page.waitForTimeout(100);
      await expect(participant("Bob")).toHaveCount(0);
      await page.evaluate(() => (window as any).__typed);
      await expect(participant("Bob")).toHaveCount(1);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(
        0,
      );
    });
  });
}
