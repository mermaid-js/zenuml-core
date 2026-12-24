/**
 * Child process for the robustness check: parses each document of a JSON file
 * and prints one line per document, so the parent can tell which one is running
 * when it stops the child for time or memory.
 */
import { readFileSync } from "node:fs";
import { parse } from "../../../../src/parser/index";

const documents: string[] = JSON.parse(readFileSync(process.argv[2], "utf8"));
const out = (line: string) => process.stdout.write(line + "\n");
for (const [index, code] of documents.entries()) {
  out(`start\t${index}`);
  const heap = process.memoryUsage().heapUsed;
  const started = performance.now();
  const { errorDetails } = parse(code);
  const ms = performance.now() - started;
  const grownKb = Math.round((process.memoryUsage().heapUsed - heap) / 1024);
  out(`done\t${index}\t${ms.toFixed(2)}\t${grownKb}\t${errorDetails.length}`);
}
out("end");
