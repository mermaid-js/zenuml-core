---
"@zenuml/core": patch
---

Use the public ZenUML parser for both language server transports. Editor diagnostics now use the same syntax error messages as the published parser. Malformed headers can recover different declarations, and supplementary-plane letters are no longer accepted as unquoted participant names by the language server.

Some incomplete statements no longer produce diagnostics. For example, in `A->B: x` followed by `if(A->C: y`, the three former errors are no longer reported while that second statement is unfinished. A partially written condition such as `if(a ==` or `while(item in` inside a call can also be silently recovered, depending on the statement that follows. Other malformed input can still produce diagnostics with different wording or ranges.

Emoji-prefixed names accepted by the public parser can also clear errors previously shown by the language server. For example, `@Actor A` followed by `:rocket: R.m` now has no diagnostics. A supported spelling may use brackets, as in `return [x] y->A: x`.

Documents that use lone carriage returns (CR, rather than LF or CRLF) can gain errors or extra outline entries. For example, putting a divider `==Phase 2==` between messages with lone CR endings can now give two diagnostics and a `Phase` outline entry. CRLF ranges cover the entire line break. Text quoted in a syntax error remains the public parser's wording, so its line-ending spelling can still differ.
