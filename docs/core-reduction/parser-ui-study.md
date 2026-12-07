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
