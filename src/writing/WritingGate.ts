import { Participants } from "@/parser";
import { statementTree, type IdNode } from "@/parser/identity/identityKeys";
import { reconcileList, type Signed } from "@/parser/identity/reconcile";
import { strokeMs } from "./motion";

/**
 * The writing gate (ADR 0009, Decision 1). It decides which text the
 * diagram renders for one keystroke: it holds back the line being typed
 * while that line is incomplete, and closes it when that is safe.
 *
 * It reads only the previous and the next text, never a caret API. Ported
 * from the spike's `engine.js` (branch claude/animation-improvement-spike-a9009f,
 * 7de6c3be); every rule there came from a per-key trace of the parser.
 */

export interface Edit {
  /** Line of the caret after the edit. */
  line: number;
  inserted: string;
  removed: string;
  /** The edit inserted or removed two or more line breaks (a paste). */
  bulk: boolean;
}

export interface GateContext {
  /** Participants on screen: a message to any other name is held. */
  names: ReadonlySet<string>;
  /** The dwell timer fired: release what a pause makes safe. */
  dwell: boolean;
}

/** Why a line is held; `null` when the renderer gets it. */
export type HoldReason =
  | "string"
  | "keyword"
  | "divider"
  | "assign"
  | "new-name"
  | "bare"
  | "return"
  | "arrow"
  | "target";

export interface GatedLine {
  text: string;
  reason: HoldReason | null;
}

const newlines = (s: string) => (s.match(/\n/g) || []).length;

export function locateEdit(prev: string, next: string): Edit {
  let p = 0;
  const max = Math.min(prev.length, next.length);
  while (p < max && prev[p] === next[p]) p++;
  let s = 0;
  while (s < max - p && prev[prev.length - 1 - s] === next[next.length - 1 - s])
    s++;
  const inserted = next.slice(p, next.length - s);
  const removed = prev.slice(p, prev.length - s);
  const caret = next.length - s;
  const line = next.slice(0, caret).split("\n").length - 1;
  return {
    line,
    inserted,
    removed,
    bulk: newlines(inserted) >= 2 || newlines(removed) >= 2,
  };
}

const LOOP_HEAD =
  /^(if|else\s+if|while|for|foreach|forEach|loop|section|frame|critical)\s*\(/;
const BLOCK_BARE =
  /^(if|else|while|for|foreach|forEach|loop|section|frame|critical|opt|par|try|catch|finally|group|ref|new)$/;
const KEYWORDS = [
  "if",
  "else",
  "while",
  "for",
  "foreach",
  "forEach",
  "loop",
  "section",
  "frame",
  "critical",
  "opt",
  "par",
  "try",
  "catch",
  "finally",
  "group",
  "ref",
  "new",
  "return",
  "title",
];

/** Closes every open `(` outside quotes, dropping a trailing `,` first. */
export function closeParens(s: string): string {
  let depth = 0;
  let quoted = false;
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "(") depth++;
    else if (!quoted && ch === ")") depth = Math.max(0, depth - 1);
  }
  const out = depth > 0 ? s.replace(/[\s,]+$/, "") : s;
  return out + ")".repeat(depth);
}

const oddQuotes = (s: string) => (s.match(/"/g) || []).length % 2 === 1;

const parenDepth = (s: string) => {
  let d = 0;
  let quoted = false;
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "(") d++;
    else if (!quoted && ch === ")") d--;
  }
  return d;
};

const hasOpenBrace = (s: string) => {
  let quoted = false;
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "{") return true;
  }
  return false;
};

const keywordPrefix = (s: string) =>
  s.length > 0 && KEYWORDS.some((k) => k !== s && k.startsWith(s));

/** The text the renderer gets for the line being typed. */
export function gateLine(line: string, ctx: GateContext): GatedLine {
  const indent = (line.match(/^\s*/) || [""])[0];
  const s = line.trim();
  const pass = (t: string): GatedLine => ({ text: indent + t, reason: null });
  // After the dwell, everything but a keyword or an open string is released.
  const hold = (reason: HoldReason, t = ""): GatedLine =>
    ctx.dwell && reason !== "keyword" && reason !== "string"
      ? { text: indent + closeParens(s), reason: null }
      : { text: t ? indent + t : "", reason };

  if (!s || s.startsWith("//")) return pass(s);
  if (oddQuotes(s)) {
    const open = s.lastIndexOf('"');
    if (open > 0 && /[.(]/.test(s.slice(0, open)))
      return pass(closeParens(s + '"'));
    // `"a b"->"c`: keep what the complete prefix draws instead of blanking the line.
    const prefix = s.slice(0, open).trimEnd();
    if (prefix) return gateLine(indent + prefix, ctx);
    return hold("string");
  }
  if (/^group\b/.test(s) && !/[{}]$/.test(s)) return hold("keyword");
  if (/^group\b/.test(s) && /\{.*[^}]$/.test(s)) return hold("keyword");
  if (keywordPrefix(s)) return hold("keyword");
  if (/^title\s/.test(s)) return pass(s);
  if (/^=/.test(s)) return /^==.*==$/.test(s) ? pass(s) : hold("divider");

  if (s[0] === "}") {
    const rest = s.slice(1).trim();
    if (!rest || /\{$/.test(rest)) return pass(s);
    if (/^(else\s+if|catch|section)\s*\(/.test(rest))
      return pass("} " + closeParens(rest) + " {");
    if (/^(else|finally|catch)$/.test(rest)) return pass("} " + rest + " {");
    return { text: indent + "}", reason: "keyword" };
  }
  if (LOOP_HEAD.test(s)) {
    const c = closeParens(s);
    // A head like `if(ok) { }` already has its block; a second `{` becomes an unnamed SECTION.
    return pass(hasOpenBrace(c) ? c : c + " {");
  }
  if (/^ref\s*\(/.test(s)) return pass(closeParens(s));
  if (BLOCK_BARE.test(s)) return hold("keyword");
  if (/=\s*$/.test(s) && parenDepth(s) <= 0) return hold("assign");

  // `Type name = rhs`, where a generic type may hold angle brackets
  // (`List<A> xs = `). Brackets become `_` for the match only; the
  // replacement keeps every index, so `rhs` is sliced from `s`.
  const assign = s
    .replace(/[<>]/g, "_")
    .match(/^(?:[\w$[\],]+\s+)?[\w$]+\s*=\s*(.*)$/);
  const rhs = assign ? s.slice(assign[0].length - assign[1].length) : undefined;
  const t = rhs !== undefined ? rhs : s;
  if (/^new(\s+[^\s(]*)?$/.test(t)) return hold("new-name");
  if (rhs !== undefined && /^[\w$]+$/.test(t)) return hold("bare");
  if (s === "return") return hold("return");

  const arrow = t.match(/^(\S+?)\s*-(>?)\s*([^\s:.(]*)$/);
  if (arrow) {
    if (!arrow[2] || !arrow[3]) return hold("arrow");
    return ctx.names.has(arrow[3]) ? pass(closeParens(s)) : hold("target");
  }
  // Punctuation inside quotes is part of a name: `"a:b"` alone is bare.
  const unquoted = s.replace(/"[^"]*"/g, '""');
  if (
    /[.({}:]/.test(unquoted) ||
    unquoted.includes("->") ||
    /^return\b/.test(s)
  )
    return pass(closeParens(s));
  return hold("bare");
}

/** Adds the `}` lines an unclosed block needs, after the caret line. */
export function balanceBraces(lines: string[], caretLine: number): string[] {
  let depth = 0;
  let lastOpen = -1;
  lines.forEach((l, i) => {
    let quoted = false;
    const code = l.replace(/^\s*\/\/.*$/, "");
    for (const ch of code) {
      if (ch === '"') quoted = !quoted;
      else if (!quoted && ch === "{") {
        depth++;
        lastOpen = i;
      } else if (!quoted && ch === "}") depth--;
    }
  });
  if (depth <= 0) return lines;
  const at = Math.max(caretLine, lastOpen) + 1;
  return [
    ...lines.slice(0, at),
    ...Array<string>(depth).fill("}"),
    ...lines.slice(at),
  ];
}

/** Gates the edited line of `code` and balances its braces. */
export function gate(
  code: string,
  edit: Edit,
  ctx: GateContext,
): { code: string; reason: HoldReason | null } {
  const lines = code.split("\n");
  let reason: HoldReason | null = null;
  if (!edit.bulk && edit.line < lines.length) {
    const g = gateLine(lines[edit.line], ctx);
    reason = g.reason;
    lines[edit.line] = g.text;
  }
  return { code: balanceBraces(lines, edit.line).join("\n"), reason };
}

/** A statement as the loss guard sees it: plain data, no parse context. */
export interface ShownNode extends Signed {
  children: ShownNode[];
}

const plain = (n: IdNode): ShownNode => ({
  kind: n.kind,
  label: n.label,
  children: n.children.map(plain),
});

/** What one committed frame draws, as the loss guard compares it. */
export interface Shown {
  /** Participant names; the gate holds a message to any other name. */
  names: ReadonlySet<string>;
  statements: ShownNode[];
  /** The diagram title; a title alone is a drawn frame, not an empty one. */
  title?: string;
}

export const shownOf = (root: any): Shown => ({
  names: new Set(root ? Participants(root).Names() : []),
  statements: statementTree(root).map(plain),
  title: String(root?.title?.()?.content?.() ?? ""),
});

const countGone = (olds: ShownNode[], news: ShownNode[]): number => {
  const { pairs, gone } = reconcileList(olds, news);
  const size = (n: ShownNode): number =>
    1 + n.children.reduce((sum, c) => sum + size(c), 0);
  return (
    gone.reduce((sum, n) => sum + size(n), 0) +
    pairs.reduce((sum, [o, n]) => sum + countGone(o.children, n.children), 0)
  );
};

/**
 * How many participants and statements on screen a next frame would remove
 * (ADR 0009, the loss guard). The data-level counterpart of the spike's
 * `rootsGone`, which compared the drawn SVG.
 */
export const lostElements = (shown: Shown, next: Shown): number =>
  [...shown.names].filter((name) => !next.names.has(name)).length +
  countGone(shown.statements, next.statements);

/** The loss guard keeps the last frame at most this long (ADR 0009). */
export const LOSS_HOLD_MS = 1200;
/** With no new `render()` for this long, the raw text is rendered as is. */
export const IDLE_FLUSH_MS = 1200;
/** A title line with at least one character after the keyword. */
const TITLE_TYPING = /^\s*title\s+\S/;

const EMA_ALPHA = 0.3;
const EMA_START = 180;
const EMA_MAX_GAP = 1200;
const DWELL_K = 2.5;
const DWELL_MIN = 250;
const DWELL_MAX = 500;

/** Typing tempo: an exponential moving average of the key interval. */
export class Tempo {
  private ema = EMA_START;
  private last: number | null = null;

  key(t: number) {
    if (this.last !== null) {
      const gap = t - this.last;
      if (gap > 0 && gap < EMA_MAX_GAP)
        this.ema += EMA_ALPHA * (gap - this.ema);
    }
    this.last = t;
  }

  /** Stroke time D of writing-time motion (ADR 0009, Decision 4). */
  get stroke(): number {
    return strokeMs(this.ema);
  }

  /** How long a held line waits before the gate looks at it again. */
  get dwell(): number {
    return Math.round(
      Math.min(DWELL_MAX, Math.max(DWELL_MIN, DWELL_K * this.ema)),
    );
  }
}

const isEmpty = (shown: Shown) =>
  shown.names.size === 0 &&
  shown.statements.length === 0 &&
  !shown.title?.trim();

export interface Frame {
  /** The text to render, or `null` to keep the frame on screen. */
  text: string | null;
  /** Look again after this many ms; `null` when nothing is pending. */
  wait: number | null;
}

/**
 * The gate's state for one diagram (ADR 0009, Decisions 1 and 2). Pure: the
 * caller passes the time and owns the one timer. `shownFor` maps a text to
 * what its frame draws; it parses, so the caller passes a cached parser.
 */
export class WritingGate {
  private raw = "";
  private edit: Edit = { line: 0, inserted: "", removed: "", bulk: true };
  /** Parsed lazily: with the option off, nothing reads it. */
  private shownCache: Shown | null = null;
  private shownText: string | null = null;
  private lossSince: number | null = null;
  private removedSinceCommit = false;
  private lastInput = 0;
  private readonly tempo = new Tempo();

  constructor(private readonly shownFor: (text: string) => Shown) {}

  /** The next edit is measured from `raw`; nothing is held. */
  reset(raw: string) {
    this.raw = raw;
    this.edit = { line: 0, inserted: "", removed: "", bulk: true };
    this.lossSince = null;
    this.removedSinceCommit = false;
  }

  /** One `render()` call with new raw text, at time `now`. */
  input(raw: string, now: number) {
    this.tempo.key(now);
    this.edit = locateEdit(this.raw, raw);
    this.raw = raw;
    this.lastInput = now;
    if (this.edit.removed || this.edit.bulk) this.removedSinceCommit = true;
  }

  /** Stroke time D for the current typing tempo. */
  get stroke(): number {
    return this.tempo.stroke;
  }

  /** The last edit was a paste of two or more lines: it is not gated. */
  get bulk(): boolean {
    return this.edit.bulk;
  }

  /** After this time the raw text is rendered unconditionally. */
  get idleAt(): number {
    return this.lastInput + IDLE_FLUSH_MS;
  }

  /** Whether the frame on screen is the raw text. */
  get settled(): boolean {
    return this.shownText === this.raw;
  }

  /** The first frame after the debounce. */
  frame(now: number): Frame {
    return this.offer(now, false, false);
  }

  /** The dwell timer fired: release what a pause makes safe. */
  settle(now: number): Frame {
    return this.offer(now, true, false);
  }

  /** The loss hold ran out: show the frame even if it removes something. */
  force(now: number): Frame {
    return this.offer(now, true, true);
  }

  /** Whether the loss hold for the pending frame has run out at `now`. */
  lossExpired(now: number): boolean {
    return this.lossSince !== null && now - this.lossSince >= LOSS_HOLD_MS;
  }

  /** The frame for `text` committed. */
  committed(text: string) {
    if (text !== this.shownText) this.shownCache = null;
    this.shownText = text;
    this.lossSince = null;
    this.removedSinceCommit = false;
  }

  private get shown(): Shown {
    this.shownCache ??= this.shownFor(this.shownText ?? "");
    return this.shownCache;
  }

  /** Whether `code` draws anything with the edited line left out. */
  private drawsOffEditLine(code: string): boolean {
    const lines = code.split("\n");
    if (this.edit.line < lines.length) lines[this.edit.line] = "";
    return !isEmpty(this.shownFor(lines.join("\n")));
  }

  private offer(now: number, dwell: boolean, force: boolean): Frame {
    if (now >= this.idleAt || this.edit.bulk) {
      return { text: this.raw, wait: null };
    }
    // A title is plain text: once its keyword is typed, show it as it grows.
    const editLine = this.raw.split("\n")[this.edit.line] ?? "";
    if (TITLE_TYPING.test(editLine)) {
      return { text: this.raw, wait: null };
    }
    const g = gate(this.raw, this.edit, { names: this.shown.names, dwell });
    // An empty diagram is wider than a small one: keep it until a line
    // other than the one being typed draws, or until the idle flush.
    if (isEmpty(this.shown) && !this.drawsOffEditLine(g.code)) {
      return { text: null, wait: null };
    }
    if (!force && !this.removedSinceCommit) {
      const lost = lostElements(this.shown, this.shownFor(g.code));
      if (lost > 0) {
        if (this.lossSince === null) this.lossSince = now;
        if (now - this.lossSince < LOSS_HOLD_MS) {
          return {
            text: null,
            wait: dwell
              ? this.lossSince + LOSS_HOLD_MS - now
              : this.tempo.dwell,
          };
        }
      }
    }
    this.lossSince = null;
    return {
      text: g.code,
      wait: g.reason && !dwell ? this.tempo.dwell : null,
    };
  }
}
