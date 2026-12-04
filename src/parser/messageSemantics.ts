/** Message semantics shared by the ANTLR contexts and the Langium facade. */
type TextNode = { getFormattedText(): string };
type Endpoint = TextNode & { name?(): TextNode | null };

export const endpointName = (endpoint?: Endpoint | null) =>
  endpoint?.name?.()?.getFormattedText() || endpoint?.getFormattedText();

type SyncBody = { func(): { signature(): TextNode[] | null } | null };
export const syncSignature = (body?: SyncBody | null) =>
  body
    ?.func()
    ?.signature()
    ?.map((part) => part?.getFormattedText())
    .join(".") ?? "";

type AsyncBody = { content(): TextNode | null };
export const asyncSignature = (message: AsyncBody) =>
  message.content()?.getFormattedText() ?? "";

export const creationSignature = (parameters: string) =>
  `«${parameters || "create"}»`;

type ReturnBody = {
  asyncMessage(): AsyncBody | null;
  returnAsyncMessage(): AsyncBody | null;
  expr(): TextNode | null;
};
export const returnSignatureText = (ret: ReturnBody) =>
  ret.asyncMessage()?.content()?.getFormattedText() ??
  ret.returnAsyncMessage()?.content()?.getFormattedText() ??
  ret.expr()?.getFormattedText() ??
  "";

export const returnSignature = (ret: ReturnBody) =>
  ret.asyncMessage()?.content()?.getFormattedText() ||
  ret.returnAsyncMessage()?.content()?.getFormattedText() ||
  ret.expr()?.getFormattedText();

// Generated ANTLR classes omit the prototype methods installed at runtime.
type ContextKind = abstract new (...args: any[]) => any;

// The two parsers have different context classes, but the same ancestor walk.
export function resolveReturnTo(
  ret: any,
  {
    prog,
    message,
    creation,
  }: { prog: ContextKind; message: ContextKind; creation: ContextKind },
): string | undefined {
  const explicit = endpointName(
    ret.asyncMessage()?.to() || ret.returnAsyncMessage()?.to(),
  );
  if (explicit) return explicit;

  let ctx = ret.parentCtx.parentCtx.parentCtx;
  while (ctx && !(ctx instanceof message) && !(ctx instanceof creation)) {
    if (ctx instanceof prog) return ctx.Starter();
    ctx = ctx.parentCtx;
  }
  return (
    (ctx instanceof message
      ? endpointName(ctx.messageBody()?.fromTo()?.from())
      : undefined) || ctx.ClosestAncestorStat().Origin()
  );
}
