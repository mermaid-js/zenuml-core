import { lineBreaks, replaceDslRange, tokenRange } from "./dslEdits";
import { OrderedParticipants, _STARTER_ } from "@/parser/OrderedParticipants";
import { syncMessageNormalizer } from "./messageNormalizers";
import { headDeclarations } from "./participantStyleTransform";
import {
  type ParticipantDeclaration,
  printParticipantDeclaration,
} from "./participantDeclaration";

export type ParticipantInsertType =
  | "default"
  | "Actor"
  | "Boundary"
  | "Control"
  | "Entity"
  | "Database"
  | "Queue";

type InsertParticipantInput = {
  code: string;
  rootContext: any;
  insertIndex: number;
  name: string;
  type: ParticipantInsertType;
  materializeExisting?: boolean;
  color?: string | null;
};

export const insertParticipantIntoDsl = ({
  code,
  rootContext,
  insertIndex,
  name,
  type,
  materializeExisting = false,
  color,
}: InsertParticipantInput) => {
  const current: Model[] = OrderedParticipants(rootContext).filter(
    (person) => person.name !== _STARTER_,
  );
  const participants = [...current];
  const style = {
    type: type === "default" ? undefined : type,
    color: color ?? undefined,
  };
  if (materializeExisting) {
    const index = participants.findIndex((person) => person.name === name);
    if (index >= 0) participants[index] = { ...participants[index], ...style };
  } else {
    participants.splice(insertIndex, 0, { name, ...style });
  }

  const printName = (name: string) => syncMessageNormalizer(name.trim());
  const print = ({ name, label, type, stereotype, color, emoji }: Model) =>
    printParticipantDeclaration({
      type,
      stereotype,
      color,
      emoji,
      name: printName(name),
      label: label && label !== name ? printName(label) : undefined,
    });
  const head = rootContext?.head?.();
  if (head) {
    return editHead(code, head, headDeclarations(rootContext), current, {
      materialize: materializeExisting ? name : null,
      insert: materializeExisting ? null : { index: insertIndex, name },
      style,
      print,
    });
  }

  const lines = participants.map(print).join("\n");
  const block = rootContext?.block?.();
  const title = rootContext?.title?.();
  const offset = block?.start.start ?? (title ? tokenRange(title)[1] : 0);
  const [before] = lineBreaks(code, offset, "");
  return replaceDslRange(code, offset, offset, before + lines + "\n");
};

type Model = Omit<ParticipantDeclaration, "width">;

const sameName = (ctx: any, name: string) => {
  const ctxName = ctx?.name()?.getFormattedText();
  return ctxName === name || ctxName === name.split(":")[1];
};

const lineEnd = (code: string, pos: number) => {
  const end = code.indexOf("\n", pos);
  return end < 0 ? code.length : end;
};
const lineStart = (code: string, pos: number) =>
  code.lastIndexOf("\n", pos - 1) + 1;
const blankBefore = (code: string, pos: number) =>
  /^[ \t]*$/.test(code.slice(lineStart(code, pos), pos));

// On a new line when the rest of the line is blank or a comment, otherwise on
// the same line after a space.
const insertAfter = (
  code: string,
  pos: number,
  lines: string[],
  indent = "",
) =>
  /^[ \t]*(\/\/.*)?$/.test(code.slice(pos, lineEnd(code, pos)))
    ? replaceDslRange(
        code,
        lineEnd(code, pos),
        lineEnd(code, pos),
        lines.map((line) => `\n${indent}${line}`).join(""),
      )
    : replaceDslRange(code, pos, pos, ` ${lines.join(" ")}`);

/**
 * Writes the declarations the change needs into an existing header and keeps
 * every other header line as written. Inferred participants are declared after
 * the last declaration, so the order stays the same; a new participant that
 * goes between declared ones is placed after its left neighbour, inside its
 * group only when both neighbours share that group.
 */
function editHead(
  code: string,
  head: any,
  declared: { ctx: any; group?: any }[],
  current: Model[],
  change: {
    materialize: string | null;
    insert: { index: number; name: string } | null;
    style: Partial<Model>;
    print: (model: Model) => string;
  },
) {
  const find = (name?: string) =>
    name === undefined
      ? undefined
      : declared.find(({ ctx }) => sameName(ctx, name));
  const inferred = current.filter((person) => !find(person.name));
  let newcomer: string | null = null;
  if (change.materialize !== null) {
    const index = inferred.findIndex((p) => p.name === change.materialize);
    if (index >= 0) inferred[index] = { ...inferred[index], ...change.style };
  } else if (change.insert) {
    const model = { name: change.insert.name, ...change.style };
    const right = current[change.insert.index];
    const index = right ? inferred.indexOf(right) : inferred.length;
    if (index >= 0) inferred.splice(index, 0, model);
    else newcomer = change.print(model);
  }

  const items: any[] = [
    ...(head.participant?.() ?? []),
    ...(head.group?.() ?? []),
  ];
  const last = items.sort((a, b) => b.stop.stop - a.stop.stop)[0];
  const starter = head.starterExp?.();
  const appended = inferred.map(change.print);
  // An unclosed group would take the new lines in; close it first.
  if (appended.length && last?.OBRACE?.() && !last.CBRACE?.()) {
    appended.unshift("}");
  }
  let next = code;
  if (appended.length) {
    const after = last ? last.stop.stop + 1 : -1;
    next =
      !last || (starter && starter.start.start < lineEnd(next, after))
        ? replaceDslRange(
            next,
            starter.start.start,
            starter.start.start,
            `${appended.join("\n")}\n`,
          )
        : insertAfter(next, after, appended);
  }
  if (newcomer !== null) {
    const index = change.insert!.index;
    const right = find(current[index]?.name)!;
    const left = find(current[index - 1]?.name);
    if (!left) {
      const pos = (right.group ?? right.ctx).start.start;
      const indent = code.slice(lineStart(code, pos), pos);
      next = replaceDslRange(
        next,
        pos,
        pos,
        blankBefore(code, pos) ? `${newcomer}\n${indent}` : `${newcomer} `,
      );
    } else if (left.group && left.group === right.group) {
      const pos = right.ctx.start.start;
      const indent = blankBefore(code, pos)
        ? code.slice(lineStart(code, pos), pos)
        : "";
      next = insertAfter(next, left.ctx.stop.stop + 1, [newcomer], indent);
    } else {
      next = insertAfter(next, (left.group ?? left.ctx).stop.stop + 1, [
        newcomer,
      ]);
    }
  }
  return next;
}
