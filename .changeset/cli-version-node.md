---
"@zenuml/core": patch
---

CLI: `zenuml -V` and `zenuml --version` no longer crash under Node. The version lookup used `import.meta.dir`, which only Bun defines, so the published `dist/cli/zenuml.mjs` threw `ERR_INVALID_ARG_TYPE` when run with `node`.
