# IPcoonfig 界面重构计划指南

> 版本：v1.0（落地设计规范 v2） · 2026-12-01 · 状态：待审阅
> 范围：纯视觉与排版层重构（设计令牌、字体、色彩、面板样式、动效）。不新增功能，不动数据层。
> 本文档是执行依据：审阅通过后按 §7 分阶段实施，每阶段独立可回滚。

---

## 1. 基线事实（2026-12-01 实测）

### 1.1 项目状态

| 项 | 值 |
|---|---|
| 版本 | v1.0.0，单提交 `042fe26`（初始版本） |
| 技术栈 | Vue 3.5 + TypeScript 5.6 + Vite 6（实际 6.4.6）+ Leaflet 1.9 |
| 构建命令 | `npm run build`（`vue-tsc -b && vite build`） |
| 构建基线 | 通过。产物：`dist/assets/index-*.js` 269.78 kB（gzip 91.51 kB）、`index-*.css` 24.98 kB（gzip 8.98 kB），耗时 970ms |
| 部署模型 | 纯静态、零后端、浏览器直连数据源 |
| 样式载体 | 单文件 `src/style.css`（708 行），令牌集中在 `:root` 与 `@media (prefers-color-scheme: dark)` |
| 测试设施 | 无自动化测试；验证方式为构建 + 真实浏览器路径（见 §8） |

### 1.2 功能清单（重构必须全部保住）

- IP / 域名查询：antping 主源，失败自动兜底 ipwho.is / ip-api，多源合并
- 三源安全分析表（ipapi / ip-api / scamalytics）+ Scamalytics 风险分档
- Leaflet 双底图（高德 GCJ-02 / OSM WGS-84），WGS84 → GCJ-02 坐标转换打点
- OSM 反向地理编码地址增强
- 本机 IP 一键查询
- 深链 `?ip=x.x.x.x` 直接出结果
- localStorage 最近 8 条历史
- 深浅色跟随系统、桌面/移动响应式

### 1.3 文件结构与本次触及面

```
src/
  App.vue                    编排 + 顶栏/页脚/骨架屏/空态      → 改（模板类名与结构微调）
  components/
    SearchBar.vue            搜索框 + 快捷项 + 历史            → 改（排版与控件皮肤）
    ResultPanel.vue          归属信息卡 + 复制                  → 改（读数排版、徽章、内联样式收敛）
    SecurityTable.vue        三源安全分析表                     → 改（表格密度与标签）
    MapView.vue              Leaflet 双底图打点                 → 改（面板外框、暗色瓦片滤镜、读数栏）
  lib/
    ipQuery.ts / geo.ts / types.ts      数据层与坐标转换        → 不动（红线）
  style.css                  全部设计令牌与组件样式            → 重写（主战场）
  main.ts                    字体与样式入口                    → 改（+2 行字体 import）
docs/antping-api.md          接口说明                           → 不动
```

---

## 2. 现状诊断（对照「反 AI 通用美学」清单）

截图依据：`docs/screenshots/desktop.png`、`docs/screenshots/mobile.png`。

| 反模式 | 本项目现状 | 证据 |
|---|---|---|
| 过度使用的字体 | 纯系统字体栈（`-apple-system, Segoe UI, PingFang SC…`），标题与读数同字族，无排版声音 | `style.css:56` |
| 陈腐配色 | `--accent: #2563eb`（AI 蓝，与 `#4F46E5` 同族）+ slate 灰阶，整个页面只有这一种气质 | `style.css:2-43` |
| 可预测布局 | 1240px 居中容器 + 白色圆角卡片墙（搜索卡 → 信息卡/地图双卡），标准 SaaS 模板结构 | `style.css:139,323`；`App.vue:100` |
| 通用动效 | 全局 0.15s ease hover；`.chip` 使用 `transition: all`；动效无一处承载"信号"语义 | `style.css:190,232,279` |
| 缺乏深度 | 纯色背景，无纹理、无光晕、无层次 | `style.css:2,25` |
| **已达标、须保留** | 地图 pin 脉冲（`.map-pin-pulse`，有意图的动效）、骨架屏、5fr/6fr 不对称双栏、风险三档语义色、双底图坐标转换（真实工程细节） | `style.css:563-597,321-326`；`MapView.vue` |

结论：功能与工程细节到位，视觉层整体是「通用 AI SaaS 模板」——换掉蓝色后与任何 Tailwind 默认页无法区分。需要一次有观点的重设计，而不是微调。

---

## 3. 设计定调（先于代码）

### 3.1 四问

**PURPOSE** — 这个界面解决什么：把一个 IP/域名变成"可读身份卡 + 地图坐标"。用户是运维、安全、开发者等技术人群，来拿情报就走。情感需求是确定感与掌控感，不是逛展。

**TONE** — 选定方向：**「航位报告 / 制图台」（Chart Table · Position Report）**。这个站点唯一做的事情就是"定位"，那么整个界面就该像一张航位报告：仪器面板的外框、等宽读数、坐标网格、信号色。地图是主角，界面 chrome 退成仪器外框，让坐标和数据成为唯一发光的对象。

**CONSTRAINTS** —
- 纯静态、零后端不变；不引入 UI 框架。
- 中文正文必须保留系统字体栈（PingFang / 微软雅黑）；web 字体只用于英文与数字，且**自托管**（`@fontsource`），禁止依赖 Google Fonts CDN（中国大陆可达性不可靠）。
- Leaflet 覆盖保持克制（现有暗色适配已存在，只增不改）。
- 无障碍底线：主要文本组合 ≥ WCAG AA，focus 可见，语义标签不退化。
- 规范中的 Shadcn UI + Radix UI 是 React 生态组件库，与 Vue 3 技术栈不兼容，**不引入**；规范的美学原则通过设计令牌与原生 CSS 落地（见 §9 决策记录）。

**DIFFERENTIATION** — 用户离开后会记住：**"那个查 IP 像看航位报告的站"**——纸墨/仪表质感、等宽读数、面板四角角标、查询时的扫描线。全网 IP 查询站都是蓝色圆角卡片，这不是。

### 3.2 视觉记忆点（规范要求的"意想不到"）

1. **Eyebrow 设备标签**：每个面板标题上方一行 mono 大写小字（`POSITION REPORT`、`TARGET`、`COORDINATES`、`SECURITY MATRIX`），像仪器铭牌。
2. **面板四角角标**：`.panel` 四角 1px 十字裁切标记（印刷/仪器角标），用两个伪元素 + 分层 `linear-gradient` 实现。
3. **坐标网格背景**：48px 间隔 1px 细网格，亮色如制图纸、暗色如雷达屏。
4. **查询扫描线**：查询进行中，搜索卡底边一条 2px accent 扫描线循环推进。
5. **声呐 pin**：现有 pin 脉冲升级为双环扩散。

---

## 4. 设计令牌 v2（实施时直接落 `style.css: :root`）

### 4.1 字体

| 令牌 | 值 | 用途 |
|---|---|---|
| `--font-display` | `"Space Grotesk Variable", "PingFang SC", "Microsoft YaHei", sans-serif` | 品牌名、标题 |
| `--font-mono` | `"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` | IP、坐标、ASN、评分、eyebrow、表头、chips |
| `--font-body` | `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif` | 中文正文（不变） |

加载方式（`main.ts` 顶部，latin subset only，vite 打包自托管）：

```ts
import '@fontsource-variable/space-grotesk/wght.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
```

新依赖：`@fontsource-variable/space-grotesk`、`@fontsource-variable/jetbrains-mono`（dependencies）。预估合计 woff2 ≤ 120KB，gzip 后 ≤ 60KB，按 unicode-range 按需加载。

### 4.2 字阶

| 场景 | 规格 |
|---|---|
| 品牌名 | display 700 19px，`letter-spacing: 0.01em` |
| 搜索卡 h1 | display 700 `clamp(20px, 2.6vw, 26px)` |
| IP 主读数 | mono 700 `clamp(24px, 3vw, 32px)`，`tabular-nums`，`letter-spacing: -0.01em` |
| 面板标题 | display 600 15px |
| eyebrow | mono 500 11px，大写，`letter-spacing: 0.14em`，`--text-muted` |
| 正文 | body 14px / 1.6 |
| 读数行（ASN/坐标/评分） | mono 500 13px，`tabular-nums` |
| 辅助说明 | 12.5px，`--text-muted` |

### 4.3 色彩

**亮色 · 纸面（Chart Paper）**

| 令牌 | 值 | 说明 |
|---|---|---|
| `--bg` | `#f2eee3` | 暖纸白 |
| `--bg-elevated` | `#faf7ef` | 面板 |
| `--bg-subtle` | `#eae5d7` | 填充块 |
| `--border` | `#d8d1bf` | 边框 |
| `--grid-line` | `rgba(28,30,26,0.07)` | 网格纹理 |
| `--text` | `#1c1e1a` | 墨黑 |
| `--text-secondary` | `#4e544c` | |
| `--text-muted` | `#6b7268` | 对 `--bg-elevated` ≥ 4.5:1 |
| `--accent` | `#c2410c` | 信号橙（铁锈），弃用蓝色 |
| `--accent-soft` | `#f3e0d2` | |
| `--accent-contrast` | `#fff8f2` | |
| `--good` / `-soft` | `#15803d` / `#dbf1e1` | 风险低 |
| `--warn` / `-soft` | `#92600a` / `#f6ead0` | 风险中 / 降级提示 |
| `--bad` / `-soft` | `#b3261e` / `#f6dcda` | 风险高 |
| `--glow` | `radial-gradient(600px 200px at 50% -40px, rgba(194,65,12,0.06), transparent)` | 顶部极轻光晕 |

**暗色 · 夜航（Instrument Night）**

| 令牌 | 值 | 说明 |
|---|---|---|
| `--bg` | `#0d1210` | 近黑微绿（雷达房） |
| `--bg-elevated` | `#141b17` | |
| `--bg-subtle` | `#1c2520` | |
| `--border` | `#2b352e` | |
| `--grid-line` | `rgba(163,176,164,0.08)` | |
| `--text` | `#dde5dd` | |
| `--text-secondary` | `#a3b0a4` | |
| `--text-muted` | `#75837a` | |
| `--accent` | `#ff8a3d` | 信号橙（发光态） |
| `--accent-soft` | `#3a2517` | |
| `--accent-contrast` | `#1a120b` | |
| `--good` / `-soft` | `#57cc8a` / `#14301f` | |
| `--warn` / `-soft` | `#e3b341` / `#33280f` | |
| `--bad` / `-soft` | `#f2777a` / `#3a1517` | |
| `--glow` | `radial-gradient(600px 200px at 50% -40px, rgba(255,138,61,0.05), transparent)` | |

### 4.4 形状与层次

| 令牌 | 值 | 说明 |
|---|---|---|
| `--radius` | `6px` | 面板；小件 4px；chips 4px（弃全圆） |
| `--shadow`（亮） | `0 1px 0 rgba(28,30,26,0.04), 0 2px 10px rgba(28,30,26,0.05)` | 极浅单层 |
| 暗色面板 | 阴影改为顶部内高光 `inset 0 1px 0 rgba(255,255,255,0.04)` | 仪器边框感 |
| 网格背景 | `repeating-linear-gradient` 1px × 48px，两方向叠加，叠 `--glow` | 全局 `body` |
| 角标 | `.panel::before/::after` 各绘两个角的十字标记，`--border` 色 | 面板四角 |

### 4.5 动效

| 令牌 | 值 |
|---|---|
| `--ease` | `cubic-bezier(0.16, 1, 0.3, 1)` |
| `--dur-fast` | `120ms`（hover、focus） |
| `--dur-med` | `240ms`（入场） |
| `--dur-slow` | `1200ms`（扫描线循环、pin 脉冲） |

动效只允许出现在四处：查询扫描线（loading 态）、结果信息行 stagger 入场（`nth-child` 计算 delay，不动模板）、声呐 pin、复制按钮"已复制"确认。删除 `.chip` 的 `transition: all`，全部换成具名属性过渡。

---

## 5. 组件级改造清单

### 5.1 `src/style.css`（重写，主战场）

- §4 全部令牌替换现有 `:root` / 暗色块。
- 面板（`.search-card`、`.panel`）：圆角 6px、1px 边框、四角角标、暗色内高光。
- `.panel-head`：标题前加 eyebrow 行（见 5.2 模板微调），标题 display 600。
- 按钮：主按钮 accent 实底直角感（6px），hover 用 brightness 之外改为 `--accent-soft` 描边态；次按钮透明底 + 1px 边框。
- `.chip`：4px 圆角、mono 字体，hover 仅变色不位移。
- `.search-input`：mono、focus 时边框 accent + 下沿扫描线（`.search-row.is-loading` 时启用）。
- `.ip-address`：mono 700 大字阶。
- `.risk-badge` → 改为「刻度徽章」：左侧 3px 竖条用语义色 + mono 数值，弱化糖果感。
- `.info-row`：保留虚线分隔逻辑，改实线 1px `--border`；label 用 mono 小写标签。
- `.sec-table`：表头 mono 大写 11px `letter-spacing: 0.08em`；数字列 mono。
- `.map-wrap`：外层 1px 边框；暗色下 `.leaflet-tile-pane { filter: brightness(0.72) saturate(0.7) contrast(1.05); }`（只作用于瓦片层，marker/控件不受影响）；`.map-meta` 读数 mono。
- 骨架屏、空态、页脚、错误条：保留结构，令牌换肤。
- 响应式断点（960 / 640）与现有 `clamp()` 布局全部保留。

### 5.2 模板微调（只加类名与 eyebrow 行，不加逻辑）

| 文件 | 改动 |
|---|---|
| `App.vue` | 顶栏：品牌名后副题改 eyebrow 风；数据源 chips 保留但移入状态条语义；页脚不动 |
| `SearchBar.vue` | h1 上方加 `<p class="eyebrow">POSITION REPORT</p>`；`.search-row` 增加 `:class="{ 'is-loading': props.loading }"`（1 行） |
| `ResultPanel.vue` | 归属信息标题上加 eyebrow `TARGET`；风险分档逻辑不动；把 3 处内联 style 收敛为 CSS 类；安全表标题加 eyebrow `SECURITY MATRIX` |
| `SecurityTable.vue` | 无结构改动（纯 CSS 换肤） |
| `MapView.vue` | 面板标题加 eyebrow `COORDINATES`；`.map-meta` 中坐标段加 class 供 mono 化 |

### 5.3 不动的部分（红线）

- `src/lib/*` 全部：token 管理、主查询、兜底合并、坐标转换、反向地理编码——一行不改。
- 组件逻辑：历史、深链、复制、loading 互斥、错误处理——一行不改。
- `docs/antping-api.md`、构建配置、部署模型。

---

## 6. 明确不做（范围控制）

- 不引入 UI 组件库 / CSS 框架 / 动画库。
- 不加任何功能（分享图、批量查询、历史管理页、PWA）。
- 不重写信息架构（保持「搜索 → 信息 + 地图」结构）。
- 不做单主题强制（保留跟随系统双主题）。
- 不为重构新增自动化测试基建（项目现无测试设施，验证走 §8 的真实路径）。

---

## 7. 分阶段执行路线（每阶段独立可回滚）

| 阶段 | 内容 | 交付物 | 验证 | 预估 |
|---|---|---|---|---|
| P0 预备 | 建分支 `feat/ui-rework`；重截亮/暗两主题基线截图存档 | 分支 + 基线截图 | `npm run build` 绿 | 0.5h |
| P1 令牌与字体 | 安装 2 个 fontsource 依赖；`main.ts` 加 import；重写 `:root`/暗色令牌；网格背景 + 光晕；面板基础形制 + 角标 | `style.css` 令牌层、`main.ts`、`package.json` | 构建绿；页面在双主题下正常渲染；字体实际生效（DevTools 网络面板可见 woff2 自托管加载） | 1.5h |
| P2 顶栏与搜索区 | eyebrow、标题字阶、输入框 mono 化、扫描线 loading、按钮/chips 皮肤 | `App.vue`、`SearchBar.vue`、`style.css` | 查询 8.8.8.8 走通；focus 可见；400px 宽无横向滚动 | 1.5h |
| P3 结果面板 | IP 大字读数、刻度徽章、info 行密度、notes、安全表 mono 化 | `ResultPanel.vue`、`SecurityTable.vue`、`style.css` | 数据展示与改造前逐字段一致；三档风险色抽查 | 1.5h |
| P4 地图框 | 外框协调、暗色瓦片滤镜、读数栏 mono | `MapView.vue`、`style.css` | 双底图切换打点正确（GCJ-02 对齐不变）；暗色下 pin 与 popup 可读 | 1h |
| P5 动效收尾 | stagger 入场、声呐 pin、复制确认、全局 `transition: all` 清理 | `style.css`（+1 行 `SearchBar.vue` class） | 动效仅 4 处；`prefers-reduced-motion` 下全部关闭（新增 1 段媒体查询） | 1h |
| P6 验证与收尾 | 全量验收（§8）；更新 `docs/screenshots/*`；README 预览图同步 | 截图 + README | 验收清单全绿 | 1h |

依赖关系：P1 先于全部；P2/P3/P4 可并行；P5 依赖 P2-P4；P6 最后。
工单化管理：批准后按阶段建 `bd` issue，逐阶段关闭。

---

## 8. 验证与验收

### 8.1 构建

```bash
npm run build   # 必须绿；记录新产物体积对比基线（JS 269.78 kB / CSS 24.98 kB）
```

### 8.2 真实浏览器路径（开发服务器 + 浏览器工具）

1. 查询 `8.8.8.8`：结果面板 + 地图打点 + 安全表三行完整。
2. 点「我的 IP」：返回出口 IP 并出结果。
3. 深链 `/?ip=1.1.1.1`：直达结果。
4. 错误态：输入非法域名（如 `not_a_domain!!`）→ 错误条展示、布局不塌。
5. 历史 chips：连续查 3 个后出现，点击可复用。
6. 底图切换：高德 ↔ OSM，marker 均落在正确位置（GCJ-02 转换回归）。
7. 响应式：390px（移动）与 1440px（桌面）各过一遍，无横向滚动。
8. 双主题：亮/暗模式各截 4 张图（桌面查询态、移动查询态）。

### 8.3 设计验收（对应规范检查清单）

- 主字体非 Inter/Roboto/Arial（中文系统栈除外）；标题 display、读数 mono 实际生效。
- 全局无 `#2563eb` / `#4F46E5`；唯一强调色为信号橙；无彩虹渐变。
- 背景有纹理（网格 + 光晕）；面板有四角角标。
- 动效仅 §4.5 四处；无常驻 `transition: all`。
- 对比度抽查 8 组主要组合（正文/次要/muted/风险三档/accent 按钮文字/表头）≥ AA；`prefers-reduced-motion` 下动画关闭。
- 键盘可达：输入框、按钮、chips 的 focus 态可见。

### 8.4 回归红线

数据字段渲染与 v1 完全一致；`src/lib/*` diff 为零；无新增运行时请求（字体走打包产物）。

---

## 9. 决策记录

1. **弃用蓝色系，改「航位报告/制图台」方向**：站点内核是"定位"，仪器面板是最贴的隐喻；且与全网蓝色 SaaS 模板形成差异。备选（放弃理由）：纯暗色雷达绿主题——单主题牺牲现有亮色体验，大面积绿色阅读疲劳；蓝系微调——省事但无法解决"无记忆点"的根本问题。
2. **字体自托管而非 CDN**：Google Fonts 在中国大陆不可靠；`@fontsource` 打包进 dist 保持"纯静态、无外部字体请求"。
3. **不引入 Shadcn/Radix**：React 生态，与 Vue 3 不兼容；以设计令牌 + 原生 CSS 落地美学原则，保持零框架依赖。
4. **保留双主题**：现有跟随系统能力是已交付功能，暗色主题单独为"夜航"调校，不删。
5. **内联样式收敛**：`ResultPanel.vue` 现有 5 处内联 `style` 在改造中收敛为类，属本次触及面内的顺手修正。

---

## 10. 风险与回滚

| 风险 | 应对 |
|---|---|
| 新字体渲染与中文混排不协调 | 中文全走系统栈；字体只作用于英文/数字；P1 即目检 |
| 暗色瓦片滤镜影响地图可读性 | 只作用于 `.leaflet-tile-pane`；P4 用高德/OSM 双底图目检，必要时下调滤镜强度 |
| 对比度不达标（暖纸底 + 哑色系） | 令牌值已按 AA 选取；P6 抽查 8 组，不达标单点调值 |
| 重构引入样式回归 | 全部改动集中在 `style.css` + 模板类名；git 分支隔离，任一阶段可 `git checkout` 回滚；数据层零 diff 作为硬性检查 |
| 产物体积增长 | 字体 gzip ≤ 60KB；P1 记录体积，超过 40KB 增量则降级为保留 mono 系统栈、仅自托管 Space Grotesk |

---

## 11. 审阅确认点

1. **美学方向**：确认「航位报告 / 制图台」（纸墨亮色 + 夜航暗色 + 信号橙 + mono 读数）。若否决，备选只剩蓝系微调（预期收益低）。
2. **依赖**：同意新增 `@fontsource-variable/space-grotesk`、`@fontsource-variable/jetbrains-mono` 两个打包期字体依赖。
3. **范围**：确认本轮为纯视觉重构，功能与数据层冻结。

确认后即从 P0 开始实施；未确认前本仓库代码保持 v1.0.0 原样。

> 2026-12-01 已按本计划实施完成（P0-P6）：分支 `feat/ui-rework`，双主题截图与 21 项验收断言全部通过，见 §8 验收记录与 `.verify/verify-ui-result.json`。
