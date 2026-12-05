# Public artifact oracle

Run from any worktree with Bun dependencies installed, Node ≥22.12, Python 3
(for CLI), and Playwright Chromium (for SVG, LSP, browser and speed).

```sh
bun run oracle
bun run oracle --only svg
bun run oracle --only parser,cli,lsp --output /tmp/core-oracle.json
```

The baseline is always `4cb158a6`. The first invocation installs its locked
dependencies and builds its release artifacts in a temporary checkout. The
completed checkout is cached under `~/.cache/zenuml-oracle` (override with
`ORACLE_CACHE`), keyed by full baseline SHA, platform, architecture and Bun
version. Subsequent invocations, including from other worktrees, reuse it.
Do not place the cache inside a worktree. A cache lock makes concurrent first
runs share one build.

The candidate is the current worktree, including uncommitted edits. The report
marks a dirty tree. Candidate builds write to the usual ignored `dist/` paths,
so do not run competing builds in the same worktree. HTTP listeners bind only
to loopback on OS-assigned ports. Each run has its own JSON, logs and captures.
The Playwright regression suite still uses its normal snapshot files and
candidate site fixtures, but does not update goldens. Set `ORACLE_PW_WORKERS`
to reduce contention across worktrees.

| Section | Inputs and comparison |
| --- | --- |
| parser | 228 pinned cases + 144 mixed recovery cases. Compare both published module formats for API shape, validate and parse results, diagnostics, tree nodes and terminal/token offsets. |
| svg | 151 pinned demo cases + 8 malformed, nested or edge cases across 3 themes (477 outputs). Compare the complete render result, including exact SVG text, dimensions, geometry (including serialized key order) and errors through the package's main ESM export. Four more cases exercise the complete ESM and CJS result without a DOM. The evidence file keeps hashes and byte counts for the matching baseline SVGs. |
| svg-generated | Seeded generated documents (`ORACLE_SVG_GENERATED`, default 1,000): heads, messages, fragments, dividers and comments in every position, a quarter cut off or edited. Render each through the main ESM on both arms in Chromium and compare the SVG text, serialized geometry and dimensions. |
| cli | Run the published bin with no DOM. Compare 26 exit codes, stdout, stderr and output SHA-256 sets, plus initial render, updates and SIGINT for DSL and Markdown watch. Only wall-clock watch timestamps are normalized. |
| lsp | Replay the same 99 inputs (12 document and 87 lexical-boundary cases) against the published Worker and stdio entries. Compare initialization, diagnostics, completion, hover, symbols, folding and definition separately by transport. Also replay multiple cursor positions, references with and without declarations, highlights, rename and prepareRename, workspace order and file events, missing URI errors, and incremental UTF-16, multiple-range and full-document edits. Only the before/after values in `lsp-expected-differences.json` and the 14 separately asserted silent recoveries in `lsp-silent-recovery-cases.json` are accepted. |
| lsp-speed | Benchmark the published stdio server after a single incremental edit and after ten edits 30 ms apart. Workloads have 150, 750, 3,000 and 15,000 lines of nested calls, each clean, with an unclosed call or stray brace at the end, and with a broken condition in the middle. The 200-argument call is tested both closed and unclosed. Verify syntax errors are present for invalid cases before measuring a request. Run on an idle machine. Alternate baseline and candidate in ABBA order, with 12 pairs per workload by default. Report median, p95 and the grouped bootstrap 95% interval of paired percent changes. Fail if an interval lies wholly above +10%. `ORACLE_LSP_PAIRS` takes an even count of at least six. `ORACLE_LSP_CASE` selects comma-separated workload names such as `150`, `150-broken-condition`, `750-stray-brace`, `3000-unclosed-call`, or `200-arguments-unclosed`. |
| browser | Use the published ESM main to compare 6 keyboard, mouse and touch edits, 4 menu actions and 16 DSL command scenarios. Check focus, selection, accessibility, source, callbacks and 6 settled screenshots (exact dimensions and alpha, ±1 RGB level for compositor rounding). Compare serialized HTML, including attribute order, over 153 inputs. Also run the candidate Playwright suite against its existing goldens. |
| site | Compare deployed Workbench, six URL renderer cases, and the embed iframe at local built endpoints. Compare emitted site stylesheets, injected main ESM CSS and published declaration bytes exactly against the baseline. |
| render-speed | Paired no-DOM ESM SVG and browser DOM renders. For both valid and recovered documents, measure first render in a fresh process/page and repeat render on a prewarmed process/page with changing DSL. Import time is excluded. Compare outputs and alternate matched inputs in ABBA blocks. Each cell uses at least 60 cold or 300 warm pairs. Raise the even cold count with `ORACLE_RENDER_COLD_PAIRS` or raise `ORACLE_RENDER_WARM_PAIRS` in multiples of 30. Native warm measurements use fresh process pairs for every 30 paired samples, with 64 prewarms per valid arm and 24 per recovered arm in each cohort. Report the paired median percent difference, each arm’s nearest-rank p95 and a 95% interval from 5,000 seeded bootstrap draws. Resample whole process cohorts for warm native runs so a JIT tier shared by one process does not masquerade as independent observations. Other cells resample two-pair ABBA blocks. Fail if either the wall or CPU interval lies wholly above +10%. Native CPU is `process.cpuUsage()` for the render. Browser wall uses `performance.measure` around the render call and CPU uses CDP renderer main-thread `TaskDuration` in `threadTicks` mode. Raw paired samples are retained in section evidence. |
| size | Gzip-9 bytes must match exactly for ESM main, both parser formats and the LSP Worker. Warm browser state is discarded for each cold-start sample. Run alternating arms at 400 kbps/160 ms (6 pairs) and 1.5 Mbps/100 ms (12 pairs), with cache disabled. Compare paired median deltas for initialize, diagnostics and completion. Flag changes in either direction beyond the noise band (larger of 50 ms and 5% of baseline median). Record all raw pairs and both sample p95s, which are maxima at these sample sizes. |

Exit status is nonzero on any contract or byte-size difference, a cold-start
difference outside the documented noise band, or a failed build/check. A
smaller gzip result is reported as a difference too. Use `--only` to separate
contract parity from performance measurements when evaluating a replacement.

For a local repeat, `ORACLE_SITE_REFERENCE` may point to a previously verified site evidence directory containing the baseline site build. The candidate is always rebuilt.
