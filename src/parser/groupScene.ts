import { GroupContext, Participants } from "@/parser";
import type { AugmentedContext, HeadNode } from "./AntlrTypes";

function readGroup(context: InstanceType<typeof GroupContext>) {
  return {
    name: (context.name() as unknown as AugmentedContext | null)?.getFormattedText() ?? "",
    members: Participants(context).Array(),
  };
}

const scenes = new WeakMap<object, ReturnType<typeof readGroup>>();

export function groupScene(context: InstanceType<typeof GroupContext>) {
  let scene = scenes.get(context);
  if (!scene) {
    scene = readGroup(context);
    scenes.set(context, scene);
  }
  return scene;
}

export const groupScenes = (head: HeadNode | null | undefined) =>
  (head?.children ?? [])
    .filter((node) => node instanceof GroupContext)
    .map(groupScene);
