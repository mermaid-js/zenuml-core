---
"@zenuml/core": patch
---

Render large diagrams faster, with the same output. On a diagram of 8 participants and 20 nested calls in Chromium, mounting takes about a third less time, a re-render about half, and `renderToSvg` about a third less. Small diagrams render as fast as before. Layout no longer walks the whole statement tree once per fragment, and collects each statement's participants and frame once per parse.
