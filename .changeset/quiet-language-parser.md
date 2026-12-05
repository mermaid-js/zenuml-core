---
"@zenuml/core": patch
---

Use the public ZenUML parser for both language server transports. Editor diagnostics now use the same syntax error messages as the published parser. Malformed headers can recover different declarations, and supplementary-plane letters are no longer accepted as unquoted participant names by the language server. Fix stale completion and navigation results after a document edit.
