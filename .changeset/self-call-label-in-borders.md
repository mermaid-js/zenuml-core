---
"@zenuml/core": patch
---

Keep a self-call's label inside the borders in the HTML view. A label of the last participant starts after its activation bars, but the width of the diagram and of its fragments did not count them, so the text could cross the border by a few pixels, more with each nested call. The borders now move out to contain it, as `renderToSvg` already did. A label that already fits does not move anything.
