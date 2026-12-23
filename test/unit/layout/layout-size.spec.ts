/**
 * Layout size guard: fails when a change makes a diagram wider, narrower,
 * taller or shorter, or puts text on a line, compared with the committed
 * baseline in layout-size.golden.json.
 *
 * For an intended layout change, rewrite the baseline and explain each changed
 * case in the PR; the numbers show up in the diff of the JSON file:
 *
 *   UPDATE_LAYOUT_SIZE=1 bun test test/unit/layout
 *
 * Never rewrite it only to make this spec pass.
 */
import { createCanvas } from "@napi-rs/canvas";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { setCanvasContext } from "@/positioning/WidthProviderFunc";
import { renderToSvg } from "@/svg/renderToSvg";
import { LAYOUT_CORPUS } from "./corpus";
import { fixedWidthContext, measureLayout } from "./measure";
import type { LayoutSize, Measurement } from "./measure";

const GOLDEN_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "layout-size.golden.json",
);
/**
 * Widths and heights may drift this far from the baseline. Small spacing
 * fixes pass; because the baseline stays put, their sum does not.
 */
const MAX_DRIFT_PX = 10;

type Golden = Record<string, LayoutSize>;

/** What changed in one case, or undefined when it is within the limits. */
function describeChange(
  id: string,
  before: LayoutSize | undefined,
  now: Measurement,
): string | undefined {
  if (!before) return `${id}: not in the baseline`;
  const changes = (["width", "height"] as const)
    .filter((key) => Math.abs(now[key] - before[key]) > MAX_DRIFT_PX)
    .map((key) => {
      const delta = now[key] - before[key];
      const sign = delta > 0 ? "+" : "";
      return `${key} ${before[key]} -> ${now[key]} (${sign}${delta}px)`;
    });
  if (now.textOnLines !== before.textOnLines)
    changes.push(
      [
        `texts on lines ${before.textOnLines} -> ${now.textOnLines}`,
        ...now.crossings.map((crossing) => `    ${crossing}`),
      ].join("\n"),
    );
  return changes.length ? `${id}: ${changes.join(", ")}` : undefined;
}

describe("layout change report", () => {
  const before = { width: 400, height: 300, textOnLines: 0 };
  const report = (now: Partial<Measurement>) =>
    describeChange("case", before, { ...before, crossings: [], ...now });

  it("accepts a drift of up to 10px in either direction", () => {
    expect(report({ width: 410, height: 290 })).toBeUndefined();
  });
  it("reports a larger drift with both numbers", () => {
    expect(report({ width: 411 })).toBe("case: width 400 -> 411 (+11px)");
    expect(report({ height: 289 })).toBe("case: height 300 -> 289 (-11px)");
  });
  it("reports a new text on a line and names it", () => {
    expect(
      report({ textOnLines: 1, crossings: ['"pay()" on a lifeline'] }),
    ).toBe('case: texts on lines 0 -> 1\n    "pay()" on a lifeline');
  });
  it("reports a case without a baseline", () => {
    const now = { ...before, crossings: [] };
    expect(describeChange("case", undefined, now)).toBe(
      "case: not in the baseline",
    );
  });
});

describe("layout corpus", () => {
  const texts = (id: string, selector: string) => {
    const { svg } = renderToSvg(LAYOUT_CORPUS[id]);
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    return Array.from(doc.querySelectorAll(selector), (el) => el.textContent);
  };

  it("draws the long group name as one title over three participants", () => {
    expect(texts("group-title-long", ".group-title-text")).toEqual([
      "The services that belong to the billing department",
    ]);
    expect(texts("group-title-long", ".participant-label")).toEqual([
      "A",
      "B",
      "C",
    ]);
  });
  it("draws the emoji of the long self-call label", () => {
    expect(texts("self-emoji-long", ".self-call .message-label")[0]).toMatch(
      /^🚀 ship/,
    );
  });
});

describe("layout size guard", () => {
  const measured: Record<string, Measurement> = {};

  beforeAll(() => {
    setCanvasContext(fixedWidthContext);
    for (const [id, code] of Object.entries(LAYOUT_CORPUS))
      measured[id] = measureLayout(code);
  });

  afterAll(() => {
    // Same backend as test/setup.ts, for the spec files that run after this.
    setCanvasContext(
      createCanvas(1, 1).getContext(
        "2d",
      ) as unknown as CanvasRenderingContext2D,
    );
  });

  it("keeps every corpus diagram at its baseline size", () => {
    if (process.env.UPDATE_LAYOUT_SIZE) {
      const rows = Object.entries(measured).map(
        ([id, { width, height, textOnLines }]) =>
          `  ${JSON.stringify(id)}: { "width": ${width}, "height": ${height}, "textOnLines": ${textOnLines} }`,
      );
      fs.writeFileSync(GOLDEN_FILE, `{\n${rows.join(",\n")}\n}\n`);
    }
    const golden: Golden = JSON.parse(fs.readFileSync(GOLDEN_FILE, "utf8"));
    const changes = Object.entries(measured).flatMap(
      ([id, now]) => describeChange(id, golden[id], now) ?? [],
    );
    if (changes.length)
      throw new Error(
        `The layout of ${changes.length} of ${Object.keys(measured).length} diagrams changed:\n\n${changes.join("\n")}\n\n` +
          "Unintended: fix the layout. Intended: run `UPDATE_LAYOUT_SIZE=1 bun test test/unit/layout` " +
          "and explain each changed case in the PR.",
      );
    expect(Object.keys(golden)).toEqual(Object.keys(LAYOUT_CORPUS));
  });
});
