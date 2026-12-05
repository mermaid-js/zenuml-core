const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const { loadavg } = require("node:os");
const { file, save } = require("./entries.cjs");
const { summarize } = require("./render-statistics.cjs");

const document = (n) => Array.from({ length: n }, (_, i) =>
  `P${i % 50}->P${(i + 1) % 50}.m${i}(a, b) {\n  P${(i + 1) % 50}->P${i % 50}: r${i}\n}`
).join("\n");
const workloads = [
  ...[150, 750, 3000, 15000].map((lines) => ({
    name: String(lines), text: document(lines / 3),
    position: { line: 1, character: 0 }, edit: " ", burst: "x",
  })),
  { name: "200-arguments", text: "A->B.m(" + Array(200).fill("x").join(",") + ")",
    position: { line: 0, character: 7 }, edit: " ", burst: "x" },
];
const pairs = Number(process.env.ORACLE_LSP_PAIRS ?? 12);
assert(pairs >= 6 && pairs % 2 === 0, "Use an even number of at least six timing pairs");
const cases = workloads.filter((c) => !process.env.ORACLE_LSP_CASE || c.name === process.env.ORACLE_LSP_CASE);
assert(cases.length);
const criterion = "FAIL if the paired median's grouped bootstrap 95% interval is wholly above +10%; p95 is descriptive.";

function client(arm) {
  const proc = spawn(process.execPath, [file(arm, "stdio"), "--stdio"], { stdio: ["pipe", "pipe", "inherit"] });
  const handlers = new Map();
  let id = 0;
  let input = Buffer.alloc(0);
  const send = (msg) => {
    const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...msg }));
    proc.stdin.write(Buffer.concat([Buffer.from("Content-Length: " + body.length + "\r\n\r\n"), body]));
  };
  const wait = (key) => new Promise((resolve, reject) => {
    assert(!handlers.has(key));
    const timer = setTimeout(() => {
      handlers.delete(key);
      reject(new Error(arm + " timed out waiting for " + key));
    }, 300_000);
    handlers.set(key, (value, error) => {
      clearTimeout(timer);
      error ? reject(error) : resolve(value);
    });
  });
  proc.stdout.on("data", (chunk) => {
    input = Buffer.concat([input, chunk]);
    while (true) {
      const header = input.indexOf("\r\n\r\n");
      if (header < 0) return;
      const length = Number(/Content-Length: (\d+)/i.exec(input.subarray(0, header).toString())[1]);
      const end = header + 4 + length;
      if (input.length < end) return;
      const msg = JSON.parse(input.subarray(header + 4, end));
      input = input.subarray(end);
      if (msg.method && msg.id !== undefined) send({ id: msg.id, result: null });
      else {
        const diagnostic = msg.method === "textDocument/publishDiagnostics";
        const key = diagnostic ? msg.params.uri : msg.id;
        const resolve = handlers.get(key);
        if (!resolve) continue;
        handlers.delete(key);
        resolve(diagnostic ? msg.params.diagnostics : msg.result, msg.error);
      }
    }
  });
  const fail = (error) => {
    for (const resolve of handlers.values()) resolve(null, error);
    handlers.clear();
  };
  proc.on("error", fail);
  proc.on("exit", (status) => fail(new Error(arm + " exited " + status)));
  proc.stdin.on("error", fail);
  const ask = (method, params) => {
    const answer = wait(++id);
    send({ id, method, params });
    return answer;
  };
  return { ask, wait, send, close: () => proc.kill() };
}

async function open(arm, workload) {
  const c = client(arm);
  let sample = 0;
  try {
    await c.ask("initialize", { processId: null, rootUri: null, capabilities: {} });
    c.send({ method: "initialized", params: {} });
  } catch (error) { c.close(); throw error; }

  const range = { start: workload.position, end: workload.position };
  return {
    async measure() {
      const uri = `file:///timing-${++sample}.zenuml`;
      const textDocument = { uri };
      let version = 1;
      const initial = c.wait(uri);
      c.send({ method: "textDocument/didOpen",
        params: { textDocument: { uri, text: workload.text, languageId: "zenuml", version } } });
      assert.equal((await initial).length, 0, arm + " rejected the valid input");
      const change = (text) => c.send({ method: "textDocument/didChange",
        params: { textDocument: { uri, version: ++version }, contentChanges: [{ range, text }] } });
      const diagnostic = c.wait(uri);
      const start = performance.now();
      change(workload.edit);
      assert.equal((await diagnostic).length, 0, arm + " rejected the valid edit");
      const edit = performance.now() - start;
      for (let i = 0; i < 10; i++) {
        change(workload.burst);
        await sleep(30);
      }
      const beforeHover = performance.now();
      const hover = await c.ask("textDocument/hover", { textDocument, position: { line: 0, character: 0 } });
      const afterBurst = performance.now() - beforeHover;
      assert.ok(hover?.contents, arm + " failed to serve hover after the edit burst");
      c.send({ method: "textDocument/didClose", params: { textDocument } });
      return { edit, afterBurst };
    },
    close: c.close,
  };
}

(async () => {
  const startLoad = loadavg();
  const arms = ["baseline", "candidate"];
  const result = [];
  for (const workload of cases) {
    const instances = {};
    const samples = [];
    try {
      for (const arm of arms) instances[arm] = await open(arm, workload);
      for (let i = 0; i < pairs; i++) {
        const sample = {};
        for (const arm of i % 2 === 0 ? arms : [...arms].reverse()) {
          sample[arm] = await instances[arm].measure();
        }
        samples.push(sample);
      }
    } finally {
      for (const instance of Object.values(instances)) instance.close();
    }
    const edit = summarize(samples, "edit");
    const hoverAfterBurst = summarize(samples, "afterBurst");
    result.push({ case: workload.name, edit, hoverAfterBurst, samples });
    const delta = (timing) => timing.ci95.map((n) => n.toFixed(1)).join(", ");
    console.log(`${workload.name}: edit [${delta(edit)}]%, hover [${delta(hoverAfterBurst)}]%`);
  }
  save("lsp-speed", { transport: "stdio", pairs, criterion, startLoad, result });
  assert(!result.some(({ edit, hoverAfterBurst }) => edit.fail || hoverAfterBurst.fail), criterion);
})().catch((error) => { console.error(error); process.exitCode = 1; });
