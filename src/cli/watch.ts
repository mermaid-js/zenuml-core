import { watch } from "node:fs";

export interface WatchHandle {
  shutdown: () => void;
}

export async function startWatchMode(
  inputs: string[],
  render: (path: string) => Promise<void>,
  watchFile: (path: string, handler: () => void) => { close(): void } = watch,
  log = (msg: string) => {
    process.stderr.write(msg + "\n");
  },
  delay = 100,
  renderMarkdown = render,
): Promise<WatchHandle> {
  async function run(input: string) {
    const time = "[" + new Date().toTimeString().slice(0, 8) + "]";
    try {
      await (/\.(?:md|markdown)$/i.test(input) ? renderMarkdown : render)(
        input,
      );
      log(`${time} Rendered ${input} -> done`);
    } catch (error) {
      log(`${time} Error: ${input}: ${(error as Error).message}`);
    }
  }

  for (const input of inputs) await run(input);
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const watchers = inputs.map((input) =>
    watchFile(input, () => {
      clearTimeout(timers.get(input));
      timers.set(
        input,
        setTimeout(() => {
          timers.delete(input);
          void run(input);
        }, delay),
      );
    }),
  );
  return {
    shutdown() {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const watcher of watchers) watcher.close();
    },
  };
}
