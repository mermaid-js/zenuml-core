import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";

// A press on a participant can blur a focused draft in the participant editor;
// the draft commits and the diagram re-renders before the click event. The
// participant under the pointer has to keep its DOM node through that
// re-render, or the click that should select it is lost.

// The first box: a participant in a group and at the top level has two.
const participant = (page: Page, id: string) =>
  page.locator(`.participant[data-participant-id="${id}"]`).first();

// The bottom-left corner: away from the label, which edits on a click.
const corner = async (page: Page, id: string) => {
  const found = await participant(page, id).boundingBox();
  expect(found).toBeTruthy();
  return { x: 3, y: found!.height - 3 };
};

const panel = (page: Page) => page.getByTestId("participant-style-panel");
const lastCode = (page: Page) =>
  page.evaluate(() => (window as any).__lastContentChange ?? "");

const load = async (page: Page, dsl: string) => {
  await page.goto(`/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`);
  await expect(page.locator(".participant").first()).toBeVisible();
};

const select = async (page: Page, id: string) => {
  await participant(page, id).click({ position: await corner(page, id) });
  await expect(panel(page)).toHaveAttribute(
    "aria-label",
    `Edit participant ${id}`,
  );
};

/** Press and release on a participant, with an optional step in between. */
const click = async (page: Page, id: string, between?: () => Promise<void>) => {
  await participant(page, id).hover({
    position: await corner(page, id),
    force: true,
  });
  await page.mouse.down();
  await between?.();
  await page.mouse.up();
};

/** Replace the whole code, as a host editor does on undo, and wait for it. */
const hostRender = (page: Page, code: string) =>
  page.evaluate(async (next) => {
    await (window as any).zenUml.render(next, undefined);
  }, code);

const draft = async (page: Page, field: string, value: string) => {
  const input = panel(page).getByLabel(field, { exact: true });
  await input.fill(value);
  await expect(input).toBeFocused();
};

test.describe("a click right after a participant edit selects its target", () => {
  const drafts = [
    {
      title:
        "display name on an undeclared participant, click another undeclared one",
      dsl: "A->C: Ping",
      edit: "A",
      field: "Display as",
      value: "Alice",
      target: "C",
      code: "A as Alice",
    },
    {
      title: "display name on an undeclared participant, click a declared one",
      dsl: "C\nA->C: Ping",
      edit: "A",
      field: "Display as",
      value: "Alice",
      target: "C",
      code: "A as Alice",
    },
    {
      title: "display name, click a participant to the left",
      dsl: "B->A: Ping",
      edit: "A",
      field: "Display as",
      value: "Alice",
      target: "B",
      code: "A as Alice",
    },
    {
      title: "display name, click a participant inside a group",
      dsl: "group G { B }\nA->B: x\nA->C: y",
      edit: "A",
      field: "Display as",
      value: "Alice",
      target: "B",
      code: "A as Alice",
    },
    {
      title: "display name inside a group, click an undeclared one",
      dsl: "group G { A }\nA->C: y",
      edit: "A",
      field: "Display as",
      value: "Alice",
      target: "C",
      code: "A as Alice",
    },
    {
      title: "display name, click the starter",
      dsl: "@Starter(S)\nS->A: hi\nA->C: go",
      edit: "A",
      field: "Display as",
      value: "Alice",
      target: "S",
      code: "A as Alice",
    },
    {
      title: "rename, click another participant",
      dsl: "A->C: Ping",
      edit: "A",
      field: "Name",
      value: "A2",
      target: "C",
      code: "A2->C",
    },
    {
      title: "rename, click a participant inside a group",
      dsl: "group G { B }\nA->B: x\nA->C: y",
      edit: "A",
      field: "Name",
      value: "A2",
      target: "B",
      code: "group G { B }\nA2->B: x",
    },
    {
      title: "rename a declared participant, click an undeclared one",
      dsl: "A\nB\nA->B: x\nB->C: y",
      edit: "B",
      field: "Name",
      value: "B2",
      target: "C",
      code: "B2->C",
    },
  ];

  for (const c of drafts) {
    test(c.title, async ({ page }) => {
      await load(page, c.dsl);
      await select(page, c.edit);
      await draft(page, c.field, c.value);
      await click(page, c.target);
      await expect(panel(page)).toHaveAttribute(
        "aria-label",
        `Edit participant ${c.target}`,
      );
      expect(await lastCode(page)).toContain(c.code);
    });
  }

  test("stereotype draft, click an undeclared participant", async ({
    page,
  }) => {
    await load(page, "A\nA->C: Ping");
    await select(page, "A");
    await panel(page)
      .getByRole("button", { name: "Add stereotype", exact: true })
      .click();
    await draft(page, "Stereotype", "Service");
    await click(page, "C");
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C",
    );
    expect(await lastCode(page)).toContain("<<Service>> A");
  });

  test("colour change, click another participant", async ({ page }) => {
    await load(page, "A->C: Ping");
    await select(page, "A");
    await panel(page)
      .getByRole("button", { name: /^Set color/ })
      .click();
    await page
      .getByRole("dialog", { name: "Participant colour", exact: true })
      .getByRole("button", { name: "Blue", exact: true })
      .click();
    await expect.poll(() => lastCode(page)).toContain("#93c5fd");
    await click(page, "C");
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C",
    );
  });

  test("insert a participant, click another one", async ({ page }) => {
    await page.goto("/e2e/fixtures/insert-participant.html");
    const a = (await page
      .locator("[data-lifeline-id=A] .participant")
      .boundingBox())!;
    const c = (await page
      .locator("[data-lifeline-id=C] .participant")
      .boundingBox())!;
    await page.mouse.move((a.x + a.width + c.x) / 2, a.y + a.height / 2);
    await page.getByTestId("participant-insert-button-0").click();
    await expect(page.locator('[data-participant-id="B"]')).toBeVisible();
    await click(page, "C");
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C",
    );
  });

  test("undo in the host editor, then click", async ({ page }) => {
    await load(page, "A->C: Ping");
    await select(page, "A");
    await draft(page, "Display as", "Alice");
    await page.keyboard.press("Enter");
    await expect.poll(() => lastCode(page)).toContain("A as Alice");
    await hostRender(page, "A->C: Ping");
    await click(page, "C");
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C",
    );
  });

  // The host editor replaces the code between the press and the release.
  const replaced: {
    title: string;
    dsl: string;
    next: string;
  }[] = [
    {
      title: "the replacement undeclares the pressed participant",
      dsl: "A as Alice\nC\nA->C: Ping",
      next: "A->C: Ping",
    },
    {
      title: "the replacement declares the pressed participant",
      dsl: "A->C: Ping",
      next: "A as Alice\nC\nA->C: Ping",
    },
    {
      title: "the replacement reorders the participants",
      dsl: "A\nB\nC\nA->C: Ping",
      next: "C\nB\nA\nA->C: Ping",
      // The participants move under the pointer, so the release lands on
      // another participant.
    },
    {
      title: "the replacement restyles the pressed participant",
      dsl: "A\nC\nA->C: Ping",
      next: "A\nC #93c5fd\nA->C: Ping",
    },
    {
      title: "the replacement moves the pressed participant into a group",
      dsl: "A\nC\nA->C: Ping",
      next: "A\ngroup G { C }\nA->C: Ping",
      // Moving C into a group gives its node a new parent (LifeLineGroup),
      // so React mounts a new node between the press and the release and the
      // browser fires no click on it.
    },
  ];
  for (const c of replaced) {
    test(`host replaces the code during the click: ${c.title}`, async ({
      page,
    }) => {
      await load(page, c.dsl);
      await select(page, "A");
      await click(page, "C", () => hostRender(page, c.next));
      await expect(panel(page)).toHaveAttribute(
        "aria-label",
        "Edit participant C",
      );
    });
  }
});

// Committing a long display name widens the edited participant and pushes the
// participants to its right away from the pointer between the press and the
// release. The press still selects the participant it started on. The shift
// is measured with the default font; the names are from the review.
test.describe("a click after a draft that moves the target selects it", () => {
  const names = [
    ["Alice", "no shift"],
    ["Customer", "no shift"],
    ["Order Service", "about 5 px"],
    ["Payment Gateway", "about 34 px"],
    ["Alice the very long display name here", "about 154 px"],
  ];
  const at = {
    corner: (box: { height: number }) => ({ x: 3, y: box.height - 3 }),
    centre: (box: { width: number; height: number }) => ({
      x: box.width / 2,
      y: box.height - 3,
    }),
  };
  for (const [name, shift] of names)
    for (const [where, position] of Object.entries(at))
      test(`"${name}" (${shift}), press at the ${where}`, async ({ page }) => {
        await load(page, "A->C: x");
        await select(page, "A");
        await draft(page, "Display as", name);
        const box = (await participant(page, "C").boundingBox())!;
        await participant(page, "C").hover({ position: position(box) });
        await page.mouse.down();
        await page.mouse.up();
        await expect(panel(page)).toHaveAttribute(
          "aria-label",
          "Edit participant C",
        );
        expect(await lastCode(page)).toContain(name);
      });

  test("a press dragged off an unmoved participant selects nothing", async ({
    page,
  }) => {
    await load(page, "A->C: x");
    await select(page, "A");
    const box = (await participant(page, "C").boundingBox())!;
    await page.mouse.move(box.x + 3, box.y + box.height - 3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 40, box.y + box.height + 60);
    await page.mouse.up();
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant A",
    );
  });

  test("a plain click on the second box of a participant selects it", async ({
    page,
  }) => {
    await load(page, "group G { C }\nA\nC\nA->C: x");
    await select(page, "A");
    const second = page.locator('.participant[data-participant-id="C"]').nth(1);
    const box = (await second.boundingBox())!;
    await page.mouse.click(box.x + 3, box.y + box.height - 3);
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C",
    );
  });

  test("a long rename draft, then a press on the same participant", async ({
    page,
  }) => {
    await load(page, "A->B: x\nB->C: y");
    await select(page, "B");
    await draft(page, "Name", "BetaParticipantWithALongName");
    await click(page, "B");
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant BetaParticipantWithALongName",
    );
  });

  test("the host renames the pressed participant and pushes it away", async ({
    page,
  }) => {
    await load(page, "A\nC\nA->C: x");
    await select(page, "A");
    await click(page, "C", () =>
      hostRender(
        page,
        'A as "Alice the very long display name here"\nC2\nA->C2: x',
      ),
    );
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C2",
    );
  });

  test("a long name pushes a declared participant away", async ({ page }) => {
    await load(page, "A\nC\nA->C: x");
    await select(page, "A");
    await draft(page, "Display as", "Alice the very long display name here");
    await click(page, "C");
    await expect(panel(page)).toHaveAttribute(
      "aria-label",
      "Edit participant C",
    );
  });
});

// The host replaces the code during the press and the pressed participant
// moves or gets a new node. Cases from the review.
test.describe("a press survives a host change that moves its target", () => {
  const cases = [
    {
      title: "the replacement takes the pressed participant out of a group",
      dsl: "A\ngroup G { C }\nA->C: x",
      next: "A\nC\nA->C: x",
    },
    {
      title: "the replacement declares the pressed participant first",
      dsl: "A->C: x",
      draft: "Alice",
      next: "C as Cee\nA->C: x",
    },
    {
      title:
        "the replacement drops the top-level declaration of a participant also in a group",
      dsl: "group G { C }\nA\nC\nA->C: x",
      next: "group G { C }\nA\nA->C: x",
    },
  ];
  for (const c of cases)
    test(c.title, async ({ page }) => {
      await load(page, c.dsl);
      await select(page, "A");
      if (c.draft) await draft(page, "Display as", c.draft);
      await click(page, "C", () => hostRender(page, c.next));
      await expect(panel(page)).toHaveAttribute(
        "aria-label",
        "Edit participant C",
      );
    });
});
