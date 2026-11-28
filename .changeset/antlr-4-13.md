---
"@zenuml/core": patch
---

Upgrade the ANTLR runtime from 4.11 to 4.13.2 and regenerate the parser with the matching tool. Parsing gives the same result; the first parse on a page is faster (about a fifth less time for a diagram of 8 participants and 20 nested calls), so the first render of a large diagram takes about 15% less time. `@zenuml/core/parser` loaded with `require()` now gets antlr4's own CommonJS build.
