---
"@zenuml/core": patch
---

The TypeScript declarations are now built from source, one self-contained file per entry (`dist/types/index.d.ts`, `dist/types/parser.d.ts`) instead of the hand-written `types/` files. They need no `@types/*` package, also with `skipLibCheck: false`. Every name the old declarations exported is still exported with the same shape. Changes:

- `Config` now declares options `render()` already accepted: `enableParticipantInsertion`, `enableMessageInsertion`, `enableDividerInsertion`, `enableParticipantStyleEditing`, `enableMessageReorder`, `enableWritingAnimation` and `onEventEmit`.
- `render()` now resolves to `ZenUml` instead of a narrower interface, so `getPng()` and `getSvg()` can be called on its result. It always resolved to the instance.
- The parameter of `ZenUml.parse()` is named `codeOrText`.
- `@zenuml/core/parser` declares `parse` as a typed constant; calls are unchanged.
