---
"@zenuml/core": patch
---

Fix the parser never returning, and running out of memory, for some short malformed documents such as `<< A{new`. They now parse with syntax errors like any other incomplete document.
