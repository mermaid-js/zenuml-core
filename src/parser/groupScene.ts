import { Participants } from "@/parser";
import type { HeadNode } from "./AntlrTypes";
import { isContext, type Context } from "./semantics";

function readGroup(context: Context<"GroupContext">) {
  return {
    name: context.name()?.getFormattedText() ?? "",
    members: Participants(context).Array(),
  };
}

const scenes = new WeakMap<object, ReturnType<typeof readGroup>>();

export function groupScene(context: Context<"GroupContext">) {
  let scene = scenes.get(context);
  if (!scene) {
    scene = readGroup(context);
    scenes.set(context, scene);
  }
  return scene;
}

export const groupScenes = (head: HeadNode | null | undefined) =>
  (head?.children ?? [])
    .filter((node) => isContext(node, "GroupContext"))
    .map(groupScene);
