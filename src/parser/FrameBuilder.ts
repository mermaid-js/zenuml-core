import sequenceParser from "../generated-parser/sequenceParser";
import type { RuleContext } from "./semantics";
import { Frame, FrameStack } from "@/positioning/FrameBorder";
import { getLocalParticipantNames } from "@/positioning/LocalParticipants";
import { SINGLE_BLOCK_FRAGMENT_KINDS } from "@/positioning/vertical/StatementTypes";

const frameRules = new Set<string>([
  ...SINGLE_BLOCK_FRAGMENT_KINDS,
  "alt",
  "tcf",
  "ref",
]);

/** Reuse the same rule inventory as fragment scene extraction. */
function collectFrames(node: RuleContext, frames: FrameStack): void {
  const kind = sequenceParser.ruleNames[node.ruleIndex];
  const nested = frameRules.has(kind);
  if (nested) frames.enter(kind, getLocalParticipantNames(node));
  // A token has no children, so it adds no frame.
  for (const child of node.children ?? [])
    collectFrames(child as RuleContext, frames);
  if (nested) frames.exit();
}

class FrameBuilder {
  private orderKey: string | undefined;

  constructor(private readonly orderedParticipants: string[]) {}

  getFrame(context: RuleContext | null | undefined): Frame | null {
    if (!context) return null;
    // The frame depends only on the context's subtree and on the participant
    // order, and layout asks for the same pair many times in one render.
    let byOrder = framesOf.get(context);
    if (!byOrder) framesOf.set(context, (byOrder = new Map()));
    const order = (this.orderKey ??= JSON.stringify(this.orderedParticipants));
    let frame = byOrder.get(order);
    if (frame === undefined) {
      frame = this.buildFrame(context);
      byOrder.set(order, frame);
    }
    return frame;
  }

  private buildFrame(context: RuleContext): Frame | null {
    // Each call starts a new walk, so a builder reused across fragments does
    // not carry frames from an earlier call into this result.
    const frames = new FrameStack(this.orderedParticipants);
    for (const child of context.children!)
      collectFrames(child as RuleContext, frames);
    return freezeFrame(frames.frame());
  }
}

// Frames per context, per participant order. A parse tree is not changed
// after parsing, so an entry stays valid for as long as its context lives.
const framesOf = new WeakMap<object, Map<string, Frame | null>>();

/** Cached frames are shared between callers, so they are read-only. */
function freezeFrame(frame: Frame | null): Frame | null {
  if (!frame) return frame;
  frame.children?.forEach(freezeFrame);
  if (frame.children) Object.freeze(frame.children);
  return Object.freeze(frame);
}

export default FrameBuilder;
