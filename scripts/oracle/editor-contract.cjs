const assert = require("node:assert/strict");
const { url, out, save } = require("./entries.cjs");
const { serve } = require("./browser-server.cjs");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const DSL = "A\nB\nC\nA->B: first\nA->C: second";
const output = out;
const cases = [
  ["mouse-message", ".message .editable-span-base", "click", "Updated", "Enter", "A->B: Updated", true],
  ["keyboard-participant", ".participant-name", "keyboard", "Abel", "Enter", "Abel->B: first", true],
  ["touch-message", ".message .editable-span-base", "touch", "Tap message", "Enter", "A->B: Tap message", true],
  ["cancel-message", ".message .editable-span-base", "keyboard", "Never committed", "Escape", "A->B: first", false],
  ["cancel-participant", ".participant-name", "touch", "Never committed", "Escape", "A->B: first", false],
  ["blur-message", ".message .editable-span-base", "click", "Blurred", "blur", "A->B: Blurred", true],
];

// Share the screenshot contract for both settling and comparing the two
// bundles. The compositor can alternate a rounded RGB channel by one level.
// A size change, any alpha change, or a larger RGB delta is still a mismatch.
function pixelDifference(expected, actual) {
  const sameSize = expected.width === actual.width && expected.height === actual.height;
  let differentPixels = 0;
  if (sameSize) {
    for (let j = 0; j < expected.data.length; j += 4) {
      if (
        [0, 1, 2].some(k => Math.abs(expected.data[j + k] - actual.data[j + k]) > 1) ||
        expected.data[j + 3] !== actual.data[j + 3]
      ) differentPixels++;
    }
  }
  return { sameSize, differentPixels };
}

async function capture(browser, port, name, bundle) {
  const out = [];
  for (const [scenario, selector, input, label, finish, expected, commit] of cases) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, hasTouch: input === "touch", reducedMotion: "reduce" });
    await page.goto("http://127.0.0.1:" + port + "/", { waitUntil: "commit" });
    await page.evaluate(async ({ code, bundle }) => {
      const api = await import(bundle);
      const root = document.createElement("div");
      root.id = "host";
      document.body.replaceChildren(root);
      const events = [];
      const z = new api.default(root);
      await api.ensureDiagramFontsLoaded();
      await z.render(code, {
        enableParticipantStyleEditing: true,
        enableParticipantInsertion: true,
        enableMessageInsertion: true,
        enableMessageReorder: true,
        onContentChange: code => events.push(["content", code]),
        onEventEmit: (kind, event) => events.push([kind, event]),
      });
      window.host = { z, root, events };
    }, { code: DSL, bundle });
    console.log(name, scenario);
    const field = page.locator("#host " + selector).first();
    await field.waitFor();
    if (input === "keyboard") {
      await field.focus();
      await page.keyboard.press(selector.includes("participant") ? "Enter" : "Space");
    } else if (input === "touch") {
      await field.tap();
    } else {
      await field.click();
    }
    await field.evaluate(el => {
      if (!el.isContentEditable || document.activeElement !== el) throw Error("edit did not acquire focus");
    });
    const editing = await field.evaluate(el => {
      const selection = window.getSelection();
      return { role: el.getAttribute("role"), tabIndex: el.getAttribute("tabindex"),
        focus: document.activeElement === el, selected: selection.toString() };
    });
    await field.fill(label);
    if (finish === "blur") await page.mouse.click(1000, 700);
    else await page.keyboard.press(finish);
    await page.waitForFunction(({ expected, selector }) => {
      return (window.host.events.filter(e => e[0] === "content").at(-1)?.[1] ?? window.host.z.code).replaceAll(": ", ":").includes(expected.replaceAll(": ", ":")) && !document.querySelector("#host " + selector)?.isContentEditable;
    }, { expected, selector });
    const state = await page.evaluate(selector => {
      const { z, root, events } = window.host;
      const node = root.querySelector(selector);
      return { code: z.code, events: events.filter(e => e[0] === "content" || e[0] === "trackEvent"),
        focusRestored: node === document.activeElement, role: node.getAttribute("role"),
        tabIndex: node.getAttribute("tabindex"), title: node.getAttribute("title"),
        text: root.querySelector(".frame").innerText };
    }, selector);
    assert.equal(state.events.filter(e => e[0] === "content").length, Number(commit), scenario);
    assert.equal(state.events.filter(e => e[0] === "trackEvent").length, Number(commit), scenario);
    assert.equal(state.role, "button");
    assert.equal(state.tabIndex, "0");
    // The contract above captures focus immediately after editing. Dismiss
    // sticky touch hover and focus before taking the diagram-only image.
    // A synthetic mouse click can leave Chromium's native tap highlight
    // over the touched element, even when comparing the same bundle twice.
    if (input === "touch") await page.touchscreen.tap(1050, 710);
    else await page.mouse.click(1050, 710);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(document.getAnimations().filter(a => Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const frame = page.locator("#host .frame");
    let previous;
    let screen;
    let png;
    for (let attempt = 0; attempt < 8; attempt++) {
      screen = await frame.screenshot({ animations: "disabled", caret: "hide" });
      png = PNG.sync.read(screen);
      if (previous) {
        const { sameSize, differentPixels } = pixelDifference(previous, png);
        if (sameSize && differentPixels === 0) break;
      }
      assert(attempt < 7, scenario + ": screenshot did not settle");
      previous = png;
    }
    fs.writeFileSync(path.join(output, scenario + "-" + name + ".png"), screen);
    out.push({ scenario, editing, state, image: { width: png.width, height: png.height,
      hash: require("node:crypto").createHash("sha256").update(png.data).digest("hex") }});
    await page.close();
  }
  return out;
}

(async () => {
  const browser = await chromium.launch({ args: ["--force-color-profile=srgb", "--disable-gpu", "--disable-lcd-text"] });
  const server = await serve();
  try {
    const a = await capture(browser, server.port, "baseline", url("baseline", "main"));
    const b = await capture(browser, server.port, "candidate", url("candidate", "main"));
    const images = a.map(({ scenario }) => {
      const expected = PNG.sync.read(fs.readFileSync(path.join(output, scenario + "-baseline.png")));
      const actual = PNG.sync.read(fs.readFileSync(path.join(output, scenario + "-candidate.png")));
      return { scenario, ...pixelDifference(expected, actual) };
    });
    save("editor", { baseline: a, candidate: b, images });
    const contract = ({ image, ...fields }) => fields;
    assert.deepEqual(b.map(contract), a.map(contract));
    assert(images.every(row => row.sameSize && row.differentPixels === 0), "Published editor screenshots differ");
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
