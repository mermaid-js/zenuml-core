---
"@zenuml/core": patch
---

Simplify the layout code: read created participants' tops straight from the shared layout walk, drop the SVG geometry builder's optional text-measure input, and drop a diagram-height term that did not change the height in any tested document. Rendered output does not change in the tested documents.
