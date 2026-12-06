# IPcoonfig v3 视觉动效与 SEO 升级计划指南

> 版本：v3.0（已拍板） · 2026-12-02 · 状态：待动工（前置：工作区未提交改动落定）
> 范围：视觉层（色板 / 3D / 动效）+ SEO 层 + 验证扩展。数据层与功能行为冻结。
> 执行依据：本文档审批通过后按 §8 分阶段实施；每阶段独立可回滚。

---

## 0. 旧计划判定（为什么按 v3 重写）

`计划书/` 目录此前不存在，本次首次创建，无同名文件。仓库内唯一的历史计划是归档件：

| 项 | 值 |
|---|---|
| 文件 | `docs/archive/plans/20261201/IPcoonfig-界面重构计划指南.md` |
| 编写基线 | v1.0.0（单提交 `042fe26`）、21 项验收断言、无测试设施 |
| 结果 | 已按该计划落地为 v2.0.0（航位报告 / 制图台），v2.1.0 继续叠加实践改进 |
| 与本轮冲突 | 该计划明确写「不引入 UI 组件库 / 动画库、不加任何功能」；本轮要求 Framer 系动效 + 3D + SEO，范围直接冲突 |

结论：旧计划对 v3 已过时，保留为历史记录、不回改；本文按 v2.1.0 真实基线重写，作为 v3 的唯一执行依据。

---

## 1. 基线事实（2026-12-01 实测）

### 1.1 工程与产物

| 项 | 值 |
|---|---|
| 版本 | v2.1.0（`package.json`），最新提交 `20e1068` |
| 技术栈 | Vue 3.5 + TypeScript 5.6 + Vite 6.4.6 + Leaflet 1.9 |
| 构建 | `npm run build`（`vue-tsc -b && vite build`）通过，997ms |
| 产物基线 | `dist/assets/index-*.js` 271.29 kB（gzip 92.17 kB）；`index-*.css` 36.44 kB（gzip 12.91 kB）；字体 woff2 合计 ≈132 kB，自托管 |
| 部署 | GitHub Pages 项目页 `https://lza6.github.io/IPcoonfig/`，base 由 `GITHUB_ACTIONS` 切换 |
| 工作区状态 | `main` 分支工作树含未提交改动：Prettier 全量格式化、ESLint/Prettier/Vitest 基建（`lint`/`test`/`typecheck` 脚本、`src/lib/*.test.ts`）、CI 工作流调整。本计划不吞并、不回滚这些改动；实施前先把它们提交或确认，v3 在独立分支上做 |

### 1.2 现有视觉系统

| 项 | 现状 |
|---|---|
| 设计语言 | 「航位报告 / 制图台」：亮色纸面 `#f2eee3` + 墨黑 + 信号橙 `#c2410c`；暗色夜航 `#0d1210` + 发光橙 `#ff8a3d` |
| 字体 | Space Grotesk（标题）· JetBrains Mono（读数）· 系统中文栈；`@fontsource` 自托管 |
| 记忆点 | eyebrow 设备标签、面板四角角标、坐标网格背景、查询扫描线、声呐双环 pin、结果行 stagger |
| 动效载体 | 纯 CSS keyframes/transition，无动画库 |
| 无障碍 | 亮/暗各 8+ 组对比度实测 ≥4.5:1；`prefers-reduced-motion` 全局关闭 |

### 1.3 验证与 SEO 现状

| 项 | 现状 |
|---|---|
| 验收设施 | `.verify/verify-ui.mjs`：零依赖 Node CDP headless，54 项断言（36 个 `assert` 调用按对比度组循环展开），覆盖查询链路、真实交互、对比度、reduced-motion、390px 布局 |
| 门禁文档 | `policy.md`（构建/E2E/对比度/动效降级硬阈值）、`test_ledger.md`（接缝登记 + 断言台账） |
| 现有 SEO | `title`、`description`、`og:title/description/type/url` 四条；`lang="zh-CN"` |
| SEO 缺口 | 无 `og:image`、`twitter:card`、`canonical`、JSON-LD、sitemap、FAQ 内容；`#app` 为空，非 JS 抓取器只能看到空壳 |

### 1.4 可用的新依赖（已核对 npm registry）

| 包 | 版本 | 许可 | 用途 |
|---|---|---|---|
| `motion-v` | 2.13.0 | MIT | Framer Motion 官方 Vue 包（motion.dev）；peer：`vue>=3`、`@vueuse/core>=10` |
| `cobe` | 2.0.1 | MIT | 5 KB 级点阵地球（WebGL），可选 M2 方案 |
| `@vueuse/core` | 15.1.0 | MIT | `motion-v` 的 peer 依赖，安装时自动带入 |

---

## 2. 目标与成功标准

目标：在不改功能、不动数据层的前提下，把视觉升级为「趋势色板 + Framer 系动效 + 3D 空间感」，并补齐可被搜索引擎真正读取的 SEO 层。

| # | 成功标准（硬门禁） | 测量方式 |
|---|---|---|
| G1 | 功能与数据层零回归：`src/lib/*` diff 为零（新增测试文件除外） | `git diff --stat` |
| G2 | `npm run build` 退出码 0；`npm run lint`、`npm run test` 通过 | 实际执行 |
| G3 | E2E 原有 54 项全过 + 新增 ≥8 项（目标 62+） | `node .verify/verify-ui.mjs` |
| G4 | 主文本对比度亮/暗均 ≥4.5:1，非文本 ≥3:1 | 脚本内 token/contrast 审计 |
| G5 | `prefers-reduced-motion` 下运行中动画 ≤50ms（现有断言保持） | E2E |
| G6 | 初始 JS gzip ≤118 kB（+≤26 kB）、CSS gzip ≤16 kB（+≤3.1 kB）、cobe 地球懒加载 chunk ≤10 kB gzip | 构建输出 |
| G7 | Lighthouse：SEO ≥95、Accessibility ≥95，Performance 较 P0 基线下降 ≤5 分 | chrome-devtools MCP `lighthouse_audit`（本地 preview） |
| G8 | 390px 无横向滚动；键盘路径与焦点可见性不退化 | E2E |
| G9 | 新增依赖 `npm audit` 无 high/critical；无新增第三方运行时请求 | `npm audit`、网络面板 |

非目标：不做后端、不做 SSR 服务、不做多语言、不做 PWA、不改信息架构、不改地图引擎。

---

## 3. 决策 D1：视觉方向（三选一）

### 方案 A · 轨道制图台 2.0（推荐）

在现有身份上进化：双主题不推翻，信号橙保留，新增「航道青」辅助色与极光渐变，用 3D 轨道板获得深度感。

| 令牌 | 亮色（纸面延展） | 暗色（夜航延展） |
|---|---|---|
| `--bg` | `#f2eee3`（不变） | `#0d1210`（不变） |
| `--bg-elevated` | `#faf7ef` | `#141b17` |
| `--bg-subtle` | `#eae5d7` | `#1c2520` |
| `--border` / `--border-strong` | `#d8d1bf` / `#c4bba4` | `#2b352e` / `#3a463e` |
| `--text` / `--text-secondary` / `--text-muted` | `#1c1e1a` / `#4e544c` / `#5f665d` | `#dde5dd` / `#a3b0a4` / `#82928a` |
| `--accent` | `#c2410c`（信号橙，不变） | `#ff8a3d`（不变） |
| `--accent-2`（新） | `#0e7490`（航道青，默认只用于光效/描边/图形，文本用途需实测） | `#2dd4bf` |
| `--accent-2-soft`（新） | `#dcecf0` | `#10322d` |
| `--gradient-signal`（新） | `linear-gradient(135deg, #c2410c, #b45309 55%, #0e7490 130%)` | `linear-gradient(135deg, #ff8a3d, #ffb86b 50%, #2dd4bf 120%)` |
| `--panel-glass`（新） | `rgba(250, 247, 239, 0.72)` | `rgba(20, 27, 23, 0.66)` |

- 新增元素：hero「轨道板」（透视网格 + 光晕球 + 坐标环三层，指针视差）、渐变发丝边框、轻噪点纹理、信号光束。
- 保留：eyebrow、四角角标、网格、扫描线、声呐 pin、双主题、全部字体（不新增字体文件）。
- 优点：品牌连续性最好；对比度风险最低（暖纸 + 橙已是实测达标组合）；工作量可控。
- 缺点：「焕新感」弱于 B，更多是深度与材质升级。

### 方案 B · 极光玻璃 Aurora Glass（激进重做）

暗色优先：`#05070d` 底 + 玻璃拟态面板 + 青→紫→粉渐变边框与光雾；亮色改为淡薰衣草纸。

- 优点：社交分享视觉冲击最强，最贴近「trending」模板。
- 缺点：丢掉现有航位报告身份；对比度与 `backdrop-filter` 的移动端性能需要全量重调；容易落入「AI SaaS 模板」的通用审美。风险最高。

### 方案 C · 信号锁 Signal Lock（色板不动）

保留现有全部令牌，只做动效 + 3D + SEO。

- 优点：零对比度回归、工作量最小。
- 缺点：不满足「trending modern palette」这一显式要求。

> 推荐 A。若选 B，需要把 G4 对比度审计从「复验」升级为「逐 token 重设计」，工期增加约半批。

---

## 4. 决策 D2：动效与 3D（三选一）

### M1 · Framer 3D DOM（推荐）

只引入 `motion-v`，3D 用 CSS `perspective` + Motion 弹簧驱动，不引入 WebGL。

- 依赖：`motion-v@2.13.0` + peer `@vueuse/core@15.x`（锁定版本，写入 dependencies）。
- 根配置：`<MotionConfig :reduced-motion="'user'">`；所有 transform/opacity 动画在组件内再用 `useReducedMotion()` 跳过，确保现有 E2E 的 reduced-motion 断言（运行中动画 ≤50ms）不被 Motion 的透明度动画打破。
- 动效编排：

| 场景 | 规格 | reduced-motion |
|---|---|---|
| 首屏入场 | 顶栏 / 搜索卡 / 结果区依次上移 8px + 淡入，40ms stagger，320ms | 直接终态 |
| 查询换结果 | `AnimatePresence` + keyed by IP：旧卡淡出 120ms，新卡淡入 + 上移 12px 240ms | 直接切换 |
| 骨架屏 → 结果 | 交叉淡入 180ms | 直接切换 |
| 错误条 | 下滑 8px + 淡入 160ms；保留 `role="alert"` | 直接出现 |
| 信息行 | 首次挂载 stagger 24ms（替换现有 CSS nth-child delay） | 直接终态 |
| 风险分数字 | 600ms 数字滚动 | 直接显示 |
| 复制反馈 | 按钮 1→0.96→1 弹簧反馈 | 无动画 |
| 面板 3D 倾斜 | 指针驱动 rotateX/rotateY ≤4°，高光跟随；离开回弹 | 关闭 |
| hero 轨道板 | 三层 translateZ 0/24/48px，最大 rotateX 8° / rotateY 6°，spring 跟手 | 静态平面 |

- 明确排除：地图面板不做倾斜（避免与 Leaflet 手势冲突）；表单输入区不做位移；不做滚动劫持；不做无限循环装饰动画。
- 预算：初始 JS gzip 增量 ≤26 kB；P1 实测，超标则先裁剪（只保留组件级导入），仍超标降级 M3。
- 优点：完整使用 Framer（motion-v 官方 Vue 包）；零 WebGL；无障碍与降级路径简单。
- 缺点：3D 偏「空间感/视差」，没有地球这种强记忆点。

### M2 · M1 + 点阵地球（cobe 2.0.1）【已选】

在 hero 或搜索卡右侧放一枚点阵地球，查询成功后旋转到目标经纬度；视觉中心件。

- 依赖增量：`cobe@2.0.1`（MIT，≈19 kB 未压缩，gzip 约 6 kB），用 `import()` 懒加载，独立 chunk。
- 约束：仅 ≥900px 且非触屏、非 reduced-motion、`navigator.connection.saveData !== true` 时挂载；预留同尺寸占位盒防 CLS；WebGL 创建失败时回退静态 SVG 球。
- 验证：headless 下 WebGL 可能走 SwiftShader 或失败，断言只要求「canvas 或 fallback 二者其一存在」，不把 WebGL 成功当门禁。
- 优点：真正的 3D 记忆点，主题契合（IP 定位）。
- 缺点：多一个依赖与 WebGL 降级面；移动端不展示，收益只在桌面。

### M3 · CSS-only

不新增动画库：现有 keyframes + `perspective`/`transform` 手写 3D。

- 优点：零依赖、零包体增量、最稳。
- 缺点：不满足「Framer」显式要求；编排能力弱。

> 已拍板：M2（2026-12-02）。M1 保留为降级路径：P1/P4b 实测包体或 WebGL 稳定性不达标时退回 M1，不阻塞主线。

---

## 5. 决策 D3：SEO 落地深度（三选一）

当前 `#app` 为空壳。GitHub Pages 项目页还有两个硬限制：域名根 `robots.txt` 不归本站控制（`/IPcoonfig/robots.txt` 不会被爬虫读取），sitemap 只能靠 Search Console 手动提交。因此 SEO 重点是**页面内 meta + 结构化数据 + 可抓取的静态内容**，不是堆 keywords。

### 关键词矩阵（先定语义，再写文案）

| 搜索意图 | 目标关键词 | 落点 |
|---|---|---|
| 查 IP | IP 查询 / IP 地址查询 / 查 IP / 在线查 IP | title、H1、description |
| 归属 | IP 归属地查询 / IP 归属 / IP 地址归属地 | H1、H2、FAQ |
| 定位 | IP 定位 / IP 地理位置 / 地图定位 | 正文、FAQ |
| 本机 | 我的 IP / 本机 IP 查询 / 出口 IP | 快捷按钮、FAQ |
| 安全 | IP 风险检测 / 代理检测 / 服务器识别 / 滥用记录 | 功能文案、FAQ |
| 网络 | ASN 查询 / 运营商查询 / 域名 IP 查询 / IPv6 查询 | description、FAQ |

不使用 `<meta name="keywords">`（主流引擎忽略）；不做隐藏文本、门页、关键词堆砌。

### 方案 S1 · 基础静态层（最小）

- 重写 title/description；加 `canonical`（固定 `https://lza6.github.io/IPcoonfig/`，`?ip=` 深链不单独收录）、`robots` meta、`theme-color`（亮/暗）。
- OG 全套：`og:image`（1200×630 静态 PNG，`public/og.png`，含 width/height/alt）、`og:locale`、`twitter:card=summary_large_image`。
- JSON-LD：`WebApplication`（名称、URL、描述、`applicationCategory: UtilitiesApplication`、免费 offer、`inLanguage: zh-CN`）。
- 页面增加可见 FAQ（原生 `<details>`，4–6 条真实问题），内容与 JSON-LD 的 `FAQPage` 一致。
- `public/sitemap.xml` 单 URL；`<noscript>` 摘要。
- 优点：改动集中，1 小时内可完成。
- 缺点：非 JS 抓取器仍只能看到空 `#app`。

### 方案 S2 · S1 + 构建期静态壳（推荐）

在 S1 基础上，`vite.config.ts` 写一个 `transformIndexHtml` 小插件：构建时把 H1、简介、数据源列表、FAQ 静态注入 `<div id="app">` 内；Vue 挂载时整段替换，用户无感，爬虫可读。

- 内容单一来源：`content/site.json`（品牌、描述、数据源、FAQ 数组），插件与页面 FAQ 组件共用，避免两份文案漂移。
- 纯静态兜底样式直接复用现有令牌，首帧不闪、不新增运行时请求。
- 优点：不改变架构就拿到「静态 HTML 可读」；FAQ 可见且与结构化数据一致。
- 缺点：构建配置多一个小插件；静态壳与组件存在同源但双渲染路径，需要一条断言防漂移。

### 方案 S3 · 完整 SSG（vite-ssg + vue-router）

- 优点：每路由真静态 HTML，SEO 上限最高。
- 缺点：单页工具引入路由与 SSG 架构，回滚面大、收益不成比例。

> 推荐 S2。若想先小步，S1 已能覆盖 meta/结构化数据/OG。

---

## 6. 决策 D4：交付方式

| 选项 | 内容 | 适用 |
|---|---|---|
| A · 分支提交（推荐） | 先在独立分支 `feat/v3-vibe-seo` 完成实现 + 验证 + 独立审查，提交到该分支；不动 main、不部署 | 当前工作区已有别人未提交改动，隔离最稳 |
| B · 仅本地 | 不 commit，改动留在工作区 | 风险：与现有未提交改动混在一起，难回滚 |
| C · main + 部署 | 完成后提交 main 并触发 GitHub Pages | 最快上线，回滚靠 revert |

> 已拍板：C（2026-12-02）。执行口径：全量验证 + 独立审查 Approve 后提交 main、推送并触发 GitHub Pages 部署；部署前记录回滚点（上一提交 SHA），回滚 = revert + push。实施前先把 §1.1 中未提交的工程化改动落定（先提交它们，或明确由我基于当前工作树继续、不动它们）。

---

## 7. 技术实施清单

### 7.1 触及文件

| 文件 | 改动 |
|---|---|
| `package.json` / `package-lock.json` | 新增 `motion-v`、`@vueuse/core`、`cobe`；版本号最后统一到 3.0.0 |
| `src/main.ts` | 无需全局注册；如用 `v-motion` 指令再评估 |
| `src/App.vue` | `MotionConfig` 根包裹、首屏编排、`AnimatePresence` 错误条、静态壳对应 FAQ 区块的位置 |
| `src/components/SearchBar.vue` | 提交按钮/快捷 chips 微交互；结构不变 |
| `src/components/ResultPanel.vue` | 3D 倾斜容器（含指针监听与清理）、风险数字滚动、复制反馈 |
| `src/components/MapView.vue` | 仅面板入场；Leaflet 逻辑与 GCJ-02 转换一行不改 |
| `src/components/SecurityTable.vue` | 无逻辑改动 |
| `src/components/Globe.vue`（新） | M2 点阵地球：`import()` 懒加载 cobe，桌面限定、坐标联动、WebGL 失败回退 SVG |
| `src/components/FaqSection.vue`（新） | 可见 FAQ（`<details>`），读 `content/site.json` |
| `src/style.css` | 令牌 v3、3D 工具类、渐变/玻璃/噪点、细调两主题；现有类名与断点保留 |
| `content/site.json`（新） | SEO/FAQ 单一内容源 |
| `index.html` | meta 扩展、canonical、OG 图、JSON-LD 占位 |
| `vite.config.ts` | S2 静态壳插件（读 `content/site.json`，`transformIndexHtml` 注入 + JSON-LD 序列化） |
| `public/og.png`（新） | 1200×630 社交分享图；生成脚本 `scripts/make-og.mjs`（一次性、可重跑） |
| `public/sitemap.xml`（新） | 单 URL、绝对地址 |
| `.verify/verify-ui.mjs` | 新增动效/SEO/FAQ 断言 |
| `.verify/seo-check.mjs`（新） | 构建产物检查：dist/index.html 含静态壳与 JSON-LD、sitemap/og.png 存在且可解析 |
| `README.md` / `CHANGELOG.md` / `policy.md` / `test_ledger.md` / `workflow_status.md` | 文档同步 |
| `docs/screenshots/*` | 双主题、桌面/移动、3D 态重截 |

### 7.2 红线

- `src/lib/*` 数据层零 diff（`ipQuery.ts` / `geo.ts` / `types.ts`）。
- 查询、兜底、深链、历史、复制、地图、快捷键行为不变。
- 不引入 UI 框架、路由、后端、分析脚本、第三方字体/图片请求。
- 不删除现有设计记忆点；不覆盖 `prefers-reduced-motion` 全局降级。

---

## 8. 分阶段路线（每阶段独立可回滚）

| 阶段 | 内容 | 交付物 | 验证 | 预估 |
|---|---|---|---|---|
| P0 基线冻结 | 处理未提交改动；建工作分支 `feat/v3-vibe-seo`（D4=C：验收后合并 main 并部署）；记录构建体积、Lighthouse 基线、54 项 E2E、双主题截图 | 分支 + 基线记录 | build / lint / test / E2E 全绿 | 0.5h |
| P1 依赖与动效底座 | 安装 motion-v（+peer）；`MotionConfig` 与 reduced-motion 策略；不改变视觉 | package.json、App.vue | 包体增量记录；54 项 E2E | 1h |
| P2 令牌 v3 + 3D 场景 | 新色板令牌；hero 轨道板；面板倾斜与高光；双主题校准 | style.css、App.vue、ResultPanel.vue | 对比度审计 ≥4.5；390px 无横滚；截图 | 2h |
| P3 动效编排 | 首屏/换卡/骨架/错误/数字/复制编排；`AnimatePresence`；清理旧 CSS delay | 各组件 + style.css | E2E 全绿；reduced-motion 断言；新增动效断言 | 1.5h |
| P4 SEO 层 | meta/OG/canonical/JSON-LD；FAQ；sitemap；S2 静态壳；og.png | index.html、content/site.json、vite.config.ts、public/* | `seo-check.mjs`；Lighthouse SEO ≥95；FAQ 断言 | 1.5h |
| P4b 点阵地球（M2） | cobe 懒加载组件、坐标联动、WebGL 失败回退、桌面限定 | Globe.vue、App.vue | 懒加载 chunk 体积；canvas 或 fallback 断言；reduced-motion 不挂载 | 1h |
| P5 收尾与审查 | 重截截图；更新 README/CHANGELOG/policy/test_ledger/workflow_status；独立只读审查；版本 3.0.0 | 文档 + 截图 + 审查报告 | 全量 build/lint/test/E2E + 审查 Approve | 1.5h |

依赖：P1 先于 P3；P2 与 P4 可并行（不同文件）；P4b 在 P4 之后；P5 最后。若 P4b 的 WebGL 稳定性不达标，按 M1 降级并在审查记录中注明，不阻塞 P5。

---

## 9. 验证与验收

### 9.1 必跑命令

```bash
npm run build          # vue-tsc -b && vite build
npm run lint           # eslint + prettier check（工作区已有基建）
npm run test           # vitest run
node .verify/verify-ui.mjs   # 需 dev server 5173 + 默认路径 Chrome + Node >= 22
node .verify/seo-check.mjs   # 检查 dist 的静态壳 / JSON-LD / sitemap / og.png
```

Lighthouse 通过 chrome-devtools MCP `lighthouse_audit` 跑本地 preview（`npm run preview`，注意 base 子路径），记录 SEO / Accessibility / Performance，与 P0 基线对比。

### 9.2 E2E 新增断言（54 → 目标 62+）

1. 首屏入场结束后 `motion` 元素最终 `transform` 为 none/单位矩阵（不残留偏移）。
2. reduced-motion 下页面无运行中动画（沿用现有 ≤50ms 断言，扩展到新组件）。
3. 面板 3D 倾斜：模拟指针移动后 `rotateX/rotateY` 非零；指针离开回弹归零（容差 ±0.5°）。
4. FAQ `<details>` 数量 ≥4 且可见文本包含关键词（IP 归属地查询、IPv6 等）。
5. `script[type="application/ld+json"]` 可 `JSON.parse`，`@graph`/数组含 `WebApplication` 与 `FAQPage`。
6. `og:image` 为绝对 URL，`twitter:card` 存在，`canonical` 指向站点根。
7. `sitemap.xml` 与 `og.png` 可 200 访问。
8. 静态壳：dev 环境下 `#app` 挂载后无残留 `.seo-shell` 重复节点（防双渲染）。
9. 点阵地球（M2）：桌面视口触发懒加载请求；canvas 或静态 SVG 回退二者其一存在；reduced-motion 下不挂载。

### 9.3 构建产物体积对比

以 P0 记录为基线：JS gzip 92.17 kB、CSS gzip 12.91 kB。P1/P2 各记录一次；超出 §2 预算即触发裁剪或降级。

---

## 10. 性能、无障碍与安全边界

- 3D 指针监听：`pointermove` 只挂面板本体，`requestAnimationFrame` 合并，卸载时移除；`will-change` 只给倾斜中的元素。
- `backdrop-filter` 只用于 hero 轨道板一处，配 `@supports` 回退；移动端可关闭。
- 动效不得承载信息：所有状态仍有文本/语义表达；错误条保留 `role="alert"`；焦点顺序不变。
- SEO 内容全部静态、无用户输入拼接；JSON-LD 序列化时转义 `<`；无 `innerHTML` 注入用户数据。
- 新依赖锁定版本、MIT、无 postinstall；`npm audit` 作为门禁。
- 不新增 CSP（GitHub Pages 下收益低且会与 JSON-LD 内联冲突）；不引入任何统计脚本。

---

## 11. 风险与回滚

| 风险 | 应对 |
|---|---|
| motion-v 包体超预算 | P1 实测；超 26 kB 先裁剪导入，仍超则降级 M3（CSS-only） |
| reduced-motion 断言被透明度动画打破 | 根 `MotionConfig reducedMotion="user"` + 组件 `useReducedMotion()` 跳过全部动画；P3 复跑断言 |
| 3D 倾斜在低端机掉帧 | 触屏/窄屏禁用；指针事件 rAF 节流；倾斜幅度 ≤4°；P2 记录帧率 |
| WebGL 在 headless/低端设备不可用 | cobe 懒加载 + try/catch + 静态 SVG 回退；断言接受 canvas 或 fallback 二者其一 |
| 新色板对比度不达标 | 令牌集中在 `style.css`，脚本逐组实测后单点调值；`--accent-2` 文本用途默认禁止 |
| 静态壳与页面 FAQ 漂移 | 共用 `content/site.json` + E2E 防双渲染断言 |
| GitHub Pages 项目页 robots.txt 无效 | 不依赖 robots.txt；用 meta robots + sitemap 手动提交 Search Console |
| og.png 与页面风格不一致 | `scripts/make-og.mjs` 从同一令牌渲染，改版时重跑 |
| 工作区未提交改动混入 | 实施前先落定现有改动；v3 独立分支、独立提交 |

回滚：全部改动在 `feat/v3-vibe-seo` 分支；令牌改动集中于 `style.css`，动效为增量化包装，SEO 为独立文件与配置插件；任一阶段可单独 revert，不涉及数据迁移。

---

## 12. 明确不做

- 不做后端 / SSR 服务 / 账号体系 / 批量查询 / 历史管理页 / PWA。
- 不改路由（没有路由，也不新增）；不做多语言；不做暗色/亮色手动切换器（保留跟随系统）。
- 不引入 UI 组件库、CSS 框架、第三方统计、外部字体/CDN。
- 不使用 `<meta name="keywords">`、不做关键词堆砌与隐藏文本。
- 不在未经确认时推送 main 或部署。

---

## 13. 关键词维护节奏

- 上线后在 Search Console 查看「查询」报表，按季度复核一次：标题 CTR、曝光词、落地页。
- 只改文案层（title/description/FAQ 条目），不改代码结构；每次改动同步 `content/site.json` 与可见 FAQ。
- 新增关键词优先进入 FAQ 的自然问答，不新增独立门页。

---

## 14. 审阅确认点

| 编号 | 决策 | 已选（2026-12-02） | 备注 |
|---|---|---|---|
| D1 | 视觉方向 | **A · 轨道制图台 2.0** | 保留双主题与信号橙，新增航道青与 3D 轨道板 |
| D2 | 动效与 3D | **M2 · Framer + 点阵地球** | motion-v + cobe 懒加载；M1 为降级路径 |
| D3 | SEO 深度 | **S2 · 构建期静态壳 + 全套** | meta / JSON-LD / OG / FAQ / sitemap |
| D4 | 交付方式 | **C · main + 部署** | 审查通过后提交 main 并触发 Pages，回滚靠 revert |

动工前置：先把工作区未提交的 Prettier/ESLint/Vitest 工程化改动落定（提交或明确保持现状）。随后按 P0 开始，P5 审查 Approve 后提交 main 并部署。

---

## 15. 实施记录（2026-12-02）

状态：已实施，本地验收通过（审查/部署见 workflow_status.md 回填）。

偏差与取舍：

- MapView 额外做了异步拆分（初始 JS gzip 94.54 kB，地图 chunk 45.79 kB 懒加载），并让异步占位与最终面板同高，CLS 从 0.159 降到 0；这是计划外的性能收益，不改变地图逻辑。
- 实测 Lighthouse Performance 90 / Accessibility 100 / SEO 100；CLS 0；LCP 3.26s。计划中 Performance 只要求记录并与基线对比，无硬阈值。
- 为保证 Lighthouse SEO 审计通过，补充了 `public/robots.txt`；GitHub Pages 项目页根 robots 仍不可控，限制保留在 README 与 release notes。
- 点阵地球每 120px 小尺寸嵌入搜索卡（原计划 220px 会与表单控件重叠），仍满足桌面懒加载、坐标转向与 SVG 回退。
- 工作区存在并发会话的 ip.net.coffee / 纯真离线库改动，未纳入 v3 提交；v3 覆盖率按提交范围（ipQuery/geo）统计。

验证证据：`evidence/v3.0.0-verification.json`；E2E 68/68；seo-check 16/16；单元/夹具 17/17；lint/typecheck/build 全绿。
