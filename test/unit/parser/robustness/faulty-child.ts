/**
 * Stands in for parse-child.ts in harness.spec.ts: each document names how the
 * child behaves on it. Prints the same lines as parse-child.ts.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const documents: string[] = JSON.parse(readFileSync(process.argv[2], "utf8"));
const out = (line: string) => process.stdout.write(line + "\n");
const sleep = (ms: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const held: Buffer[] = [];

for (const [index, behaviour] of documents.entries()) {
  out(`start\t${index}`);
  const done = `done\t${index}\t0\t0\t0`;
  if (behaviour === "hang") sleep(60_000);
  if (behaviour === "allocate") {
    // Bounded, so a broken memory limit fails the test and not the machine.
    for (let i = 0; i < 40; i++) held.push(Buffer.alloc(16 << 20, 1));
    sleep(60_000);
  }
  if (behaviour === "crash") process.exit(3);
  if (behaviour === "killed") process.kill(process.pid, "SIGKILL");
  if (behaviour === "stop early") process.exit(0);
  if (behaviour === "crash after the result") {
    out(done);
    process.exit(3);
  }
  if (behaviour === "late output") {
    // A process that shares stdout writes the result once this one is gone.
    spawn("/bin/sh", ["-c", `sleep 0.2; echo "${done}"`], {
      stdio: ["ignore", "inherit", "ignore"],
    }).unref();
    process.exit(0);
  }
  out(done);
}
