const { url, save } = require("./entries.cjs");
const { serve } = require("./browser-server.cjs");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const dsl = "A\nB\nret = A->A.first().second()\nA->B: original label";
const actions = ["menu-rename", "inline-self", "whole-style", "retype"];
async function flow(browser, port, bundle, action) {
  const page = await browser.newPage({viewport:{width:1100,height:800},reducedMotion:"reduce"});
  try {
    await page.goto("http://127.0.0.1:" + port);
    await page.evaluate(async ({dsl,bundle}) => {
      const m = await import(bundle);
      const root = document.createElement("main");
      document.body.append(root);
      const z = new m.default(root), events = [];
      await m.ensureDiagramFontsLoaded();
      await z.render(dsl, {
        onContentChange: code => events.push(["code", code]),
        onEventEmit: (kind, payload) => events.push([kind,payload]),
      });
      window.check = {z,events};
    }, {dsl,bundle});
    let field;
    if (action === "inline-self") {
      field = page.locator(".self-invocation .editable-span-base");
      await field.focus();
      await page.keyboard.press("Space");
    } else {
      const message = page.locator(action === "whole-style" ? ".self-invocation.message" : ".interaction.async .message").first();
      await message.waitFor();
      const box = await message.boundingBox();
      await message.click({ position: { x: box.width - 3, y: box.height - 2 } });
      const menu = page.getByTestId("message-rename");
      await menu.waitFor();
      if (action === "whole-style") {
        await page.getByRole("button", {name:"bold",exact:true}).click();
      } else if (action === "retype") {
        await page.getByTestId("message-type-menu").click();
        const sync = page.getByTestId("message-type-sync");
        assert.equal(await sync.getAttribute("aria-disabled"),"true");
        await page.getByTestId("message-type-return").click();
      } else {
        await menu.click();
        field = page.locator(".interaction.async .editable-span-base");
      }
    }
    let edit = null;
    if (field) {
      await page.waitForFunction(() => document.activeElement?.isContentEditable);
      edit = await field.evaluate(e=>({label:e.textContent, selected:window.getSelection().toString(), role:e.getAttribute("role")}));
      await field.fill(action === "inline-self" ? "changed()" : "changed");
      await page.keyboard.press("Enter");
    }
    await page.waitForFunction(() => window.check.events.some(e=>e[0]==="code"));
    return await page.evaluate(edit => {
      const {z,events}=window.check;
      return {edit,code:z.code,events:events.filter(e=>e[0]==="code"||e[0]==="trackEvent")};
    },edit);
  } finally { await page.close(); }
}
(async () => {
  const server = await serve();
  const browser=await chromium.launch();
  try {
    const captures=[];
    for (const bundle of ["baseline","candidate"]){
      const out={};
      for(const action of actions)out[action]=await flow(browser,server.port,url(bundle,"main"),action);
      captures.push(out);
    }
    save("menu", { actions, baseline: captures[0], candidate: captures[1] });
    assert.deepEqual(captures[0],captures[1]);
    const changed = key => captures[1][key].events.find(([event]) => event === "code")[1];
    assert.match(changed("menu-rename"),/A->B:changed$/);
    assert.match(changed("inline-self"),/ret = A->A\."changed\(\)"\n/);
    assert.match(changed("retype"),/A-->B: original label$/);
    assert.match(changed("whole-style"),/\[font-bold\].*\nret = A->A.first\(\).second\(\)/i);
    console.log("Packaged menu rename, self-chain label edits, and whole-statement style resolve independently and preserve callback output.");
  } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
