/**
 * The methods ZenUML installs on the generated ANTLR contexts when the parser is
 * imported: the text of a context, who sends and who receives each message,
 * its signature, and the statements a block owns. Each method is a plain
 * prototype assignment, so every context of a parse answers it.
 */
import antlr4 from "antlr4";
import sequenceLexer from "../generated-parser/sequenceLexer";
import P from "../generated-parser/sequenceParser";
import { formatText } from "@/utils/StringUtil";

// The generated contexts carry no TypeScript types for their rule accessors.
type Ctx = any;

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
const install = (ctxClass: unknown, methods: ThisType<Ctx> & object) =>
  augment<Ctx>(ctxClass, methods);

// Owner of a `new` with no type yet. It names no participant.
export const MISSING_CONSTRUCTOR = "Missing Constructor";

const endpointName = (endpoint?: Ctx) =>
  endpoint?.name?.()?.getFormattedText() || endpoint?.getFormattedText();

/** A `new` with no class name yet: no participant, no arrow, no number (#673). */
export function isNamelessCreation(ctx: Ctx): boolean {
  return !!ctx && typeof ctx.creationBody === "function" && !ctx.Constructor();
}

const isCaller = (ctx: Ctx) =>
  ctx instanceof P.MessageContext ||
  (ctx instanceof P.CreationContext && !isNamelessCreation(ctx));

// ---------------------------------------------------------------------------
// Text and comments of any context.
// ---------------------------------------------------------------------------

// A context's text is a pure function of its tokens, which are fixed once the
// document is parsed. Every walk that collects participants or messages asks
// for it, and a nested statement is walked once per enclosing statement.
const formattedTextCache = new WeakMap<object, string>();

function formattedTextOf(ctx: Ctx): string {
  const code = ctx.parser.getTokenStream().getText(ctx.getSourceInterval());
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

install(antlr4.ParserRuleContext, {
  getFormattedText() {
    let text = formattedTextCache.get(this);
    if (text === undefined) {
      text = formattedTextOf(this);
      formattedTextCache.set(this, text);
    }
    return text;
  },

  // Comment is where users have the most flexibility. The parser should make minimal assumptions about
  // the content and the style including change of line, indentation, etc.
  getComment() {
    let tokenIndex = this.start.tokenIndex;
    const channel = sequenceLexer.channelNames.indexOf("COMMENT_CHANNEL");
    // Compare the class, not its name: the published bundles minify class names.
    if (this instanceof P.BraceBlockContext) {
      tokenIndex = this.stop.tokenIndex;
    }
    const stream = this.parser.getTokenStream();
    const comments = [
      ...(stream.getHiddenTokensToLeft(tokenIndex, channel) ?? []),
    ];
    // ADR 0005: `@return` may stand on the line above its message. A comment
    // between the annotation and the message belongs to this statement too (#713).
    const ret: Ctx =
      this instanceof P.StatContext
        ? this.ret()
        : this instanceof P.RetContext
          ? this
          : null;
    // A TerminalNode at runtime; the generated typings call it a Token.
    const annotation = ret?.ANNOTATION_RET?.();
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
  },

  ClosestAncestorStat() {
    if (this instanceof P.StatContext) return this;
    let ctx = this.parentCtx;
    while (ctx && !(ctx instanceof P.StatContext)) ctx = ctx.parentCtx;
    return ctx ?? undefined;
  },

  /** This context and its ancestors, nearest first, that pass `predicate`. */
  getAncestors(predicate?: (ctx: Ctx) => boolean) {
    const ancestors: Ctx[] = !predicate || predicate(this) ? [this] : [];
    for (let ctx = this.parentCtx; ctx; ctx = ctx.parentCtx) {
      if (!predicate || predicate(ctx)) ancestors.push(ctx);
    }
    return ancestors;
  },

  Origin() {
    return this.ClosestAncestorStat()?.Origin();
  },
});

// ---------------------------------------------------------------------------
// Senders and receivers. The owner of a message is its receiver: in
// `S -> A.m1 {B.m2 {C.m3}} D->E:m4` the owners of m1..m4 are A, B, C and E.
// A statement's origin is the receiver of the nearest call around it.
// ---------------------------------------------------------------------------

install(P.ProgContext, {
  Starter() {
    return this.head()?.starterExp()?.starter()?.getFormattedText?.();
  },
  Origin() {
    return this.Starter();
  },
});

install(P.StatContext, {
  Origin() {
    for (let ctx = this.parentCtx; ctx; ctx = ctx.parentCtx) {
      if (ctx instanceof P.ProgContext) return (ctx as Ctx).Starter();
      if (isCaller(ctx)) {
        const receiver = ctx.Owner();
        if (receiver) return receiver;
      }
    }
    return undefined;
  },
});

// Owner of a message without its own target: the receiver of the call around it.
const ownerMethod = {
  Owner() {
    let caller = this.parentCtx;
    while (caller && !isCaller(caller)) caller = caller.parentCtx;
    return this.To() || caller?.Owner();
  },
} as ThisType<Ctx>;

const directEnds = {
  ProvidedFrom() {
    return endpointName(this.from());
  },
  To() {
    return endpointName(this.to());
  },
  From() {
    return this.ProvidedFrom() || this.ClosestAncestorStat()?.Origin();
  },
  SignatureText() {
    return this.content()?.getFormattedText() ?? "";
  },
  ...ownerMethod,
} as ThisType<Ctx>;
install(P.AsyncMessageContext, directEnds);
install(P.ReturnAsyncMessageContext, directEnds);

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

function assignmentOf(assignment: Ctx): Assignment | undefined {
  const assignee = assignment?.assignee();
  if (!assignee?.getFormattedText()) return undefined;
  const type = assignment.type();
  const range = (ctx: Ctx): [number, number] =>
    ctx ? [ctx.start.start, ctx.stop.stop] : [-1, -1];
  return new Assignment(
    assignee.getFormattedText(),
    type?.getFormattedText(),
    range(assignee),
    range(type),
  );
}

const blockOwner = {
  Statements() {
    return this.braceBlock()?.block()?.stat() || [];
  },
} as ThisType<Ctx>;
install(P.IfBlockContext, blockOwner);
install(P.LoopContext, blockOwner);

const call = {
  ...blockOwner,
  isCurrent(cursor: number | null | undefined) {
    try {
      if (cursor === null || cursor === undefined) return false;
      return cursor >= this.start.start && cursor <= this.Body().stop.stop + 1;
    } catch {
      return false;
    }
  },
} as ThisType<Ctx>;

install(P.MessageContext, {
  ...call,
  Body: P.MessageContext.prototype.messageBody,
  ProvidedFrom() {
    return endpointName(this.messageBody()?.fromTo?.()?.from?.());
  },
  From() {
    return this.ProvidedFrom() || this.ClosestAncestorStat()?.Origin();
  },
  To() {
    return endpointName(this.messageBody()?.fromTo()?.to());
  },
  ...ownerMethod,
  SignatureText() {
    return (
      this.messageBody()
        ?.func()
        ?.signature()
        ?.map((part: Ctx) => part?.getFormattedText())
        .join(".") ?? ""
    );
  },
  Assignment() {
    return assignmentOf(this.messageBody()!.assignment());
  },
});

install(P.CreationContext, {
  ...call,
  Body: P.CreationContext.prototype.creationBody,
  From() {
    if (this.parentCtx instanceof P.StatContext) {
      return this.ClosestAncestorStat()?.Origin();
    }
    return undefined;
  },
  Assignee() {
    return this.creationBody()?.assignment()?.assignee()?.getFormattedText();
  },
  AssigneePosition() {
    const assignee = this.creationBody()?.assignment()?.assignee();
    return assignee
      ? [assignee.start.start, assignee.stop.stop + 1]
      : undefined;
  },
  Constructor() {
    return this.creationBody()?.construct()?.getFormattedText();
  },
  Owner() {
    const type = this.Constructor();
    if (!type) return MISSING_CONSTRUCTOR;
    const assignee = this.Assignee();
    return assignee ? `${assignee}:${type}` : type;
  },
  ParametersText() {
    const params = this.creationBody()!.parameters();
    return params?.parameter()?.length > 0
      ? formatParameters(params.parameter())
      : "";
  },
  SignatureText() {
    return `«${this.ParametersText() || "create"}»`;
  },
  Assignment() {
    return assignmentOf(this.creationBody()?.assignment());
  },
});

function formatParameter(param: Ctx): string {
  const named = param.namedParameter?.();
  if (named) {
    return `${named.ID().getText()}=${named.expr()?.getFormattedText() ?? ""}`;
  }
  const declaration = param.declaration?.();
  if (declaration) {
    return `${declaration.type().getText()} ${declaration.ID().getText()}`;
  }
  return (param.expr?.() ?? param).getFormattedText();
}

function formatParameters(params: Ctx[]): string {
  return params.map(formatParameter).join(",");
}

install(P.ParametersContext, {
  getFormattedText() {
    const params = this.parameter();
    return params?.length ? formatParameters(params) : "";
  },
});

// A block lists the statements of a nameless `new` in its place (#673).
// The generated `BlockContext.stat` is a class field, so a prototype override
// would be shadowed; wrap each block as the parser creates it instead.
const parserProto = P.prototype as Ctx;
const parseBlock = parserProto.block;
parserProto.block = function (...args: unknown[]) {
  const ctx = parseBlock.apply(this, args);
  const rawStat = ctx.stat;
  ctx.stat = function (i?: number) {
    const stats = hoistNamelessCreations(rawStat.call(this));
    return i === undefined || i === null ? stats : (stats[i] ?? null);
  };
  return ctx;
};

/** Replace each nameless creation by the statements of its own body. */
function hoistNamelessCreations(stats: Ctx[]): Ctx[] {
  return stats.flatMap((stat) => {
    const creation = stat?.creation?.();
    // The body block's `stat()` is already hoisted.
    return isNamelessCreation(creation)
      ? (creation.braceBlock?.()?.block?.()?.stat?.() ?? [])
      : [stat];
  });
}

// ---------------------------------------------------------------------------
// Returns. A `return` goes back to the caller of the call it ends.
// ---------------------------------------------------------------------------

install(P.RetContext, {
  From() {
    return (
      this.asyncMessage()?.From?.() ||
      this.returnAsyncMessage()?.From?.() ||
      this.ClosestAncestorStat()?.Origin()
    );
  },
  To() {
    return this.ReturnTo();
  },
  ...ownerMethod,
  ReturnTo() {
    const explicit = endpointName(
      this.asyncMessage()?.to() || this.returnAsyncMessage()?.to(),
    );
    if (explicit) return explicit;
    let ctx = this.parentCtx.parentCtx.parentCtx;
    while (
      ctx &&
      !(ctx instanceof P.MessageContext) &&
      !(ctx instanceof P.CreationContext)
    ) {
      if (ctx instanceof P.ProgContext) return (ctx as Ctx).Starter();
      ctx = ctx.parentCtx;
    }
    return (
      (ctx instanceof P.MessageContext
        ? endpointName(ctx.messageBody()?.fromTo()?.from())
        : undefined) || ctx.ClosestAncestorStat().Origin()
    );
  },
  Signature() {
    return (
      this.asyncMessage()?.content()?.getFormattedText() ||
      this.returnAsyncMessage()?.content()?.getFormattedText() ||
      this.expr()?.getFormattedText()
    );
  },
  SignatureText() {
    return (
      this.asyncMessage()?.content()?.getFormattedText() ??
      this.returnAsyncMessage()?.content()?.getFormattedText() ??
      this.expr()?.getFormattedText() ??
      ""
    );
  },
});

// ---------------------------------------------------------------------------
// Fragments, dividers and the title.
// ---------------------------------------------------------------------------

// A name the parser made up during recovery has no source range or text.
const isSynthesizedName = (name: Ctx) =>
  !name?.start ||
  !name.stop ||
  name.stop.tokenIndex < name.start.tokenIndex ||
  name.getText() === "";

install(P.RefContext, {
  Content() {
    const first = this.name()[0];
    return isSynthesizedName(first) ? undefined : first;
  },
  Participants() {
    return this.name().slice(1) ?? [];
  },
});

/** Source range of a `ref`'s label, or `[-1, -1]` without one. */
export function labelRangeOfRef(ctx: Ctx): [number, number] {
  const content = ctx?.Content?.();
  if (!content) return [-1, -1];
  return [content.start.start, content.stop.stop];
}

install(P.DividerContext, {
  Note() {
    const formattedText = this.dividerNote()?.getFormattedText().trim();
    if (!formattedText!.startsWith("==")) {
      throw new Error("Divider note must start with ==");
    }
    return formattedText?.replace(/^=+|=+$/g, "") as string;
  },
});

install(P.TitleContext, {
  content() {
    return this.children.length < 2 ? "" : this.children[1].getText().trim();
  },
});
