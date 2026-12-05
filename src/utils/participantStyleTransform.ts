import {
  DECLARATION_KEYS,
  parseNotWorse,
  safeParse,
  sameDeclaration,
} from "./dslRoundTrip";
import { stereotypeName, stereotypeNameRange } from "@/parser/stereotypeName";
import {
  PLAIN_PARTICIPANT_ID,
  type ParticipantDeclaration,
  printParticipantDeclaration,
} from "./participantDeclaration";

const STYLED_FIELDS = ["type", "stereotype", "label", "color"] as const;
export type ParticipantUpdates = Partial<
  Record<(typeof STYLED_FIELDS)[number], string | null>
>;

// Parse-tree text is unquoted, so quote before writing an updated token.
const quoteIfNeeded = (text: string, force = false) =>
  !force && PLAIN_PARTICIPANT_ID.test(text)
    ? text
    : `"${text.replace(/"/g, "")}"`;

export const formatParticipantDeclaration = (
  participant: Omit<ParticipantDeclaration, keyof ParticipantUpdates> &
    ParticipantUpdates,
  forceQuotes = false,
): string =>
  printParticipantDeclaration({
    ...participant,
    type: participant.type || undefined,
    color: participant.color || undefined,
    name: quoteIfNeeded(participant.name),
    stereotype: participant.stereotype
      ? quoteIfNeeded(participant.stereotype, forceQuotes)
      : undefined,
    label:
      participant.label && participant.label !== participant.name
        ? quoteIfNeeded(participant.label, forceQuotes)
        : undefined,
  });

const getParticipantCtx = (rootContext: any, name: string) => {
  const participants: any[] = rootContext?.head?.()?.participant?.() ?? [];
  return participants.find((ctx: any) => {
    const ctxName = ctx?.name()?.getFormattedText();
    return ctxName === name || ctxName === name.split(":")[1];
  });
};

export const readParticipantDeclaration = (
  rootContext: any,
  participantName: string,
) => decodeDeclaration(getParticipantCtx(rootContext, participantName));

function decodeDeclaration(ctx: any): ParticipantDeclaration | null {
  if (!ctx) return null;
  return {
    name: ctx.name()?.getFormattedText(),
    type:
      ctx.participantType?.()?.getFormattedText()?.replace("@", "") ??
      undefined,
    stereotype: stereotypeName(ctx.stereotype?.()) ?? undefined,
    emoji: ctx.emoji?.()?.name?.()?.getFormattedText() ?? undefined,
    width: ctx.width?.()?.getFormattedText() ?? undefined,
    label: ctx.label?.()?.name?.()?.getFormattedText() ?? undefined,
    color: ctx.COLOR?.()?.getText() ?? undefined,
  };
}

const rawOf = (code: string, ctx: any): string | undefined =>
  rawOfRange(code, ctx, ctx);

// Source text from the first token of `first` to the last token of `last`
// (inner whitespace included) — for multi-node spans such as `<<a  b>>`.
const rawOfRange = (code: string, first: any, last: any): string | undefined =>
  first?.start && last?.stop
    ? code.slice(first.start.start, last.stop.stop + 1)
    : undefined;

// Untouched attributes keep their original source spelling (quotes included);
// only attributes named in `updates` are re-formatted.
const buildStyle = (
  code: string,
  ctx: any,
  existing: ParticipantDeclaration,
  updates: ParticipantUpdates,
  forceQuotes: boolean,
): string => {
  const spelling = (
    field: "label" | "stereotype",
    original: () => string | undefined,
  ): string | undefined => {
    if (field in updates) {
      const value = updates[field];
      if (!value || (field === "label" && value === existing.name))
        return undefined;
      return quoteIfNeeded(value, forceQuotes);
    }
    const value = existing[field];
    return value ? (original() ?? quoteIfNeeded(value)) : undefined;
  };
  const text = printParticipantDeclaration({
    type: ("type" in updates ? updates.type : existing.type) ?? undefined,
    color: ("color" in updates ? updates.color : existing.color) ?? undefined,
    name: rawOf(code, ctx.name()) ?? quoteIfNeeded(existing.name),
    width: existing.width
      ? (rawOf(code, ctx.width?.()) ?? existing.width)
      : undefined,
    emoji: existing.emoji
      ? (rawOf(code, ctx.emoji?.()?.name?.()) ?? existing.emoji)
      : undefined,
    label: spelling("label", () => rawOf(code, ctx.label?.()?.name?.())),
    stereotype: spelling("stereotype", () =>
      rawOfRange(code, ...stereotypeNameRange(ctx.stereotype?.())),
    ),
  });
  return code.slice(0, ctx.start.start) + text + code.slice(ctx.stop.stop + 1);
};

export type StyleResult = { code: string } | { error: string };

/**
 * `setParticipantStyleInDsl` plus a round-trip check: the result must parse
 * (or not add parse errors to an already broken input) and read back as the
 * full expected declaration, so untouched attributes cannot be corrupted.
 * Values the grammar cannot carry are reported instead of written as broken DSL.
 */
export const setParticipantStyleChecked = (
  code: string,
  rootContext: any,
  participantName: string,
  updates: ParticipantUpdates,
): StyleResult => {
  const ctx = getParticipantCtx(rootContext, participantName);
  const before = decodeDeclaration(ctx);
  const base = safeParse(code);
  if (before) {
    const next: ParticipantDeclaration = { ...before };
    for (const field of STYLED_FIELDS) {
      if (field in updates) next[field] = updates[field] || undefined;
    }
    if ("label" in updates && next.label === next.name) next.label = undefined;
    for (const forceQuotes of [false, true]) {
      const candidate = buildStyle(code, ctx, before, updates, forceQuotes);
      const parsed = safeParse(candidate);
      if (!parsed || !parseNotWorse(base, parsed)) continue;
      const actual = readParticipantDeclaration(
        parsed.rootContext,
        participantName,
      );
      if (
        actual &&
        sameDeclaration(actual, next, ["name", ...DECLARATION_KEYS])
      ) {
        return { code: candidate };
      }
    }
  }
  const error =
    "stereotype" in updates && updates.stereotype
      ? "Not a valid stereotype"
      : "label" in updates && updates.label
        ? "Not a valid display name"
        : "Could not apply the change";
  return { error };
};

/** Like `setParticipantStyleChecked`, but returns the input unchanged on failure. */
export const setParticipantStyleInDsl = (
  code: string,
  rootContext: any,
  participantName: string,
  updates: ParticipantUpdates,
): string => {
  const result = setParticipantStyleChecked(
    code,
    rootContext,
    participantName,
    updates,
  );
  return "code" in result ? result.code : code;
};
