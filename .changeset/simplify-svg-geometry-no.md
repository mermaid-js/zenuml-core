---
"@zenuml/core": patch
---

Simplify the SVG renderer: comment Markdown helpers are shared between the HTML and SVG renderers, and the comment height is computed once in the layout walk. Rendered output does not change in the tested documents.
