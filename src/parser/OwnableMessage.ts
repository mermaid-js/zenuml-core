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

/** Pack the same owned-message record from either parser's context. */
export function ownableMessage(
  type: OwnableMessageType,
  ctx: any,
): OwnableMessage {
  const from = ctx.From();
  const to = ctx.Owner();
  let signature = ctx.SignatureText();
  if (from === to && typeof ctx.Assignment === "function") {
    const assignment = ctx.Assignment();
    if (assignment) signature = `${assignment.getText()} = ${signature}`;
  }
  return { from, signature, type, to };
}
