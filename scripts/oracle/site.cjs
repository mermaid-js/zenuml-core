const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { chromium } = require("playwright");
const { roots, out, save } = require("./entries.cjs");

const branchPoint = "0d2de84a3f5932e7010db9773badf0cf2861cf4e";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const run = (cmd, args, cwd) => execFileSync(cmd, args, {
  cwd, stdio: "inherit", env: { ...process.env, DOCKER: "1" },
});
function branchSnapshot() {
  const snapshot = path.join(out, "site-branch-point");
  const archive = snapshot + ".tar";
  fs.mkdirSync(snapshot);
  run("git", ["archive", "--output", archive, branchPoint], roots.candidate);
  run("tar", ["-xf", archive, "-C", snapshot], roots.candidate);
  fs.unlinkSync(archive);
  const lock = file => fs.readFileSync(path.join(file, "bun.lock"));
  if (lock(snapshot).equals(lock(roots.candidate))) {
    fs.symlinkSync(path.join(roots.candidate, "node_modules"), path.join(snapshot, "node_modules"));
  } else run("bun", ["install", "--frozen-lockfile"], snapshot);
  run("bun", ["run", "build:lib"], snapshot);
  return snapshot;
}

async function serve(directory, library) {
  const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
    ".css": "text/css", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml" };
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname === "/harness.html") {
      res.setHeader("Content-Type", mime[".html"]);
      return res.end("<!doctype html><body></body>");
    }
    const entry = pathname.startsWith("/__library/") ? library : directory;
    const name = decodeURIComponent(pathname.replace(/^\/__library\//, "/"));
    const file = path.resolve(entry, "." + (name === "/" ? "/index.html" : name));
    if (!file.startsWith(entry + "/") || !fs.existsSync(file)) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader("Content-Type", mime[path.extname(file)] || "application/octet-stream");
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  });
  await new Promise((yes, no) => server.once("error", no).listen(0, "127.0.0.1", yes));
  return { origin: "http://127.0.0.1:" + server.address().port, close: () => server.close() };
}

async function verifyPage(browser, origin, route, check) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  try {
    await page.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
    await page.goto(origin + route);
    return await check(page);
  } finally {
    await page.close();
  }
}

const simple = "title URL contract\nAlice -> Bob: hello";
const unicode = "title 嵌入演示\nAlice -> Bob: café 👋";
const samples = {
  default: "",
  base64: "?code=" + encodeURIComponent(Buffer.from(simple).toString("base64")),
  gzip: "?theme=theme-dark&code=" + encodeURIComponent(gzipSync(unicode).toString("base64")),
  literal: "?code=" + encodeURIComponent(simple),
  escaped: "?code=" + encodeURIComponent(encodeURIComponent(simple)),
  brokenGzip: "?code=" + encodeURIComponent(Buffer.from([31, 139, 3, 0]).toString("base64")),
};

async function capture(browser, origin) {
  const result = {};
  result.workbench = await verifyPage(browser, origin, "/?theme=theme-dark&WIDTH_PROVIDER=canvas", async page => {
    await page.locator("#svg-container > svg").waitFor();
    await page.waitForFunction(() => window.zenUml?.code?.includes("Alice"));
    await page.locator("#view-dom").click();
    // Public code updates immediately; the DOM frame follows the debounce.
    await page.locator(".sequence-diagram").getByText("Hello Bob!", { exact: true }).waitFor();
    return page.evaluate(() => ({
      code: window.zenUml.code,
      theme: window.zenUml.theme,
      widthProvider: document.querySelector("#width-provider-toggle .menu-hint").textContent,
      view: document.querySelector("#view-dom").getAttribute("aria-pressed"),
      accessibility: document.querySelector(".saved-state").getAttribute("aria-label"),
      svg: document.querySelector("#svg-container > svg").outerHTML,
      text: document.querySelector(".sequence-diagram").textContent,
    }));
  });
  for (const [name, query] of Object.entries(samples)) {
    result["renderer-" + name] = await verifyPage(browser, origin, "/renderer.html" + query, async page => {
      await page.getByText("ZenUML Web Renderer Ready", { exact: true }).waitFor();
      return page.evaluate(() => ({
        code: window.zenUml.code,
        theme: window.zenUml.theme,
        text: document.querySelector(".sequence-diagram")?.textContent,
        status: [...document.querySelectorAll("#status-indicator")].map(node => node.textContent.trim()),
        color: window.zenUml.getSurface().backgroundColor,
      }));
    });
  }
  result.embed = await verifyPage(browser, origin, "/harness.html", async page => {
    const result = await page.evaluate(async code => {
      const iframe = document.createElement("iframe");
      iframe.src = "/embed.html?theme=theme-dark";
      await new Promise(resolve => {
        iframe.onload = resolve;
        document.body.append(iframe);
      });
      const request = (action, args, cmd_id) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("Embed reply timed out: " + action)), 10_000);
        const onMessage = event => {
          if (event.source !== iframe.contentWindow || event.data?.cmd_id !== cmd_id) return;
          clearTimeout(timer);
          window.removeEventListener("message", onMessage);
          resolve(event.data);
        };
        window.addEventListener("message", onMessage);
        iframe.contentWindow.postMessage({ action, args, cmd_id }, location.origin);
      });
      const render = await request("eval", { code }, "render");
      const clicks = await request("catch_clicks", {}, "clicks");
      const messages = [];
      const consoleDone = new Promise(resolve => {
        const receive = event => {
          if (event.source !== iframe.contentWindow || event.data?.action !== "console" ||
            event.data.level !== "info") return;
          messages.push(event.data);
          if (messages.length !== 2) return;
          window.removeEventListener("message", receive);
          resolve();
        };
        window.addEventListener("message", receive);
      });
      iframe.contentWindow.console.info("embed oracle message");
      iframe.contentWindow.console.info("embed oracle message");
      const { action, png, cmd_id } = await request("get_png", {}, "png");
      await Promise.race([consoleDone, new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Embed console reply timed out")), 3000))]);
      const link = iframe.contentDocument.createElement("a");
      link.href = "#oracle-link";
      link.textContent = "Oracle link";
      iframe.contentDocument.body.prepend(link);
      return { render, clicks, messages, action, png, cmd_id, code: iframe.contentWindow.zenUml.code,
        theme: iframe.contentWindow.zenUml.theme,
        text: iframe.contentDocument.querySelector(".sequence-diagram").textContent };
    }, unicode);
    await page.frameLocator("iframe").getByRole("link", { name: "Oracle link" }).click();
    result.hash = await page.locator("iframe").evaluate(iframe => iframe.contentWindow.location.hash);
    return result;
  });
  assert.equal(result.embed.hash, "#oracle-link");
  assert.deepEqual(result.embed.messages, [
    { action: "console", level: "info", args: ["embed oracle message"] },
    { action: "console", level: "info", duplicate: true },
  ]);
  assert.match(result.embed.png, /^data:image\/png;base64,/);
  result.embed.png = hash(result.embed.png);
  assert.equal(result["renderer-gzip"].code, unicode);
  assert.equal(result["renderer-literal"].code, simple);
  assert.equal(result["renderer-escaped"].code, simple);
  assert.equal(result["renderer-base64"].code, simple);
  assert.equal(result.embed.render.action, "cmd_ok");
  assert.equal(result.embed.action, "cmd_png");
  result.packageCss = await verifyPage(browser, origin, "/harness.html", async page => {
    const { styles, themes } = await page.evaluate(async () => {
      await import("/__library/zenuml.esm.mjs");
      const styles = [...document.head.querySelectorAll("style")].map(style => style.textContent).join("\n");
      const selectors = [...new Set(styles.match(/\.theme-[a-z-]+/g))].sort();
      const themes = Object.fromEntries(selectors.map(selector => {
        const host = document.createElement("div");
        host.className = "zenuml " + selector.slice(1);
        host.innerHTML = '<div class="bg-skin-frame border-skin-frame"><div class="fragment"><span class="header text-skin-fragment-header">Header</span></div></div>';
        document.body.append(host);
        const style = getComputedStyle(host);
        const vars = Object.fromEntries([...style]
          .filter(prop => prop.startsWith("--color-") || prop.startsWith("--opacity-"))
          .sort()
          .map(prop => [prop, style.getPropertyValue(prop)]));
        const frameStyle = getComputedStyle(host.firstElementChild);
        const colors = {
          frame: frameStyle.backgroundColor,
          frameBorder: frameStyle.borderTopColor,
          header: getComputedStyle(host.querySelector(".header")).color,
        };
        host.remove();
        return [selector, { vars, colors }];
      }));
      return { styles, themes };
    });
    assert(styles.length > 1_000);
    assert(Object.keys(themes).length >= 16);
    return { bytes: Buffer.byteLength(styles), sha256: hash(styles), themes };
  });
  return result;
}

function siteCss(directory) {
  return Object.fromEntries(["index.html", "renderer.html", "embed.html"].map(page => {
    const markup = fs.readFileSync(path.join(directory, page), "utf8");
    const urls = [...markup.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map(match => match[1]);
    return [page, urls.map(url => {
      const css = fs.readFileSync(path.join(directory, url));
      return { bytes: css.length, sha256: hash(css) };
    })];
  }));
}

async function main() {
  const reference = process.env.ORACLE_SITE_REFERENCE;
  const existing = reference && path.join(reference, "site-branch-point");
  const branch = existing && fs.existsSync(path.join(existing, "dist/zenuml.esm.mjs")) ? existing : branchSnapshot();
  const variants = { ...roots, branch };
  const result = {};
  const browser = await chromium.launch({ args: ["--force-color-profile=srgb"] });
  try {
    for (const [key, root] of Object.entries(variants)) {
      const cached = key !== "candidate" && reference && path.join(reference, "site-" + key);
      const ready = cached && fs.existsSync(path.join(cached, "renderer.html"));
      const site = ready ? cached : path.join(out, "site-" + key);
      if (!ready) run("bun", ["run", "build:site", "--outDir", site], root);
      const listener = await serve(site, path.join(root, "dist"));
      try {
        result[key] = await capture(browser, listener.origin);
        result[key].siteCss = siteCss(site);
        result[key].types = Object.fromEntries(["types/index.d.ts", "types/parser/index.d.ts"].map(file =>
          [file, hash(fs.readFileSync(path.join(root, file)))]));
      } finally {
        listener.close();
      }
    }
    const differences = Object.keys(result.candidate).filter(key =>
      JSON.stringify(result.candidate[key]) !== JSON.stringify(result.branch[key]));
    const inherited = Object.keys(result.branch).filter(key =>
      JSON.stringify(result.baseline[key]) !== JSON.stringify(result.branch[key]));
    save("site", { branchPoint, differences, inherited, result });
    assert.deepEqual(differences, [], "Deployed page, CSS, or declaration differs from the branch point");
  } finally {
    await browser.close();
  }
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { capture, serve, siteCss };
