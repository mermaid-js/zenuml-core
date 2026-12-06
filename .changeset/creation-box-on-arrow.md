---
"@zenuml/core": patch
---

HTML view: a participant created with `new X()` now has its box centred on its «create» arrow. Before, a REF box, nested self-calls or a long Markdown comment above or on the creation left the box up to 118 pixels above or 40 pixels below the arrow, so the arrow hit the lifeline instead of the box. Created boxes that follow a self-call move 1 pixel down. The native SVG output is unchanged.
