# 0.1.22 2026-12-07

- 全链路点击响应速度深度优化（覆盖文件打开、Git 历史、压缩包、图片、音频、PPT、Markdown、PDF 与 Draw.io）：
  - **Webview 启动与资源拆包优化**：
    - 移除每次打开 Webview 时内联到 HTML 属性中的约 418KB 文件图标映射与未使用的配置对象，改为构建期生成 `out/webview/icon-maps.json` 并仅对压缩包与 Git 历史路由按需预加载与缓存（初始 HTML 体积从约 420KB 降至约 0.6KB）。
    - 在扩展宿主内存缓存静态 HTML 模板（React 外壳、Markdown、PDF、Draw.io）与 Vite manifest，按目标路由在 `<head>` 自动注入 `<link rel="modulepreload">` 与样式表，消除首屏串行加载瀑布。
    - `src/react/main.tsx` 将 `GitHistory` 与 `antd` 主题壳层改为按路由懒加载（音频、图片等非 antd 视图不再加载 `antd` 与 Git 历史代码；入口 `index.css` 从 92KB 降至 0.49KB，入口 `index.js` 从 620KB 降至 358KB）。
    - `heic2any` 与 `utif` 改为在真正需要转换 HEIC/TIFF 时动态加载，图片预览主包 `Image.js` 从 1.4MB 降至 65.6KB。
    - 扩展激活时并行初始化国际化与图标索引（`Promise.all`）。
  - **消除文档打开与目录切换 IPC 往返**：
    - 本地文件（Excel/CSV/TSV/Word/PPT/Font/Epub/ICNS/PSD/XMind/Parquet）打开时直接随初始配置下发 `initialOpen` 并注入 `<link rel="preload" as="fetch">`，前端模块加载即开始预取文件内容，免去 `init -> open` 往返等待。
    - 图片目录扫描、SVG 文本读取、Zip 压缩包解析与 Markdown 阅读器设置在 Webview 启动期间同步预热；Zip 点击目录改为 Webview 本地 0ms 直切（不再往返扩展宿主），解压点击文件改为异步 I/O，列表行组件 `React.memo` 化。
  - **Git 历史打开与提交点击全面提速**：
    - 仓库发现（`RepoDiscovery`）改为异步并行扫描、并发去重并缓存结果；点击 Git 历史按钮时已存在面板立即同步 `reveal`，不再在单次点击中重复执行 3 次同步文件系统与 `git rev-parse` 扫描。
    - 点击提交详情由 3 次独立 `git` 子进程（`show --quiet` + `diff --name-status` + `diff --numstat`）合并为单次 `git show -m --first-parent --root --raw --numstat -M`，并在前后端加入 200 条不可变提交 LRU 缓存、并发去重、竞态丢弃与 40ms 悬停预取（命中缓存即在点击帧 0ms 弹出详情）。
    - `loadRepository` 将 `getLog`、未提交变更统计、当前分支祖先判定与推送配置查询并行化；只读查询不再反复静音/恢复文件监听。
    - 提交列表移除每行 3 个 antd `Typography.Text`（300 行共 900 个组件），改为原生 CSS 省略号并对 `CommitTable`、`CommitRow`、`GraphSvg`（拆分静态路径 `GraphPaths` 与圆点 `GraphVertexDot`）做 `React.memo` 隔离；状态持久化改为 150ms 防抖，开发日志导出弹窗改为打开时按需挂载。
  - **音频、图片与 PPT 交互去阻塞**：
    - 音频预览暂停时停止后台 `requestAnimationFrame` 循环（消除空闲时每秒 12.5 次的整树重绘）。
    - 常规本地图片（PNG/JPG/WebP/GIF 等）跳过多余异步转换流程，快速翻页节流由 300ms 降至 80ms。
    - PowerPoint 缩略图生成改为分片让出主线程并保留用户已点击切换的当前页，避免生成期间点击卡顿或被重置回首页。
- 新增 `test/git/commit-details-perf.test.cjs` 单元测试，验证单进程提交详情在常规/合并/重命名/初始提交下的数据一致性、并发去重与 LRU 缓存命中。

# 0.1.21 2026-12-03

- 更新 README（英文／简体／繁体）：介绍中的格式列表补充 Draw.io（`.drawio`、`.dio`、`.drawio.svg`、`.drawio.png`）、音频（`.wav`、`.mp3`、`.flac` 等）及 `.tsv`。
- Git 历史章节补充按提交信息或哈希搜索、导出开发日志及源代码管理侧栏视图（`kieran-document-studio.gitHistory.scmView`）说明。
- 繁体中文 README 补齐 Mermaid 可视化编辑说明。

# 0.1.20 2026-12-01

- Git 历史哈希搜索下限从 4 位降到 3 位：实测 `git rev-parse --disambiguate` 并不强制文档所说的 4 位下限，3 位与 2 位都能正常解析，而 1 位返回的结果明显是错的（整个仓库里只返回个别对象甚至 0 个）。3 位的扇出约为每 4096 个对象 1 个，即使大仓库也只有几条；2 位是其 16 倍，大仓库下会命中数千条提交，已不属于搜索范畴，故下限定在 3 位。
- 候选对象的类型过滤改为由一次 `git log --no-walk` 完成：该命令会静默跳过非提交对象（blob / tree）并按提交时间倒序返回，因此不再对每个候选单独调用一次 `git rev-parse --verify`。此前短前缀歧义时需要为每个候选起一个 git 进程（2 位前缀在本仓库约 70 次），现在固定为一次。
- 命中上限从「候选对象数」改为「提交数」，并在结果被截断时在底部状态栏提示「哈希前缀命中较多，仅显示其中最近的部分」，不再静默丢弃：
  - 最多合并 20 条哈希命中提交（按提交时间取最近的，不再是按哈希字典序取前 20 个对象）。
  - 单次最多将 400 个候选对象交给一次 `git log`，以避开 Windows 命令行长度上限。
  - 文件历史模式下最多对 50 条提交逐一判定是否改动了该文件。
- 修正文件历史模式下的判定顺序：先用一次 `git log --no-walk` 过滤出提交，再逐条判断是否改动目标文件，避免对 blob / tree 候选做无意义的 `git diff-tree` 调用。
- 哈希识别单元测试补充 3 位接受、2 位与 1 位拒绝的用例；端到端 smoke 增加 3 位与 4 位前缀（覆盖 `--disambiguate` 歧义路径）、2 位不触发哈希解析、以及截断标记是否正确上报的检查。

# 0.1.19 2026-12-01

- 修复 0.1.18 引入的 Git 历史打开后黑屏：响应式布局的 `useViewDensity(viewRef)` 被放在了 `viewRef` 声明之前，构成暂时性死区（TDZ），每次渲染都抛 `ReferenceError: Cannot access 'viewRef' before initialization`，导致整棵 React 组件树卸载、webview 变成空白。
- 新增 `npm run typecheck:view`（`tsconfig.view.json`）对 webview（React）源码做类型检查：此前 `tsconfig.json` 把 `src/react` 整个排除在外，而 `vite build` 只做转译不检查类型，所以上述错误在构建和打包阶段都不会被发现。该检查目前对 Git 历史前端为零错误，并已验证能报出此类错误（`TS2448: Block-scoped variable used before its declaration`）。
- 为使上述检查通过，修正 `ToolbarTooltip` 的 `children` 类型标注（`ReactElement<Record<string, unknown>>`），`cloneElement` 传入 `title` / `aria-label` 不再报重载不匹配。

# 0.1.18 2026-12-01

- Git 历史视图改为按**自身实测宽度**自适应布局（此前只有基于窗口的媒体查询）：视图在完整编辑器标签页、文件历史的窄分栏、以及被拖到侧栏或底部面板时都会切换到对应档位，通过 `ResizeObserver` 观测视图根元素，共 wide / medium / narrow / compact 四档（900 / 700 / 480px）。
- 窄档保留「图谱 + 信息 + 短哈希」三列，作者与相对时间压进信息行右侧（compact 档只保留相对时间，完整内容在悬浮提示中）；同时放开信息列的 `min-width`，不再因为固定最小宽度而撑出横向滚动。
- 图谱列新增宽度预算：分支较多时自动压缩车道间距（最低 7px）并同步缩小提交圆点与连线粗细，保证所有分支仍然可见，而不是把信息列挤出视图或裁掉车道。
- 行为变化：窄档保留短哈希列，900px 以下不再隐藏它（此前 900px 以下即隐藏，而界面其他位置又在复制 8 位哈希）。
- 新增「在源代码管理侧栏中显示 Git 历史图谱」视图（配置项 `kieran-document-studio.gitHistory.scmView`，**默认关闭**）：以 `WebviewView` 复用同一套图谱界面，折叠或切到其他视图时保活（`retainContextWhenHidden`），在侧栏中点击「展开为单编辑器布局」改为打开编辑器中的完整视图。
  - 说明：VS Code 自带的「图表」（`workbench.scm.history`）是核心视图，扩展无法隐藏或替换它，也没有对应的设置项；如不希望两者并存，需要自行在源代码管理栏标题右键取消勾选。
- 测试：`npm run test:git` 新增 5 项，覆盖宽度分档与车道压缩的边界（含压缩后仍须落在预算内、不低于最小间距）。

# 0.1.17 2026-12-01

- Git 历史顶部搜索框支持按提交哈希搜索：此前该框只调用 `git log --grep`，仅匹配提交信息，粘贴哈希通常搜不到任何结果。
  - 搜索词经 `trim` 并转小写后匹配 `^[0-9a-f]{4,40}$` 时（git 解析对象名至少需要 4 位十六进制，完整 SHA-1 为 40 位），额外用 `git rev-parse --verify <词>^{commit}` 向对象库求解；该正则只是是否值得发起一次 git 调用的廉价判断，是否真为提交由仓库裁定。
  - 哈希命中为**附加**结果而非替换：`add`、`face`、`deadbeef` 等本身是十六进制的英文词，其提交信息匹配结果照常保留，不会被劫持。
  - 短前缀同时命中多个对象时，改用 `git rev-parse --disambiguate=` 列出全部候选（单次最多解析 20 个），逐个过滤出 commit 类型后一并展示，树／数据块／标签对象自动排除。
  - 哈希命中按提交时间插入到结果列表的对应位置，并在结果超出当前加载上限时优先保留，避免精确命中被截断丢弃；哈希命中不受分支筛选限制，便于直接定位其他分支上的提交。
  - 文件历史模式下仅保留确实改动了该文件的哈希命中（`git log --no-walk` 不适用路径筛选，改用 `git diff-tree` 单独判定，并正确处理合并提交与初始提交）。
- Git 历史查找挂件（Ctrl+F）支持任意长度的哈希前缀匹配：此前只匹配完整哈希与 7 位缩写，而界面在不同位置分别显示 7 位、复制 8 位、详情弹窗显示 10 位，复制后粘回查找框可能无结果。
- 搜索框占位提示更新为「按回车搜索提交信息或哈希」。
- 为哈希识别与结果合并补充单元测试（`npm run test:git`），并新增 `npm run test:git:smoke`：在本仓库上用真实 `git` 进程验证端到端搜索行为。

# 0.1.16 2026-11-30

- 修复推送会静默改掉分支上游（`branch.<分支>.remote`）的问题：此前顶部工具栏「推送」与右键菜单「推送分支」都无条件使用 `git push -u`，在配置了多个远端的仓库里，勾选多个远端后按顺序逐个 `push -u`，最后一个远端会覆盖上游，导致默认远端被改回字母序靠后的那个（例如从 `department` 变回 `origin`）。
  - 分支已有上游时，推送不再附加 `-u`，保持用户原有的上游配置不变。
  - 分支尚无上游时，只为其中一个远端设置上游，优先顺序为 `branch.<分支>.pushRemote` → `remote.pushdefault` → 本次勾选的第一个远端，不再由循环顺序决定。
- 推送对话框的默认勾选改为读取仓库自身配置（`branch.<分支>.pushRemote` → `remote.pushdefault` → 当前上游），不再固定勾选远端列表中的第一个；读取不到时仍回退为第一个远端。
- 新增 `test/git/push-target.test.cjs` 与 `npm run test:git`，覆盖上游保持、上游首次设置的优先级与 git 配置读取回退。

# 0.1.15 2026-11-30

- 继续为 Git 历史中文界面补充英文命令注释，覆盖 0.1.14 遗漏的入口：
  - 顶部工具栏悬浮提示：`从远程获取 (Fetch)`、`从远程拉取当前分支 (Pull)`、`推送当前分支到远程 (Push)`。
  - 右键菜单合并项：`合并 {分支/提交} 到当前分支 (Merge)`（确认后执行 `git merge`）。
  - 操作对话框标题与按钮：推送分支／标签 (Push / Push Tag)、同步 (Sync)、拉取 (Pull)、检出 (Checkout)、删除标签 (Delete Tag)、删除远程分支 (Delete Remote Branch)、丢弃储藏 (Stash Drop)、重置未提交的更改 (Reset)、清理未跟踪的文件 (Clean)、查看差异 (Diff)。
  - 远程仓库管理：`添加远程 (Remote Add)`、`编辑远程 (Remote Set-url)`、`删除远程 (Remote Remove)`。
- 合并与拣选对话框中的选项统一标注真实 Git 参数：`不提交 (--no-commit)`、`即使可以快进也创建新提交 (--no-ff)`、`父哈希 (-m)`、`记录来源 (-x)`、`强制删除 (-D)`。
- 补全繁体中文（zh-TW）缺失的工具栏提示与远程管理文案，避免回退为英文。

# 0.1.14 2026-11-30

- Git 历史中文界面为操作类菜单项与按钮补充英文命令注释，便于对照原生 Git 命令：右键菜单的检出 (Checkout)、拣选 (Cherry-pick)、还原 (Revert)、合并 (Merge)、重置分支 (Reset)、创建/删除/重命名分支、添加标签、推送/删除标签、应用/弹出/丢弃储藏等。
- 工具栏与同步相关按钮同步补充英文注释：快速同步 (Quick Sync)、获取 (Fetch)、拉取 (Pull)、推送 (Push)、强制推送 (Force Push)、同步 (Sync)。
- 重置与合并选项改用 Git 参数注释，减少歧义：软重置 (--soft)、混合重置 (--mixed)、硬重置 (--hard)、压缩提交 (--squash)，并去掉“重置未提交的更改（混合／硬）”中与参数重复的中文括号。
- 补全繁体中文（zh-TW）缺失的拉取、簽出、揀選、還原及批次操作文案，避免这些菜单项在繁体环境下回退为英文。
- 仅调整中文（zh-CN／zh-TW）显示文案，英文及其他语言界面保持原样。

# 0.1.13 2026-11-24

- 简化 Git 历史顶部工具栏“导出开发日志”入口：移除多余的三项二级下拉菜单，点击导出按钮后直接打开导出配置与预览弹窗（样式仍可在弹窗内自由切换，并保留上次选择）。

# 0.1.12 2026-11-24

- 修复关闭 Git 历史“导出开发日志”弹窗后主界面黑屏的问题：为 Webview 消息桥 `handler` 补齐 `off()` 取消监听方法，避免 React `useEffect` 清理阶段抛出异常导致组件树卸载。
- 优化导出弹窗关闭与切换仓库时的文件统计加载状态清理逻辑，避免中途关闭后再次打开停留在加载中状态。

# 0.1.11 2026-11-24

- 修复 Windows 下导出 Git 开发日志时浏览器启动失败报错 `Failed to launch the browser process: Code: 0` 的问题：
  - 调整 Windows 浏览器探测顺序，优先使用 Google Chrome / Brave，再回退到 64 位与 32 位 Microsoft Edge（同步改善 Markdown 导出 PDF 的浏览器探测）。
  - 为每次启动分配独立临时配置目录 `userDataDir`，清理 `ELECTRON_RUN_AS_NODE` 环境变量，并附加 `--disable-features=msEdgeStartupBoost,msEdgeOnRamp`、`--disable-background-mode`、`--disable-gpu` 等参数避免与 Edge 后台进程发生单例接管退出。
  - 增加多策略启动重试（默认 headless、`headless: 'shell'`、Windows 下忽略 `--disable-extensions`）及遍历多浏览器候选的兜底逻辑；若 Puppeteer 调试通道仍被环境拦截，自动回退至浏览器原生无头 CLI（`--print-to-pdf` / `--screenshot`）完成导出。
  - 增强 Windows 临时目录清理重试（`maxRetries` + `try/catch`），避免文件短暂占用导致导出结果误报失败，并补充明确的中文错误提示。

# 0.1.10 2026-11-24

- 修复 Git 开发日志“分支图快照”导出多页 PDF 时的排版错位问题：将左右分栏的整张超长 SVG 改为原生分页表格（`<table>`）与按行精确裁剪的 `28px` SVG 切片，彻底消除首页空白及跨页后“左图右文”前后分离的现象。
- 支持分支图快照导出 PDF 时在每一页顶部自动重复表头（`图表 / 信息 / 作者 / 日期 / 哈希`），并保证分页断点落在整行之间。
- 修复超长分支或标签名称徽章在固定行高内折行被削顶的问题，增加不换行与超出省略样式；优化打印模式下的页面白底表现。

# 0.1.9 2026-11-23

- 新增 Git 历史“导出开发日志”功能：在顶部工具栏提供二级样式菜单（并在多选提交操作栏提供直达入口），内置三种视觉模板——**卡片时间线**（含统计卡片与每日活跃柱状图）、**正式分页报告**（A4 排版、作者贡献表与提交类型分组）、**分支图快照**（保留分支拓扑连线、标签与提交表格）。
- 新增导出配置与实时预览工作台，支持按当前视图、已选提交、最近 7 天、最近 30 天或自定义日期筛选，支持开关统计概览、排除合并提交、展开提交正文、显示文件与代码行增删统计、按提交类型分组及切换浅色／暗色主题。
- 支持一键导出为高清 2x **PNG 图片**、带页眉页脚与页码的 **PDF 文档**（基于本机 Chromium / Chrome / Edge 渲染）以及零依赖 **Markdown** 文档，导出完成后可直接从通知打开文件。

# 0.1.8 2026-11-23

- 全面清理并汉化 Git 历史视图与扩展宿主端硬编码英文，统一接入现有国际化（i18n）体系并在非中文环境下保留英文回退。
- 汉化顶部工具栏搜索框、仓库／分支／作者筛选下拉框、操作按钮悬浮提示及主题切换提示。
- 汉化提交表格表头（图表、信息、日期、作者、哈希）、当前检出提交提示、储藏标签、底部提交计数与文件历史横幅；相对提交时间改为跟随当前语言格式化。
- 汉化提交详情弹窗、文件变更列表与操作按钮、提交历史查找挂件、批量选择操作栏、仓库与扩展设置面板及远程仓库添加／编辑表单。
- 汉化右键菜单与操作确认对话框中的全部硬编码文案（包括检出、拣选、还原、合并、重置、创建分支、添加标签与批量操作说明）。
- 汉化 VS Code 命令面板与设置中的 Git 历史命令、配置描述、面板标题、未提交更改条目、差异对比工作区标题及快速同步交互提示。

# 0.1.7 2026-10-19

本版补记并正式汇总 `22af6d1d`（2026-10-16，Mermaid 可视化编辑）与 `6c3ba3a8`（2026-10-18，WAV 分析及参数记忆）。这两次提交当时仍沿用 `0.1.6`，且未同步更新日志；这里按本次实际交付版本记录。

- 新增 WAV 音频分析面板，直接读取未压缩 PCM／IEEE 浮点原始采样，提供 FFT 频谱、声谱图与调制频谱，支持单声道查看和左右声道对比。
- 支持选择 FFT 点数、频率范围、线性／对数坐标，以及 900–1,100 Hz 载波快捷范围；频谱与选区联动，声谱图跟随波形缩放和平移，并支持点击定位与拖动选区。
- 调制频谱在所选频段提取希尔伯特包络，提供 0–120 Hz 视图和可配置的参考频率，便于检查 37 Hz、47 Hz 等调幅刺激。
- 分析面板默认收起，展开后才启动后台计算；支持取消、重新计算与收起时停止任务，当前预览内缓存最近三组分析结果。
- 自动记住 FFT 点数、声道、频率范围、坐标和调制参考频率，换文件或重启后恢复；针对单声道和较低采样率适配不兼容参数，初始适配不会覆盖保存的偏好。
- 补齐简体／繁体中文分析界面、幅度单位和频点间隔说明，改善窄窗口刻度与参考线标签布局；区间频谱最多取 64 个窗口，声谱图最多取 160 个窗口，包络分析最多取起始 8 秒或 524,288 点。
- 新增 Markdown Mermaid 流程图的可视化编辑功能。
- 统一使用 `kieran-document-studio-<version>.vsix` 命名，所有安装包输出到工作区 `outputs/vsix/`，截图与测试记录另存同名版本目录；取消功能后缀，并在 AGENTS.md 中明确版本递增与更新日志要求。
- 核对独立维护以来的提交与本地安装包，补记 0.1.0 的焦点修复和品牌调整，并说明 0.1.4 的版本提交缺口。

# 0.1.6 2026-10-14

- Add offline editing of .drawio, .dio, .drawio.svg and .drawio.png using the pinned draw.io 32.4.1 engine and an independent VS Code adapter.
- Preserve editable metadata in SVG/PNG round trips and exports; integrate text dirty state, undo/redo, custom PNG backups and native saves.
- Synchronize external text changes, reject stale writes, and support read-only diagram preview/export.
- Add New Diagram/Open Diagram commands, source notices, integrity hashes and focused regression tests.
- Require VS Code 1.95+ for the bundled engine's browser runtime; retain existing branding, logo, audio, image and PDF functionality.

# 0.1.5 2026-10-14

- Add a read-only audio viewer with per-channel waveform, time ruler, moving playhead, click-to-seek, zoom, pan and overview navigation.
- Add selection-based A–B looping, playback speed, volume, mute and workspace playback-position restoration without autoplay.
- Stream PCM/IEEE float WAV waveform processing in an inline worker, preserve source metadata, and cache bounded peak envelopes by file version.
- Use available browser decoders for other audio formats with size checks and clear unsupported/truncated-file messages; retain native playback when waveform processing is cancelled or unavailable.
- Include the pending image zoom/pan fix from 0.1.4 and preserve the current independent brand and logo.

# 0.1.4 2026-10-14

历史记录补充：保留的本地安装包内部版本为 `0.1.4`，但 Git 中没有独立的 `0.1.4` 版本提交；以下图片改动随后随 `cd16e0db` 一并提交到 `0.1.5`。

- Pan zoomed images by dragging, with bounded movement and grab/grabbing cursors.
- Zoom around the pointer; double-click or use Fit to restore the centered view.
- Preserve Browse wheel navigation and arrow/thumbnail navigation; reset the view on image changes.
- Restrict zoom events to the active image viewport and avoid conflicting carousel swipes.

# 0.1.3 2026-10-13

- Combine PDF heading navigation and first-view table column fitting in one release.
- Generate nested PDF bookmarks and semantic heading tags from Markdown headings without inserting a visible table of contents.
- Preserve exact heading destinations, filename/date headers, page-number footers, and the current product logo.
- Keep CSV/TSV/Excel/ODS fitting limited to each worksheet's first display, preserving later manual widths and clean document state.

# 0.1.2 2026-10-13

- Fit columns when the current worksheet is first displayed in CSV, TSV, Excel, and ODS viewers. Defer other worksheets until first activation, including restored selections.
- Treat initial fitting as display layout: do not mark the file dirty or add an undo entry. Manual fitting remains an editable action.
- Preserve manual column resizing while editing and switching worksheets.

# 0.1.1 2026-10-12

- Keep the independent extension identity, current logo, source notices, and branding checks from main.
- Add Markdown PDF export to the command palette, editor toolbar, and editor/file context menus.
- Synchronize and save edited content before export, allow destination selection, and report export errors.
- Print the source filename and local export date in the header and current/total page numbers in the footer.
- Omit generated tables of contents and PDF bookmarks without modifying source TOC directives.
- Wait for diagrams and fonts before rendering; close the browser and clean temporary files after failure.
- Lock dependencies and run PDF regression tests in CI.

# Kieran Document Studio

## 0.1.0 — independent community fork

- Use independent publisher `chihang03` and extension ID `chihang03.kieran-document-studio`.
- Introduce an original product icon and explicit maintainer/upstream attribution.
- Isolate command, custom editor, configuration and theme namespaces; see `docs/migration.md`.
- Remove inherited author/sponsorship claims and the upstream telemetry connection.
- Remove the inherited migration that deleted shared VS Code WebStorage.
- Retain upstream MIT copyright, source history and third-party notices.
- 历史补记：`246732bf`（2026-10-11）修复关闭“关于”面板后编辑器焦点恢复不可用的问题。
- 历史补记：`cddf638d`（2026-10-11）补齐 Webview 标题、Git 历史界面及主题中的独立品牌信息。

## 独立品牌建立前的开发分支补记

以下记录来自 `feat/markdown-pdf-export`。本次核对（2026-10-19）时，这些提交不在当前分支的提交链中；版本号是该开发分支当时的内部版本，不作为 Kieran Document Studio 的正式版本序列。

- `4.2.1`，2026-10-10，`632688fe`：新增 Markdown PDF 导出并初始化当时的开发 fork；原提交未更新日志。
- `4.2.2`，2026-10-10，`2ba7250c`：新增 PDF 页眉、页码并移除自动目录；原提交未更新日志。
- `4.2.2`，2026-10-10，`3c85fce5`：在 PDF 集成测试前构建导出模板，属于该开发版本的 CI 调整。
- 另保留一份内部版本为 `4.2.3` 的本地安装包，但所核对的分支历史中没有对应版本提交；该包作为历史构建归档保留。

## Upstream history (retained)

The entries below describe the inherited Office Viewer project. Their versions are not Kieran Document Studio releases.

---

# Change log

# 4.2.0 2026-8-16

Markdown Editor:

- Support configuring automatic focus restoration.
- Reduce redundant focus restoration when switching tabs.
- Fix Shift+Enter not working in IR mode.
- Fix Markmap and heading anchor jumps in IR mode.

PDF:

- Update PDF.js to v3.1.
- Remove the extra green indicator on the bookmark sidebar.

XMind:

- Fix inability to drag the canvas.

Git History:

- Improve reset button hover color.
- Improve toolbar button placement.

# 4.1.9 2026-8-13

Markdown Editor:

- Support rendering workspace images.
- Support pasting images to workspace paths.
- Support Markmap diagrams with interactive features.
- Support WikiLink graph.
- Fix overlapping alert text in IR mode.
- Fix input issues after leaving the math formula editor.

Excel:

- Support opening empty XLSX files.

XMind:

- Support editing XMind files.

SVG:

- Support customizing the preview overlay.
- Use HTML syntax to support inline CSS highlighting.

Git History:

- Show details for stash and uncommitted changes.

Editor:

- Change dirty indicator to asterisk.

# 4.1.8 2026-7-28

Excel:

- Add insert image support.
- Add image crop tools.
- Add pivot table read/write support.
- Add select-all-cells support.
- Add advanced replace options.
- Improve XLSX loading performance.
- Improve image selection and dragging behavior.
- Fix inaccurate image drag anchor positioning.
- Hide the theme toggle while loading.

Markdown Editor:

- Fix link and image edit popover layout issues.
- Align frontmatter property key icons.

PDF:

- Improve sidebar styling.

# 4.1.7 2026-7-24

Markdown Editor:

- Support hard line breaks (`Shift+Enter`).
- Support opening PlantUML diagrams in the browser.
- Update Mermaid toolbar color scheme.
- Update Edit in VS Code icon color.

Excel:

- Add auto-fit columns action.
- Update toolbar VS Code icons.
- Polish sheet tab interaction area (WPS-style navigation, sheet list menu, and active tab scrolling).
- Fix:
  - Tolerate unsupported formats and formulas.
  - Fix inaccurate cell positioning after scrolling.
  - Fix workbook loading failure caused by expanded data validation rules.
  - Fix merged cell region recognition for the default selected cell.
  - Fix CSV loading failure when the first row is empty.

PDF:

- Add PDF Pro tools and polish the tools dialog.

Git History:

- Improve details dialog positioning.

# 4.1.6 2026-7-20

Markdown Editor:

- Focus the find input after clicking the find button.
- Fix anchor and footnote jump failure in documents.

Excel:

- Add formula bar.
- Improve VS Code theme compatibility.
- Add an Edit in VS Code action to the CSV editor toolbar.
- Add filter changes to history and increase zoom debounce delay.
- Fix:
  - Fix inability to save edited empty CSV files.
  - Sync clipboard highlight when switching sheets.
  - Prevent image selection when selecting a range.
  - Prevent images from appearing across all sheets.

Diff:

- Skip CSV and DOCX files in diff view.

# 4.1.5 2026-7-8

Fix:

- Fix unexpected file reload on edit.
- Prevent Zip Slip path traversal in archive extraction(Reported by Mykhailo Kholiev).

Git History:

- Improve git history view UI.
- Change date format to yyyy-MM-dd.
- Support more remote URL formats.

Markdown Editor:

New:

- Add Shift+Tab support.
- Add typewriter mode support.
- Add new line button for quick row insertion.
- Support quick drag to resize images(Pro Feature).

Update:

- Improve large file editing performance.
- Add replace feature to find component.
- IR mode: support block drag-and-drop and table enhancements.
- Beautify context menu and settings modal.
- Remove automatic double quote completion.
- Remove default 400px code block height limit.

Fix:

- Fix failure to edit tags and wikilinks normally.
- Fix extra blank line left after deleting sublist
- Fix settings modal closing when deleting prompt or model.

Excel:

Update:

- Copy cells with HTML formatting.
- Support zoom adjustment via scroll wheel.
- Preserve formatting when pasting from Excel.
- Support editable image drag and resize.
- Support cell selection in config function.
- Improve user interaction and context menu appearance.
- Change page scrolling from cell-based to pixel-based.

Fix:

- Fix find component focus accuracy.
- Fix vertical alignment display error.
- Fix cell text overflow, editor overlay, and row height.
- Fix cell interaction and descending sort after sorting.

# 4.1.3-4 2026-7-3

Fix:

- Fix SVG loading failure.
- Fix PPTX loading failure.

# 4.1.2 2026-7-3

Markdown Editor:

- Improve AI review panel.
- Add quick action presets for AI Polish.
- Add output language selection for AI Polish.

Fix:

- Fix math formulas and diagrams (Mermaid, PlantUML) not rendering correctly after code block lazy-loading optimization.

# 4.1.1 2026-7-3

Markdown Editor:

- Add code search support within code blocks.
- Improve editor performance when handling multiple code blocks.

Export:

- Move PDF export margin inside the content container.
- Upgrade html-to-docx for improved DOCX export quality.
- Dynamically load export dependencies (HTML, DOCX, PDF) to reduce extension size.

Git History:

- Add warning echo for Git operations.
- Fix graph being incorrectly dimmed.
- Align author filter options and simplify filtered graph.

Update:

- Improve view rendering performance.
- Replace cheerio with node-html-parser.
- Dynamically load Mermaid and Puppeteer to reduce extension size.

Fix:

- Resolve inline HTML rendering issue.
- Resolve file loading failure on Windows virtual space.

# 4.1.0 2026-7-1

New: Add Parquet file format support.

Markdown Editor:

- Improve visual design.
- Update keyboard shortcuts.
- Support code block font configuration.
- Improve light/dark mode switching logic.
- Fix failure to open relative path files in IR mode.
- Support font size adjustment via scroll wheel in the editor.

Pro:

- Introduce Pro license activation.
- Remove Sponsor banner after Pro activation.
- Support custom font color and background color editing.
- Support adjusting image width and height in the Markdown editor.
- Support beautiful PDF / HTML / DOCX export with theme, font, and font-size options.

Git History:

- Improve visual design.
- Adjust Git branch colors for better visibility in light mode.
- Gray out non-current commits while loading Git history view.
- Fix color inconsistency between graph lines and branches in Git history view.

# 4.0.9 2026-6-29

Update:

- Restore missing HTML viewer previewer registration.
- Fix outline loading failure caused by special headings (code blocks, line breaks).
- Improve file loading performance by streaming via webview URI instead of message buffer transfer.

# 4.0.8 2026-6-29

Markdown editor:

Update:

- Add image preview.
- Beautify CodeMirror toolbar.
- Disable latex syntax validation.
- Remember last selected theme preference.
- Sync settings to other editors after modification.
- Support expandable code blocks with configurable height.

Git History:

- Improve Git view and Git history view styling.
- Support double-click to quick push in Git view.
- Git history view supports pull and batch operations.

Fix:

- Support saving links with spaces.
- Fix class file decompilation failure.
- Fix Wikilinks in remote environment.
- Preserve bold text color in light theme.
- Prevent file cache generation after each view.
- Fix relative links and images in remote environment.
- Fix markdown editor loading issue for Russian locale.
- Fix the missing margin for the first child element at the top of the page.

# 4.0.7 2026-6-26

New:

- Support editing Vditor configuration via a configuration file.
- Markdown editor supports remote and web workspaces (vscode-vfs, vscode-remote).

Update:

- Beautify alert color.
- Improve PDF loading performance.
- Improve Git history view styling.
- Improve TIFF/HEIC loading performance.
- Change the default Excel font size to 11.
- Remove Git history caching for more accurate data.

Markdown:

- Add AI polish usage tip in settings panel.
- Fix CodeMirror font not syncing with typography settings.
- Fix pasted math formula blocks being converted into code blocks.

Fix:

- Fix incorrect read-only mode detection.
- Fix remote URL order in Git view with multiple repositories.

# 4.0.6 2026-6-26

New:

- Full support for Excel.
- Support editing DOCX files.
- Support the web version of VS Code.

Markdown:

- Support Wikilinks.
- Support AI-powered polishing.
- Support configuring editor typography.
- Support previewing and editing inline HTML.
- Support highlighting and autocompletion for latex formulas.

# 4.0.5 2026-6-23

Important: **Refactor Markdown editor**: beautified UI with modernized toolbar, in-page search (Ctrl/Cmd+F), and real-time code block editing

Other:

- Update Material Icons
- Add Kusto (KQL) syntax highlighting
- Beautify Git history view: refreshed styling and a commit details panel
- Support batch Git operations: push branches, add tags, and delete tags across multiple remotes in one action

# 4.0.4 2026-6-19

New:

- Add Kotlin syntax highlighting
- Add Nginx conf syntax highlighting
- Add anonymous usage telemetry (respects VS Code global telemetry settings)

Update:

- Beautify the SVG and PDF view
- Hide sponsor banner in Excel view while loading
- Refresh Git history after deleting filtered branches

# 4.0.3 2026-6-18

Important:

- Redesign the One Dark Modern theme
- Add Git history management feature

New:

- Add SVG editor
- Add support for ODS format
- Add syntax highlighting for TOML
- Add YAML outline and anchor navigation support

Update:

- Add dark mode toggle to PDF viewer
- Update markdown editor default theme
- Add icons for Parquet, SQLite, and DuckDB
- Change the default PPTX view to light mode
- Support quick switch color in markdown editor

# 4.0.2 2026-6-15

- Integrate HTTP client for `.http` and `.rest` files
- Support XMind, PSD, ICNS, HEIC and TIFF formats

# 4.0.1 2026-6-14

- Better zip viewer
- Fix excel save tip gone

# 4.0.0 2026-6-14

- Support pptx and epub files
- Support 7zip and tar.gz archives
- Better support for docx, excel, pdf and archives

# 3.5.7 2026-6-12

- Fixed paste image failed in markdown editor

# 3.5.6 2026-6-10

- Update puppeteer-core version
- Beautify zip,font,image and markdown view
- Fix command 'office.markdown.paste' hijacks ctrl/cmd+v

# 3.5.5 2026-6-8

- Update mermaid version
- Integrate Vditor resources
- Fix Excel cell shortcut keys not working on MacOS

# 3.5.4 2025-4-28

- Support edit excel and csv file.

# 3.5.3 2025-4-17

- Support view rar file.

# 3.5.2 2025-4-10

- Compatible with rest client.

# 3.5.1 2025-4-7

- Better support for zip viewer.
- Update extension name and icon.
- Support export markdown with Mermaid.

# 3.5.0 2025-1-14

- Remove markdown editor border.

# 3.4.8 2024-12-14

- Modify the font of the markdown editor.

# 3.4.6 2024-12-13

- Add more markdown editor theme.
- Support refresh for zip viewer.

# 3.4.2 2024-9-28

- Fixed "Edit In VS Code" shortcut not working.
- Fixed copying content failure in preview mode.

# 3.3.4 2024-6-4

- Better csv and zip support.

# 3.3.3 2024-5-6

- Support edit svg in VS Code.
- Fix shortcut key conflict with Copilot.
- Support display font item name and search font item.

# 3.3.2 2024-4-6

- Support sort zip items.

# 3.3.1 2024-3-30

- Update font and pdf viewer.

# 3.3.0 2024-3-29

- Rewrite the UI front end using React.

# 3.2.5 2024-3-8

- Add shortcut document.
- Update editor switch icon.
- Fix load chinese zip entry failed.

# 3.2.4 2024-3-5

New:

- Support view woff2 font.
- Support modifying editor theme individually.

Markdown

- Follow vscode editor font size.
- Add button to quick switch markdown editor.

Other:

- Support edit in vscode for csv.
- Support edit in vscode for svg.
- Only use image viewer for svg.

# 3.2.0 2024-3-4

- Use vscode default editor when diffing.
- Fix cannot save outline state for macOS.
- Fix cannot find chromium path on macOS.

# 3.1.7 2023-9-32

- Fix export markdown to docx fail.

# 3.1.5 2023-5-18

- Support view apk file.

# 3.1.4 2023-5-4

- Support view zip file.

# 3.1.2 2023-4-25

- Change inactive tab foreground color.

# 3.1.1 2023-4-24

- Update peek view colors.
- Remove semantic highlighting.

# 3.1.0 2023-4-13

- Better theme colors.
- Markdown:
  - Katex compatible wrong formula.
  - Load the chart with a white background.
  - Support for rendering latex formulas in an offline environment.

# 3.0.4 2023-4-11

- Modify the background color of the theme.

# 3.0.2 2023-4-5

- Update extension icon.

# 3.0.1 2023-4-3

- Fix git view cannot view pictures.
- Support for reloading workspace docx after file changes.
- PDF:
  - Fixed sometimes opening PDF failed.
  - Do not display the sidebar on small screens.
  - Support export markdown to pdf without outline.

# 3.0.0 2023-3-29

- Better docx rendering.

# 2.9.6 2023-3-7

- Reduce the size of the excel save notice.
- Support resizing the view through ctrl/meta with mouse scrolling.
- Word:

  - Fix cannot display images.
  - Fix pager jumping incorrectly.
  - Reduce pagination navigator size.
- Markdown:

  - Support hide toolbar.
  - Fix extension activation failure when rest client exists.
  - Support open hyperlinks via meta or middle mouse button.

# 2.9.5 2023-1-12

- 更新主题的editorInlayHint颜色.
- Markdown:
  - 代码块预览增加行号显示.
  - 支持配置代码块颜色样式.
  - 粘贴图片路径增加workspaceDir变量.
  - 修复无法导出PDF.
  - 修复无法显示绝对路径的图片.

# 2.9.4 2022-12-20

- 调整代码块颜色.
- 支持设置导出pdf的chromium路径.

# 2.9.3 2022-12-10

- 修复Pdf部分字体无法加载.
- QuickItem和菜单的border颜色优化.

# 2.9.2 2022-12-6

- 修复表格工具栏消失.
- 保存xlsx时增加确认框.
- 导出Html和docx时不生成目录.
- 修复图片过多时无法显示图片文件名.

# 2.9.1 2022-11-23

- 调整markdown编辑器小屏下的大纲宽度
- Markdown转换的Pdf调整页面边距.

# 2.9.0 2022-11-9

- Speed up extension activation.

# 2.8.1 2022-10-29

- Fix preview html unable to load images.
- Markdown:
  - Support export to docx.
  - Fix hr can not display on dark theme.
  - Edit math formulas using different background colors.
  - Fix export pdf not rendering math formulas that start or end with spaces.

# 2.8.0 2022-10-24

- Change markdown editor default language to english.
- Supporting change of language for editor [en_US, ja_JP, ko_KR, ru_RU, zh_CN, zh_TW]

# 2.7.9 2022-10-23

- 修复小屏下工具栏丢失.

# 2.7.8 2022-10-19

- Markdown:
  - 修复导出的pdf数学公式显示异常.
  - 优化自带主题的markdown显示效果.
- Pdf:
  - 优先显示大纲视图.
  - 美化部分视觉效果.
  - 修复只能显示二级大纲.

# 2.7.7 2022-10-18

- markdown:
  - 升级katex版本.
  - 固定工具栏位置.
  - 记住文件最后的编辑位置.
  - 修复切换不同的markdown总数没有更新.
  - 修复小屏下工具栏样式异常, 以及无法显示大纲.

# 2.7.5 2022-10-12

- 优化大纲切换的焦点.

# 2.7.4 2022-10-11

- markdown
  - 修复字数没有实时更新.
  - 修复diff视图无法显示图片.
  - 修复部分情况下在外部编辑后没有实时更新.
- 修复excel无法保存更新.
- 图片浏览器支持通过ctrl+滑动放大图片.

# 2.7.3 2022-10-5

- 完善焦点聚焦逻辑.
- 支持ctrl+shift+v粘贴为纯文本.
- 增加自动清理webview缓存.
- Markdown:

  - 自动识别粘贴的图片类型.
  - 修复粘贴文本后选中的文本还在.
- 预览Html支持解析本地js文件.

# 2.7.2 2022-9-15

- 移除图片中的空格.
- 修复latex公式显示不全.

# 2.7.1 2022-9-5

- 优化编辑器焦点恢复功能.

# 2.7.0 2022-9-2

- 升级vditor版本.
- 增加设置编辑器焦点的延迟.
- 美化右键菜单样式, 点击其他地方后隐藏菜单.

# 2.6.9 2022-8-29

- 修复代码块背景颜色异常.

# 2.6.8 2022-8-28

- Markdown: 修复显示绝对路径图片的设置无效.
- Xlsx:
  - 支持查看xlsm文件.
  - 加快excel文件打开速度.
  - 修复xlsx超过26的列无法显示.

# 2.6.7 2022-8-28

- Markdown:
  - 修复分割线无法显示.
  - 移除单引号和美元符号的补全.
  - 导出的pdf目录序号修改样式为圆圈.
  - 支持关闭代码预览, 修改代码块背景颜色.
- 修复查看docx文件时, 如果页面数量页面错乱.

# 2.6.1 2022-6-19

- 修复在Vditor无法打开相对路径的markdown.

# 2.6.0 2022-6-13

- 对主题的自适应功能进行优化.
- 修复编辑markdown时输出了无关日志.

# 2.5.8 2022-6-7

- 支持打开dotx文件
- markdown编辑器支持打开图片超链接
- 更新超链接颜色

# 2.5.7 2022-6-7

- 优化粘贴图片的逻辑
- 优化自动主题颜色的边框颜色
- 保存后更新字数总数
- 修改默认代码主题

# 2.5.5 2022-5-28

- 支持配置markdown粘贴图片的路径
- 更新vditor版本

# 2.5.1 2021-12-29

- 增加稳定性, 修复图片有时保存失败
- Support save outline open state.

# 2.5.0 2021-12-27

- Update markdown editor:
  - To open a hyperlink, need to hold down ctrl.
  - Support chose image from toolbar.
  - Update editor when external update.
  - Open source code editor as beside.
- Fix puml editor not trigger save.
- Fix html preview not support untitle document.

# 2.4.2 2021-12-4

- Fix markdown editor cannot cut, loss focus.

# 2.4.1 2021-9-9

- Rollback docx support.
- Fix http auto-complection fail.
- Reduce markdown editor cache usage.

# 2.4.0 2021-8-3

- Better http client support.
- Fix markdown editor cannot save.

# 2.2.2 2021-6-19

- Speed up picture pasting

# 2.2.0 2021-6-2

- Not trigger vscode hotkey when match markdown hotkey.
- Support immediately preservation.

# 2.1.1 2021-5-27

- Change vditor mode from ir to wysiwyg.
- Fix markdown cannot type tab.
- Reduce markdown editor padding.

# 2.0.0+

- Support ods file.
- Remove top button of word document.
- Remove markdown style.
- Support inline markdown.
- Support export to html.
- Markdown support auto quote.
- Change viewer name as editor.
- Change default markdown editor as vditor.

# 1.9.1 2021-1-18

- Fix cannot view big xmind.
- Support follow theme with docx viewer.
- Image viewer support show pixel.

# 1.9.0 2020-12-30

- Support view csv file with utf8 encoding.

## 1.8.9 2020-12-21

- Update java decompiler version, change priority as option.
- Markdown editor support paster as plain text.

## 1.8.1 2020-11-24

- Change export markdown pdf chinese font to 'Song  style'
- Export markdown auto add bookmarks.
- Update markdown list style.

## 1.8.0 2020-11-24

- Support play flash swf animation.

## 1.7.10 2020-11-23

- Support open link from markdown.

## 1.7.9 2020-11-19

- support paste image file in markdown editor.

## 1.7.7 2020-11-17

- Update status bar when open markdown editor.

## 1.7.5 2020-11-11

- Add java class decompiler.

## 1.7.1 2020-11-3

- Support generate outline for pdf.

## 1.7.0 2020-11-2

- Support export markdwon to pdf.
- Support edit xlsx、xls、csv.

## 1.6.0 2020-10-19

- Add font viewer.
- Adjust markdown style and fix save fail bug.

## 1.5.0 2020-10-16

- Enhance Image viewer.

## 1.4.3 2020-10-12

- Fix paste fail in terminal.
- Using hyperMD as default markdown editor.

## 1.4.0 2020-10-9

- Integrate stackedit to edit markdown.
- Add csv support.

## 1.3.0 2020-10-8

- Add plantuml support.
- Adjust svg css.

## 1.2.0 2020-10-8

- Add pdf support.
- Add xmind support.

## 1.1.0 2020-10-8

- Add epub support.
- Add svg support.
- Add photoshow support.
- Add windows reg support.
- Add paginition to docx view..
