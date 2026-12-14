const fs = require("node:fs");
const path = require("node:path");

function entries(root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const exp = pkg.exports;
  return {
    main: exp["."].import.default,
    legacy: exp["."].require.default,
    parser: exp["./parser"].import.default,
    parserCjs: exp["./parser"].require.default,
    worker: exp["./lsp-worker"],
    stdio: exp["./lsp-server"],
    cli: pkg.bin.zenuml,
  };
}

const roots = { baseline: process.env.ORACLE_BASE, candidate: process.env.ORACLE_ROOT };
const out = process.env.ORACLE_OUT;
const file = (arm, key) => path.resolve(roots[arm], entries(roots[arm])[key]);
const url = (arm, key) => "/" + arm + "/" + entries(roots[arm])[key].replace(/^\.\//, "");

function save(name, value) {
  fs.writeFileSync(path.join(out, name + ".json"), JSON.stringify(value, null, 2) + "\n");
}
module.exports = { entries, roots, out, file, url, save };
