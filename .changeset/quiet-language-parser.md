---
"@zenuml/core": patch
---

Use the public ZenUML parser for both language server transports. Editor diagnostics now use the same syntax error messages as the published parser. Malformed headers can recover different declarations, and supplementary-plane letters are no longer accepted as unquoted participant names by the language server.

Some incomplete statements no longer produce diagnostics. For example, in `A->B: x` followed by `if(A->C: y`, the three former errors are no longer reported while that second statement is unfinished. A partially written condition such as `if(a ==` or `while(item in` inside a call can also be silently recovered, depending on the statement that follows. Other malformed input can still produce diagnostics with different wording or ranges.
