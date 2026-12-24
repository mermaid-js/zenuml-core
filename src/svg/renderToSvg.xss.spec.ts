import { describe, it, expect } from "bun:test";
import { renderToSvg } from "./renderToSvg";
import {
  FORBIDDEN_ELEMENTS,
  PAYLOADS,
  POSITIONS,
} from "../../test/unit/xss/fixtures";

/**
 * Regression tests for the XSS disclosed in docs/xss.md.
 * Diagram text must reach the SVG as escaped text, never as markup.
 */

function parse(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc;
}

function elementNames(doc: Document): string[] {
  // Ignore <tspan> so long payloads wrapping across lines still match benign diagrams.
  return [...doc.querySelectorAll("*")]
    .map((e) => e.tagName)
    .filter((tag) => tag !== "tspan")
    .sort();
}

describe("renderToSvg XSS regression (docs/xss.md)", () => {
  for (const { position, build, adapt } of POSITIONS) {
    describe(`payload as ${position}`, () => {
      for (const payload of PAYLOADS) {
        it(`keeps ${JSON.stringify(payload)} as text`, () => {
          const raw = adapt(payload);
          const doc = parse(renderToSvg(build(raw)).svg);

          for (const name of FORBIDDEN_ELEMENTS) {
            expect(doc.querySelectorAll(name).length).toBe(0);
          }
          for (const el of doc.querySelectorAll("*")) {
            for (const attr of el.getAttributeNames()) {
              expect(attr.toLowerCase().startsWith("on")).toBe(false);
              // Plain data attributes may carry the text; URL attributes may not.
              if (/^(xlink:)?href$|^src$|^action$/i.test(attr)) {
                expect(el.getAttribute(attr)!.toLowerCase()).not.toContain(
                  "javascript:",
                );
              }
            }
          }
          // The payload adds no element: same element set as a benign diagram.
          expect(elementNames(doc)).toEqual(
            elementNames(parse(renderToSvg(build("benign")).svg)),
          );
          // The payload is present as text (some positions wrap it in guillemets or quotes).
          const texts = [...doc.querySelectorAll("text")].map(
            (t) => t.textContent ?? "",
          );
          expect(texts.some((t) => t.includes(raw))).toBe(true);
        });
      }
    });
  }
});
