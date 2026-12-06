# Changelog

## [3.4.0] - 2026-12-02

### 新功能（参考计划差距项 F6/F7/F8 + explorer 采纳项）

- **源健康面板（F6）**：主查询每源记录状态（正常 / 失败 / 跳过）、实际耗时与失败原因，`IpInfo.traces` 随结果返回，ResultPanel 新增「Source Health」区块按主源 / 兜底 / 离线库分角色展示——降级从「一条 notes 文本」升级为逐源可见；netcoffee 被拦截时风险画像明示不可用的渲染路径由 E2E 降级契约锁定（Network.setBlockedURLs）
- **「我的 IP」健康可见化（F7）**：`getMyIp` 返回每源尝试记录（traces，含失败原因与分歧说明），「我的 IP」查询在结果面板显示来源与共识状态（已交叉验证 / 单源未验证）
- **超时梯度统一定义（F7）**：新增 `lib/sources.ts` 的 `TIMEOUTS`（主源与信息增强 10s / 兜底 8s / 探针 5s / 离线库 120s），替换 ipQuery 5 处、registry 3 处、myIp、qqwry、webrtc 的散落字面量；兜底源改用 8s（主源已等待 10s，兜底不再拖满）
- **查询足迹地图（F8）**：每次成功查询记录 `{ip, country, code, lat, lng, ts}` 到本机 localStorage（上限 20 条、同 IP 去重移前），新增 `lib/visits.ts` + `HistoryMap.vue`（异步 chunk）——按国家/地区聚合到 Leaflet 世界地图，圆点大小 = 查询次数，tooltip 列出 IP；支持导出 CSV（BOM + 全引号）与一键清空（与历史 chips 同步清空）
- **报告导出（F8）**：新增 `lib/report.ts` 的 `buildReport`——结果面板一键导出当前查询的完整 Markdown 报告（归属 / 网络 / 风险画像 / 注册信息 / 源健康 / 安全表 / 备注）；分享链接需后端，不在本轮范围
- **WebRTC 出口一致性语义修正（explorer #1）**：`consistent` 不再把「单探测成功」判为一致（无法交叉验证返回 null），v4/v6 双栈回显按地址族分组比较（不再误报不一致）；LeakTest 结论与页面出口对比时只比较同地址族，跨族如实说明「地址族不同未直接对比」（此前双栈网络会误报「WebRTC 出口与页面出口不一致」）
- **myIp 总预算在请求内生效（explorer #8）**：此前 12s 预算只在源与源之间检查，单源慢可突破总预算（最坏 5 源 × 5s）；现每源超时取 `min(5s, 剩余预算)`，剩余耗尽即停，并有「3 个悬挂源不突破预算」单测锁定

### 修复（v3.3.0 独立审查 Required）

- **R1 隐私文案与行为一致**：泄漏检测实际会调用「我的 IP」源发 HTTP 请求，原文案「不请求第三方 HTTP 接口」不实——LeakTest / App 页脚 / README 统一改为「向 STUN 服务器发送 UDP 探测、并向『我的 IP』源请求本机出口用于对比，不发送查询目标」
- **R2 webrtc 三路 close 被测试锁定**：超时 / 隐私扩展桩 / offer 失败路径补连接关闭断言；变异「只在 srflx 分支 close」由 3 条断言杀死
- **R3-R5 台账修正**：myIp.test 项数 11→13（v3.3.0 实际值）、online-check 7/7→9/9（evidence 与 release notes）、test_ledger 的 Lighthouse / 压测行同步 v3.3.0 实测

### 测试

- 单测 113→129：`visits.test.ts` 7 项（去重/上限/损坏容错/CSV）、`report.test.ts` 3 项（全段落/缺画像不凑分/无注册段）、`myIp.test.ts` +2（预算为 0 不发请求、悬挂源不突破总预算）、`webrtc.test.ts` +2（单探测 null、双栈 v4/v6 一致）、`ipQuery.test.ts` +2（源健康 traces 成功/降级路径）
- E2E 97→107：源健康面板 5 条（面板渲染 / antping ok + 耗时 / 导出按钮 / 足迹面板 / 足迹写入存储）、「我的 IP」来源行 1 条、清空历史同步清空足迹 1 条、10b netcoffee 拦截降级契约 3 条（画像不可用 + 矩阵 0 项 / 失败可见 / 无错误提示）
- 覆盖率 lines 98.08% / functions 96.72% / branches 83.93%（阈值 90/90/80 不变）；变异验证：finish 三路 close、consistent 语义、预算截断分别被 3/2/1 条断言杀死

## [3.3.0] - 2026-12-02

### 新功能（参考计划差距项 F0/F2/F3/F4/F5）

- **风险画像（F0）**：ip.net.coffee 响应消费信任分（trust_score）、10 项类型 flag（bogon / 机房 / 住宅 / VPN / 代理 / Tor / 爬虫 / 滥用 / 移动 / 公共基础服务）、威胁情报（intelligence.threats 归一为文本）与登记国代码；新增 `lib/risk.ts` 纯函数分级——信任分定档 S（优选住宅）/ A（≥90）/ B（≥75）/ C，命中项只能向下封顶并输出封顶原因；公共基础服务（DNS/CDN 任播）不评级；源未返回时明示「不可用」，不回退估算、不凑分
- **「我的 IP」源表驱动链（F2）**：新增 `lib/myIp.ts`，antping → ipify → ipapi.is → ipwho.is → ipapi.co 五源链式取号，逐源 IP 字面量校验 + 双源交叉验证（防代理分流取错出口），单源失败不中止链，全部失败才抛聚合错误；预算上限 12s、单源超时 5s
- **ipwho.is 剩余字段（F3）**：兜底路径新增消费首都、国际区号、相邻国家（连同 v3.2.0 的所在洲 / 旗帜 / 时区），地理分区展示
- **环境泄漏检测（F4）**：新增 `lib/webrtc.ts` + `LeakTest.vue`——并行探测 Google / Cloudflare 两个 STUN 服务器，解析 ICE 候选（srflx/prflx 取出口 IP、host 识别 mDNS 遮蔽），多服务器出口不一致或与页面出口不一致时给出泄漏提示；每个连接结算即 close()，检测不自动运行（点击触发）；DNS 泄漏需要自有权威 DNS 服务，面板明确标注不可用，不做伪检测
- **面板信息密度（F5）**：结果面板新增「风险画像」分区（分级徽章 S/A/B/C 分档配色 + 信任分 + 10 项 flag 矩阵 + 威胁情报 + 封顶原因），分区达六段式（地理 / 网络 / 风险画像 / 注册 / 安全矩阵 / 降级说明）；多源归属行标注「antping（默认中国）」消除常量误解

### 测试

- 单测 74→113：`risk.test.ts` 14 项（S 判定 / 分档边界 / 各封顶项 / 公共基础服务 / 缺分不可用）、`myIp.test.ts` 13 项（共识确认 / 单源失败不中止 / 非法 IP 拒收 / 冲突返回首候选 / 预算 / 源表顺序 / 真实 URL 映射）、`webrtc.test.ts` 13 项（候选解析 + 注入 Fake RTC 驱动探针：一致/不一致/超时/构造抛错/桩缺 API/offer 失败，断言连接全部关闭）、ipQuery 新增 risk 映射与 ipwho 新字段断言
- E2E 90→97：风险画像块 + 10 项 flag 矩阵 + 信任分/不可用呈现 3 条；第 10 节改用同 IP（8.8.8.8）正对照 + 有界负向轮询 + 「失败静默不弹错误」1 条；泄漏检测结算 + DNS 不可用标注 + 不弹错误 3 条；底图切换坐标测量前滚入视口（面板增高后旧坐标点击落空）
- 覆盖率 lines 99.19% / functions 97.84% / branches 86.08%（阈值 90/90/80 不变）

### 修复（v3.2.1 第三轮复验 Suggestions）

- registry 补「abuse 角色自身 vcard 无 email → 继续递归子实体」用例（变异验证：删除 `if (em)` 守卫该用例变红），消除 CHANGELOG/发布说明中「已锁」与实际不符的声明
- E2E 底图切换改为测量前 `scrollIntoView`（风险画像分区加高面板后暴露的坐标点击缺陷）

### 其它

- `tested-scope` 基线更正为 v3.2.1 并补 lint/typecheck/build 行；`change-index` 删除 v3.2.1 小节残留的 v3.1.2 发布行；`seo-check-result.json` 改存相对路径（不再泄露本机绝对路径）
- CHANGELOG 3.2.0 起基线说明见本文件；未跟踪的用户材料 `参考的结果计划指南.md` 保持只读不提交

## [3.2.1] - 2026-12-02

### 修复

- **多源归属对照误报**：此前按国名字符串判差异，「中国」与 ip.net.coffee 的 "China" 被当作标注冲突，国内 IP 恒出现无意义对照行。改为按国家代码判定（antping 恒 `CN`，ip.net.coffee 取 `countryCode` 归一比较），判定逻辑抽为 `lib/ipQuery.diverseSources` 纯函数

### 测试

- registry：abuse 联系人嵌套递归用例（RIPE 风格 fixture，同时锁「vcard 无 email 继续递归」分支）、bootstrap 并发单飞（Promise 缓存）、IPv4 边界（0.0.0.0 / 255.255.255.255）、非法 IP 断言零请求
- ipQuery：`diverseSources` 4 项（同义国名不显示 / CN vs US 显示 / 次源缺 code 不显示 / 单源 null）
- E2E 88→90：注册源全部不可达时主结果完整 + 注册块静默（CDP `Network.setBlockedURLs` 屏蔽 IANA/RIR/RIPEstat 7 域）；首个瓦片断言改为 `.leaflet-tile` DOM 挂载计数（高德 headless 占位图下旧断言恒真）；3D 倾斜与底图切换测量前等布局稳定（`settle()`）
- 单测 67→74；lines 98.40% / functions 97.14% / branches 83.94%（阈值 90/90/80 不变）

### 其它

- RIPEstat 请求加 `sourceapp=ipcoonfig`（官方归因要求），单测断言请求 URL

## [3.2.0] - 2026-12-02

### 新功能（参考计划 Phase B 批次 2/3）

- **注册信息块**：IANA bootstrap 定位五大 RIR → RDAP（RFC 9083）解析登记名 / 网段 / 状态 / abuse 联系人，RIPEstat prefix-overview 补充 BGP 起源 ASN 与 holder；增强查询失败静默隐藏，不阻塞主结果
- **结果面板分区化**：地理信息 / 网络信息 / 注册信息 / 安全矩阵 / 降级说明分组呈现，替代单卡片平铺
- **多源归属对照**：antping 与 ip.net.coffee 国家标注不一致时并列展示（8.8.8.8 → antping 中国 / ip.net.coffee United States）
- **ipwho.is 剩余字段**：兜底路径消费所在洲 / 旗帜 emoji / IANA 时区

### 测试

- 新增 `registry.test.ts` 11 项：bootstrap 最长前缀匹配、IPv6 bootstrap6、RDAP 解析、abuse 递归、RIPEstat 失败静默、缓存与失败重试、AFRINIC/LACNIC 识别
- `ipQuery.test.ts` 按 v3.1.4 独立审查意见补强：mixed 补空方向、inflight 单飞、业务码非 200 强刷、token 异常不写坏 token、geo 精度排序、驱逐上下限、非 2xx 不缓存
- 单测 51→67；E2E 85→88（注册信息块、ARIN 内容、多源归属对照 3 条真实网络断言）
- 覆盖率 branches 82.01%→83.25%，lines 98.38%；初始 JS gzip 100.9 kB（registry 模块约 +2 kB）

### 工程与文档

- README 数据源表/环境要求/隐私披露补注册信息三源（IANA / RIR RDAP / RIPEstat）；页脚外发披露同步
- test_ledger 新增注册信息接缝；verified-scope 记录三源 CORS 实测与 E2E 实时断言

## [3.1.4] - 2026-12-02

### 测试

- 批次 2 补测：Vitest 45→51，锁定此前仅存在于实现、无用例的行为——token 单飞（并发查询只签发一次）、缓存 token 剩余 <300s 触发续签、antping 服务端拒答强刷 token 重试一次成功、重试仍失败即兜底不无限重试、reverseGeocode 失败不写缓存可重试、坐标缓存写入第 51 条时驱逐最旧
- mixed 合并用例补「首源字段优先、第二源只补空」断言
- 覆盖率 branches 80.57%→82.01%，lines 97.31%，functions 93.87%（阈值 90/90/80 不变）

### 文档与台账

- test_ledger / tested-scope / verified-scope / workflow_status 同步单测数与覆盖率
- 批次 2 四卡（B1-B4）对账记录：卡内旧基线（branch 64.86% / E2E 54 / CI 无 e2e job）已由 v3.1.0-v3.1.3 覆盖，真实缺口仅 6 条用例 + 1 条断言

## [3.1.3] - 2026-12-02

### 测试

- E2E 新增 2 项断言（81→83）：CDP 断网 → 错误态与重试按钮可见 → 恢复网络 → 点击重试真实出结果（重试整链，此前仅验证按钮存在）
- 数据源探针：2400:3200::1（IPv6）/ example.com（域名）/ 8.8.8.8（常规）三条真实查询均走 antping 主源、坐标与 4 源安全表齐全、无降级，记录进 verified-scope

### 文档与台账

- README / policy / test_ledger / verification-matrix / release-checklist / verified-scope 断言数同步 81→83

## [3.1.2] - 2026-12-02

### 测试

- 补 antping `TimeoutError` 降级用例：超时不强刷 token、直接降级兜底源（此前仅 TypeError 分支有用例）；Vitest 44→45
- 突变验证：删除 `ipQuery.ts` 的 TimeoutError 短路条件后该用例失败，断言可证伪

### 文档与台账

- test_ledger / workflow_status / tested-scope / audit-history / change-index / AGENTS.md / CLAUDE.md 断言数同步 44→45
- tested-scope 失效条件细化：仅改 `*.test.ts` 时跑 test + lint + typecheck（测试文件不进入构建产物）
- P1-4 / P2 八项复核：均为 v3.1.0 已实现（截图目录 `.verify/shots` + `SCREENSHOT_DIR`、输入宽松规范化、ipwho `res.ok`、启动 HTTP 探测、复制 `aria-live`、错误条重试、preconnect、IPv6 实测）；补 verified-scope 的 IPv6 / 域名 / 截图目录记录

## [3.1.1] - 2026-12-02

### 修复与测试

- 批量执行循环抽成 `lib/batch.runBatch`，新增 4 项单测：500ms 间隔、连续 3 失败停止、成功重置计数、取消后不再发起下一目标（此前仅 E2E 行数断言，失败项也会产出行）
- CSV 下载 `revokeObjectURL` 延迟 1s，兼容 Safari / Firefox 下载启动时序
- 隐私文案纠正：离线库为同源 fetch，不再声称「不产生任何网络请求」；统一为「随站点同源加载，不向第三方发送目标 IP」
- `package.json` 描述补齐双主源与离线兜底

### 文档与记忆

- AGENTS.md / CLAUDE.md 基线更新至 v3.1（44 单测、81 E2E、CI 五 job）
- test_ledger：去掉「项目无测试框架」与 68 项旧断言数，补批量执行语义证据
- docs/ci-cd：按实际状态改写 production 审批门，CI 图补 e2e，分支模型注明仓库仅 main
- `.agent/memory/` 7 文件与 release/verification/review 技能同步 v3.1.x
- 新增 `reports/change-report-2026-12-02-v3.1.1.html`（含测验）

### 工程

- Vitest 44 项；覆盖率 lines 96.55% / functions 91.83% / branches 80.57%（阈值 90/90/80）
- 版本 3.1.1

## [3.1.0] - 2026-12-02

### 数据源与容错

- 双主源：antping 与 ip.net.coffee 并行查询并合并安全矩阵；netcoffee 只接受 IP 字面量，域名由 antping 解析后补查
- 离线兜底：在线源全挂时回落到随站点分发的纯真 IP 库（IPv4，无坐标/风险），结果明示来源与降级原因
- antping 匿名 token 读写加 safeStorage，存储被禁时退回内存镜像；网络 `TypeError` 直接降级不再强刷 token
- ipwho.is / getMyIp 增加 `res.ok` 检查；netcoffee 坐标精度排序修正（未知精度不再优先）；离线库解析与 7 项夹具测试

### 交互与体验

- 输入校验与 URL 自动提取 hostname，非法输入不发请求；错误条增加「重试」
- 手动主题三态（自动/亮/暗），`data-theme` + 首屏内联脚本防闪烁，localStorage 持久化
- 批量查询：≤50 条、顺序执行、条间隔 500ms、连续 3 条失败即停、CSV 导出、可取消
- Web Share 按能力渲染；复制反馈 aria-live；历史一键清空；SecurityTable key 稳定化
- 启动.bat 改为 HTTP 就绪轮询后再开浏览器，冷启动不再出现连接失败页

### 工程

- Vitest 40 项；覆盖率 lines 96.8% / functions 95.65% / branches 80.14%（阈值 90/90/80）
- CI 新增 E2E job（headless Chrome + preview + 自持跑测）；E2E 81 项
- E2E 截图默认写 `.verify/shots`（`SCREENSHOT_DIR` 可覆盖），不再污染受版本控制的 docs 截图
- 版本 3.1.0

## [3.0.0] - 2026-12-02

### 视觉 v3：轨道制图台 2.0

- 色板演进：保留纸面 / 夜航双主题与信号橙，新增航道青 `--accent-2`（亮 `#0e7490` / 暗 `#2dd4bf`）、极光渐变 `--gradient-signal` 与玻璃令牌，全部文本组合仍 ≥ 4.5:1
- 引入 motion-v 2.13.0（Framer Motion 官方 Vue 包，`m` + `LazyMotion` + `domAnimation`）：首屏 stagger、错误条进出场、信息行 stagger、风险分数滚动、复制反馈
- 3D：hero 三层轨道板（指针弹簧视差 ≤8°）、结果面板 ≤4° 倾斜与跟随高光；触屏、窄屏与 reduced-motion 自动关闭
- cobe 2.0.1 点阵地球：桌面 ≥1100px 懒加载，查询后转向目标坐标，WebGL 失败回退静态 SVG，reduced-motion 不挂载
- 性能：Leaflet / MapView 异步拆分为独立 chunk（初始 JS gzip 94.54 kB，地图 chunk 45.79 kB 懒加载；异步占位保持同高，CLS = 0）

### SEO（S2 静态壳 + 全套）

- 重写 title / description，新增 canonical、robots meta、theme-color、完整 OG / Twitter 卡
- `content/site.json` 单一内容源：构建期把 H1、简介、数据源、FAQ 注入 `#app`，Vue 挂载后接管，非 JS 抓取器可读
- JSON-LD `WebApplication` + `FAQPage`；页面新增可见 FAQ（原生 `<details>`）；新增 sitemap.xml、robots.txt、1200×630 OG 图（`scripts/make-og.mjs` 可重跑）
- Lighthouse（本地 preview）：Performance 90 / Accessibility 100 / SEO 100（CLS 0，LCP 3.26s）

### 工程

- 补齐 ESLint / Prettier / Vitest / GitHub Actions CI 基建；`npm run lint`、`npm run test`、`npm run typecheck` 全绿
- E2E 扩展至 68 项断言（新增 3D 倾斜、点阵地球、FAQ、JSON-LD、canonical/OG、静态壳清除、sitemap/og、reduced-motion 地球关闭）
- 新增 `.verify/seo-check.mjs`（16 项构建产物 SEO 断言）
- 本地压测（preview，20 并发 ×8s）：index.html 2,342.2 QPS / P95 11.78ms；bundle 598 QPS / P95 43.3ms；0 错误

## [2.1.0] - 2026-12-01

### 实践改进批

- 键盘快捷键：`/` 聚焦搜索框、`Esc` 清空输入（isComposing 防打断中文输入法），输入框占位文案提示
- 复制反馈：clipboard 不可用（非安全上下文/权限被拒）时显示「复制失败」，不再静默
- 深链时机：URL 改为查询成功后才改写，失败不再留下指向无效目标的深链
- Nominatim 合规：反向地理编码按坐标缓存（4 位小数）+ 同 key 单飞，符合公共实例 1 req/s 限速政策
- 分享与索引：index.html 增加 OG 标签（title/description/type/url）
- 隐私披露：页脚明确查询目标会发送至 antping / ipwho.is / OpenStreetMap，历史与令牌仅存本机；顶栏 ip-api chip 修正为「仅 http」

### 验证

- E2E 扩展至 54 项断言（新增 Esc / `/` 两条），本地 54/54，线上 7/7
- 压测（本地 preview，20 并发 ×8s）：index.html 2,402 QPS / P95 13.16ms；bundle 594 QPS / P95 47.39ms；0 错误

## [2.0.0] - 2026-12-01

### 界面重构：航位报告 / 制图台

- 双主题设计体系重写：亮色「纸面」（暖纸 `#f2eee3` + 墨黑 + 信号橙 `#c2410c`）与暗色「夜航」（深绿黑 `#0d1210` + 发光橙 `#ff8a3d`），弃用通用蓝 `#2563eb`
- 字体：Space Grotesk（标题）与 JetBrains Mono（IP/坐标/ASN/评分等全部读数），`@fontsource` 自托管 latin subset，无外部字体请求
- 新增设备标签式 eyebrow（POSITION REPORT / TARGET / COORDINATES / SECURITY MATRIX）、面板四角角标、坐标网格背景、查询扫描线、声呐双环 pin、结果行 stagger 入场
- WCAG AA 对比度全量达标：实测 22 组组合，亮色最低 4.71:1，暗色最低 4.82:1
- `prefers-reduced-motion` 下全部动效关闭
- 修复：`.map-wrap.leaflet-container` 选择器导致地图高度被覆盖；暗色主题下地图容器底色

### 工程与部署

- 验收脚本 `.verify/verify-ui.mjs`：零依赖 Node CDP headless，52 项断言（功能 / 真实交互 / a11y / 对比度 / reduced-motion / 移动端）
- GitHub Pages 部署链：`deploy.yml` Actions 工作流 + `base` 子路径适配，push main 自动构建部署
- 工程门禁文档：`policy.md` / `workflow_status.md` / `test_ledger.md` / `evidence/`
- 本地压测：index.html 2,584 QPS（P95 10.97ms）、bundle 532 QPS（P95 47.37ms），0 错误

## [1.0.0] - 2026-12-01

### 初始版本

- IP / 域名归属查询：antping 主源（匿名 JWT），失败自动兜底 ipwho.is / ip-api 多源合并
- 三源安全分析表 + Scamalytics 风险分档
- Leaflet 双底图（高德 GCJ-02 自动坐标转换 / OSM WGS-84）
- OSM 反向地理编码地址增强、本机 IP 查询、`?ip=` 深链、localStorage 历史（8 条）
- 深浅色跟随系统、桌面/移动响应式
