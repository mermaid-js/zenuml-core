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

function collect(root: Node, only?: keyof Collected): Collected {
  const wantParticipants = only !== "messages";
  const wantMessages = only !== "participants";
  const participants = new Participants();
  const messages: OwnableMessage[] = [];
  let groupId: string | undefined;
  // Parameters and conditions nest, and an inner exit must not re-enable
  // participant collection while the outer one is still open.
  let blind = 0;
  // Messages skip parameters only; any `)` of a parameter list ends the skip.
  let inParameters = false;
  const add = (type: OwnableMessageType, ctx: Messenger) => {
    if (wantMessages && !inParameters) messages.push(message(type, ctx));
  };

  const enter = (ctx: RuleContext) => {
    // Most grammar nodes have no collector action. Route by the generated
    // rule number before narrowing a node to its specific context type.
    switch (ctx.ruleIndex) {
      case Grammar.RULE_participant:
        if (wantParticipants && !blind && isContext(ctx, "ParticipantContext"))
          declaration(ctx);
        break;
      case Grammar.RULE_from:
      case Grammar.RULE_to:
        if (
          wantParticipants &&
          !blind &&
          (isContext(ctx, "FromContext") || isContext(ctx, "ToContext"))
        )
          endpoint(ctx);
        break;
      case Grammar.RULE_starter: {
        if (!wantParticipants) break;
        const name = ctx.getFormattedText();
        // `@Starter("")` declares no starter.
        if (name) {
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
          if (wantParticipants && !blind) creation(ctx);
          add(OwnableMessageType.CreationMessage, ctx);
        }
        break;
      case Grammar.RULE_ref:
        if (wantParticipants && isContext(ctx, "RefContext")) {
          for (const name of ctx.Participants()) {
            participants.Add(name.getText(), {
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
        if (wantParticipants && isContext(ctx, "GroupContext"))
          groupId = ctx.name()?.getFormattedText();
        break;
      case Grammar.RULE_ret:
        if (isContext(ctx, "RetContext")) {
          const async = ctx.asyncMessage();
          if (wantParticipants && !async) {
            const returnFrom = ctx.From();
            if (returnFrom) participants.Add(returnFrom);
            const returnTo = ctx.ReturnTo();
            if (returnTo) participants.Add(returnTo);
          }
          // The walk visits the asyncMessage/returnAsyncMessage later.
          if (wantMessages && !async && !ctx.returnAsyncMessage())
            add(OwnableMessageType.ReturnMessage, ctx);
        }
        break;
      case Grammar.RULE_message:
        if (wantMessages && isContext(ctx, "MessageContext"))
          add(OwnableMessageType.SyncMessage, ctx);
        break;
      case Grammar.RULE_asyncMessage:
        if (wantMessages && isContext(ctx, "AsyncMessageContext"))
          add(OwnableMessageType.AsyncMessage, ctx);
        break;
      case Grammar.RULE_returnAsyncMessage:
        if (wantMessages && isContext(ctx, "ReturnAsyncMessageContext"))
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
    if (!participant) return;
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
    if (!participant) return;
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
const collected = new WeakMap<Node, Partial<Collected>>();

// Layout reads both aggregates at the program root, but many fragment queries
// only need local participants or messages. Don't compute the unused aggregate.
function collectedOf<K extends keyof Collected>(context: unknown, key: K) {
  if (!context) return undefined;
  const node = context as Node;
  let result = collected.get(node);
  if (!result) collected.set(node, (result = {}));
  if (!result[key]) {
    const both = !("symbol" in node) && node.ruleIndex === Grammar.RULE_prog;
    const { participants, messages } = collect(node, both ? undefined : key);
    if (both || key === "participants") result.participants = participants;
    if (both || key === "messages") result.messages = messages;
  }
  return result[key];
}

/** Every message under `ctx`, with its sender and receiver. */
export function AllMessages(ctx: unknown): OwnableMessage[] {
  return collectedOf(ctx, "messages") ?? [];
}

const ToCollector = {
  getParticipants(context: unknown): Participants {
    return collectedOf(context, "participants") ?? new Participants();
  },
};

export default ToCollector;
