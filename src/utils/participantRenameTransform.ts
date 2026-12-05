import sequenceParser from "@/generated-parser/sequenceParser";
import { Participants } from "@/parser";
import { checkedDslEdit, squash } from "./dslRoundTrip";
import {
  readParticipantDeclaration,
  sameDeclaration,
} from "./participantStyleTransform";
import { quoteName, spellName } from "./participantDeclaration";

const names = new Set([
  sequenceParser.ID,
  sequenceParser.CSTRING,
  sequenceParser.USTRING,
]);

// Quoted and unquoted names may have different token types, but neither can
// replace a keyword, swallow a statement or change the grammar shape.
export const treeShape = (ctx: any): string => {
  if (!ctx) return "";
  if (ctx.symbol)
    return names.has(ctx.symbol.type) ? "N" : `t${ctx.symbol.type}`;
  return `(${ctx.ruleIndex ?? ctx.constructor?.name}${(ctx.children ?? []).map(treeShape).join(",")})`;
};

export type RenameResult = { code: string; name: string } | { error: string };

const inspect = <T>(
  root: unknown,
  read: (people: ReturnType<typeof Participants>) => T,
) => {
  try {
    return read(Participants(root));
  } catch {
    return null;
  }
};

export const renameParticipantInDsl = (
  code: string,
  rootContext: any,
  oldName: string,
  newName: string,
): RenameResult => {
  const text = newName.trim().replace(/\s+/g, " ").replace(/"/g, "").trim();
  if (!text) return { error: "Name is required" };
  if (oldName.includes(":"))
    return { error: "Rename assigned participants in the code editor" };

  // These ranges address the actual identifier, not its optional `as` label.
  const people = inspect(rootContext, (people) => people);
  const positions = people?.GetNamePositions(oldName);
  if (!people || !positions?.size)
    return { error: "Not a valid participant name" };
  const before = new Set(people.Names());
  const shape = treeShape(rootContext);
  const declaration = readParticipantDeclaration(rootContext, oldName);
  let collided = false;
  const edit = checkedDslEdit(
    code,
    positions,
    new Set([spellName(text), quoteName(text)]),
    (root, sound) => {
      const after = inspect(root, (people) => people.Names());
      if (!after) return null;
      if (after.length < before.size) collided = true;
      if (!sound || after.length !== before.size || after.includes(oldName))
        return null;
      const added = after.filter((name) => !before.has(name));
      if (added.length !== 1 || squash(added[0]) !== squash(text)) return null;
      if (
        declaration &&
        !sameDeclaration(
          declaration,
          readParticipantDeclaration(root, added[0]),
        )
      )
        return null;
      return treeShape(root) === shape ? added[0] : null;
    },
  );
  if (edit) return { code: edit.code, name: edit.value };
  const stripped = squash(text);
  if (text === oldName || stripped === oldName) return { code, name: oldName };
  return {
    error:
      collided || before.has(text) || before.has(stripped)
        ? `"${text}" already exists`
        : "Not a valid participant name",
  };
};
