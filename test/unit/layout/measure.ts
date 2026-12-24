/**
 * Measures a diagram for the layout size guard: its size, and the texts that
 * run over a line or leave the frame. Reads the SVG string of
 * renderToSvg, so it checks what is drawn and survives changes to the
 * geometry types.
 */
import { measureTextWithFont } from "@/positioning/WidthProviderFunc";
import { renderToSvg } from "@/svg/renderToSvg";

export interface LayoutSize {
  width: number;
  height: number;
  /** How often a lifeline, a fragment border or the frame crosses a text. */
  textOnLines: number;
}

export interface Measurement extends LayoutSize {
  /** One readable entry per crossing. */
  crossings: string[];
}

/**
 * Font size per text class, and whether the text hides the lines under it (it
 * has a background, or sits in a box). Such a text can still leave the frame.
 */
const TEXTS: Record<string, { fontSize: string; opaque?: boolean }> = {
  "message-label": { fontSize: "15px" },
  "return-label": { fontSize: "15px" },
  "comment-text": { fontSize: "14px" },
  "fragment-condition": { fontSize: "14px" },
  "fragment-section-label": { fontSize: "14px", opaque: true },
  "divider-label": { fontSize: "14px", opaque: true },
  "participant-label": { fontSize: "14px", opaque: true },
  "group-title-text": { fontSize: "13px", opaque: true },
  // The diagram title and the body of a ref.
  "frame-title": { fontSize: "14px", opaque: true },
};

const ASCENT = 11;
const DESCENT = 3;
/** Touching the outer edge of a text by this much is not a crossing. */
const TOLERANCE = 2;

/**
 * A canvas context with fixed glyph widths. Real fonts differ between
 * machines (the font stack falls back to whatever is installed), and every
 * width in the layout comes from this function.
 */
export const fixedWidthContext = {
  font: "",
  fontVariantCaps: "normal",
  measureText(text: string) {
    const size = Number.parseFloat(this.font);
    const em = [...text].reduce((sum, char) => sum + advance(char), 0);
    return { width: em * size };
  },
} as unknown as CanvasRenderingContext2D;

function advance(char: string): number {
  if (char.codePointAt(0)! > 0x2e7f) return 1; // CJK and emoji
  if (/[ijltfr .,:;'"!|()[\]]/.test(char)) return 0.3;
  if (/[mwMW@%]/.test(char)) return 0.85;
  if (/[A-Z]/.test(char)) return 0.65;
  return 0.55;
}

interface TextLine {
  text: string;
  left: number;
  right: number;
  baseline: number;
}

const attr = (el: Element, name: string) => Number(el.getAttribute(name) ?? 0);

/** The lines of a <text>, whose <tspan>s can move the pen. */
function textLines(el: Element, fontSize: string): TextLine[] {
  const middle = el.getAttribute("text-anchor") === "middle";
  const runs: { text: string; x: number; y: number }[] = [];
  const pen = { x: attr(el, "x"), y: attr(el, "y") };
  const start = () => runs.push({ text: "", ...pen });
  const walk = (node: Element) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) runs.at(-1)!.text += child.textContent ?? "";
      if (child.nodeType !== 1) continue;
      const span = child as Element;
      if (span.hasAttribute("x")) pen.x = attr(span, "x");
      if (span.hasAttribute("y")) pen.y = attr(span, "y");
      pen.y += attr(span, "dy");
      if (["x", "y", "dy"].some((name) => span.hasAttribute(name))) start();
      walk(span);
    }
  };
  start();
  walk(el);
  // Runs on one baseline are one line of text, however it is split up.
  const lines = new Map<number, TextLine>();
  for (const run of runs.filter(({ text }) => text.trim())) {
    const width = measureTextWithFont(run.text, fontSize);
    const left = middle ? run.x - width / 2 : run.x;
    const right = left + width;
    const line = lines.get(run.y);
    lines.set(run.y, {
      text: [line?.text, run.text.trim()].filter(Boolean).join(" "),
      left: Math.min(left, line?.left ?? left),
      right: Math.max(right, line?.right ?? right),
      baseline: run.y,
    });
  }
  return [...lines.values()];
}

export function measureLayout(code: string): Measurement {
  const { svg, width, height } = renderToSvg(code);
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const all = (selector: string) => Array.from(doc.querySelectorAll(selector));

  const content = all("svg > g")[0];
  const offset = Number(
    /translate\(([-\d.]+)/.exec(content.getAttribute("transform")!)![1],
  );

  const vertical = all("line.lifeline").map((line) => ({
    name: "a lifeline",
    x: attr(line, "x1"),
    top: attr(line, "y1"),
    bottom: attr(line, "y2"),
  }));
  const horizontal: { name: string; y: number; left: number; right: number }[] =
    [];
  for (const rect of all("rect.fragment-border")) {
    const [left, top] = [attr(rect, "x"), attr(rect, "y")];
    const right = left + attr(rect, "width");
    const bottom = top + attr(rect, "height");
    const name = "a fragment border";
    vertical.push({ name, x: left, top, bottom });
    vertical.push({ name, x: right, top, bottom });
    horizontal.push({ name, y: top, left, right });
    horizontal.push({ name, y: bottom, left, right });
  }
  for (const line of all("line.fragment-separator")) {
    horizontal.push({
      name: "a fragment separator",
      y: attr(line, "y1"),
      left: attr(line, "x1"),
      right: attr(line, "x2"),
    });
  }

  const crossings: string[] = [];
  for (const [className, { fontSize, opaque }] of Object.entries(TEXTS)) {
    for (const el of all(`text.${className}`)) {
      // The diagram title is drawn outside the shifted content group.
      const shift = content.contains(el) ? offset : 0;
      for (const { text, left, right, baseline } of textLines(el, fontSize)) {
        const [top, bottom] = [baseline - ASCENT, baseline + DESCENT];
        const crossed = new Set<string>();
        for (const line of opaque ? [] : vertical) {
          const insideX =
            line.x > left + TOLERANCE && line.x < right - TOLERANCE;
          const insideY =
            line.top < bottom - TOLERANCE && line.bottom > top + TOLERANCE;
          if (insideX && insideY) crossed.add(line.name);
        }
        for (const line of opaque ? [] : horizontal) {
          const insideX =
            line.left < right - TOLERANCE && line.right > left + TOLERANCE;
          const insideY =
            line.y > top + TOLERANCE && line.y < bottom - TOLERANCE;
          if (insideX && insideY) crossed.add(line.name);
        }
        if (left + shift < 0 || right + shift > width)
          crossed.add("the diagram frame");
        for (const name of crossed) crossings.push(`"${text}" on ${name}`);
      }
    }
  }

  return {
    width: Math.round(width),
    height: Math.round(height),
    textOnLines: crossings.length,
    crossings,
  };
}
