/**
 * The methods ZenUML installs on the generated ANTLR contexts when the parser is
 * imported: the text of a context, who sends and who receives each message,
 * its signature, and the statements a block owns. Each method class below is
 * copied onto its generated context class by plain prototype assignment.
 *
 * The context types are derived, not written out: `Context<"MessageContext">`
 * is the generated `MessageContext` with every rule accessor returning the
 * derived type of the context it reads, plus the methods of its class below.
 */
import antlr4 from "antlr4";
import sequenceLexer from "../generated-parser/sequenceLexer";
import P from "../generated-parser/sequenceParser";
import { formatText } from "@/utils/StringUtil";

type Generated = typeof P;
/** The name of every generated rule context class, such as `"MessageContext"`. */
export type ContextName = Extract<keyof Generated, `${string}Context`>;
type Raw<K extends ContextName> = Generated[K] extends abstract new (
  ...args: never[]
) => infer I
  ? I
  : never;
// A rule accessor is named after the rule it reads: `messageBody()`.
type RuleOf<M> = M extends string
  ? `${Capitalize<M>}Context` extends infer N extends ContextName
    ? N
    : never
  : never;
// A rule accessor keeps its generated signature with the derived context type.
// The generated code types a one-child accessor; a repeated child's accessor
// takes an optional index and is typed `any`, so its type is given here.
type Accessor<F, N extends ContextName> = F extends (
  ...args: infer A
) => unknown
  ? A extends []
    ? () => Context<N>
    : { (): Context<N>[]; (i: number): Context<N> }
  : F;
type Token = InstanceType<typeof antlr4.Token>;
export type TerminalNode = InstanceType<typeof antlr4.tree.TerminalNode>;
// A token accessor (`ID()`) is typed as returning a token, but it returns the
// terminal node that holds it.
type TokenAccessor<F> = F extends (...args: infer A) => Token
  ? (...args: A) => TerminalNode
  : F;
type Base = InstanceType<typeof antlr4.ParserRuleContext>;
// The members a generated class adds to the runtime base are its accessors.
type Lifted<K extends ContextName> = Omit<Base, keyof TreeLinks> & {
  [M in Exclude<keyof Raw<K>, keyof Base>]: [RuleOf<M>] extends [never]
    ? TokenAccessor<Raw<K>[M]>
    : Accessor<Raw<K>[M], RuleOf<M>>;
};
export interface TreeLinks {
  parentCtx: RuleContext | null;
  children:
    | (RuleContext | InstanceType<typeof antlr4.tree.TerminalNode>)[]
    | null;
}

// The installed methods as callers see them: on any context that has them.
type Exposed<T> = { [M in keyof T]: OmitThisParameter<T[M]> };

/** Any rule context, with the methods every context gets. */
export type RuleContext = Omit<Base, keyof TreeLinks> &
  TreeLinks &
  Exposed<RuleMethods>;

/** A generated context of rule `K`, as the renderer reads it. */
export type Context<K extends ContextName> = Lifted<K> &
  TreeLinks &
  (K extends keyof Installed
    ? Omit<Exposed<RuleMethods>, keyof Installed[K]> & Exposed<Installed[K]>
    : Exposed<RuleMethods>);

/** Any of the contexts of rules `K`. */
export type ContextOf<K extends ContextName> = K extends ContextName
  ? Context<K>
  : never;

interface Installed {
  ProgContext: ProgMethods;
  StatContext: StatMethods;
  AsyncMessageContext: DirectMessageMethods;
  ReturnAsyncMessageContext: DirectMessageMethods;
  MessageContext: MessageMethods;
  CreationContext: CreationMethods;
  IfBlockContext: BlockOwnerMethods;
  LoopContext: BlockOwnerMethods;
  ParametersContext: ParametersMethods;
  RetContext: RetMethods;
  RefContext: RefMethods;
  DividerContext: DividerMethods;
  TitleContext: TitleMethods;
}

/** Narrow a generated context, including its labeled grammar alternatives. */
export function isContext<K extends ContextName>(
  ctx: unknown,
  name: K,
): ctx is Context<K> {
  // The builtin returns false for non-objects despite its library typing.
  return Object.prototype.isPrototypeOf.call(P[name].prototype, ctx as object);
}

/**
 * Install `methods` on `ctxClass.prototype` by plain assignment, in key order:
 * the same as `ctxClass.prototype.X = ...`, so an installed method replaces a
 * generated one of the same name. Write methods with method syntax, never
 * arrow functions, so `this` is the context.
 */
export function augment<T>(
  ctxClass: unknown,
  methods: Partial<T> & ThisType<T>,
): void {
  Object.assign((ctxClass as { prototype: object }).prototype, methods);
}

// Copy a method class onto a generated class: plain assignment, like `augment`.
function install(
  ctxClass: { prototype: object },
  methods: { prototype: object },
) {
  const from = methods.prototype as Record<string, unknown>;
  const to = ctxClass.prototype as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(from)) {
    if (key !== "constructor") to[key] = from[key];
  }
}

// Owner of a `new` with no type yet. It names no participant.
export const MISSING_CONSTRUCTOR = "Missing Constructor";

type Endpoint = Context<"FromContext"> | Context<"ToContext">;
const endpointName = (endpoint?: Endpoint | null) =>
  endpoint?.name()?.getFormattedText() || endpoint?.getFormattedText();

/** A `new` with no class name yet: no participant, no arrow, no number (#673). */
export function isNamelessCreation(
  ctx: unknown,
): ctx is Context<"CreationContext"> {
  return isContext(ctx, "CreationContext") && !ctx.Constructor();
}

// The call whose receiver owns what is inside it: a message or a named `new`.
const isCaller = (
  ctx: unknown,
): ctx is Context<"MessageContext"> | Context<"CreationContext"> =>
  isContext(ctx, "MessageContext") ||
  (isContext(ctx, "CreationContext") && !isNamelessCreation(ctx));

// ---------------------------------------------------------------------------
// Text and comments of any context.
// ---------------------------------------------------------------------------

// A context's text is a pure function of its tokens, which are fixed once the
// document is parsed. Every walk that collects participants or messages asks
// for it, and a nested statement is walked once per enclosing statement.
const formattedTextCache = new WeakMap<object, string>();

// The token stream as the runtime implements it; its inferred JavaScript type
// lacks the hidden-token lookups and takes the interval a context reports.
interface TokenStream {
  getText(interval: ReturnType<RuleContext["getSourceInterval"]>): string;
  getHiddenTokensToLeft(index: number, channel: number): Token[] | null;
  getHiddenTokensToRight(index: number, channel: number): Token[] | null;
}
// `parser` is set by every generated context; the runtime base does not declare it.
const tokensOf = (ctx: RuleContext) =>
  (
    ctx as unknown as { parser: { getTokenStream(): TokenStream } }
  ).parser.getTokenStream();

function formattedTextOf(ctx: RuleContext): string {
  const code = tokensOf(ctx).getText(ctx.getSourceInterval());
  // remove extra quotes, spaces and new lines
  const text = formatText(code);
  // A lone unclosed string (`"Bob Sm`) is a name that is still being typed:
  // formatText only strips a closing pair, so drop the opening quote here.
  if (
    ctx.start &&
    ctx.start === ctx.stop &&
    ctx.start.type === sequenceLexer.USTRING
  ) {
    // A lone `"` stays as it is: an empty name would throw downstream.
    return text.length > 1 ? text.replace(/^"/, "") : text;
  }
  return text;
}

class RuleMethods {
  getFormattedText(this: RuleContext): string {
    let text = formattedTextCache.get(this);
    if (text === undefined) {
      text = formattedTextOf(this);
      formattedTextCache.set(this, text);
    }
    return text;
  }

  // Comment is where users have the most flexibility. The parser should make minimal assumptions about
  // the content and the style including change of line, indentation, etc.
  getComment(this: RuleContext): string | null {
    let tokenIndex = this.start.tokenIndex;
    const channel = sequenceLexer.channelNames.indexOf("COMMENT_CHANNEL");
    // Compare the class, not its name: the published bundles minify class names.
    if (isContext(this, "BraceBlockContext")) {
      tokenIndex = this.stop.tokenIndex;
    }
    const stream = tokensOf(this);
    const comments = [
      ...(stream.getHiddenTokensToLeft(tokenIndex, channel) ?? []),
    ];
    // ADR 0005: `@return` may stand on the line above its message. A comment
    // between the annotation and the message belongs to this statement too (#713).
    const ret = isContext(this, "StatContext")
      ? this.ret()
      : isContext(this, "RetContext")
        ? this
        : null;
    const annotation = ret?.ANNOTATION_RET();
    if (annotation) {
      comments.push(
        ...(stream.getHiddenTokensToRight(
          annotation.symbol.tokenIndex,
          channel,
        ) ?? []),
      );
    }
    if (comments.length === 0) return null;
    return comments
      .map((t: { text: string }) => t.text.substring(2)) // skip '//'
      .join("\n");
  }

  ClosestAncestorStat(this: RuleContext): Context<"StatContext"> | undefined {
    if (isContext(this, "StatContext")) return this;
    let ctx = this.parentCtx;
    while (ctx && !isContext(ctx, "StatContext")) ctx = ctx.parentCtx;
    return ctx ?? undefined;
  }

  /** This context and its ancestors, nearest first, that pass `predicate`. */
  getAncestors(
    this: RuleContext,
    predicate?: (ctx: RuleContext) => boolean,
  ): RuleContext[] {
    const ancestors = !predicate || predicate(this) ? [this] : [];
    for (let ctx = this.parentCtx; ctx; ctx = ctx.parentCtx) {
      if (!predicate || predicate(ctx)) ancestors.push(ctx);
    }
    return ancestors;
  }

  Origin(this: RuleContext): string | undefined {
    return this.ClosestAncestorStat()?.Origin();
  }
}
install(antlr4.ParserRuleContext, RuleMethods);

// ---------------------------------------------------------------------------
// Senders and receivers. The owner of a message is its receiver: in
// `S -> A.m1 {B.m2 {C.m3}} D->E:m4` the owners of m1..m4 are A, B, C and E.
// A statement's origin is the receiver of the nearest call around it.
// ---------------------------------------------------------------------------

class ProgMethods {
  Starter(this: Context<"ProgContext">) {
    return this.head()?.starterExp()?.starter()?.getFormattedText();
  }
  Origin(this: Context<"ProgContext">) {
    return this.Starter();
  }
}
install(P.ProgContext, ProgMethods);

class StatMethods {
  Origin(this: Context<"StatContext">): string | undefined {
    for (let ctx = this.parentCtx; ctx; ctx = ctx.parentCtx) {
      if (isContext(ctx, "ProgContext")) return ctx.Starter();
      if (isCaller(ctx)) {
        const receiver = receiverOf(ctx);
        if (receiver) return receiver;
      }
    }
    return undefined;
  }
}
install(P.StatContext, StatMethods);

const receiverOf = (
  call: Context<"MessageContext"> | Context<"CreationContext">,
): string | undefined => call.Owner();

// Owner of a message without its own target: the receiver of the call around it.
function ownerOf(message: {
  To(): string | undefined;
  parentCtx: RuleContext | null;
}) {
  const explicit = message.To();
  if (explicit) return explicit;
  let caller = message.parentCtx;
  while (caller && !isCaller(caller)) caller = caller.parentCtx;
  return caller ? receiverOf(caller) : undefined;
}

type DirectMessage =
  | Context<"AsyncMessageContext">
  | Context<"ReturnAsyncMessageContext">;

class DirectMessageMethods {
  ProvidedFrom(this: DirectMessage) {
    return endpointName(this.from());
  }
  To(this: DirectMessage) {
    return endpointName(this.to());
  }
  From(this: DirectMessage): string | undefined {
    return this.ProvidedFrom() || this.ClosestAncestorStat()?.Origin();
  }
  SignatureText(this: DirectMessage) {
    return this.content()?.getFormattedText() ?? "";
  }
  Owner(this: DirectMessage): string | undefined {
    return ownerOf(this);
  }
}
install(P.AsyncMessageContext, DirectMessageMethods);
install(P.ReturnAsyncMessageContext, DirectMessageMethods);

// ---------------------------------------------------------------------------
// Calls: sync messages and creations. A call may own a block of statements.
// ---------------------------------------------------------------------------

/** An `a:T = ` before a call: the variable, its type and their source ranges. */
export class Assignment {
  assignee: string;
  type: string;
  labelPosition: [number, number];
  assigneePosition: [number, number];
  typePosition: [number, number];

  constructor(
    assignee: string | undefined,
    type: string | undefined,
    assigneePosition: [number, number],
    typePosition: [number, number],
  ) {
    if (type && !assignee) {
      throw new Error("assignee must be defined if type is defined");
    }
    this.assignee = assignee || "";
    this.type = type || "";
    this.labelPosition = assigneePosition;
    this.assigneePosition = assigneePosition;
    this.typePosition = typePosition;
  }

  getText() {
    return [this.assignee, this.type].filter(Boolean).join(":");
  }
}

function assignmentOf(
  assignment: Context<"AssignmentContext"> | null | undefined,
): Assignment | undefined {
  const assignee = assignment?.assignee();
  if (!assignee?.getFormattedText()) return undefined;
  const type = assignment!.type();
  const range = (ctx: RuleContext | null): [number, number] =>
    ctx ? [ctx.start.start, ctx.stop.stop] : [-1, -1];
  return new Assignment(
    assignee.getFormattedText(),
    type?.getFormattedText(),
    range(assignee),
    range(type),
  );
}

type BlockOwner =
  | Context<"IfBlockContext">
  | Context<"LoopContext">
  | Context<"MessageContext">
  | Context<"CreationContext">;

class BlockOwnerMethods {
  Statements(this: BlockOwner): Context<"StatContext">[] {
    return this.braceBlock()?.block()?.stat() || [];
  }
}
install(P.IfBlockContext, BlockOwnerMethods);
install(P.LoopContext, BlockOwnerMethods);

class CallMethods extends BlockOwnerMethods {
  isCurrent(
    this: { start: Token; Body(): { stop: Token } | null },
    cursor: number | null | undefined,
  ) {
    try {
      if (cursor === null || cursor === undefined) return false;
      return cursor >= this.start.start && cursor <= this.Body()!.stop.stop + 1;
    } catch {
      return false;
    }
  }
}

class MessageMethods extends CallMethods {
  Body(this: Context<"MessageContext">) {
    return this.messageBody();
  }
  ProvidedFrom(this: Context<"MessageContext">) {
    return endpointName(this.messageBody()?.fromTo()?.from());
  }
  From(this: Context<"MessageContext">): string | undefined {
    return this.ProvidedFrom() || this.ClosestAncestorStat()?.Origin();
  }
  To(this: Context<"MessageContext">) {
    return endpointName(this.messageBody()?.fromTo()?.to());
  }
  Owner(this: Context<"MessageContext">): string | undefined {
    return ownerOf(this);
  }
  SignatureText(this: Context<"MessageContext">) {
    return (
      this.messageBody()
        ?.func()
        ?.signature()
        ?.map((part) => part?.getFormattedText())
        .join(".") ?? ""
    );
  }
  Assignment(this: Context<"MessageContext">) {
    return assignmentOf(this.messageBody()!.assignment());
  }
}
install(P.MessageContext, BlockOwnerMethods);
install(P.MessageContext, CallMethods);
install(P.MessageContext, MessageMethods);

class CreationMethods extends CallMethods {
  Body(this: Context<"CreationContext">) {
    return this.creationBody();
  }
  From(this: Context<"CreationContext">): string | undefined {
    if (isContext(this.parentCtx, "StatContext")) {
      return this.ClosestAncestorStat()?.Origin();
    }
    return undefined;
  }
  Assignee(this: Context<"CreationContext">) {
    return this.creationBody()?.assignment()?.assignee()?.getFormattedText();
  }
  AssigneePosition(
    this: Context<"CreationContext">,
  ): [number, number] | undefined {
    const assignee = this.creationBody()?.assignment()?.assignee();
    return assignee
      ? [assignee.start.start, assignee.stop.stop + 1]
      : undefined;
  }
  Constructor(this: Context<"CreationContext">) {
    return this.creationBody()?.construct()?.getFormattedText();
  }
  Owner(this: Context<"CreationContext">): string {
    const type = this.Constructor();
    if (!type) return MISSING_CONSTRUCTOR;
    const assignee = this.Assignee();
    return assignee ? `${assignee}:${type}` : type;
  }
  ParametersText(this: Context<"CreationContext">) {
    const params = this.creationBody()!.parameters();
    return params && params.parameter().length > 0
      ? formatParameters(params.parameter())
      : "";
  }
  SignatureText(this: Context<"CreationContext">) {
    return `«${this.ParametersText() || "create"}»`;
  }
  Assignment(this: Context<"CreationContext">) {
    return assignmentOf(this.creationBody()?.assignment());
  }
}
install(P.CreationContext, BlockOwnerMethods);
install(P.CreationContext, CallMethods);
install(P.CreationContext, CreationMethods);

function formatParameter(param: Context<"ParameterContext">): string {
  const named = param.namedParameter();
  if (named) {
    return `${named.ID()!.getText()}=${named.expr()?.getFormattedText() ?? ""}`;
  }
  const declaration = param.declaration();
  if (declaration) {
    return `${declaration.type()!.getText()} ${declaration.ID()!.getText()}`;
  }
  return (param.expr() ?? param).getFormattedText();
}

function formatParameters(params: Context<"ParameterContext">[]): string {
  return params.map(formatParameter).join(",");
}

class ParametersMethods {
  getFormattedText(this: Context<"ParametersContext">): string {
    const params = this.parameter();
    return params?.length ? formatParameters(params) : "";
  }
}
install(P.ParametersContext, ParametersMethods);

// A block lists the statements of a nameless `new` in its place (#673).
// The generated `BlockContext.stat` is a class field, so a prototype override
// would be shadowed; wrap each block as the parser creates it instead.
type BlockRule = (...args: unknown[]) => Context<"BlockContext">;
const parserProto = P.prototype as unknown as { block: BlockRule };
const parseBlock = parserProto.block;
parserProto.block = function (this: unknown, ...args: unknown[]) {
  const ctx = parseBlock.apply(this, args);
  const rawStat = ctx.stat as () => Context<"StatContext">[];
  ctx.stat = function (this: unknown, i?: number) {
    const stats = hoistNamelessCreations(rawStat.call(this));
    return i === undefined || i === null ? stats : (stats[i] ?? null);
  } as Context<"BlockContext">["stat"];
  return ctx;
};

/** Replace each nameless creation by the statements of its own body. */
function hoistNamelessCreations(
  stats: Context<"StatContext">[],
): Context<"StatContext">[] {
  return stats.flatMap((stat) => {
    const creation = stat?.creation();
    // The body block's `stat()` is already hoisted.
    return isNamelessCreation(creation)
      ? (creation.braceBlock()?.block()?.stat() ?? [])
      : [stat];
  });
}

// ---------------------------------------------------------------------------
// Returns. A `return` goes back to the caller of the call it ends.
// ---------------------------------------------------------------------------

class RetMethods {
  From(this: Context<"RetContext">): string | undefined {
    return (
      this.asyncMessage()?.From() ||
      this.returnAsyncMessage()?.From() ||
      this.ClosestAncestorStat()?.Origin()
    );
  }
  To(this: Context<"RetContext">): string | undefined {
    return this.ReturnTo();
  }
  Owner(this: Context<"RetContext">): string | undefined {
    return ownerOf(this);
  }
  ReturnTo(this: Context<"RetContext">): string | undefined {
    const explicit = endpointName(
      this.asyncMessage()?.to() || this.returnAsyncMessage()?.to(),
    );
    if (explicit) return explicit;
    let ctx = this.parentCtx!.parentCtx!.parentCtx;
    while (
      ctx &&
      !isContext(ctx, "MessageContext") &&
      !isContext(ctx, "CreationContext")
    ) {
      if (isContext(ctx, "ProgContext")) return ctx.Starter();
      ctx = ctx.parentCtx;
    }
    return (
      (isContext(ctx, "MessageContext")
        ? endpointName(ctx.messageBody()?.fromTo()?.from())
        : undefined) || ctx!.ClosestAncestorStat()!.Origin()
    );
  }
  Signature(this: Context<"RetContext">) {
    return (
      this.asyncMessage()?.content()?.getFormattedText() ||
      this.returnAsyncMessage()?.content()?.getFormattedText() ||
      this.expr()?.getFormattedText()
    );
  }
  SignatureText(this: Context<"RetContext">) {
    return (
      this.asyncMessage()?.content()?.getFormattedText() ??
      this.returnAsyncMessage()?.content()?.getFormattedText() ??
      this.expr()?.getFormattedText() ??
      ""
    );
  }
}
install(P.RetContext, RetMethods);

// ---------------------------------------------------------------------------
// Fragments, dividers and the title.
// ---------------------------------------------------------------------------

// A name the parser made up during recovery has no source range or text.
const isSynthesizedName = (name: Context<"NameContext"> | undefined) =>
  !name?.start ||
  !name.stop ||
  name.stop.tokenIndex < name.start.tokenIndex ||
  name.getText() === "";

class RefMethods {
  Content(this: Context<"RefContext">) {
    const first = this.name()[0];
    return isSynthesizedName(first) ? undefined : first;
  }
  Participants(this: Context<"RefContext">) {
    return this.name().slice(1) ?? [];
  }
}
install(P.RefContext, RefMethods);

/** Source range of a `ref`'s label, or `[-1, -1]` without one. */
export function labelRangeOfRef(
  ctx: Context<"RefContext"> | null | undefined,
): [number, number] {
  const content = ctx?.Content();
  if (!content) return [-1, -1];
  return [content.start.start, content.stop.stop];
}

class DividerMethods {
  Note(this: Context<"DividerContext">) {
    const formattedText = this.dividerNote()?.getFormattedText().trim();
    if (!formattedText!.startsWith("==")) {
      throw new Error("Divider note must start with ==");
    }
    return formattedText?.replace(/^=+|=+$/g, "") as string;
  }
}
install(P.DividerContext, DividerMethods);

class TitleMethods {
  content(this: Context<"TitleContext">) {
    return (this.children?.length ?? 0) < 2
      ? ""
      : this.children![1].getText().trim();
  }
}
install(P.TitleContext, TitleMethods);
