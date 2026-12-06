// Decoding a screenshot and sampling it for every item is the audit's only
// heavy JavaScript. On the main thread it also held up the browser protocol
// of every other pass (about 0.3 s per case, 57% of one core with three
// passes running), so the passes could not use the runner's other cores. A
// few worker threads take it instead; the code they run is measure.mjs,
// unchanged.

import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";

const workers = [];
const waiting = new Map();
let nextId = 0;

function startWorker() {
  const worker = new Worker(new URL("./measure-worker.mjs", import.meta.url));
  const slot = { worker, busy: 0 };
  worker.on("message", ({ id, result, error }) => {
    const job = waiting.get(id);
    waiting.delete(id);
    slot.busy--;
    if (error) job.reject(new Error(error));
    else job.resolve(result);
  });
  worker.on("error", (e) => {
    for (const [id, job] of waiting) {
      if (job.slot !== slot) continue;
      waiting.delete(id);
      job.reject(e);
    }
  });
  // An idle pool must not keep a script alive that does not call process.exit.
  worker.unref();
  workers.push(slot);
  return slot;
}

/** `measureScreenshot(buf, dpr, walked)` on a worker thread. */
export function measureInPool(buf, dpr, walked) {
  const size = Math.max(1, Math.min(4, availableParallelism() - 1));
  let slot = workers.find((w) => w.busy === 0);
  if (!slot && workers.length < size) slot = startWorker();
  if (!slot) slot = workers.length ? workers.reduce((a, b) => (b.busy < a.busy ? b : a)) : startWorker();
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject, slot });
    slot.busy++;
    // Copied, not transferred: the caller keeps the PNG (--shots writes it).
    slot.worker.postMessage({ id, buf, dpr, walked });
  });
}
