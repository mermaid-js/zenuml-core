// Worker thread of measure-pool.mjs: one screenshot in, its measured items out.

import { parentPort } from "node:worker_threads";
import { measureScreenshot } from "./measure.mjs";

parentPort.on("message", async ({ id, buf, dpr, walked }) => {
  try {
    parentPort.postMessage({ id, result: await measureScreenshot(buf, dpr, walked) });
  } catch (e) {
    parentPort.postMessage({ id, error: e?.stack || String(e) });
  }
});
