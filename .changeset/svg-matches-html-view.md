---
"@zenuml/core": patch
---

Native SVG output (renderToSvg, the CLI and Mermaid) now draws more diagrams like the HTML view: ref boxes with their title, recovered `else` and `finally` sections, rich Markdown comments (headings, lists, links, code spans and REST method colours), participant emoji and stereotypes, typed assignment labels, self-call heights, return label baselines, self returns and assigned creations that close an activation, and the empty diagram frame. A participant created with `new X()` after a REF box, self-calls or a rich comment now has its «create» arrow at the statement and its box centred on the arrow, so the arrow no longer runs into the REF box.
