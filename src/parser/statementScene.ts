import type { StatNode } from "./AntlrTypes";
import { fragmentOf, type FragmentView } from "./fragmentOf";

const callRules = {
  sync: "message",
  async: "asyncMessage",
  creation: "creation",
  return: "ret",
  divider: "divider",
} as const;

type CallRules = typeof callRules;
type StatementScene =
  | {
      [K in keyof CallRules]: {
        kind: K;
        context: ReturnType<StatNode[CallRules[K]]>;
      };
    }[keyof CallRules]
  | { kind: "fragment"; fragment: FragmentView }
  | { kind: "empty" };

const scenes = new WeakMap<StatNode, StatementScene>();

/** Immutable statement selection, shared by both renderers and measurement. */
export function statementScene(stat: StatNode): StatementScene {
  const cached = scenes.get(stat);
  if (cached) return cached;
  const read = (): StatementScene => {
    for (const kind of Object.keys(callRules) as (keyof typeof callRules)[]) {
      const context = stat[callRules[kind]]();
      // `context` is the one `kind` reads; TypeScript cannot pair the two.
      if (context) return { kind, context } as StatementScene;
    }
    const fragment = fragmentOf(stat);
    return fragment ? { kind: "fragment", fragment } : { kind: "empty" };
  };
  const scene = read();
  scenes.set(stat, scene);
  return scene;
}
