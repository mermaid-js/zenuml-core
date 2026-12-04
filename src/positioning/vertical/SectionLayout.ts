import type { FragmentSection } from "@/parser/fragmentOf";
import { FRAGMENT_GUARD_HEIGHT } from "./LayoutMetrics";

export const SECTION_SEPARATOR_HEIGHT = 9; // spacing plus the 1px border

export const sectionGuardHeight = (kind: "alt" | "tcf") =>
  kind === "alt" ? FRAGMENT_GUARD_HEIGHT : 20;

type Section = Pick<FragmentSection, "guardKeyword" | "isLeading" | "block">;

export function sectionLayout(kind: "alt" | "tcf", section: Section) {
  const { block, guardKeyword, isLeading } = section;
  return {
    visible:
      Boolean(block) || (guardKeyword !== "else" && guardKeyword !== "finally"),
    separated: !isLeading,
    guardHeight: guardKeyword === "try" ? 0 : sectionGuardHeight(kind),
  };
}
