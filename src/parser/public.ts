/**
 * Public entry for the `@zenuml/core/parser` subpath.
 *
 * Deliberately re-exports ONLY `validate()` and `parse()`; the published
 * declarations are emitted from this file. `./index` also exports several
 * ANTLR-internal helpers (`RootContext`, `ProgContext`, `Participants`, …) for
 * in-repo use, but those are implementation detail and must not leak into the
 * package's public contract.
 *
 * Importing this module (transitively via `./index`) applies ZenUML's ANTLR
 * prototype augmentation to the shared `antlr4` package as a one-time,
 * import-time side effect; the `validate`/`parse` calls themselves are reentrant.
 */
import { parse as parseTree } from "./index";
import type { ParseTreeResult } from "./ParseResult";
export { validate } from "./index";
export type { ErrorDetail, ParseResult, ParseTreeResult } from "./ParseResult";

// Typed here so the published declarations do not pull in the ANTLR types.
export const parse: (code: string) => ParseTreeResult = parseTree;
