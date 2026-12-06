import { describe, expect, it } from "bun:test";
import { renderToSvg } from "../renderToSvg";
import { renderComment } from "./comment";
import { measureTextWithFont } from "@/positioning/WidthProviderFunc";

const parse = (markup: string) => {
  const container = document.createElement("div");
  container.innerHTML = `<svg>${markup}</svg>`;
  return container;
};
const lines = (markup: string) =>
  [...parse(markup).querySelectorAll("text.comment-text > tspan")].map(
    (line) => ({ x: Number(line.getAttribute("x")), text: line.textContent }),
  );

describe("SVG comment Markdown", () => {
  // Chromium measurements of the HTML view: a heading is a plain 20px line
  // (Tailwind preflight), list items are indented 20px without bullets or
  // checkboxes, and a link is plain text.
  const rich =
    "A B\n// ## Heading\n// - [x] Item\n// - [Go](https://example.com)\nA->B: after";

  it("writes headings, task items and links as the HTML view shows them", () => {
    const { geometry } = renderToSvg(rich);
    const [comment] = geometry!.comments;
    expect(lines(renderComment(comment))).toEqual([
      { x: comment.x, text: "Heading" },
      { x: comment.x + 20, text: "Item" },
      { x: comment.x + 20, text: "Go" },
    ]);
  });

  it("reserves one 20px row per rendered line, not per source line", () => {
    // Seven source lines; the table continues the last list item on one line.
    const { geometry } = renderToSvg(
      rich.replace(
        "\nA->B",
        "\n// | Left | Right |\n// | --- | --- |\n// | one | two |\nA->B",
      ),
    );
    // The HTML view starts the message 60px lower than without a comment.
    expect(geometry!.messages[0].y).toBe(147.5);
  });

  it("never writes a link target", () => {
    const { svg } = renderToSvg("A B\n// [x](javascript:alert(1)) y\nA->B: m");
    expect(svg.includes("javascript:")).toBe(false);
    expect(svg.includes("<a")).toBe(false);
  });

  it("paints a code span's background with 2px padding", () => {
    const { geometry } = renderToSvg("A B\n// see `code` ok\nA->B: m");
    const [comment] = geometry!.comments;
    const svg = parse(renderComment(comment));
    const box = svg.querySelector("rect.comment-code")!;
    const before =
      measureTextWithFont("see x", "14px") - measureTextWithFont("x", "14px");
    expect(Number(box.getAttribute("x"))).toBeCloseTo(comment.x + before, 1);
    expect(Number(box.getAttribute("width"))).toBeCloseTo(
      measureTextWithFont("code", "14px") + 4,
      1,
    );
    expect(Number(box.getAttribute("y"))).toBe(comment.y - 16);
    expect(box.getAttribute("height")).toBe("22");
    expect(svg.querySelector("text.comment-text")!.textContent).toBe(
      "see code ok",
    );
  });

  it("colours the method of a REST endpoint code span", () => {
    const { geometry } = renderToSvg("A B\n// call `POST /order` now\nA->B: m");
    const svg = parse(renderComment(geometry!.comments[0]));
    expect(svg.querySelector(".http-method-post")?.textContent).toBe("POST");
  });

  it("finds a REST method anywhere in a code span, as the HTML view does", () => {
    // markdownToReact's ENDPOINT_PATTERN has no ^ anchor: the HTML view
    // writes `budget items` as the method "get" and the path "items".
    const { geometry } = renderToSvg("A B\n// `budget items`\nA->B: m");
    const svg = parse(renderComment(geometry!.comments[0]));
    expect(svg.querySelector(".http-method-get")?.textContent).toBe("get");
    expect(svg.textContent).not.toContain("bud");
  });

  it("adds the code and REST colours only to an SVG that draws them", () => {
    const rich = renderToSvg("A B\n// call `POST /order`\nA->B: m").svg;
    expect(rich.includes(".comment-code { fill: #f9f2f4; }")).toBe(true);
    expect(rich.includes(".http-method-post { fill: #0d4b3b; }")).toBe(true);
    const dark = renderToSvg("A B\n// `x`\nA->B: m", { theme: "theme-dark" });
    expect(dark.svg.includes(".comment-code { fill: transparent; }")).toBe(
      true,
    );
    const plain = renderToSvg("A B\n// plain\nA->B: m").svg;
    expect(plain.includes(".comment-code")).toBe(false);
  });
});
