# test_ledger.md — 验证台账

> 2026-12-01。全部断言由 `.verify/verify-ui.mjs`（零依赖 Node CDP headless）真实执行；未实际运行的不登记。

## Seam Registry（接缝登记）

| 接缝 | 模块 A | 模块 B | 契约描述 | 最后验证 | 状态 | 关联证据 |
|---|---|---|---|---|---|---|
| 查询入口 → 数据层 | App.vue（doSearch/queryMyIp/runQuery） | lib/ipQuery.queryIp | IpInfo v1（types.ts）；loading 守卫在入口、主体无守卫 | 2026-12-01 | locked | verify-ui-result.json（我的 IP 新值比对断言） |
| 坐标 → 地图 | App.vue | MapView + lib/geo | WGS84 输入；高德层用 GCJ-02 转换；watch(lat,lng,ip,address)；fit 仅坐标变化 | 2026-12-01 | locked | verify-ui（底图切换 attribution + marker 断言） |
| 历史存储 | SearchBar | localStorage | JSON string[]；损坏/禁用容错；MAX 8 | 2026-12-01 | locked | verify-ui（chips 断言） |
| 状态 → URL | App.vue | history API | ?ip= 深链可恢复查询 | 2026-12-01 | locked | verify-ui（深链断言） |
| 站点 → 第三方源 | lib/ipQuery | antping / ip.net.coffee / ipwho.is / ip-api / Nominatim | HTTP JSON；10s 超时；双主源并行合并安全矩阵；主源全挂后兜底 + notes | 2026-12-02 | locked | 本地 E2E 85/85 + 线上 online-check 7/7 |
| 离线库 → 数据层 | lib/ipQuery（fetchQqwryLocal） | lib/qqwry + public/qqwry.dat | 同源 27.5MB fetch、懒加载单飞；二分 + endIP 校验 + GBK 解码；仅 IPv4；命中附来源标注 | 2026-12-02 | locked | 真实 Chrome CDP 验证 5 IP 全对 + vitest qqwry.test 7 项 |
| 注册信息 | App.vue runQuery → lib/registry.queryRegistry | IANA bootstrap / RIR RDAP / RIPEstat | bootstrap 进程内缓存 + 最长前缀匹配；RDAP（RFC 9083）与 RIPEstat 并行；全失败返回 null 静默；seq 守卫防旧结果覆盖 | 2026-12-02 | locked | E2E 97/97（注册信息块 + ARIN 内容 + 源不可达降级静默 + 无错误提示）+ registry.test 15 项 |
| 风险画像 | lib/ipQuery.fetchNetcoffee → lib/risk.gradeRisk → ResultPanel | ip.net.coffee ipv2 响应 → IpRiskProfile → 分级 | risk 完全来自 netcoffee（antping 无此数据）；纯函数分级只降不升；公共基础服务不评级；源缺失 = 不可用不凑分 | 2026-12-02 | locked | risk.test 14 项 + ipQuery.test（risk 映射断言）+ E2E 3 条（分级/10 flag 矩阵/信任分） |
| 我的 IP 源链 | App.queryMyIp → lib/myIp.getMyIp | antping / ipify / ipapi.is / ipwho.is / ipapi.co | 源表驱动；IP 字面量校验；双源交叉验证；单源失败不中止；12s 总预算在请求内生效 / 5s 单源超时；每源状态与耗时回传 | 2026-12-02 | locked | myIp.test 15 项（注入源表 + 真实 URL 映射 + 预算截断 + traces）+ E2E「我的 IP 新值比对/来源行」 |
| 泄漏检测 | LeakTest.vue → lib/webrtc.detectWebRtcLeak | Google / Cloudflare STUN（UDP） | 双 STUN 并行；srflx/prflx 取出口、host 识别 mDNS；结算即 close()；点击触发不自动运行；无结果=无法判断，DNS 泄漏明示不可用 | 2026-12-02 | locked | webrtc.test 13 项（Fake RTC 驱动）+ E2E 3 条（结算/DNS 标注/无错误） |
| 仓库 → CDN | GitHub Actions | GitHub Pages | base=/IPcoonfig/ 子路径；push main 自动构建部署 | 2026-12-01 | locked | gh run success ×6；online-check 资产 200 |

规则：任何改动触达上述模块 → 接缝标记待复测，重跑对应断言后才恢复 locked；单元级（若未来引入）通过不能替代接缝验证。

## 功能断言（E2E-UI）

| # | 断言 | 类型 | 状态（最近一次） |
|---|---|---|---|
| 1 | 深链 `?ip=8.8.8.8` 出结果 | E2E | pass |
| 2 | 信息行数量 ≥ 3 | E2E | pass |
| 3 | 安全表有数据行 | E2E | pass |
| 4 | 地图 marker 渲染 | E2E | pass |
| 5 | 地图瓦片加载（tile-loaded ≥ 4） | E2E | pass |
| 6 | Space Grotesk / JetBrains Mono 实际加载 | E2E | pass |
| 7 | h1 / IP 读数使用目标字体 | E2E | pass |
| 8 | 亮色 accent 令牌 = #c2410c | 契约 | pass |
| 9 | 暗色 accent 令牌 = #ff8a3d | 契约 | pass |
| 10 | 暗色背景令牌 = #0d1210 | 契约 | pass |
| 11 | 网格背景渲染 | 视觉 | pass |
| 12 | 面板角标伪元素渲染 | 视觉 | pass |
| 13 | eyebrow 设备标签存在 | 视觉 | pass |
| 14 | 底图切换至 OSM（attribution 硬断言） | E2E | pass |
| 15 | OSM 瓦片加载 | E2E | pass |
| 16 | 切换底图后 marker 存续 | E2E | pass |
| 17 | 地图容器高度 ≥ 400px | 布局 | pass |
| 18 | 暗色瓦片滤镜生效 | 视觉 | pass |
| 19 | 390px 无横向滚动 | 布局 | pass |
| 20 | 错误态展示 alert | E2E | pass |
| 21 | 截图产出（桌面亮/暗、移动亮/暗、错误态） | 证据 | pass |

## 本轮新增（T2，2026-12-01 实测）

| # | 断言 | 类型 | 状态 |
|---|---|---|---|
| 22 | 键盘 Tab 到输入框（页面初始）+ 键盘键入 + 真实鼠标点击按钮完成查询（1.1.1.1） | E2E 交互 | pass |
| 23 | 「我的 IP」按钮真实点击出结果 | E2E 交互 | pass |
| 24 | 历史 chips 出现且数量 ≥ 2（实测 3） | E2E 交互 | pass |
| 25 | 连续 Tab（≤28 次）可从键盘路径到达输入框；焦点样式可见 | a11y | pass |
| 26 | 亮色主题 8 组文本对比度 ≥ 4.5:1（最低 4.64） | a11y | pass |
| 27 | 暗色主题 8 组文本对比度 ≥ 4.5:1（最低 5.01） | a11y | pass |
| 28 | prefers-reduced-motion 下过渡 0.00001s、运行中动画 0 个 | a11y | pass |
| 29 | 移动端（390px）真实点击查询 223.5.5.5 成功且无横向滚动 | E2E | pass |
| 30 | Esc 快捷键清空输入（isComposing 防护） | 交互 | pass |
| 31 | `/` 快捷键从非输入焦点聚焦输入框 | 交互 | pass |

套件当前共 97 项断言（v3.0.0：新增 3D 倾斜、点阵地球、FAQ、JSON-LD、canonical/OG、静态壳清除、sitemap/og、reduced-motion 地球关闭等 14 条；v3.1.0：新增双主源/输入校验/重试/主题/分享/批量等；v3.1.3 及复审补强：断网→错误态→恢复→重试出结果整链 2 条、theme-color meta 手动/自动同步 2 条；v3.2.0：注册信息块加载、ARIN 内容、多源归属对照 3 条；v3.2.1：注册源被拦截时主结果完整、注册块静默 2 条；v3.3.0：风险画像 3 条、第 10 节无错误提示 1 条、泄漏检测 3 条）。

## 对比度实测明细（最终值）

| 组合 | 亮色 | 暗色 |
|---|---|---|
| 正文 | 15.69 | 13.62 |
| 次要文本 | 7.27 | 7.76 |
| muted 标签 / eyebrow / 表头 / 页脚 | 5.53 | 5.36 |
| 主按钮文字 | 4.92 | 7.89 |
| 风险徽章 | 6.00 | 7.07 |
| placeholder (muted on bg) | 5.11 | 5.78 |
| 风险未知徽章 (muted on bg-subtle) | 4.71 | 4.82 |
| chip 悬停 (accent-hover on accent-soft) | 5.71 | 7.20 |

修复历程：亮色风险绿 #15803d→#166534（4.22→6.00）；暗色 muted #75837a→#7d8d83→#82928a（4.41→5.01→5.36，risk-none 4.82）；亮色 muted #6b7268→#5f665d（三底 5.11/4.71/5.53）；chip hover #c2410c→#9a3412（4.05→5.71）。全部由脚本实测，非估算。

## 压测记录（本地 vite preview，2026-12-01）

| 目标 | 并发 | 时长 | 请求数 | QPS | P50 | P95 | P99 | 错误率 |
|---|---|---|---|---|---|---|---|---|
| index.html | 20 | 8s | 20,675 | 2,583.7 | 7.28ms | 10.97ms | 14.09ms | 0% |
| bundle.js (270KB) | 20 | 8.02s | 4,263 | 531.5 | 36.89ms | 47.37ms | 54.69ms | 0% |

边界：本地静态服务数值仅作相对参考，不代表 GitHub Pages CDN 能力；未压测任何第三方接口（policy.md）。

## v3.0.0 验证记录（2026-12-02）

### 新增接缝

| 接缝 | 模块 A | 模块 B | 契约描述 | 最后验证 | 状态 |
|---|---|---|---|---|---|
| 动效编排 | App.vue（LazyMotion/MotionConfig） | motion-v m 组件 | reducedMotion="user"；组件级 useReducedMotion 跳过 transform/opacity；E2E 断言运行中动画 ≤50ms | 2026-12-02 | locked |
| 3D 交互 | OrbitalPlate / ResultPanel | 指针事件 | pointermove 弹簧视差；触屏/窄屏/reduced-motion 关闭；卸载移除监听 | 2026-12-02 | locked |
| 点阵地球 | GlobeView | cobe 2.0.1 | ≥1100px 桌面懒加载；WebGL 失败回退 SVG；markers 随坐标更新；destroy 清理 | 2026-12-02 | locked |
| SEO 静态壳 | vite.config.ts seoShell 插件 | content/site.json / FaqSection | 构建期注入 H1/FAQ/JSON-LD；Vue 挂载后整段替换；单一内容源 | 2026-12-02 | locked |
| 地图懒加载 | App.vue defineAsyncComponent | MapView chunk | 初始占位与最终面板同高；CLS 0；E2E 等待瓦片加载 | 2026-12-02 | locked |

### 断言与门禁（实测）

| 项 | 结果 | 证据 |
|---|---|---|
| E2E | 68/68 | `.verify/verify-ui-result.json` |
| SEO 构建产物 | 16/16 | `.verify/seo-check-result.json` |
| 单元/夹具测试 | 17/17（v3 范围） | `npx vitest run src/lib/geo.test.ts src/lib/ipQuery.test.ts` |
| 覆盖率（v3 范围） | lines 85.82% / functions 100% / branches 64.86% | v8 coverage |
| 构建体积 | 初始 JS gzip 95.99 kB；CSS 14.01 kB；MapView 45.77 kB；cobe 5.95 kB | `npm run build` |
| Lighthouse | Performance 93 / Accessibility 100 / SEO 100；CLS 0；LCP 3.06s | 本地 preview |
| 压测 | index 2016.7 QPS / P95 18.55ms；bundle 582.9 QPS / P95 56.66ms；0 err | 20 并发 ×8s |
| 依赖审计 | 0 high/critical（运行时） | 官方 registry |

### v3 边界

- cobe 地球只在 ≥1100px 桌面指针设备与无 reduced-motion 时挂载；移动端不加载。
- GitHub Pages 项目页无法控制域名根 robots.txt；子路径 robots.txt 仅服务审计与子路径。
- 本地 Lighthouse/压测不代表 GitHub Pages CDN 与真机 GPU 表现。

## v3.1.x 验证记录（2026-12-02；当前基线 v3.1.1）

> v3.1.0 发布时单测为 40/40（lines 96.8 / func 95.65 / branch 80.14）；v3.1.1 新增 `runBatch` 4 项后为下表数值。

### 新增接缝

| 接缝 | 模块 A | 模块 B | 契约描述 | 最后验证 | 状态 |
|---|---|---|---|---|---|
| 双主源合并 | ipQuery.fetchAntping / fetchNetcoffee | mergePrimary | antping 字段优先、netcoffee 补缺 + 安全矩阵；失败明示来源 | 2026-12-02 | locked |
| 离线兜底 | ipQuery.fetchQqwryLocal | qqwry.parseQqwry | 在线源全挂时同源加载 27.5MB 库；IPv4 二分；IPv6 返回 null | 2026-12-02 | locked |
| 批量查询 | BatchPanel | batch.parseBatchTargets / runBatch / queryIp | ≤50、顺序、500ms、连续 3 失败停；CSV BOM/引号转义 | 2026-12-02 | locked | runBatch 单测（间隔/3 连败停/重置/取消）+ E2E 真实 2 条查询与 CSV 可用 |
| 手动主题 | App themeMode | CSS `:root[data-theme]` + index 内联脚本 | 三态持久化；首屏防闪烁；对比度矩阵全过 | 2026-12-02 | locked |
| CI E2E | ci.yml e2e job | verify-ui.mjs CHROME_PATH/BASE_URL/SCREENSHOT_DIR | Ubuntu + preview + 自持 Chrome；截图 artifact | 2026-12-02 | locked | run 46753170354：e2e job success，83/83；复审轮 run 46758097645：85/85 |

### 断言与门禁（实测）

| 项 | 结果 | 证据 |
|---|---|---|
| E2E | 97/97 | `.verify/verify-ui-result.json`；v3.3.0 本地 preview 97/97（风险画像 3 条 + 泄漏检测 3 条 + 第 10 节无错误提示 1 条 PASS）；v3.2.1 基线 90/90 |
| SEO 构建产物 | 16/16 | `.verify/seo-check-result.json` |
| 单元/夹具测试 | 129/129（v3.4.0：+visits 7、+report 3、+myIp 2、+webrtc 2、+ipQuery traces 2；v3.3.0 基线 113：+risk 14、+myIp 13、+webrtc 13、+registry 1、+ipQuery 新字段） | `npm run test:coverage` |
| 覆盖率 | lines 98.08% / functions 96.72% / branches 83.93% | v8 coverage |
| 构建体积 | 初始 JS gzip 108.08 kB（+3.1 kB：sources/visits/report/traces）；CSS 14.83 kB；HistoryMap chunk 2.03 kB；leaflet 共享 chunk 43.35 kB（异步）；体积随 Node/zlib 版本微差 | `npm run build` |
| Lighthouse | Performance 89 / Accessibility 100 / SEO 100；CLS 0；LCP 3.3s（v3.3.0 实测；Perf 无硬门禁） | 本地 preview |
| 压测 | index 2753.8 QPS / P95 9.57ms；bundle 643 QPS / P95 37.13ms；0 err（v3.3.0 实测；仅相对参考） | 20 并发 ×8s |
| IPv6 | `2400:3200::1` → antping，浙江/杭州/阿里云 AS45102 | headless DOM 实测 |
| 域名 | `example.com` → 172.66.147.243，Cloudflare ASN13335 | headless DOM 实测 |

## 已知不覆盖（边界）

| 项 | 原因 |
|---|---|
| antping 真实浏览器 CORS 全链路 | headless 已验证查询链路；CORS 为服务端行为，稳定后无回归风险 |
| 高德瓦片内容渲染 | headless 下防盗链占位图；真实浏览器不受影响 |
| 单元测试覆盖率 | 由 `npm run test:coverage` 覆盖 `src/lib/**`；组件渲染与 DOM 交互仍由 E2E 覆盖 |
| 压测 QPS 绝对值 | 静态本地环境数值仅作相对参考，不代表生产 CDN 能力 |
