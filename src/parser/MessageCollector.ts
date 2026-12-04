import {
  ownableMessage,
  OwnableMessage,
  OwnableMessageType,
} from "./OwnableMessage";
import { walkRules } from "./walkRules";
import sequenceParserListener from "../generated-parser/sequenceParserListener";

export class MessageCollector extends sequenceParserListener {
  private isBlind = false;
  private ownableMessages: Array<OwnableMessage> = [];

  enterMessage = (ctx: any) =>
    this.addMessage(OwnableMessageType.SyncMessage, ctx);
  enterAsyncMessage = (ctx: any) =>
    this.addMessage(OwnableMessageType.AsyncMessage, ctx);
  enterCreation = (ctx: any) =>
    this.addMessage(OwnableMessageType.CreationMessage, ctx);
  enterReturnAsyncMessage = (ctx: any) =>
    this.addMessage(OwnableMessageType.ReturnMessage, ctx);
  enterRet = (ctx: any) => {
    if (ctx.asyncMessage() || ctx.returnAsyncMessage()) {
      // it will visit the asyncMessage/returnAsyncMessage later
      return;
    }
    this.addMessage(OwnableMessageType.ReturnMessage, ctx);
  };

  private addMessage(type: OwnableMessageType, ctx: any): void {
    if (!this.isBlind) this.ownableMessages.push(ownableMessage(type, ctx));
  }

  enterParameters() {
    this.isBlind = true;
  }

  exitParameters() {
    this.isBlind = false;
  }

  result() {
    return this.ownableMessages;
  }
}

// Tree walks are pure functions of the (immutable) parse tree, so results are
// cached per context node. Several render paths collect messages from the same
// context within a single render.
const allMessagesCache = new WeakMap<object, Array<OwnableMessage>>();

// Returns all messages grouped by owner participant
export function AllMessages(ctx: any) {
  if (!ctx) return [];
  const cached = allMessagesCache.get(ctx);
  if (cached) return cached;
  const listener = new MessageCollector();
  walkRules(listener, ctx);
  const result = listener.result();
  allMessagesCache.set(ctx, result);
  return result;
}
