/**
 * Shared XSS regression fixtures for the HTML and SVG renderers (docs/xss.md).
 */

export const PAYLOADS = [
  // The payload from docs/xss.md
  `"><img src=x onerror=alert(1)>ent #FFEBE6`,
  `<script>alert(1)</script>`,
  `"><svg onload=alert(1)>`,
  `javascript:alert(1)`,
];

// A quoted participant name cannot contain a double quote, so the quotes of a
// payload are dropped for that position.
export const forQuotedName = (payload: string) => payload.replace(/"/g, "");

export const forDivider = (payload: string) => payload.replace(/==/g, "");

export const forGroupName = (payload: string) =>
  payload.replace(/[{}]/g, "").trim();

export interface XssPosition {
  position: string;
  build: (label: string) => string;
  adapt: (payload: string) => string;
}

export const POSITIONS: XssPosition[] = [
  {
    position: "participant name",
    build: (label) => `"${label}"->B: hi`,
    adapt: forQuotedName,
  },
  {
    position: "message label",
    build: (label) => `A->B: ${label}`,
    adapt: (payload) => payload,
  },
  {
    position: "diagram title",
    build: (label) => `title ${label}\nA->B: hi`,
    adapt: (payload) => payload,
  },
  {
    position: "if condition",
    build: (label) => `if ("${label}") {\n  A->B: hi\n}`,
    adapt: forQuotedName,
  },
  {
    position: "loop condition",
    build: (label) => `loop ("${label}") {\n  A->B: hi\n}`,
    adapt: forQuotedName,
  },
  {
    position: "ref label",
    build: (label) => `ref (A, B) "${label}"`,
    adapt: forQuotedName,
  },
  {
    position: "group name",
    build: (label) => `group "${label}" {\n  A\n}\nA->B: hi`,
    adapt: (payload) => forGroupName(forQuotedName(payload)),
  },
  {
    position: "divider text",
    build: (label) => `A->B: hi\n== ${label} ==\nB->A: ok`,
    adapt: forDivider,
  },
  {
    position: "participant alias",
    build: (label) => `A as "${label}"\nA->B: hi`,
    adapt: forQuotedName,
  },
  {
    position: "creation argument",
    build: (label) => `new A("${label}")`,
    adapt: forQuotedName,
  },
];

export const FORBIDDEN_ELEMENTS = [
  "script",
  "img",
  "foreignObject",
  "iframe",
  "a",
] as const;

export const FORBIDDEN_SELECTOR = FORBIDDEN_ELEMENTS.join(", ");
