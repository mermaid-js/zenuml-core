# Core 可达性清单 · 0d2de84a

范围是冻结计数器在 `0d2de84a3f5932e7010db9773badf0cf2861cf4e` 纳入的 28,052 行。清单不删任何文件，也不把到达数当成可删代码预算。按文件的总行数记账，同一文件可以到达多个产物，不应把各列相加。排除了不在计数口径内的依赖、生成代码、测试、上游图标和网站模板。

## 覆盖合计

| 产物 | 到达的源文件行数 |
| --- | ---: |
| `npm-main` | 23,694 |
| `parser` | 3,439 |
| `lsp-worker` | 1,950 |
| `lsp-stdio` | 1,938 |
| `cli` | 10,657 |
| `site-workbench` | 23,768 |
| `site-renderer` | 22,287 |
| `embed` | 22,083 |
| `npm-fonts` | 62 |
| `none` | 734 |

290 个文件中，有 27,318 行到达至少一个发布产物。只有站点或 embed 到达的 825 行不属于 npm 主包、子路径、CLI、LSP 或字体产物。

## 未发布与仅站点

| 分类 | 行数 | 文件 |
| --- | ---: | --- |
| 未找到构建、测试或 Storybook 路径 | 5 | `src/index.ts` |
| 仅测试或 Storybook | 238 | `src/writing/trial.ts` (173)、`src/parser-langium/lexer/index.ts` (55)、`src/index.css` (10) |
| 仅类型检查 | 491 | `src/parser/AntlrTypes.ts` (232)、`src/svg/geometry.ts` (193)、`src/svg/statementContext.ts` (26)、`src/emoji/types.ts` (15)、`src/vite-env.d.ts` (11)、`src/pako.d.ts` (7)、`src/positioning/vertical/StatementCoordinate.ts` (7) |
| 仅站点或 embed | 825 | `renderer.html` (225)、`embed.html` (173)、`src/utils/urlParams.ts` (152)、`workbench.css` (126)、`src/config.ts` (58)、`src/demo-init.ts` (37)、`src/workbench/buildLabel.ts` (23)、`src/main.ts` (19)、`src/main.tsx` (12) |

`index.html` 不是纯站点文件。其 HTML 只部署到 Workbench，但类名 `resize` 也是主包和其他页面共用的 Tailwind CSS 的输入。单独从扫描中排除该文件，把 CSS 哈希从 `a0dd9ca74939` 改成 `1c1ac5743440`。此处按文件计入全部 423 行，不代表 npm 加载这 423 行 HTML，也不代表可逐行删除。

`src/assets/tailwind.css` 的 538 行和 `tailwind.config.js` 的 186 行都到达主包和三页。写作模块 1,038 行到达主包，只有 173 行的 trial 留在测试。Emoji 的 212 行到达主包和 CLI，另 15 行仅为类型。两个滚动函数共 111 行到达主包和三页。npm 发布的 226 行声明已在两个对应子路径计入，项目内 ambient 声明不随包发布。

单文件 CSS 排除试验不能证明成批移除安全，多个文件可能提供同一个候选类。保留运行时重导出的构建连线，即使 Rollup 把连线折叠、没有为它写独立 JS。

## 页面使用者

| 入口 | 使用证据 |
| --- | --- |
| `site-workbench` (`index.html`) | `README.md` 给出生产 Workbench 地址 https://zenuml-web-renderer.zenuml.workers.dev/ ，用于浏览器中检查 main 的最新构建。 `tests/workbench-preview.spec.ts` 和 `tests/workbench-parity.spec.ts` 也访问它。 |
| `site-renderer` (`renderer.html`) | 同一个 Worker 的 https://zenuml-web-renderer.zenuml.workers.dev/renderer ，用于从 URL 荷载渲染。Confluence 应用仓的 `docs/architecture-tokens-save-time-index.md` 把它链接给开发者浏览文档中的 DSL；不是该应用生产运行时调用它的证据。 |
| `embed` (`embed.html`) | 同一个 Worker 的 https://zenuml-web-renderer.zenuml.workers.dev/embed.html 。仓内 `public/embed-container-demo.html` 以 iframe 和 postMessage 使用它。没有找到产品运行时依赖这一地址的本地证据；另一个 `app.zenuml.com/embed` 不是此构建产物。 |
| `e2e/fixtures` | Playwright 本地连接的夹具。正常站点产物不含它们；仅 `INCLUDE_E2E_HTML=1` 的独立构建输出这些 HTML。 |
| `core.zenuml.com` | 独立的 `build:website` / `wrangler.website.toml` 产物，不是根目录 `index.html`。其首页通过 jsDelivr 加载已发布的 UMD 主包和 parser ESM，属于 npm 产物的下游使用，不另计同一份源代码。 |

部署归属由 `vite.config.ts` 的 HTML 输入、`DEPLOYMENT.md`、`wrangler.toml` 和 `.github/workflows/cd.yml` 的构建/部署步骤交叉确认。未访问线上站点或探查实际流量。

## 证据与复算

- **运行时。** 在固定提交的 Git archive 上运行该提交的 Vite release 配置。记录 Rollup 最终 chunk 的模块和保留长度，以及同步、动态加载和 CSS 依赖。站点分别从实际输出的三个 HTML 页面跟踪，而非把共享站点构建整包归给每一页。`0 rendered JS bytes` 表示保留的入口、导出桥或 CSS，不表示该文件全文直接进入同名 JS。
- **生成与打包。** ANTLR/Langium 源文法通过再生成步骤到达产物，正常 release 构建使用已签入的生成文件，并不现场再生成。npm 包清单用 `npm pack --dry-run --ignore-scripts --json` 验证，分别核对根路径和 parser 子路径声明，并核对 Vite 发布字体插件的产物。该 dry-run 在 oracle 提交上执行，固定提交到 oracle 的唯一非脚本更改是新增一个 package.json 命令。
- **样式。** 跟踪 Vite CSS 和 Sass `@use`，再单独检查 Tailwind 扫描影响。对未通过直接构建图到达所有 Tailwind 产物的每个计数输入，单独从扫描中排除它，比较处理后 CSS 哈希。仅匹配扫描 glob 不等于到达产物。站点运行时、CSS 构建时和打包辅助路径在 TSV 中有不同证据。
- **未发布。** 对无产物文件，检查测试夹具构建、TypeScript 解析的测试/Storybook 入口和已发布源文件的类型导入。编译期声明或测试夹具不可仅凭未发布就视为可删除。

在本分支根目录运行，下列命令不创建 Git worktree，也不发布：

```sh
snapshot=$(mktemp -d /tmp/zen-reachability.XXXXXX)
git archive 0d2de84a | tar -xf - -C "$snapshot"
ln -s "$PWD/node_modules" "$snapshot/node_modules"
node scripts/reachability/build-graph.mjs "$snapshot" "$snapshot/graph.json"
(cd "$snapshot" && DOCKER=1 bun run build:release && npm pack --dry-run --ignore-scripts --json > pack.json)
node scripts/reachability/ledger.mjs "$snapshot" "$snapshot/graph.json" "$snapshot/pack.json" /tmp/reachability.tsv
diff -u docs/core-reduction/reachability.tsv /tmp/reachability.tsv
```
