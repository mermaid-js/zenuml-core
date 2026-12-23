---
"@zenuml/core": patch
---

Limit how far a self-call's label pushes participants apart. Since 4.17.3 a label opened the gap to the next participant to its full length, without a limit. It now opens the gap to 240px at most; a longer label wraps onto further lines, in the HTML view and in `renderToSvg` alike. A label that fits a gap which is wider for another reason, and the labels of the rightmost participant, stay on one line.
