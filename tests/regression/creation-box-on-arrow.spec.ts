import { test, expect } from "../fixtures";

// A participant created with `new X()` has its box centred on the «create»
// arrow: the box and the arrow's 40px message row share one vertical centre.
// The box top used to come from the layout model's estimate of the
// statements above the creation; a statement whose rendered height differs
// from that estimate (a REF box, nested self-calls, a rich Markdown comment)
// left the box off the arrow, and the arrow hit the lifeline above or under
// the box.
const cases: Record<string, { dsl: string; created: string }> = {
  "ref before a creation that holds a ref": {
    dsl: "ref(example)\nnew A(){ref(example)\n}\nref(example,A)",
    created: "A",
  },
  "one ref before the creation": {
    dsl: "B\nref(example)\nnew A()",
    created: "A",
  },
  "three refs before the creation": {
    dsl: "B\nref(one)\nref(two)\nref(three)\nnew A()",
    created: "A",
  },
  "ref inside a loop before the creation": {
    dsl: "A\nloop(x){ref(r)}\nnew B",
    created: "B",
  },
  "creation inside nested self-calls": {
    dsl: "A\nA.outer(){A.inner(){b=new B(){ b->A: hi\n}}}",
    created: "b:B",
  },
  "nested self-calls before the creation": {
    dsl: "A\nA.m(){A.n(){A.o()}}\nnew B",
    created: "B",
  },
  "self-call before the creation": {
    dsl: "A->A.m()\nnew B()",
    created: "B",
  },
  "self return closing an occurrence before the creation": {
    dsl: "A B\nA.m() {\n  self {\n    return C\n  }\n}\nA->B.after()\nnew D()",
    created: "D",
  },
  "assigned creation with a block before the creation": {
    dsl: "b = new B() {\n  B.inner()\n}\nA->C.after()\nnew D()",
    created: "D",
  },
  "commented ref before the creation": {
    dsl: "A B\n// note on ref\nref(A, B, Login)\nA->B: y\nnew D()",
    created: "D",
  },
  "rich Markdown comment on the creation": {
    dsl: "A\n// # Title\n// **bold** text\n// - one\n// - two\n// > quote\n// ```\n// code\n// ```\nnew B",
    created: "B",
  },
};

for (const [name, { dsl, created }] of Object.entries(cases)) {
  test(`created box is centred on its «create» arrow (${name})`, async ({
    page,
  }) => {
    await page.goto(
      `/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`,
    );
    const row = page.locator(
      `.creation[data-target="${created}"] > [data-type="creation"]`,
    );
    await expect(row.locator(".message")).toBeVisible();
    const box = page.locator(`[data-participant-id="${created}"]`).first();

    // The box settles after layout effects; poll until it does.
    await expect
      .poll(async () => {
        const r = await row.boundingBox();
        const b = await box.boundingBox();
        if (!r || !b) return Infinity;
        return Math.abs(r.y + r.height / 2 - (b.y + b.height / 2));
      })
      .toBeLessThanOrEqual(0.5);

    const m = await page.evaluate((createdName) => {
      const box = document
        .querySelector(`[data-participant-id="${createdName}"]`)!
        .getBoundingClientRect();
      const occurrence = document
        .querySelector(`.creation[data-target="${createdName}"] .occurrence`)!
        .getBoundingClientRect();
      return { barToBoxBottom: occurrence.top - box.bottom };
    }, created);
    expect(m.barToBoxBottom).toBeLessThanOrEqual(0);
    expect(m.barToBoxBottom).toBeGreaterThanOrEqual(-4);
  });
}

// The box top is measured from client rects, which include the diagram's
// zoom; the lifeline's padding is in layout pixels.
test("created box stays centred on its «create» arrow when the diagram is zoomed", async ({
  page,
}) => {
  const dsl = "B\nref(example)\nnew A()";
  await page.goto(`/e2e/fixtures/creation.html?dsl=${encodeURIComponent(dsl)}`);
  const row = page.locator(
    `.creation[data-target="A"] > [data-type="creation"]`,
  );
  await expect(row.locator(".message")).toBeVisible();
  await page.evaluate(async (code) => {
    const diagram = document.querySelector<HTMLElement>(".sequence-diagram")!;
    diagram.style.transformOrigin = "top left";
    diagram.style.transform = "scale(0.5)";
    // A new parse tree places the lifelines again, now under the zoom.
    // @ts-expect-error -- e2e inspection hook
    await window.zenUml.render(`${code}\nref(more)`, { theme: "theme-nab" });
  }, dsl);
  await expect(page.locator(".fragment-ref")).toHaveCount(2);
  const box = page.locator(`[data-participant-id="A"]`).first();
  await expect
    .poll(async () => {
      const r = await row.boundingBox();
      const b = await box.boundingBox();
      if (!r || !b) return Infinity;
      return Math.abs(r.y + r.height / 2 - (b.y + b.height / 2));
    })
    .toBeLessThanOrEqual(0.5);
});
