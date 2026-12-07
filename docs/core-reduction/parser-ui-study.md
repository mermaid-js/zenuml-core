# Parser and editing UI: where to cut (study notes)

Base: origin/main 5fff89cd, counter 22,587. Counter delta column = baseline - final (positive = lines removed).

## Prior work (do not double count)
- core-cut-parser / core-cut-editing / core-cut-integration: all landed (git cherry empty).
- core-cut-editing-price-ui (base 0d2de84a): feature-removal prices, never landed:
  icon search 121, hover preview 45, exit presence 66, split-slot clear half 83,
  picker clamp/flip 18, press-following 85, gap create tooltip 28. Sum 446.
- core-cut-editing-price-motion: writing-time motion 610 (src/writing, out of scope).
- Old open refactor PRs, stale 268-368 commits behind: #708 (25), #626 (39), #624 (5), #522 (0), #599 (-1).
- SVG view stack #767-#777: ADDS 298 counted lines at #777 head.

## File-level reachability
Every src/parser file has a production importer (relative and @/ imports). No dead files in scope.
Symbol-level: unused exports are almost all `export` keywords on locally used types; near-zero lines.

## Findings per area

### Parser (src/parser 3,618; g4 674; LSP 522)
- Every file and every installed context method has a production caller.
  Only `ClosestAncestorStat` has no caller outside `semantics.ts`, and it is used inside it.
- 5 one-line re-export modules (RefContext, Owner, OwnableMessage, MessageCollector, Messages/Assignment). Prototyped: 5 lines.
- Recovery chain (tokenRepairs 485, headerRecovery 263, HeaderRecoveringLexer 99, tokenEdits 76, pruneDanglingStatements 81 = 1,004)
  is not removable without visible change: headerRecovery also carries the ADR 0007/0008 `return` line rules,
  which change how complete DSL parses; the rest decides what users see while typing (#670, #714).
- Over-general remains from the Langium era: headerRecovery's engine-neutral `HeaderToken` list and comment
  ("both engines ... ZenLexer"), `TokenEdits<Key, Kind>` with project/insert/rewrite callbacks. Collapsing to
  ANTLR-only: estimate 20-40 lines, not prototyped.
- g4 (674) is the grammar source, counted but not imported; needed for `bun antlr`.
- LSP server (465) is one file of handlers over `parse()`; nothing duplicated.

### Editing UI (components ~5,040 editing files incl. labels; store 1,041; utils 1,245)
- Previous campaign (core-cut-editing, landed) already merged the panels, command tables, insert buttons and
  interaction modules. Duplication checked and not worth cutting: the two CollapseButton files differ in markup
  (≤20 lines); insert helpers already share `insertStatementLine`/`dslEdits`; `insertMessageInDsl.spell` quotes
  differently from `spellName` (merge would change written DSL).
- Unused-export scan: only `export` keywords on locally used types; ~0 lines.
- Comment lines in scope: 1,366 (parser 592, store 274, components 431, utils 72). Counted by the counter but
  not code; listed separately, not recommended as reduction.

## Prototypes (local branches, not pushed)

| Branch | Change | Counter | Proof |
|---|---|---:|---|
| study/parser-ui-micro (on main) | drop 5 parser re-export shims | 22,587 -> 22,582 (5) | typecheck 0, `bun run test` 2,893 pass, experiments 153 pass, lib build ok, `validate()` from dist ok |
| study/price-ui (on main) | cherry-pick feature-removal prices: icon search 121, hover preview 45, picker clamp/flip 18 | 22,587 -> 22,403 (184) | removes features: 6 unit tests fail (picker placement etc.), 11 TS errors in their specs. Other 4 prices conflict on main; old-base prices 66+83+85+28 = 262 |
| study/html-view-retire (on PR #777 head, scratch worktree) | move workbench `svg-view` (1,589 lines) into `src/svgView`, `ZenUml` always draws `SvgView`, delete every file no longer reachable from core/parser/LSP entries (42 files) | #777 22,885 -> 20,697 (2,188); vs main 22,587 -> 20,697 (1,890) | production code typechecks; only HTML-view specs/stories fail (they test the removed view). Visible: every HTML-view Playwright golden changes |

HTML-view retirement deletes: components 3,282 (HTML drawing), writing/useWritingMotion 440, parser
depthOnParticipant 24 + RefContext 1, store useIdentityKey 19, utils Numbering 10. Not yet counted follow-ups:
HTML theme SCSS (Cosmetic*, theme-blue-river ~320) once #777's native SVG themes replace them, and
positioning code used only by the HTML view (other worker's scope).

## Totals

| Bucket | Lines |
|---|---:|
| No visible change, proven | 5 |
| No visible change, estimated (single-engine header recovery) | 20-40 |
| Owner decision: retire HTML view after #767-#777 (net, measured) | 1,890 vs main |
| Owner decision: + HTML theme SCSS after native SVG themes (estimate) | ~320 |
| Owner decision: drop 7 editing details (price-ui) | 184 measured + 262 old-base |
| Owner decision: static-only core (remove all editing) upper bound | ~5,040 (incl. label editing) |
| Not recommended: comment trimming | up to 1,366 |

## Recommended order
1. Land #767-#777 (adds 298), then retire the HTML view in one PR: -2,188 (needs owner yes; all HTML goldens
   replaced by SVG-view goldens; Conf App capture filter from #775).
2. Then delete HTML theme SCSS and HTML-only positioning (coordinate with layout worker).
3. Editing-detail removals from price-ui only if owner accepts the UX loss (446).
4. Micro: re-export shims (5) and single-engine header recovery (20-40) any time.
