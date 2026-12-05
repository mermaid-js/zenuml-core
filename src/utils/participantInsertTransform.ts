import { lineBreaks, replaceDslRange, tokenRange } from "./dslEdits";
import { OrderedParticipants, _STARTER_ } from "@/parser/OrderedParticipants";
import { syncMessageNormalizer } from "./messageNormalizers";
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
  const participants: Omit<ParticipantDeclaration, "width">[] =
    OrderedParticipants(rootContext).filter(
      (person) => person.name !== _STARTER_,
    );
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
  const lines = participants
    .map(({ name, label, type, stereotype, color, emoji }) =>
      printParticipantDeclaration({
        type,
        stereotype,
        color,
        emoji,
        name: printName(name),
        label: label && label !== name ? printName(label) : undefined,
      }),
    )
    .join("\n");
  const head = rootContext?.head?.();
  if (head) {
    const starter = head.starterExp?.();
    const suffix = starter ? "\n" + code.slice(...tokenRange(starter)) : "";
    return replaceDslRange(code, ...tokenRange(head), lines + suffix);
  }

  const block = rootContext?.block?.();
  const title = rootContext?.title?.();
  const offset = block?.start.start ?? (title ? tokenRange(title)[1] : 0);
  const [before] = lineBreaks(code, offset, "");
  return replaceDslRange(code, offset, offset, before + lines + "\n");
};
