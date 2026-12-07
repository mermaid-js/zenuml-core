# Parser and editing UI: where to cut (study notes)

Base: origin/main 5fff89cd, counter 22,587. During the study #767-#777 merged: main ac8410c4 counts 22,913 (+326 vs 5fff89cd). Counter delta column = baseline - final (positive = lines removed).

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

## Search coverage
- Exhaustive: file reachability (relative and `@/` imports), exported symbols, installed parser context methods.
- Read in full: header recovery chain, tokenEdits, useCan, utils insert/line helpers, LSP `analyse`/`participantNames`.
  LSP participant names come from a raw tree walk (groups, from/to text); the parser's `Participants` model adds
  starter and implicit participants, so sharing it would change completions. Not a removable duplicate.
- Only outlined or skimmed: StylePanel, GapHandleZone, MessageCreateControls, pickers, Store.ts, interactionAtom,
  InteractionController, ToCollector, BlockOwnership. Consolidation inside these is not ruled out.

## Prototypes (local branches, not pushed)

| Branch | Change | Counter | Proof |
|---|---|---:|---|
| study/parser-ui-micro (on main) | drop 5 parser re-export shims | 22,587 -> 22,582 (5) | typecheck 0, `bun run test` 2,893 pass, experiments 153 pass, lib build ok, `validate()` from dist ok. Playwright skipped (import paths only) |
| study/price-ui (on main) | cherry-pick feature-removal prices: icon search 121, hover preview 45, picker clamp/flip 18 | 22,587 -> 22,403 (184), approximate | does NOT compile: TS errors in production files ParticipantStylePanel, TypePicker (4), ColorPicker (2), workbench SvgView, plus 3 specs; 6 unit tests fail. The 184 is a price on old-base commits, not a clean cut. Other 4 prices conflict on main; old-base prices 66+83+85+28 = 262 |
| study/html-view-retire (on PR #777 head) | move workbench `svg-view` (1,589 lines) into `src/svgView`, `ZenUml` always draws `SvgView`, delete every file no longer reachable from core/parser/LSP entries (38 files; kept `_legacy-theme.scss` for sass `@use`, and SeqDiagram.css, MessageLayer.scss, Fragment.css which the SVG overlays use, now imported by SvgView) | vs main ac8410c4 22,913 -> 20,962 (1,951) | production typecheck ok; `bun run build` ok; only HTML-view specs/stories fail typecheck. Playwright svg-view project (217 tests, warm dev server, workers=2): before keeping the 3 stylesheets 186 pass / 31 fail (reorder handle, cursors unstyled); after: 12 still fail, all read HTML-view DOM (fragment-numbering x6, fragment-guards, fragment-stylesheet, message-arrow-alignment: null getBoundingClientRect on HTML nodes) or the Workbench HTML toggle (workbench-press-during-rerender x3). Same specs pass on #777 head. Those 12 must be ported or dropped in a real PR |

HTML-view retirement split (vs main):
- HTML drawing and helpers: about 1,511 (1,951 minus the 440 motion hook).
- `src/writing/useWritingMotion.ts` 440: out of scope; the SVG view reads `enableWritingAnimationAtom` (writing gate) but
  not the motion hook, so retiring the HTML view also drops the draw-in motion unless it is ported. Overlaps the
  separately priced writing-motion removal (610).
- Not yet counted follow-ups: HTML theme SCSS (Cosmetic*, theme-blue-river ~320) once #777's native SVG themes replace
  them; positioning used only by the HTML view (layout worker's scope).

Superseded lead: `25674f7d` on core-cut-language-converged (serve both LSP entries from the published parser,
1,367 on old base) is already in effect on main: `server.ts` imports `parse` from `../../parser/public` and
Langium is gone.

## Totals (not additive across owner rows)

| Bucket | Lines |
|---|---:|
| No visible change, proven | 5 |
| No visible change, estimated (single-engine header recovery) | 20-40 |
| Owner: retire HTML view (stack now merged), drawing only, measured | 1,511 |
| Owner: + writing motion if it goes with the HTML view (out of scope) | 440 |
| Owner: + HTML theme SCSS after native SVG themes (estimate) | ~320 |
| Owner: drop 7 editing details (price-ui, approximate) | ~446 |
| Owner: static-only core, all editing files in components+store+utils, upper bound; overlaps the rows above | ~5,040 |
| Not recommended: comment trimming | up to 1,366 |

Realistic maximum keeping editing: 5 + 20-40 + 1,511 (+440 motion) + ~320 SCSS = about 1,850-2,300.
Gap to the 5,730 target is not closable inside parser and editing UI without removing editing features.

## Recommended order
1. Retire the HTML view in one PR (#767-#777 now merged): -1,951 vs main ac8410c4 (owner yes needed; port or drop the 12 HTML-DOM specs;
   all HTML goldens replaced by SVG-view goldens; Conf App capture filter from #775; decide motion).
2. Then delete HTML theme SCSS and HTML-only positioning (coordinate with layout worker).
3. Editing-detail removals from price-ui only if owner accepts the UX loss (~446).
4. Micro: re-export shims (5) and single-engine header recovery (20-40) any time.
