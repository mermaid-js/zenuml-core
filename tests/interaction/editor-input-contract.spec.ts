import { test, expect } from "../fixtures";

const cases = [
  {
    name: "mouse commits message",
    selector: ".message .editable-span-base",
    input: "click",
    finish: "Enter",
    action: "message_label_edited",
  },
  {
    name: "touch commits message on blur",
    selector: ".message .editable-span-base",
    input: "tap",
    finish: "blur",
    action: "message_label_edited",
  },
  {
    name: "keyboard cancels participant",
    selector: ".participant-name",
    input: "keyboard",
    finish: "Escape",
    action: null,
  },
] as const;

test.use({ hasTouch: true });

for (const scenario of cases) {
  test(
    scenario.name + " with one shared editor lifecycle",
    async ({ page }) => {
      await page.goto("/e2e/fixtures/svg-test.html");
      await page.evaluate(async () => {
        const entry = "/src/core.tsx";
        const api = await import(/* @vite-ignore */ entry);
        const root = document.createElement("div");
        root.id = "host";
        document.body.replaceChildren(root);
        const events: Array<{ kind: string; value: unknown }> = [];
        Object.assign(window, { editEvents: events });
        const diagram = new api.default(root);
        await diagram.render("A\nB\nA->B: first", {
          onContentChange: (code: string) =>
            events.push({ kind: "content", value: code }),
          onEventEmit: (kind: string, value: unknown) =>
            events.push({ kind, value }),
        });
      });
      const label = page.locator("#host " + scenario.selector).first();
      await expect(label).toHaveAttribute("role", "button");
      await expect(label).toHaveAttribute("tabindex", "0");
      if (scenario.input === "keyboard") await label.press("Enter");
      else await label[scenario.input]();
      await expect(label).toBeFocused();
      await expect(label).toHaveAttribute("contenteditable", "true");
      await label.fill("Updated");
      if (scenario.finish === "blur") await page.mouse.click(1050, 720);
      else await page.keyboard.press(scenario.finish);
      await expect(label).not.toHaveAttribute("contenteditable", "true");
      await expect(label).toHaveAttribute("role", "button");
      await expect(label).toHaveText(scenario.action ? "Updated" : "A");

      const events = await page.evaluate(() =>
        (
          window as unknown as {
            editEvents: Array<{ kind: string; value: unknown }>;
          }
        ).editEvents.filter(
          ({ kind }) => kind === "content" || kind === "trackEvent",
        ),
      );
      if (scenario.action) {
        expect(events).toHaveLength(2);
        expect(events[0]).toEqual({
          kind: "content",
          value: "A\nB\nA->B: Updated",
        });
        expect(events[1]).toMatchObject({
          kind: "trackEvent",
          value: { action: scenario.action },
        });
      } else {
        expect(events).toEqual([]);
      }
    },
  );
}
