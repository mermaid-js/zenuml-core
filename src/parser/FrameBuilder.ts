import sequenceParserListener from "../generated-parser/sequenceParserListener";
import { Frame, FrameStack } from "@/positioning/FrameBorder";
import { getLocalParticipantNames } from "@/positioning/LocalParticipants";
import { walkRules } from "./walkRules";

class FrameBuilder extends sequenceParserListener {
  private _orderedParticipants: string[];
  private frameStack!: FrameStack;
  private orderKey: string | undefined;

  constructor(orderedParticipants: string[]) {
    super();
    this._orderedParticipants = orderedParticipants;
  }

  enterFragment(ctx: any, type: string) {
    this.frameStack.enter(type, getLocalParticipantNames(ctx));
  }

  exitFragment() {
    this.frameStack.exit();
  }

  enterTcf(ctx: any) {
    this.enterFragment(ctx, "tcf");
  }

  enterOpt(ctx: any) {
    this.enterFragment(ctx, "opt");
  }

  enterPar(ctx: any) {
    this.enterFragment(ctx, "par");
  }

  enterAlt(ctx: any) {
    this.enterFragment(ctx, "alt");
  }

  enterLoop(ctx: any) {
    this.enterFragment(ctx, "loop");
  }

  enterSection(ctx: any): void {
    this.enterFragment(ctx, "section");
  }

  enterCritical(ctx: any): void {
    this.enterFragment(ctx, "critical");
  }

  enterRef(ctx: any) {
    this.enterFragment(ctx, "ref");
  }

  exitTcf() {
    this.exitFragment();
  }
  exitOpt() {
    this.exitFragment();
  }
  exitPar() {
    this.exitFragment();
  }
  exitAlt() {
    this.exitFragment();
  }
  exitLoop() {
    this.exitFragment();
  }
  exitSection() {
    this.exitFragment();
  }
  exitCritical() {
    this.exitFragment();
  }
  exitRef() {
    this.exitFragment();
  }

  getFrame(context: any): Frame | null {
    if (!context) return null;
    // The frame depends only on the context's subtree and on the participant
    // order, and layout asks for the same pair many times in one render.
    let byOrder = framesOf.get(context);
    if (!byOrder) framesOf.set(context, (byOrder = new Map()));
    const order = (this.orderKey ??= JSON.stringify(this._orderedParticipants));
    let frame = byOrder.get(order);
    if (frame === undefined) {
      frame = this.buildFrame(context);
      byOrder.set(order, frame);
    }
    return frame;
  }

  private buildFrame(context: any): Frame | null {
    // Each call starts a new walk, so a builder reused across fragments does
    // not carry frames from an earlier call into this result.
    this.frameStack = new FrameStack(this._orderedParticipants);
    for (const child of context.children) walkRules(this, child);
    return freezeFrame(this.frameStack.frame());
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
