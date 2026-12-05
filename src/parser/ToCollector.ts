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
import P from "../generated-parser/sequenceParser";
import { Participants, type Position } from "./Participants";
import { stereotypeName } from "./stereotypeName";

// The generated contexts carry no types for their rule accessors.
type Ctx = any;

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

const rangeOf = (ctx: Ctx): Position | undefined =>
  ctx?.start && ctx?.stop ? [ctx.start.start, ctx.stop.stop + 1] : undefined;
const spanOf = (ctx: Ctx): Position => [ctx.start.start, ctx.stop.stop + 1];

function message(type: OwnableMessageType, ctx: Ctx): OwnableMessage {
  const from = ctx.From();
  const to = ctx.Owner();
  let signature = ctx.SignatureText();
  if (from === to && typeof ctx.Assignment === "function") {
    const assignment = ctx.Assignment();
    if (assignment) signature = `${assignment.getText()} = ${signature}`;
  }
  return { from, signature, type, to };
}

function collect(root: Ctx): Collected {
  const participants = new Participants();
  const messages: OwnableMessage[] = [];
  let groupId: string | undefined;
  // Parameters and conditions nest, and an inner exit must not re-enable
  // participant collection while the outer one is still open.
  let blind = 0;
  // Messages skip parameters only; any `)` of a parameter list ends the skip.
  let inParameters = false;
  const add = (type: OwnableMessageType, ctx: Ctx) => {
    if (!inParameters) messages.push(message(type, ctx));
  };

  const enter = (ctx: Ctx) => {
    if (ctx instanceof P.ParticipantContext) {
      if (!blind) declaration(ctx);
    } else if (ctx instanceof P.FromContext || ctx instanceof P.ToContext) {
      if (!blind) endpoint(ctx);
    } else if (ctx instanceof P.StarterContext) {
      const name = (ctx as Ctx).getFormattedText();
      // `@Starter("")` declares no starter.
      if (name) {
        participants.Add(name, {
          isStarter: true,
          position: spanOf(ctx),
          namePosition: spanOf(ctx),
        });
      }
    } else if (ctx instanceof P.CreationContext) {
      if (!blind) creation(ctx);
      add(OwnableMessageType.CreationMessage, ctx);
    } else if (ctx instanceof P.RefContext) {
      for (const name of (ctx as Ctx).Participants()) {
        participants.Add(name.getText(), {
          isStarter: false,
          position: spanOf(name),
          namePosition: spanOf(name),
        });
      }
    } else if (ctx instanceof P.ParametersContext) {
      blind++;
      inParameters = true;
    } else if (ctx instanceof P.ConditionContext) {
      blind++;
    } else if (ctx instanceof P.GroupContext) {
      // group { A } => groupId = undefined
      // group group1 { A } => groupId = "group1"
      groupId = (ctx as Ctx).name()?.getFormattedText();
    } else if (ctx instanceof P.RetContext) {
      const ret = ctx as Ctx;
      if (!ret.asyncMessage()) {
        const returnFrom = ret.From();
        if (returnFrom) participants.Add(returnFrom);
        const returnTo = ret.ReturnTo();
        if (returnTo) participants.Add(returnTo);
      }
      // The walk visits the asyncMessage/returnAsyncMessage later.
      if (!ret.asyncMessage() && !ret.returnAsyncMessage()) {
        add(OwnableMessageType.ReturnMessage, ctx);
      }
    } else if (ctx instanceof P.MessageContext) {
      add(OwnableMessageType.SyncMessage, ctx);
    } else if (ctx instanceof P.AsyncMessageContext) {
      add(OwnableMessageType.AsyncMessage, ctx);
    } else if (ctx instanceof P.ReturnAsyncMessageContext) {
      add(OwnableMessageType.ReturnMessage, ctx);
    }
  };
  const exit = (ctx: Ctx) => {
    if (ctx instanceof P.ParametersContext) {
      blind--;
      inParameters = false;
    } else if (ctx instanceof P.ConditionContext) {
      blind--;
    } else if (ctx instanceof P.GroupContext) {
      groupId = undefined;
    }
  };
  const walk = (node: Ctx) => {
    if (node.symbol) return; // a token or an error node
    enter(node);
    // Read the length each time, as ANTLR's walker does.
    const children = node.children;
    if (children) for (let i = 0; i < children.length; i++) walk(children[i]);
    exit(node);
  };

  function declaration(ctx: Ctx) {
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
  function endpoint(ctx: Ctx) {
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

  function creation(ctx: Ctx) {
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
const collected = new WeakMap<object, Collected>();

function collectedOf(context: Ctx): Collected | undefined {
  if (!context) return undefined;
  let result = collected.get(context);
  if (!result) collected.set(context, (result = collect(context)));
  return result;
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
