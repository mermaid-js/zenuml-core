const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { url, save } = require("./entries.cjs");
const { serve } = require("./browser-server.cjs");

const people = "A\nB\nC\n";
const participant = (page, name) => page.locator(`.participant[data-participant-id="${name}"]`);
const box = async locator => {
  await locator.waitFor();
  const bounds = await locator.boundingBox();
  assert(bounds, "Expected a visible diagram control");
  return bounds;
};
const center = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
const panel = page => page.getByTestId("participant-style-panel");

async function openParticipant(page, name) {
  const node = participant(page, name);
  const bounds = await box(node);
  await node.click({ position: { x: 3, y: bounds.height - 3 } });
  await panel(page).waitFor();
}

async function fill(page, label, text) {
  const field = panel(page).getByLabel(label, { exact: true });
  await field.fill(text);
  await field.press("Enter");
}

async function pick(page, slot, dialog, choice) {
  await panel(page).getByRole("button", { name: slot }).click();
  await page.getByRole("dialog", { name: dialog }).getByRole("button", {
    name: choice, exact: true,
  }).click();
}

async function messageMenu(page, selector) {
  const message = page.locator(selector).first();
  const bounds = await box(message);
  await message.click({ position: { x: bounds.width - 3, y: bounds.height - 2 } });
  await page.getByTestId("message-rename").waitFor();
}

async function retype(page, selector, type) {
  await messageMenu(page, selector);
  await page.getByTestId("message-type-menu").click();
  await page.getByTestId(`message-type-${type}`).click();
}

async function drag(page, source, destination) {
  await page.mouse.move(...source);
  await page.mouse.down();
  await page.mouse.move(...destination, { steps: 12 });
  await page.mouse.up();
}

const cases = [
  ["declared-name-and-quoted-display", 'A as "Old Name"\nB\nA->B: hi', /Alice Smith/, async page => {
    await openParticipant(page, "A");
    await fill(page, "Name", "Alice Smith");
  }],
  ["keyword-name", people + "A->B: hi", /"title"->B/, async page => {
    await openParticipant(page, "A");
    await fill(page, "Name", "title");
  }],
  ["duplicate-name-rejection", people + "A->B: hi", null, async page => {
    await openParticipant(page, "A");
    await fill(page, "Name", "B");
    await page.getByText('"B" already exists', { exact: true }).waitFor();
  }],
  ["inferred-style", "A->C: Ping", /@Database A\nC/, async page => {
    await openParticipant(page, "A");
    await pick(page, /^Set icon/, "Participant type", "Database");
  }],
  ["style-existing-with-alias", 'A as "Exact  Label"\nC\nA->C: Ping', /"Exact  Label" #93c5fd/, async page => {
    await openParticipant(page, "A");
    await pick(page, /^Set color/, "Participant colour", "Blue");
  }],
  ["set-stereotype-and-display", people + "A->B: hi", /<<Service>> A as "Alice Smith"/, async (page, read) => {
    await openParticipant(page, "A");
    await panel(page).getByRole("button", { name: "Add stereotype" }).click();
    await fill(page, "Stereotype", "Service");
    await read(/<<Service>> A/);
    await fill(page, "Display as", "Alice Smith");
  }],
  ["insert-participant", "A->C: Ping", /A\nB\nC\nA->C: Ping/, async page => {
    const a = await box(participant(page, "A"));
    const c = await box(participant(page, "C"));
    await page.mouse.move((a.x + a.width + c.x) / 2, a.y + a.height / 2);
    await page.getByTestId("participant-insert-button-0").click();
  }],
  ["message-style-add-remove", people + "A->C: first\n// note\nA->B: hi", /\/\/ note\nA->B/, async (page, read) => {
    await messageMenu(page, '.interaction.async .message:has-text("hi")');
    const bold = page.getByRole("button", { name: "bold", exact: true });
    await bold.click();
    await read(/\[font-bold\] note/);
    await messageMenu(page, '.interaction.async .message:has-text("hi")');
    await bold.click();
  }],
  ["sync-to-async", people + "A->C: first\nA->B.login()", /A->B: login/, page =>
    retype(page, ".interaction.sync .message", "async")],
  ["async-to-sync", people + "A->C: first\nA->B: login", /A->B\.login\(\)/, page =>
    retype(page, '.interaction.async .message:has-text("login")', "sync")],
  ["return-to-async", people + "A->C: first\nA-->B: login", /A->B: login/, page =>
    retype(page, ".interaction.return .message", "async")],
  ["sync-to-creation", people + "A->C: first\nA->B.login()", /new B\(login\(\)\)/, page =>
    retype(page, ".interaction.sync .message", "creation")],
  ...[true, false].map(before => [
    before ? "reorder-before" : "reorder-after",
    people + "A->B: first\nA->C: second",
    /A->C: second\nA->B: first/,
    async page => {
      const messages = page.locator(".statement-container .message");
      const source = messages.nth(before ? 1 : 0);
      const target = await box(messages.nth(before ? 0 : 1));
      await source.hover();
      const handle = source.getByRole("button", { name: "Drag to reorder message" });
      const bounds = await box(handle);
      await drag(page, center(bounds), [
        target.x + target.width / 2, target.y + (before ? 2 : target.height - 2),
      ]);
    },
  ]),
  ["insert-message", people + "A->B.hello()", /A->B.hello\(\)\nA->C.newMessage\(\)/, async page => {
    const a = await box(participant(page, "A"));
    const gap = await box(page.getByTestId("message-gap-hover-1"));
    await page.mouse.move(a.x + a.width / 2, gap.y + gap.height / 2);
    const source = await box(page.getByTestId("message-create-handle-1-A"));
    await drag(page, center(source), center(await box(participant(page, "C"))));
    await page.waitForFunction(() => document.activeElement?.isContentEditable);
  }],
  ["insert-nested-message", people + "A->B.hello()", /A->B.hello\(\) \{\n  B->C.newMessage\(\)\n\}/, async page => {
    const source = await box(page.locator('[data-el-type="occurrence"][data-belongs-to="B"]'));
    await drag(page, center(source), center(await box(participant(page, "C"))));
    await page.waitForFunction(() => document.activeElement?.isContentEditable);
  }],
];

async function capture(browser, port, bundle) {
  const output = {};
  for (const [name, dsl, wanted, action] of cases) {
    console.log(bundle, name);
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    try {
      await page.goto("http://127.0.0.1:" + port);
      await page.evaluate(async ({ dsl, bundle }) => {
        const api = await import(bundle);
        const root = document.body.appendChild(document.createElement("main"));
        root.style.margin = "160px 120px";
        const z = new api.default(root);
        const events = [];
        await api.ensureDiagramFontsLoaded();
        await z.render(dsl, {
          enableParticipantStyleEditing: true,
          enableParticipantInsertion: true,
          enableMessageInsertion: true,
          enableMessageReorder: true,
          onContentChange: code => events.push(["content", code]),
          onEventEmit: (kind, event) => events.push([kind, event]),
        });
        window.host = { z, events };
      }, { dsl, bundle });
      let seen = 0;
      const read = async expected => {
        try {
          await page.waitForFunction(({ seen, pattern }) => window.host.events
            .filter(([kind]) => kind === "content").slice(seen)
            .some(([, code]) => new RegExp(pattern).test(code)), { seen, pattern: expected.source });
        } catch (error) {
          const events = await page.evaluate(() => window.host.events);
          throw Error(`${name}: expected ${expected}, received ${JSON.stringify(events)}`, { cause: error });
        }
        seen = await page.evaluate(() => window.host.events.filter(([kind]) => kind === "content").length);
      };
      await action(page, read);
      if (wanted) await read(wanted);
      output[name] = await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const { z, events } = window.host;
        const focused = document.activeElement;
        return {
          code: z.code,
          events,
          selected: [...document.querySelectorAll('[data-selected="true"]')].map(node => node.textContent),
          focus: [focused?.tagName, focused?.getAttribute("role"), focused?.getAttribute("aria-label")],
          selection: focused instanceof HTMLInputElement
            ? [focused.selectionStart, focused.selectionEnd]
            : window.getSelection().toString(),
          error: document.querySelector('[role="alert"]')?.textContent ?? null,
        };
      });
      if (!wanted) {
        assert.equal(output[name].code, dsl);
        assert(!output[name].events.some(([kind]) => kind === "content"));
      }
    } finally { await page.close(); }
  }
  return output;
}

(async () => {
  const server = await serve();
  const browser = await chromium.launch();
  try {
    const baseline = await capture(browser, server.port, url("baseline", "main"));
    const candidate = await capture(browser, server.port, url("candidate", "main"));
    save("dsl-commands", { actions: Object.keys(baseline), baseline, candidate });
    assert.deepEqual(candidate, baseline);
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
