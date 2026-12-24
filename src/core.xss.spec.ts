import { waitFor } from "@testing-library/react";
import ZenUml from "./core";
import {
  FORBIDDEN_SELECTOR,
  PAYLOADS,
  POSITIONS,
} from "../test/unit/xss/fixtures";

/**
 * Regression tests for the XSS disclosed in docs/xss.md, HTML renderer.
 * Diagram text must reach the DOM as text, never as markup.
 */

async function renderDiagram(
  code: string,
  expectedText: string,
): Promise<HTMLElement> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  await new ZenUml(el).render(code, {});
  await waitFor(() => {
    expect(el.textContent).toContain(expectedText);
  });
  return el;
}

function elementNames(root: HTMLElement): string[] {
  // Ignore BR/SPAN so long wrapped labels still match benign diagrams.
  return [...root.querySelectorAll("*")]
    .map((e) => e.tagName)
    .filter((tag) => tag !== "BR" && tag !== "SPAN")
    .sort();
}

describe("ZenUml XSS regression (docs/xss.md)", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div class="textarea-hidden-div"></div>';
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  for (const { position, build, adapt } of POSITIONS) {
    describe(`payload as ${position}`, () => {
      for (const payload of PAYLOADS) {
        it(`keeps ${JSON.stringify(payload)} as text`, async () => {
          const raw = adapt(payload);
          const benign = await renderDiagram(build("benign"), "benign");
          const benignNames = elementNames(benign);
          benign.remove();

          const el = await renderDiagram(build(raw), raw);

          expect(el.querySelectorAll(FORBIDDEN_SELECTOR).length).toBe(0);
          for (const node of el.querySelectorAll("*")) {
            for (const attr of node.getAttributeNames()) {
              expect(attr.toLowerCase().startsWith("on")).toBe(false);
              if (/^(xlink:)?href$|^src$|^action$/i.test(attr)) {
                expect(node.getAttribute(attr)!.toLowerCase()).not.toContain(
                  "javascript:",
                );
              }
            }
          }
          // The payload adds no element: same element set as a benign diagram.
          expect(elementNames(el)).toEqual(benignNames);
          // The payload is present as text (some positions wrap it in guillemets or quotes).
          const labels = [...el.querySelectorAll("*")].filter(
            (n) => n.children.length === 0 && n.textContent?.includes(raw),
          );
          expect(labels.length).toBeGreaterThan(0);
        });
      }
    });
  }
});
