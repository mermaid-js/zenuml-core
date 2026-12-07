/**
 * SVG-specific constants for geometry building.
 * These compensate for differences between HTML CSS layout and native SVG rendering.
 */
import { PARTICIPANT_TOP_SPACE_FOR_GROUP as _HTML_PARTICIPANT_TOP } from "@/positioning/Constants";

/**
 * SVG-specific participant top offset.
 * The HTML renderer's .life-line-layer has .pt-2 (8px) CSS padding that pushes
 * participants down. SVG has no such padding, so we add 8px to match the effective
 * HTML position and keep messages close to participant boxes.
 */
export const PARTICIPANT_TOP_SPACE = _HTML_PARTICIPANT_TOP + 8;

/**
 * Internal padding inside the HTML participant box that the positioning engine
 * does not account for. The engine's labelWidth is pure text width, but the HTML
 * box adds: 2×2px border + 2×2px padding + 2×4px inner text padding (px-1) = 16px.
 *
 * Assignee participants (e.g. "b:Type") render TWO EditableSpan components
 * in HTML, each with 4px left + 4px right padding (from EditableSpan.css
 * `.editable-span-base { padding: 0 4px }`). The extra span adds 8px.
 */
export const PARTICIPANT_BOX_PADDING = 16;
export const PARTICIPANT_ICON_ROW_WIDTH = 28; // 24px icon + 4px right margin
/**
 * Width of an emoji prefix in the participant label: the HTML view draws the
 * emoji at 14px (18px wide) with a 4px right margin.
 */
export const PARTICIPANT_EMOJI_WIDTH = 22;

/** Visual height of participant box, matching HTML renderer's h-10 (40px) */
export const PARTICIPANT_VISUAL_HEIGHT = 40;
/** Max visual width of participant box, matching HTML CSS max-width: 250px (SeqDiagram.css) */
export const PARTICIPANT_MAX_WIDTH = 250;

// Note: X coordinates from `coordinates.getPosition(...)` are used as-is,
// without rounding — sub-pixel precision improves parity with the HTML
// renderer. (Formerly wrapped in a `snapX` identity helper; inlined away.)

/** Tailwind's font-weight classes, which a comment style such as `[font-bold]` names. */
const TAILWIND_FONT_WEIGHTS: Record<string, string> = {
  "font-thin": "100",
  "font-extralight": "200",
  "font-light": "300",
  "font-normal": "400",
  "font-medium": "500",
  "font-semibold": "600",
  "font-bold": "700",
  "font-extrabold": "800",
  "font-black": "900",
};

/**
 * The text style the HTML view gets from a comment's Tailwind classes and
 * its plain style words. The words are inline CSS there, so they win.
 * Classes other than font weights are not drawn.
 */
export function commentTextStyle(
  classNames: string[],
  css: import("react").CSSProperties,
): Record<string, string> | undefined {
  const weight = classNames
    .map((name) => TAILWIND_FONT_WEIGHTS[name])
    .filter(Boolean)
    .pop();
  return cssToSvgStyle(weight ? { fontWeight: weight, ...css } : css);
}

/**
 * Convert React CSSProperties to SVG-compatible style record.
 * Maps CSS property names to SVG equivalents (e.g., `color` → `fill` for text).
 * Returns undefined if the style is empty.
 */
export function cssToSvgStyle(
  css: import("react").CSSProperties,
): Record<string, string> | undefined {
  const result: Record<string, string> = {};
  let hasKeys = false;
  for (const [key, value] of Object.entries(css)) {
    if (value == null) continue;
    hasKeys = true;
    // SVG text uses `fill` for color, not CSS `color`
    if (key === "color") {
      result["fill"] = String(value);
    } else {
      // Convert camelCase to kebab-case for SVG style attribute
      const svgKey = key.replace(/([A-Z])/g, "-$1").toLowerCase();
      result[svgKey] = String(value);
    }
  }
  return hasKeys ? result : undefined;
}
