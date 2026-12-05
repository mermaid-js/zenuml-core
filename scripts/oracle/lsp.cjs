const { spawn } = require("node:child_process");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const { isDeepStrictEqual } = require("node:util");
const { chromium } = require("playwright");
const { file, url, out, save } = require("./entries.cjs");
const { serve } = require("./browser-server.cjs");

const acceptedDifferences = require("./lsp-expected-differences.json");
const transports = ["worker", "stdio"];
const documentCases = require("./lsp-document-cases.json");
const lexicalCases = require("./lsp-lexical-cases.json");
const checks = [...documentCases, ...lexicalCases];
const silentRecovery = require("./lsp-silent-recovery-cases.json");
const spellingCases = require("./lsp-spelling-cases.json");

// This collector runs unchanged against the two public transports.
async function collect(send, subscribe, checks, workspace, silentRecovery, spellingCases) {
  let id = 0;
  const pending = new Map(), diagnostics = new Map(), registrations = [];
  const post = msg => send({ jsonrpc: "2.0", ...msg });
  subscribe(msg => {
    if (msg.method && msg.id !== undefined) {
      if (msg.method === "client/registerCapability") registrations.push(...msg.params.registrations.map(r => r.method));
      post({ id: msg.id, result: null });
    }
    else if (pending.has(msg.id)) {
      pending.get(msg.id)(msg.error ? { error: msg.error } : msg.result ?? null);
      pending.delete(msg.id);
    }
    if (msg.method === "textDocument/publishDiagnostics" && diagnostics.has(msg.params.uri)) {
      diagnostics.get(msg.params.uri)(msg.params.diagnostics);
      diagnostics.delete(msg.params.uri);
    }
  });
  const ask = (method, params) => new Promise(resolve => {
    pending.set(++id, resolve);
    post({ id, method, params });
  });
  const notify = (method, params) => post({ method, params });
  const init = await ask("initialize", { rootUri: null, processId: null,
    workspaceFolders: [{ name: "oracle", uri: workspace.root }], capabilities: {
    workspace: { didChangeWatchedFiles: { dynamicRegistration: true } },
    textDocument: { completion: { completionItem: { snippetSupport: false } },
      hover: { contentFormat: ["markdown", "plaintext"] } },
  } });
  notify("initialized", {});
  const symbols = async () => (await ask("workspace/symbol", { query: "OracleParticipant" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const lifecycle = { indexed: await symbols() };
  const uri = workspace.root + "/open.zenuml";
  const textDocument = { uri };
  const ready = new Promise(resolve => diagnostics.set(uri, resolve));
  notify("textDocument/didOpen", { textDocument: { uri, text: "OpenOracleParticipant\nOther\nOpenOracleParticipant->Other: hi", languageId: "zenuml", version: 1 } });
  await ready;
  lifecycle.open = await symbols();
  notify("textDocument/didClose", { textDocument });
  lifecycle.closed = await symbols();
  notify("workspace/didChangeWatchedFiles", { changes: [{ uri: workspace.disk, type: 3 }] });
  lifecycle.deleted = await symbols();
  notify("workspace/didChangeWatchedFiles", { changes: [{ uri: workspace.disk, type: 1 }] });
  lifecycle.created = await symbols();
  lifecycle.registrations = registrations;

  const records = [];
  for (const [i, text] of checks.entries()) {
    const uri = "file:///case" + i + ".zenuml", lines = text.split("\n");
    const textDocument = { uri };
    const at = (line, character) => ({ textDocument, position: { line, character } });
    const ready = new Promise(resolve => diagnostics.set(uri, resolve));
    notify("textDocument/didOpen", { textDocument: { uri, text, languageId: "zenuml", version: 1 } });
    const diag = await ready;
    const completion = await ask("textDocument/completion", at(lines.length - 1, lines.at(-1).length));
    const hover = await ask("textDocument/hover", at(i === 1 || i === 2 ? 1 : 0, 0));
    const symbol = await ask("textDocument/documentSymbol", { textDocument });
    const fold = await ask("textDocument/foldingRange", { textDocument });
    const target = lines.findIndex(line => /->\s*\w/.test(line));
    const definition = await ask("textDocument/definition",
      target < 0 ? at(0, 0) : at(target, /->\s*/.exec(lines[target]).index + /->\s*/.exec(lines[target])[0].length));
    records.push({ diagnostics: diag, completion, hover, symbol, fold, definition });
    notify("textDocument/didClose", { textDocument });
  }
  const editUri = "file:///oracle-edits.zenuml";
  const edited = { uri: editUri };
  const requestAt = (method, line, character, params) => ask("textDocument/" + method, {
    textDocument: edited, position: { line, character }, ...params,
  });
  const withDiagnostics = (uri, method, params) => {
    const ready = new Promise(resolve => diagnostics.set(uri, resolve));
    notify("textDocument/" + method, params);
    return ready;
  };
  const open = (uri, text) => withDiagnostics(uri, "didOpen", {
    textDocument: { uri, text, languageId: "zenuml", version: 1 },
  });
  const change = (version, contentChanges) => withDiagnostics(editUri, "didChange", {
    textDocument: { ...edited, version }, contentChanges,
  });
  const changeRange = (line, start, end, text) => ({
    range: { start: { line, character: start }, end: { line, character: end } }, text,
  });
  const atTarget = (method, params) => requestAt(method, 2, 8, params);
  const completions = () => Promise.all([0, 5, 7, 10].map(column => requestAt("completion", 2, column)));
  const hovers = () => Promise.all([0, 5, 8, 11].map(column => requestAt("hover", 2, column)));
  const edit = { initial: await open(editUri, "Alpha\nBeta\nAlpha->Beta: 😀 msg") };
  edit.references = await atTarget("references", { context: { includeDeclaration: true } });
  edit.referencesWithoutDeclaration = await atTarget("references", { context: { includeDeclaration: false } });
  edit.highlight = await atTarget("documentHighlight");
  edit.prepareRename = await atTarget("prepareRename");
  edit.rename = await atTarget("rename", { newName: "Gamma" });
  edit.renameCollision = await atTarget("rename", { newName: "Alpha" });
  edit.completions = await completions();
  edit.hovers = await hovers();
  edit.unopened = await ask("textDocument/documentSymbol", { textDocument: { uri: "file:///none.zenuml" } });
  const second = "file:///oracle-second.zenuml";
  await open(second, "AlphaSecond\nDelta\nAlphaSecond->Delta: msg");
  const workspaceOrder = () => ask("workspace/symbol", { query: "Alpha" });
  edit.orderBefore = await workspaceOrder();
  edit.replaceEmoji = await change(2, [changeRange(2, 13, 15, "ok")]);
  edit.orderAfter = await workspaceOrder();
  edit.renameIncremental = await change(3, [changeRange(1, 0, 4, "Gamma"), changeRange(2, 7, 11, "Gamma")]);
  edit.navigationAfterRename = await atTarget("definition");
  edit.referencesAfterRename = await atTarget("references", { context: { includeDeclaration: true } });
  edit.highlightAfterRename = await atTarget("documentHighlight");
  edit.prepareRenameAfterRename = await atTarget("prepareRename");
  edit.renameAfterRename = await atTarget("rename", { newName: "Next" });
  edit.hoverAfterRename = await requestAt("hover", 2, 8);
  edit.completionsAfterRename = await completions();
  edit.hoversAfterRename = await hovers();
  edit.replaceWholeDocument = await change(4, [{ text: "NewSource->Target: whole" }]);
  edit.symbolsAfterReplace = await ask("textDocument/documentSymbol", { textDocument: edited });
  const missingDiagnostics = [];
  for (const { id, source } of silentRecovery) {
    const uri = "file:///oracle-" + id + ".zenuml";
    if (id === "unfinished-if-after-edit") {
      await open(uri, source.replace("if(", ""));
      missingDiagnostics.push(await withDiagnostics(uri, "didChange", {
        textDocument: { uri, version: 2 }, contentChanges: [changeRange(6, 0, 0, "if(")],
      }));
    } else {
      missingDiagnostics.push(await open(uri, source));
    }
    notify("textDocument/didClose", { textDocument: { uri } });
  }
  const spelling = [];
  const names = (symbols) => (symbols ?? []).flatMap(({ name, children }) => [name, ...names(children)]);
  for (const { id, source } of spellingCases) {
    const uri = "file:///oracle-" + id + ".zenuml";
    const diagnostics = (await open(uri, source)).map(({ severity, message }) => ({ severity, message }));
    const symbols = names(await ask("textDocument/documentSymbol", { textDocument: { uri } }));
    spelling.push({ diagnostics, symbols });
    notify("textDocument/didClose", { textDocument: { uri } });
  }
  return { init, records, lifecycle, edit, missingDiagnostics, spelling };

}

async function stdio(arm, workspace) {
  const child = spawn(process.execPath, [file(arm, "stdio"), "--stdio"], { stdio: ["pipe", "pipe", "inherit"] });
  let timer;
  const died = new Promise((_, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => reject(new Error("stdio closed: " + (signal || code))));
    child.stdin.on("error", reject);
    timer = setTimeout(() => reject(new Error("stdio timed out")), 60_000);
  });
  try {
    const response = collect(msg => {
      const body = Buffer.from(JSON.stringify(msg));
      child.stdin.write(Buffer.concat([Buffer.from("Content-Length: " + body.length + "\r\n\r\n"), body]));
    }, receive => {
      let buffer = Buffer.alloc(0);
      child.stdout.on("data", bytes => {
        buffer = Buffer.concat([buffer, bytes]);
        while (true) {
          const split = buffer.indexOf("\r\n\r\n");
          if (split < 0) return;
          const length = Number(/Content-Length: (\d+)/i.exec(buffer.subarray(0, split).toString())[1]);
          const end = split + 4 + length;
          if (buffer.length < end) return;
          receive(JSON.parse(buffer.subarray(split + 4, end).toString()));
          buffer = buffer.subarray(end);
        }
      });
    }, checks, workspace, silentRecovery, spellingCases);
    return await Promise.race([response, died]);
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}

async function worker(browser, port, arm, workspace) {
  const page = await browser.newPage();
  try {
    await page.goto("http://127.0.0.1:" + port);
    await page.addScriptTag({ content: collect.toString() });
    return await page.evaluate(async ({ bundle, checks, workspace, silentRecovery, spellingCases }) => {
      const w = new Worker(bundle, { type: "module" });
      let timer;
      try {
        return await Promise.race([
          window.collect(msg => w.postMessage(msg), receive => w.onmessage = ({ data }) => receive(data), checks, workspace, silentRecovery, spellingCases),
          new Promise((_, reject) => {
            w.onerror = e => reject(new Error(e.message));
            timer = setTimeout(() => reject(new Error("Worker timed out")), 60_000);
          }),
        ]);
      } finally { clearTimeout(timer); w.terminate(); }
    }, { bundle: url(arm, "worker"), checks, workspace, silentRecovery, spellingCases });
  } finally { await page.close(); }
}

(async () => {
  assert.equal(checks.length, 99);
  assert.equal(lexicalCases.length, 87);
  const browser = await chromium.launch();
  const server = await serve();
  const directory = join(out, "lsp-workspace");
  mkdirSync(join(directory, "out"), { recursive: true });
  for (const [fileName, name] of [["disk.zenuml", "DiskOracleParticipant"], ["out/ignored.zenuml", "IgnoredOracleParticipant"]]) {
    writeFileSync(join(directory, fileName), `${name}\nOther\n${name}->Other: hi`);
  }
  const workspace = { root: pathToFileURL(directory).href, disk: pathToFileURL(join(directory, "disk.zenuml")).href };
  const lifecycle = {}, incremental = {}, missingDiagnostics = {}, spelling = {};
  const differences = [], wireShapeDifferences = [];
  // The only non-JSON properties in the accepted changes are leaf symbol
  // children. The published Worker sends them even when they are undefined.
  const workerShape = (field, value) => field === "symbol"
    ? value.map(({ children, ...symbol }) => ({ ...symbol, children: children && workerShape(field, children) }))
    : value;
  const compare = (entry, baseline, candidate) => {
    if (isDeepStrictEqual(baseline, candidate)) return;
    // Only JSON values can be pinned in the acceptance fixture. A Worker
    // can additionally deliver own properties whose value is undefined.
    const before = JSON.parse(JSON.stringify(baseline));
    const after = JSON.parse(JSON.stringify(candidate));
    if (isDeepStrictEqual(before, after)) {
      wireShapeDifferences.push(entry);
    } else {
      differences.push({ ...entry, baseline: before, candidate: after });
      if (entry.transport === "worker" && (!isDeepStrictEqual(workerShape(entry.field, before), baseline) ||
        !isDeepStrictEqual(workerShape(entry.field, after), candidate))) wireShapeDifferences.push(entry);
    }
  };
  try {
    for (const [transport, capture] of [["worker", arm => worker(browser, server.port, arm, workspace)], ["stdio", arm => stdio(arm, workspace)]]) {
      const [before, after] = [await capture("baseline"), await capture("candidate")];
      lifecycle[transport] = { baseline: before.lifecycle, candidate: after.lifecycle };
      incremental[transport] = { baseline: before.edit, candidate: after.edit };
      spelling[transport] = { baseline: before.spelling, candidate: after.spelling };
      missingDiagnostics[transport] = { baseline: before.missingDiagnostics, candidate: after.missingDiagnostics };
      compare({ transport, field: "initialize" }, before.init, after.init);
      for (const [i, row] of before.records.entries()) {
        for (const fold of after.records[i].fold ?? []) {
          const lastLine = checks[i].split(/\r\n|\r|\n/).length - 1;
          assert.ok(fold.startLine >= 0 && fold.startLine <= fold.endLine && fold.endLine <= lastLine, "out-of-document fold in " + transport + " case " + i);
        }
        for (const [field, value] of Object.entries(row)) {
          compare({ transport, case: i, lexical: i >= documentCases.length, source: checks[i], field },
            value, after.records[i][field]);
        }
      }
    }
    save("lsp", { documents: checks.length, lexicalBoundaries: lexicalCases.length, differences, wireShapeDifferences, lifecycle, incremental, missingDiagnostics, spelling });
    const expected = transports.flatMap(transport =>
      acceptedDifferences.map(difference => ({ transport, ...difference })),
    );
    assert.deepEqual(differences, expected, "Published LSP differs outside the accepted ANTLR changes");
    assert.deepEqual(wireShapeDifferences, [], "Published LSP changed the Worker structured-clone shape");
    for (const [transport, { baseline, candidate }] of Object.entries(incremental)) {
      assert.equal(baseline.references.length, 1, transport + " the name itself");
      assert.equal(baseline.referencesWithoutDeclaration.length, 0, transport + " references without the name itself");
      assert.equal(baseline.highlight.length, 1, transport + " the name itself as a highlight");
      assert.ok(baseline.prepareRename && Object.keys(baseline.rename.changes).length, transport + " rename target");
      assert.equal(baseline.unopened.error?.code, -32802, transport + " missing URI error");
      assert.equal(baseline.hovers.at(-1), null, transport + " hover immediately outside the name");
      assert.notDeepEqual(baseline.orderBefore, baseline.orderAfter, transport + " workspace order after changing a document");
      assert.deepEqual(candidate, baseline, transport + " navigation and incremental requests changed");
    }
    for (const [transport, { baseline, candidate }] of Object.entries(missingDiagnostics)) {
      assert.deepEqual(baseline.map(row => row.length), silentRecovery.map(row => row.baseline),
        transport + " baseline diagnostics on known silent-recovery cases");
      assert.deepEqual(candidate, silentRecovery.map(() => []), transport + " accepted diagnostic drops");
    }
    for (const [transport, { baseline, candidate }] of Object.entries(spelling)) {
      for (const [i, fixture] of spellingCases.entries()) {
        const responses = [baseline[i], candidate[i]];
        assert.deepEqual(responses.map(row => row.diagnostics.filter(d => d.severity === 1).length),
          fixture.errors, transport + " syntax error count for " + fixture.id);
        assert.deepEqual(responses, fixture.responses, transport + " spelling response for " + fixture.id);
      }
    }
    for (const [transport, { baseline, candidate }] of Object.entries(lifecycle)) {
      assert.deepEqual(candidate, baseline, transport + " workspace document lifecycle changed");
    }
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
