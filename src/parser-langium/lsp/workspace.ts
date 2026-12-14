import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

async function list(uri: string): Promise<string[]> {
  if (!uri.startsWith("file:")) return [];
  const path = fileURLToPath(uri);
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  const children = await Promise.all(
    entries.map((entry) => {
      const name = entry.name;
      if (name.startsWith(".")) return [];
      const child = pathToFileURL(join(path, name)).href;
      if (entry.isDirectory() && name !== "node_modules" && name !== "out") {
        return list(child);
      }
      return entry.isFile() && name.endsWith(".zenuml") ? [child] : [];
    }),
  );
  return children.flat();
}

export const workspaceFiles = {
  list,
  read: (uri: string) =>
    uri.startsWith("file:") && uri.endsWith(".zenuml")
      ? readFile(new URL(uri), "utf-8").catch(() => undefined)
      : Promise.resolve(undefined),
};
