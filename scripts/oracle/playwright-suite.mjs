import { spawn } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";

const root = process.env.ORACLE_ROOT;
// Listen directly on an ephemeral socket, without reserving/releasing a port.
const vite = await createServer({ root, cacheDir: join(process.env.ORACLE_OUT, "vite-cache"),
  server: { host: "127.0.0.1", port: 0, strictPort: true } });
const config = join(root, "scripts", "oracle", ".playwright-" + process.pid + ".config.ts");
try {
  // Vite 6 treats zero as the default port in listen(); give Node the bound port.
  await new Promise((resolve, reject) => vite.httpServer.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = vite.httpServer.address().port;
  writeFileSync(config, `import base from "../../playwright.config";
export default { ...base, testDir: ${JSON.stringify(join(root, "tests"))},
  outputDir: process.env.ORACLE_OUT + "/playwright-results", webServer: undefined, retries: 0,
  reporter: [["list"], ["json", { outputFile: process.env.ORACLE_OUT + "/playwright.json" }]],
  use: { ...base.use, baseURL: "http://127.0.0.1:${port}" } };`);
  const code = await new Promise((resolve, reject) => {
    const child = spawn("bun", ["run", "pw:ci", "--config", config,
      "--workers", process.env.ORACLE_PW_WORKERS || "2"], { cwd: root, stdio: "inherit" });
    child.once("close", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    child.once("error", reject);
  });
  process.exitCode = code;
} finally {
  try { unlinkSync(config); } catch (e) { if (e.code !== "ENOENT") throw e; }
  await vite.close();
}
