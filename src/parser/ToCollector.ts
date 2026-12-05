/**
 * One walk over a parse tree collects its participants and its messages.
 *
 * Participant rules:
 * 1. Later declaration wins
 * 2. A participant declaration overwrite cannot be overwritten by To or Starter
 *
 * A name inside a call's parameters or a fragment's condition is not a
 * participant, and a message inside parameters is not drawn.
 */
import {
  isContext,
  type Context,
  type ContextOf,
  type RuleContext,
  type TerminalNode,
} from "./semantics";
import Grammar from "@/generated-parser/sequenceParser";
import { Participants, type Position } from "./Participants";
import { stereotypeName } from "./stereotypeName";

type Node = RuleContext | TerminalNode;
type Messenger = ContextOf<
  | "MessageContext"
  | "AsyncMessageContext"
  | "CreationContext"
  | "ReturnAsyncMessageContext"
  | "RetContext"
>;

export enum OwnableMessageType {
  SyncMessage = 0,
  AsyncMessage = 1,
  CreationMessage = 2,
  ReturnMessage = 3,
}

export interface OwnableMessage {
  from: string;
  to: string;
  signature: string;
  type: OwnableMessageType;
}

interface Collected {
  participants: Participants;
  messages: OwnableMessage[];
}

const rangeOf = (ctx: RuleContext | null | undefined): Position | undefined =>
  ctx?.start && ctx?.stop ? [ctx.start.start, ctx.stop.stop + 1] : undefined;
const spanOf = (ctx: RuleContext): Position => [
  ctx.start.start,
  ctx.stop.stop + 1,
];

function message(type: OwnableMessageType, ctx: Messenger): OwnableMessage {
  const from = ctx.From();
  const to = ctx.Owner();
  let signature = ctx.SignatureText();
  if (from === to && "Assignment" in ctx) {
    const assignment = ctx.Assignment();
    if (assignment) signature = `${assignment.getText()} = ${signature}`;
  }
  // The record types both ends as text; an end the source omits stays `undefined`.
  return { from: from!, signature, type, to: to! };
}

function collect(root: Node, names?: Set<string>): Collected {
  const participants = new Participants();
  const noteName = (name: string) => {
    if (!names) return false;
    if (!name) throw new Error("Participant name is required");
    names.add(name);
    return true;
  };
  const messages: OwnableMessage[] = [];
  let groupId: string | undefined;
  // Parameters and conditions nest, and an inner exit must not re-enable
  // participant collection while the outer one is still open.
  let blind = 0;
  // Messages skip parameters only; any `)` of a parameter list ends the skip.
  let inParameters = false;
  const add = (type: OwnableMessageType, ctx: Messenger) => {
    if (!names && !inParameters) messages.push(message(type, ctx));
  };

  const enter = (ctx: RuleContext) => {
    // Most grammar nodes have no collector action. Route by the generated
    // rule number before narrowing a node to its specific context type.
    switch (ctx.ruleIndex) {
      case Grammar.RULE_participant:
        if (!blind && isContext(ctx, "ParticipantContext")) declaration(ctx);
        break;
      case Grammar.RULE_from:
      case Grammar.RULE_to:
        if (
          !blind &&
          (isContext(ctx, "FromContext") || isContext(ctx, "ToContext"))
        )
          endpoint(ctx);
        break;
      case Grammar.RULE_starter: {
        const name = ctx.getFormattedText();
        // `@Starter("")` declares no starter.
        if (name && !noteName(name)) {
          participants.Add(name, {
            isStarter: true,
            position: spanOf(ctx),
            namePosition: spanOf(ctx),
          });
        }
        break;
      }
      case Grammar.RULE_creation:
        if (isContext(ctx, "CreationContext")) {
          if (!blind) creation(ctx);
          add(OwnableMessageType.CreationMessage, ctx);
        }
        break;
      case Grammar.RULE_ref:
        if (isContext(ctx, "RefContext")) {
          for (const name of ctx.Participants()) {
            const text = name.getText();
            if (noteName(text)) continue;
            participants.Add(text, {
              isStarter: false,
              position: spanOf(name),
              namePosition: spanOf(name),
            });
          }
        }
        break;
      case Grammar.RULE_parameters:
        blind++;
        inParameters = true;
        break;
      case Grammar.RULE_condition:
        blind++;
        break;
      case Grammar.RULE_group:
        // group { A } => groupId = undefined
        // group group1 { A } => groupId = "group1"
        if (isContext(ctx, "GroupContext"))
          groupId = ctx.name()?.getFormattedText();
        break;
      case Grammar.RULE_ret:
        if (isContext(ctx, "RetContext")) {
          if (!ctx.asyncMessage()) {
            const returnFrom = ctx.From();
            if (returnFrom && !noteName(returnFrom))
              participants.Add(returnFrom);
            const returnTo = ctx.ReturnTo();
            if (returnTo && !noteName(returnTo)) participants.Add(returnTo);
          }
          // The walk visits the asyncMessage/returnAsyncMessage later.
          if (!ctx.asyncMessage() && !ctx.returnAsyncMessage())
            add(OwnableMessageType.ReturnMessage, ctx);
        }
        break;
      case Grammar.RULE_message:
        if (isContext(ctx, "MessageContext"))
          add(OwnableMessageType.SyncMessage, ctx);
        break;
      case Grammar.RULE_asyncMessage:
        if (isContext(ctx, "AsyncMessageContext"))
          add(OwnableMessageType.AsyncMessage, ctx);
        break;
      case Grammar.RULE_returnAsyncMessage:
        if (isContext(ctx, "ReturnAsyncMessageContext"))
          add(OwnableMessageType.ReturnMessage, ctx);
        break;
    }
  };
  const exit = (ctx: RuleContext) => {
    if (ctx.ruleIndex === Grammar.RULE_parameters) {
      blind--;
      inParameters = false;
    } else if (ctx.ruleIndex === Grammar.RULE_condition) {
      blind--;
    } else if (ctx.ruleIndex === Grammar.RULE_group) {
      groupId = undefined;
    }
  };
  const walk = (node: Node) => {
    if ("symbol" in node) return; // a token or an error node
    enter(node);
    // Read the length each time, as ANTLR's walker does.
    const children = node.children;
    if (children) for (let i = 0; i < children.length; i++) walk(children[i]);
    exit(node);
  };

  function declaration(ctx: Context<"ParticipantContext">) {
    const type = ctx?.participantType()?.getFormattedText().replace("@", "");
    const participant = ctx?.name()?.getFormattedText();
    // A declaration still being typed (`@`, `<<S>>`, `@Actor`) has no name yet:
    // draw nothing until it does (#673).
    if (!participant || noteName(participant)) return;
    const nameCtx = ctx.name();
    const labelCtx = ctx.label && ctx.label();
    // With a label, editing it on the diagram updates the label, not the name.
    const shown = labelCtx ? labelCtx.name() : nameCtx;
    participants.Add(participant, {
      isStarter: false,
      type,
      stereotype: stereotypeName(ctx.stereotype()),
      emoji: ctx.emoji?.()?.name?.()?.getFormattedText(),
      width:
        (ctx.width && ctx.width() && Number.parseInt(ctx.width().getText())) ||
        undefined,
      groupId,
      label: labelCtx?.name()?.getFormattedText(),
      explicit: true,
      color: ctx.COLOR()?.getText(),
      comment: ctx.getComment(),
      // `start`/`end` stay undefined when neither a label nor a name node exists.
      position: [
        shown?.start.start,
        shown ? shown.stop.stop + 1 : undefined,
      ] as Position,
      namePosition: rangeOf(nameCtx),
    });
  }

  /** Both the `from` and the `to` rule contexts. */
  function endpoint(ctx: ContextOf<"FromContext" | "ToContext">) {
    const participant =
      ctx.name?.()?.getFormattedText() || ctx.getFormattedText();
    // An empty quoted name (`A->""`) names no participant: an editor that
    // auto-closes quotes produces it on the way to `A->"Bob"`.
    if (!participant || noteName(participant)) return;
    const emoji = ctx.emoji?.()?.name?.()?.getFormattedText();
    const existing = participants.Get(participant);
    const namePosition = rangeOf(ctx.name?.() ?? ctx);
    const assignee = existing?.assignee;
    // A label keeps its own position. With an assignee the participant is
    // `"${assignee}:${type}"`, e.g. `ret = new A() "ret:A".method()`; only the
    // `${type}` part is the constructor's position.
    const start = ctx.start.start;
    participants.Add(participant, {
      isStarter: false,
      emoji,
      namePosition,
      ...(existing?.label
        ? {}
        : assignee
          ? {
              position: [start + assignee.length + 2, ctx.stop.stop],
              assigneePosition: [start + 1, start + assignee.length + 1],
            }
          : { position: spanOf(ctx) }),
    });
  }

  function creation(ctx: Context<"CreationContext">) {
    const ctor = ctx?.creationBody()?.construct();
    // `new` without a class name yet declares no participant (#673).
    if (!ctor) return;
    const participant = ctx.Owner();
    if (noteName(participant)) return;
    const assignee = ctx.Assignee();
    // The constructor is a name occurrence only without an assignee: with one,
    // the participant is `assignee:Type` and the constructor spells just `Type`,
    // so an identifier rename must not rewrite it.
    const namePosition = assignee ? undefined : rangeOf(ctor);
    // Skip adding participant constructor position if label is present
    if (!participants.Get(participant)?.label) {
      participants.Add(participant, {
        isStarter: false,
        position: spanOf(ctor),
        namePosition,
        assignee,
        assigneePosition: ctx.AssigneePosition(),
      });
    } else {
      participants.Add(participant, { isStarter: false, namePosition });
    }
  }

  walk(root);
  return { participants, messages };
}

// A walk is a pure function of the (immutable) parse tree and consumers only
// read its result, so results are cached per context node.
const collected = new WeakMap<object, Collected>();

// Callers pass any part of a parse tree, typed by their own reading of it.
function collectedOf(context: unknown): Collected | undefined {
  if (!context) return undefined;
  const node = context as Node;
  let result = collected.get(node);
  if (!result) collected.set(node, (result = collect(node)));
  return result;
}

/** Layout only needs names for fragment bounds, not editable source ranges. */
export function participantNames(ctx: RuleContext): Iterable<string> {
  const cached = collected.get(ctx);
  if (cached) return cached.participants.Names();
  const names = new Set<string>();
  collect(ctx, names);
  return names;
}

/** Every message under `ctx`, with its sender and receiver. */
export function AllMessages(ctx: unknown): OwnableMessage[] {
  return collectedOf(ctx)?.messages ?? [];
}

const ToCollector = {
  getParticipants(context: unknown): Participants {
    return collectedOf(context)?.participants ?? new Participants();
  },
};

export default ToCollector;
