import { parse } from "@/parser";
import { applyDslEdits, type Range } from "./dslEdits";

export const squash = (text: string | undefined | null) =>
  (text ?? "").replace(/\s+/g, "");

const safeParse = (code: string) => {
  try {
    return parse(code);
  } catch {
    return null;
  }
};

/** A repaired or incomplete document may be edited without adding errors. */
export function checkedDslEdit<T>(
  code: string,
  positions: Iterable<Range>,
  spellings: Iterable<string>,
  read: (
    root: ReturnType<typeof parse>["rootContext"],
    sound: boolean,
  ) => T | null,
) {
  const base = safeParse(code);
  for (const spelling of spellings) {
    const edits = Array.from(positions, (position) => ({
      position,
      text: spelling,
    }));
    const candidate = applyDslEdits(code, edits);
    const next = safeParse(candidate);
    if (!next) continue;
    const sound = base?.pass
      ? next.pass
      : next.errorDetails.length <= (base?.errorDetails.length ?? 0);
    const value = read(next.rootContext, sound);
    if (value !== null && sound) return { code: candidate, value };
  }
  return null;
}
