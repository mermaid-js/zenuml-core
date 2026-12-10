---
"@zenuml/core": patch
---

The language server completion list again includes the class names created with `new`, such as `C` in `new C()`, as it did before the server moved to the ANTLR parser.
