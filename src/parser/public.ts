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
import * as parser from "./index";
import type { ParseResult } from "./ParseResult";
export type { ErrorDetail, ParseResult } from "./ParseResult";

// Typed here so the published declarations do not pull in the ANTLR types.
export const validate: (code: string) => ParseResult = parser.validate;
export const parse: (code: string) => ParseResult & { rootContext: unknown } =
  parser.parse;
