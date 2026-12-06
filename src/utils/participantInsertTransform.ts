import { OrderedParticipants, _STARTER_ } from "@/parser/OrderedParticipants";
import { specialCharRegex } from "@/utils/messageNormalizers";
import { headDeclarations } from "./participantStyleTransform";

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
  /** Style an already inferred participant while materializing the header. */
  materializeExisting?: boolean;
  color?: string | null;
};

const normalizeName = (text: string) => {
  let next = text.trim().replace(/\s+/g, " ");
  if (specialCharRegex.test(next)) {
    next = next.replace(/"/g, "");
    next = `"${next}"`;
    specialCharRegex.lastIndex = 0;
  }
  return next;
};

const formatParticipantDeclaration = (participant: {
  name: string;
  label?: string;
  type?: string;
  stereotype?: string;
  color?: string;
  emoji?: string;
}) => {
  const parts: string[] = [];
  if (participant.type) {
    parts.push(`@${participant.type}`);
  }
  if (participant.stereotype) {
    parts.push(`<<${participant.stereotype}>>`);
  }
  if (participant.emoji) {
    parts.push(`[${participant.emoji}]`);
  }
  parts.push(normalizeName(participant.name));
  if (participant.label && participant.label !== participant.name) {
    parts.push(`as ${normalizeName(participant.label)}`);
  }
  if (participant.color) {
    parts.push(participant.color);
  }
  return parts.join(" ");
};

type Declared = ReturnType<typeof headDeclarations>[number];

const lineEnd = (code: string, pos: number) => {
  const end = code.indexOf("\n", pos);
  return end < 0 ? code.length : end;
};

const lineStart = (code: string, pos: number) =>
  code.lastIndexOf("\n", pos - 1) + 1;

const splice = (code: string, pos: number, text: string) =>
  code.slice(0, pos) + text + code.slice(pos);

// After `pos`: on a new line when the rest of the line is blank or a comment,
// otherwise on the same line, separated by a space.
const insertAfter = (
  code: string,
  pos: number,
  lines: string[],
  indent = "",
) =>
  /^[ \t]*(\/\/.*)?$/.test(code.slice(pos, lineEnd(code, pos)))
    ? splice(
        code,
        lineEnd(code, pos),
        lines.map((line) => `\n${indent}${line}`).join(""),
      )
    : splice(code, pos, ` ${lines.join(" ")}`);

const insertBefore = (code: string, pos: number, line: string) => {
  const indent = code.slice(lineStart(code, pos), pos);
  return /^[ \t]*$/.test(indent)
    ? splice(code, pos, `${line}\n${indent}`)
    : splice(code, pos, `${line} `);
};

const indentOf = (code: string, pos: number) => {
  const indent = code.slice(lineStart(code, pos), pos);
  return /^[ \t]*$/.test(indent) ? indent : "";
};

/**
 * Writes the declarations the change needs into an existing header and keeps
 * every other header line as written. Inferred participants are declared after
 * the last declaration, so the order stays the same; a new participant that
 * goes between declared ones is placed after its left neighbour, inside its
 * group only when both neighbours share that group.
 */
const editHead = (
  code: string,
  head: any,
  declared: Declared[],
  current: Model[],
  inferred: Model[],
  newcomer: { index: number; line: string } | null,
) => {
  const find = (name?: string) =>
    name === undefined
      ? undefined
      : declared.find(({ ctx }) => sameName(ctx, name));
  const items: any[] = [
    ...(head.participant?.() ?? []),
    ...(head.group?.() ?? []),
  ];
  const last = items.sort((a, b) => b.stop.stop - a.stop.stop)[0];
  const starter = head.starterExp?.();

  let next = code;
  const appended = inferred.map(formatParticipantDeclaration);
  // An unclosed group would take the new lines in; close it first.
  if (appended.length && last?.OBRACE?.() && !last.CBRACE?.()) {
    appended.unshift("}");
  }
  if (appended.length) {
    if (!last) {
      next = splice(next, starter.start.start, `${appended.join("\n")}\n`);
    } else {
      const after = last.stop.stop + 1;
      next =
        starter && starter.start.start < lineEnd(next, after)
          ? splice(next, starter.start.start, `${appended.join("\n")}\n`)
          : insertAfter(next, after, appended);
    }
  }
  if (newcomer) {
    const right = find(current[newcomer.index]?.name)!;
    const left = find(current[newcomer.index - 1]?.name);
    if (!left) {
      const anchor = right.group ?? right.ctx;
      next = insertBefore(next, anchor.start.start, newcomer.line);
    } else if (left.group && left.group === right.group) {
      next = insertAfter(
        next,
        left.ctx.stop.stop + 1,
        [newcomer.line],
        indentOf(next, right.ctx.start.start),
      );
    } else {
      const anchor = left.group ?? left.ctx;
      next = insertAfter(next, anchor.stop.stop + 1, [newcomer.line]);
    }
  }
  return next;
};

type Model = {
  name: string;
  label?: string;
  type?: string;
  stereotype?: string;
  color?: string;
  emoji?: string;
};

const sameName = (ctx: any, name: string) => {
  const ctxName = ctx?.name()?.getFormattedText();
  return ctxName === name || ctxName === name.split(":")[1];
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
  const current: Model[] = OrderedParticipants(rootContext)
    .filter((participant) => participant.name !== _STARTER_)
    .map((participant) => ({
      name: participant.name,
      label: participant.label,
      type: participant.type,
      stereotype: participant.stereotype,
      color: participant.color,
      emoji: participant.emoji,
    }));
  const declared = headDeclarations(rootContext);
  const inferred = current.filter(
    (participant) =>
      !declared.some(({ ctx }) => sameName(ctx, participant.name)),
  );

  const declaration: Model = {
    name,
    type: type === "default" ? undefined : type,
    color: color ?? undefined,
  };
  let newcomer: { index: number; line: string } | null = null;
  if (materializeExisting) {
    const index = inferred.findIndex(
      (participant) => participant.name === name,
    );
    if (index >= 0) {
      inferred[index] = {
        ...inferred[index],
        type: declaration.type,
        color: declaration.color,
      };
    }
  } else {
    // Declared participants come first, so the new one goes among them when
    // the participant now at its index is declared.
    const right = current[insertIndex];
    const index = right ? inferred.indexOf(right) : inferred.length;
    if (index >= 0) inferred.splice(index, 0, declaration);
    else
      newcomer = {
        index: insertIndex,
        line: formatParticipantDeclaration(declaration),
      };
  }

  const head = rootContext?.head?.();
  if (head) {
    return editHead(code, head, declared, current, inferred, newcomer);
  }

  const participantLines = inferred
    .map(formatParticipantDeclaration)
    .join("\n");
  const block = rootContext?.block?.();
  const title = rootContext?.title?.();
  const insertionPoint = block
    ? block.start.start
    : title
      ? title.stop.stop + 1
      : 0;
  const prefix = code.slice(0, insertionPoint);
  const suffix = code.slice(insertionPoint);
  const separator = prefix.length > 0 && !prefix.endsWith("\n") ? "\n" : "";
  return `${prefix}${separator}${participantLines}\n${suffix}`;
};
