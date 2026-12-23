/**
 * Parse documents in a child process under a time limit per document and a
 * memory limit for the process. A document that never returns is reported,
 * not waited for: the parent stops the child when either limit is passed.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface ParseResult {
  index: number;
  ms: number;
  heapGrowthKb: number;
  errors: number;
}

export interface Outcome {
  results: ParseResult[];
  /** Peak resident memory of a child seen by the parent, in MB. */
  peakRssMb: number;
  failure?: { index: number; document: string; reason: string };
}

function rssMb(pid: number): number {
  const ps = spawnSync("ps", ["-o", "rss=", "-p", String(pid)], {
    encoding: "utf8",
  });
  return (Number.parseInt(ps.stdout.trim(), 10) || 0) / 1024;
}

export function parseUnderLimits(
  documents: string[],
  {
    msPerDocument = 2000,
    maxRssMb = 512,
    child: script = join(__dirname, "parse-child.ts"),
  } = {},
): Promise<Outcome> {
  const file = join(mkdtempSync(join(tmpdir(), "zenuml-parse-")), "docs.json");
  writeFileSync(file, JSON.stringify(documents));
  const child = spawn(process.execPath, [script, file], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Unread output would hold back "close".
  child.stderr.resume();
  const results: ParseResult[] = [];
  let current = -1;
  let startedAt = Date.now();
  let peakRssMb = 0;
  let failure: Outcome["failure"];
  let buffered = "";
  const stop = (reason: string) => {
    if (failure) return;
    failure = { index: current, document: documents[current], reason };
    child.kill("SIGKILL");
  };
  child.stdout.on("data", (chunk: Buffer) => {
    buffered += chunk.toString();
    const lines = buffered.split("\n");
    buffered = lines.pop()!;
    for (const line of lines) {
      const [kind, index, ms, grown, errors] = line.split("\t");
      if (kind === "start") {
        current = Number(index);
        startedAt = Date.now();
      } else if (kind === "done") {
        results.push({
          index: Number(index),
          ms: Number(ms),
          heapGrowthKb: Number(grown),
          errors: Number(errors),
        });
      }
    }
  });
  const watch = setInterval(() => {
    const rss = rssMb(child.pid!);
    peakRssMb = Math.max(peakRssMb, rss);
    if (rss > maxRssMb)
      stop(`memory above ${maxRssMb} MB (${Math.round(rss)} MB)`);
    else if (current >= 0 && Date.now() - startedAt > msPerDocument)
      stop(`no result within ${msPerDocument} ms`);
  }, 20);
  return new Promise((resolve) => {
    // Not "exit": it can fire while the last lines are still in the pipe, for
    // example inside `spawnSync`, which runs the event loop in Bun 1.2.
    // "close" waits for the end of the output.
    child.on("close", (code, signal) => {
      clearInterval(watch);
      if (!failure && (code !== 0 || results.length !== documents.length))
        failure = {
          index: current,
          document: documents[current],
          reason: `child exited with ${signal ?? code}`,
        };
      resolve({ results, peakRssMb: Math.round(peakRssMb), failure });
    });
  });
}

/**
 * Every document that fails the limits. A fresh child parses each batch, and
 * the child restarts after a failure: the memory limit then measures recent
 * documents, not the prediction cache that a long-lived parser keeps filling.
 */
export async function failuresUnderLimits(
  documents: string[],
  limits?: Parameters<typeof parseUnderLimits>[1],
  batchSize = 5000,
) {
  const failures: NonNullable<Outcome["failure"]>[] = [];
  const results: ParseResult[] = [];
  let peakRssMb = 0;
  for (let from = 0; from < documents.length; ) {
    const batch = documents.slice(from, from + batchSize);
    const outcome = await parseUnderLimits(batch, limits);
    for (const r of outcome.results)
      results.push({ ...r, index: r.index + from });
    peakRssMb = Math.max(peakRssMb, outcome.peakRssMb);
    if (outcome.failure) {
      failures.push({
        ...outcome.failure,
        index: outcome.failure.index + from,
      });
      from += outcome.failure.index + 1;
    } else from += batch.length;
  }
  return { failures, results, peakRssMb };
}
