import { stereotypeName, stereotypeNameRange } from "@/parser/stereotypeName";
import { checkedDslEdit, squash } from "./dslRoundTrip";
import { tokenRange } from "./dslEdits";
import {
  type ParticipantDeclaration,
  printParticipantDeclaration,
  spellName,
} from "./participantDeclaration";

const styleKeys = ["type", "stereotype", "label", "color"] as const;
export type ParticipantUpdates = Partial<
  Record<(typeof styleKeys)[number], string | null>
>;
export type StyleResult = { code: string } | { error: string };

type DeclarationDraft = Omit<ParticipantDeclaration, keyof ParticipantUpdates> &
  ParticipantUpdates;

/** Header declarations in source order, each with its group (if any). */
export const headDeclarations = (root: any): { ctx: any; group?: any }[] => {
  const head = root?.head?.();
  return [
    ...(head?.participant?.() ?? []).map((ctx: any) => ({ ctx })),
    ...(head?.group?.() ?? []).flatMap((group: any) =>
      (group.participant?.() ?? []).map((ctx: any) => ({ ctx, group })),
    ),
  ].sort((a, b) => a.ctx.start.start - b.ctx.start.start);
};

/**
 * The header declarations of one participant that the diagram draws, in
 * source order: each one inside a group, and the first at the top level.
 * LifeLineLayer skips later top-level declarations of the same name.
 */
const declarationsOf = (root: any, name: string) => {
  let topLevel = false;
  return headDeclarations(root).filter(({ ctx, group }) => {
    const identity = ctx?.name()?.getFormattedText();
    if (identity !== name && identity !== name.split(":")[1]) return false;
    if (group) return true;
    if (topLevel) return false;
    return (topLevel = true);
  });
};

const declarationKeys = [
  "type",
  "stereotype",
  "emoji",
  "width",
  "label",
  "color",
] as const;

/**
 * The declaration an edit of `keys` changes: the first drawn declaration that
 * has one of them, so the box that shows the attribute changes. When none has
 * it yet, the first top-level declaration (the only kind read before group
 * members were), else the first declaration.
 */
const targetOf = (
  declarations: { ctx: any; group?: any }[],
  keys: readonly (keyof ParticipantDeclaration)[],
) => {
  const holder = declarations.findIndex(({ ctx }) => {
    const found = declaration(ctx);
    return keys.some((key) => found?.[key]);
  });
  if (holder >= 0) return holder;
  const topLevel = declarations.findIndex(({ group }) => !group);
  return topLevel >= 0 ? topLevel : 0;
};

function declaration(ctx: any): ParticipantDeclaration | null {
  return ctx
    ? {
        name: ctx.name()?.getFormattedText(),
        type:
          ctx.participantType?.()?.getFormattedText()?.replace("@", "") ??
          undefined,
        stereotype: stereotypeName(ctx.stereotype?.()),
        emoji: ctx.emoji?.()?.name?.()?.getFormattedText() ?? undefined,
        width: ctx.width?.()?.getFormattedText() ?? undefined,
        label: ctx.label?.()?.name?.()?.getFormattedText() ?? undefined,
        color: ctx.COLOR?.()?.getText() ?? undefined,
      }
    : null;
}

/** A participant's declared attributes, each from the first drawn declaration that has it. */
export const readParticipantDeclaration = (
  rootContext: any,
  participantName: string,
): ParticipantDeclaration | null => {
  const all = declarationsOf(rootContext, participantName).map(
    ({ ctx }) => declaration(ctx)!,
  );
  if (!all.length) return null;
  const read = { ...all[0] };
  for (const key of declarationKeys)
    read[key] = all.find((found) => found[key])?.[key] ?? read[key];
  return read;
};

export const sameDeclaration = (
  before: Partial<ParticipantDeclaration>,
  after: Partial<ParticipantDeclaration> | null,
  includeName = false,
) =>
  after &&
  (Object.keys(before) as (keyof ParticipantDeclaration)[]).every(
    (key) =>
      (key === "name" && !includeName) ||
      squash(before[key]) === squash(after[key]),
  );

export const formatParticipantDeclaration = (
  draft: DeclarationDraft,
  forceQuotes = false,
) =>
  printParticipantDeclaration({
    ...draft,
    name: spellName(draft.name),
    type: draft.type ?? undefined,
    color: draft.color ?? undefined,
    label:
      draft.label && draft.label !== draft.name
        ? spellName(draft.label, forceQuotes)
        : undefined,
    stereotype: draft.stereotype
      ? spellName(draft.stereotype, forceQuotes)
      : undefined,
  });

export const setParticipantStyleChecked = (
  code: string,
  rootContext: any,
  participantName: string,
  updates: ParticipantUpdates,
): StyleResult => {
  const declarations = declarationsOf(rootContext, participantName);
  const index = targetOf(
    declarations,
    styleKeys.filter((key) => key in updates),
  );
  const ctx = declarations[index]?.ctx;
  const before = declaration(ctx);
  if (before) {
    const next = { ...before };
    for (const key of styleKeys) {
      if (key in updates) next[key] = updates[key] || undefined;
    }
    if ("label" in updates && next.label === next.name) next.label = undefined;

    // Untouched words retain their exact source spelling, including quotes.
    const raw = (first: any, last = first) =>
      first?.start && last?.stop
        ? code.slice(first.start.start, last.stop.stop + 1)
        : undefined;
    const label = raw(ctx.label?.()?.name?.());
    const stereotype = raw(...stereotypeNameRange(ctx.stereotype?.()));
    const spell = (
      key: "label" | "stereotype",
      original: string | undefined,
      quoted: boolean,
    ) => {
      const value = next[key];
      if (!value) return undefined;
      return key in updates
        ? spellName(value, quoted)
        : (original ?? spellName(value));
    };
    const spellings = [false, true].map((quoted) =>
      printParticipantDeclaration({
        ...next,
        name: raw(ctx.name()) ?? spellName(next.name),
        label: spell("label", label, quoted),
        stereotype: spell("stereotype", stereotype, quoted),
        emoji: next.emoji && (raw(ctx.emoji?.()?.name?.()) ?? next.emoji),
        width: next.width && (raw(ctx.width?.()) ?? next.width),
      }),
    );
    const edit = checkedDslEdit(
      code,
      [tokenRange(ctx)],
      spellings,
      (root) =>
        sameDeclaration(
          next,
          declaration(declarationsOf(root, participantName)[index]?.ctx),
          true,
        ) || null,
    );
    if (edit) return { code: edit.code };
  }
  return {
    error:
      "stereotype" in updates && updates.stereotype
        ? "Not a valid stereotype"
        : "label" in updates && updates.label
          ? "Not a valid display name"
          : "Could not apply the change",
  };
};
