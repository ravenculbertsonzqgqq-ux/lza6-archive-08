# change-index.md — 变更索引（v2.0.0）

> 2026-12-01。基线提交 042fe26（v1.0.0）→ 发布 3f17396（v2.0.0）。

## 源码

| 文件 | 变更 |
|---|---|
| src/style.css | 整体重写：航位报告/制图台双主题令牌、eyebrow、角标、网格、扫描线、声呐 pin、对比度修正（good #166534、muted 亮 #5f665d / 暗 #82928a、chip hover #9a3412） |
| src/main.ts | 引入 @fontsource-variable 字体（latin） |
| src/App.vue | runQuery 拆分（修复我的 IP 短路）、查询序号守卫、aria-live、页脚措辞 |
| src/components/SearchBar.vue | eyebrow、is-loading 类、历史 localStorage 加固 |
| src/components/ResultPanel.vue | eyebrow（TARGET / SECURITY MATRIX）、内联样式收敛 |
| src/components/MapView.vue | eyebrow、watch 全依赖（ip/address）、fit 与内容更新分离 |
| src/components/SecurityTable.vue | scope="col" |
| src/lib/ipQuery.ts | 7 处 fetch 10s 超时、antping 超时不强刷 token、删违规 UA header |
| src/lib/geo.ts | 删除未使用的 isProbablyIp |
| vite.config.ts | Pages 子路径 base（GITHUB_ACTIONS 条件） |

## 工程

| 文件 | 说明 |
|---|---|
| .github/workflows/deploy.yml | Pages 自动部署（push main 触发） |
| .verify/verify-ui.mjs | 52 断言 E2E（随机调试端口 + DevToolsActivePort + profile 清理） |
| .verify/online-check.mjs | 线上 7 断言 |
| .verify/load-probe.mjs | 本地压测 |
| policy.md / workflow_status.md / test_ledger.md / evidence/ | 工程门禁与台账 |
| CHANGELOG.md / docs/release-notes-v2.0.0.md | 发布文档 |
| .agent/memory/ · .agent/skills/ · .agent/rules.md | 记忆、技能、规则沉淀 |
| 计划书/IPcoonfig-界面重构计划指南.md | 已按用户指示对账后删除 |

## 发布

- main: 042fe26 → 3f17396（8 个提交，含合并）
- tag: v2.0.0；release: github.com/lza6/IPcoonfig/releases/tag/v2.0.0
- 线上: https://lza6.github.io/IPcoonfig/
- 回滚点: 042fe26（v1）

## v3.0.0（2026-12-02）

> 基线 v2.1.0 `20e1068` → v3.0.0（提交 SHA 见 git log）

### 源码

| 文件 | 变更 |
|---|---|
| src/App.vue | LazyMotion + MotionConfig、AnimatePresence 错误条、MapView 异步拆分与同高占位、FAQ 接入 |
| src/components/SearchBar.vue | motion 入场、OrbitalPlate、GlobeView、H1/副标题关键词 |
| src/components/ResultPanel.vue | 3D 倾斜 + 高光、风险分数滚动、信息行 motion stagger |
| src/components/MapView.vue | motion 入场；Leaflet 逻辑零改动 |
| src/components/OrbitalPlate.vue | 新增：三层 3D 轨道板 + 指针弹簧视差 |
| src/components/GlobeView.vue | 新增：cobe 懒加载地球、坐标 markers、主题/尺寸/reduced-motion 生命周期、SVG 回退 |
| src/components/FaqSection.vue | 新增：可见 FAQ，content/site.json 单一来源 |
| src/style.css | v3 令牌（accent-2/渐变/glass）、轨道板/地球/倾斜/FAQ/静态壳样式 |
| content/site.json | 新增：SEO/FAQ 内容源 |
| vite.config.ts | SEO 静态壳 + JSON-LD 插件 |
| index.html | canonical/robots/theme-color/OG/Twitter 全套 |
| tsconfig.json | resolveJsonModule |
| package.json | 3.0.0；motion-v/@vueuse/core/cobe；lint/test/typecheck 脚本 |

### 工程与证据

| 文件 | 说明 |
|---|---|
| .verify/verify-ui.mjs | 68 断言（3D 真实鼠标、地球、SEO、FAQ、reduced-motion 地球关闭） |
| .verify/seo-check.mjs | 16 项构建产物 SEO 断言 |
| scripts/make-og.mjs / og-template.html | 1200×630 OG 图生成 |
| public/og.png / sitemap.xml / robots.txt | 分享图与索引文件 |
| evidence/v3.0.0-verification.json | 本地验证证据 |
| docs/release-notes-v3.0.0.md | 发行说明 |
| 计划书/IPcoonfig-v3-视觉动效与SEO升级计划指南.md | 已实施对账 |

### 发布

- tag/release: v3.0.0（https://github.com/lza6/IPcoonfig/releases/tag/v3.0.0）
- 生产部署：run 46709738072（b8b9d5c）→ 回填 docs run 46711642032（c1e3aad）
- 回滚点: 20e1068（v2.1.0）

## v3.1.0（2026-12-02）

> 基线 v3.0.0 `43b532e` → v3.1.0 `b2e08b1`（已发布）

### 数据与修复

| 文件 | 变更 |
|---|---|
| src/lib/ipQuery.ts | ip.net.coffee 双主源合并、纯真离线兜底、safeStorage、TypeError 降级、ipwho res.ok、精度排序、降级 notes |
| src/lib/qqwry.ts / qqwry.test.ts / docs/qqwry-dat.md / public/qqwry.dat | 新增：纯真离线库解析、夹具测试、格式与更新说明 |
| src/lib/types.ts | DataSource 加 ip.net.coffee / qqwry |
| src/lib/batch.ts / batch.test.ts | 新增：批量解析、CSV 导出与测试 |
| src/lib/ipQuery.test.ts | 31→40 用例；Response/存储/HTTP/混合兜底覆盖 |

### UI 与工程

| 文件 | 变更 |
|---|---|
| src/App.vue | 手动主题三态、批量面板入口、重试按钮、错误条 |
| src/components/SearchBar.vue | 输入校验/URL 提取、历史清空、批量入口 |
| src/components/ResultPanel.vue | aria-live、Web Share；3D 倾斜按 pointerType==='mouse' 判定（headless/CI 的 hover 媒体查询不可靠） |
| .verify/verify-ui.mjs | 倾斜断言先 scrollIntoView 再轮询 spring，避免视口位置与慢机时序假阴性 |
| src/components/BatchPanel.vue | 新增：批量查询（限速/取消/CSV） |
| src/style.css | data-theme 主题、批量/工具类样式 |
| index.html | 主题内联脚本、单一 theme-color、preconnect |
| 启动.bat | HTTP 就绪轮询，替换固定 3 秒 |
| .verify/verify-ui.mjs | 81 断言；CHROME_PATH/BASE_URL/SCREENSHOT_DIR；no-sandbox |
| .github/workflows/ci.yml | 新增 E2E job |
| vitest.config.ts | 覆盖率阈值 90/90/80 |
| docs/release-notes-v3.1.0.md / evidence/v3.1.0-verification.json | 发布与证据 |

### 发布

- 提交：9930efd（功能）→ 28f4080（P2 收尾 + 文档对齐 40 测试）→ b2e08b1（倾斜判定修复）
- tag/release: v3.1.0（https://github.com/lza6/IPcoonfig/releases/tag/v3.1.0）
- CI：run 46728891136 5/5 success；e2e 在 Ubuntu + vite preview 上 81/81
- 部署：Pages run 46728861651（b2e08b1）success；线上 online-check 7/7，sitemap/robots/og/qqwry.dat 均 200
- 回滚点: 43b532e（v3.0.0 文档回填）/ b8b9d5c（v3.0.0 代码）

## v3.1.1（2026-12-02）

> 基线 v3.1.0 `b2e08b1` → v3.1.1 `56593da`

### 代码与测试

| 文件 | 变更 |
|---|---|
| src/lib/batch.ts | 新增 `runBatch`：顺序执行、条间隔、连续失败停止、取消；依赖注入可单测 |
| src/lib/batch.test.ts | +4 语义测试（500ms 间隔 / 3 连败停 / 成功重置 / 取消）→ 44 单测 |
| src/components/BatchPanel.vue | 调用 runBatch；CSV `revokeObjectURL` 延迟 1s（Safari/Firefox 时序） |
| content/site.json / README.md / docs/qqwry-dat.md | 离线库隐私文案改为「同源加载，不向第三方发送目标 IP」 |
| package.json / package-lock.json | 3.1.1；描述补双主源与离线兜底 |
| docs/ci-cd.md | production 审批门实际状态、CI 图补 e2e、分支模型注明仅 main |

### 台账与沉淀

| 文件 | 变更 |
|---|---|
| test_ledger.md | 68→81 断言；删除「项目无测试框架」；批量接缝证据改为 runBatch 单测 |
| policy.md | 批量覆盖声明与真实测试对齐 |
| .agent/memory/audit-history / verified-scope / tested-scope / known-issues / optimization-log / decisions | 同步 v3.0/v3.1/v3.1.1 事实；D22-D27 |
| .agent/skills/release-checklist / verification-matrix / code-review-checklist | v3.1.x 流程与坑位 |
| AGENTS.md / CLAUDE.md | 本机入口按 v3.1 基线重建（gitignored） |
| reports/change-report-2026-12-02-v3.1.1.html | 审计报告 + 10 题测验（10/10） |

### 发布

- 提交：56593da
- tag/release: v3.1.1（https://github.com/lza6/IPcoonfig/releases/tag/v3.1.1）
- CI：run 46736167346 5/5 success；e2e 81/81
- 部署：Pages run 46736132739 success；线上 online-check 7/7，静态资产均 200
- 回滚点: b2e08b1（v3.1.0）

## 计划文档归档（2026-12-02）

| 项 | 变更 |
|---|---|
| 计划书/下一步改进指南.md | 25 项全部闭环/决策/转移后，归档到 `docs/archive/plans/20261202/` 并删除原文件 |
| 计划书/IPcoonfig-v3-视觉动效与SEO升级计划指南.md | 22 项全部闭环/转移后归档删除；2026-12-02 用户要求恢复并标注实施状态，随后用户确认完成后再次删除；归档副本保留 |
| docs/archive/plans/20261202/archive-manifest.md | 新增：逐组任务台账、保留项、删除清单、哈希与回滚命令 |
| 参考的结果计划指南.md | 保留：Phase A 参考分析 A4-A7 未闭环，未跟踪，用户参考材料 |
| .agent/memory/known-issues.md | 承接 Search Console 季度复核与依赖升级窗口两项长期维护 |
| .agent/skills/plan-doc-audit.md | 补充 2026-12-02 实战记录 |

## P1 复核（2026-12-02）

| 文件 | 变更 |
|---|---|
| src/lib/ipQuery.test.ts | +1 超时降级用例（DOMException TimeoutError，token 只取 1 次，降级 ipwho.is）→ 45 单测 |
| test_ledger.md / .agent/memory/tested-scope.md / workflow_status.md / AGENTS.md / CLAUDE.md | 断言数 44→45；仅改 `*.test.ts` 的验证规则细化 |

- 背景：两项 P1（localStorage 防护、超时/网络错误降级）实际已在 `9930efd` 修复并有验收用例，本次仅补超时分支用例并复核台账。
- 同批 P1-4 + P2 七项复核：截图目录（`.verify/shots` + `SCREENSHOT_DIR`）、输入宽松规范化、两处 ipwho `res.ok`、启动.bat HTTP 探测、复制 `aria-live`、错误条重试、6 条 preconnect、IPv6 实测（antping 支持）——全部已在 `9930efd` 实现；本轮补 verified-scope 记录与 E2E 双跑证据。

### v3.1.3（2026-12-02）

| 文件 | 变更 |
|---|---|
| .verify/verify-ui.mjs | 第 9 节：CDP 断网 → 错误态 + 重试按钮可见 → 恢复网络 → 点击重试出结果（断言 81→83） |
| .verify/verify-ui.mjs（复审补强） | theme-color meta 手动/自动同步 2 断言（83→85）；retry 点击包 try；第 9 节恢复桌面视口 |
| README / policy / test_ledger / verified-scope / verification-matrix / release-checklist | 断言数 81→83；A8 三条探针记录（antping 主源无降级） |
| package.json / CHANGELOG / docs/release-notes-v3.1.3.md / workflow_status | 版本 3.1.3 与发布证据 |

- 发布：commit b6268f9；tag/release v3.1.3（https://github.com/lza6/IPcoonfig/releases/tag/v3.1.3）；CI 46753170354 5/5（Ubuntu e2e 83/83）；Deploy 46753168652 success；线上 7/7；产品源码零变更（dist 与 v3.1.2 一致）；回滚点 e31530b（v3.1.2）

### v3.1.4（2026-12-02）

| 文件 | 变更 |
|---|---|
| src/lib/ipQuery.test.ts | +6 用例（token 单飞 / <300s 续签 / HTTP 500 强刷重试成功 / 仍失败兜底 / geocode 失败可重试 / 第 51 条驱逐）+ mixed 补「首源优先、次源只补空」断言 → 51 单测 |
| package.json / CHANGELOG.md / docs/release-notes-v3.1.4.md / evidence/v3.1.4-verification.json | 版本 3.1.4、发布说明与验证证据 |
| test_ledger / tested-scope / verified-scope / workflow_status / policy / AGENTS / CLAUDE | 单测数 45→51 与覆盖率同步；B1-B4 对账记录；授权行补 v3.1.x |

- 发布：commit d9d8379；CI run 46761794129；产品运行时零变更（dist 与 v3.1.3 同 hash index-BaEwGhTu.js）；覆盖率 branches 80.57%→82.01%；回滚点 b6268f9（v3.1.3）

### v3.2.1（2026-12-02）

| 文件 | 变更 |
|---|---|
| src/lib/types.ts | `IpSource`（source/country/code）；`IpInfo.countryCode`；sources 类型化 |
| src/lib/ipQuery.ts | fetchNetcoffee 记录 countryCode；mergePrimary sources 带 code（antping 恒 CN）；导出纯函数 `diverseSources`（按 code 归一判定） |
| src/components/ResultPanel.vue | 多源归属对照改用 `lib.diverseSources`（消除「中国 vs China」误报） |
| src/lib/registry.ts | RIPEstat URL 加 `sourceapp=ipcoonfig` |
| src/lib/ipQuery.test.ts | +4 diverseSources 用例；sources toEqual 带 code → 38 条 |
| src/lib/registry.test.ts | +3 用例（嵌套 abuse 递归+无 email 分支 / bootstrap 并发单飞 / IPv4 边界）；非法 IP 断言零请求 → 14 条 |
| .verify/verify-ui.mjs | 第 10 节注册源拦截降级 2 断言；首个瓦片断言改 `.leaflet-tile` DOM 挂载；`settle()` 布局稳定等待（tilt/图层测量前）→ 90 断言 |
| package.json / CHANGELOG.md / docs/release-notes-v3.2.1.md / evidence/v3.2.1-verification.json | 版本 3.2.1、发布说明与验证证据 |
| test_ledger / tested-scope / verified-scope / workflow_status / policy / README / skills / decisions(D34) / known-issues | 74 单测、90 E2E 与覆盖率同步；批次 3 审计表；explorer backlog 登记 |

- 修复：独立审查第 2 轮 R1（E2E 降级路径无锁）/R2（abuse 递归零覆盖）/R3（多源对照误报）+ S1-S4 断言加强
- 发布：commit abc8a7d（eef18ba 发布证据）；CI run 46773852236 5/5（Ubuntu e2e 90/90）；Deploy run 46773750079 success；线上 7/7；tag/release v3.2.1 = abc8a7d
- 回滚点：v3.2.0（3fe3d53）；`git revert <bad-sha> && git push origin main`

### v3.3.0（2026-12-02）

| 文件 | 变更 |
|---|---|
| src/lib/types.ts | `IpRiskProfile`（trustScore/abuserLevel/threats/10 flags/companyType/登记国）；IpInfo 增 `risk` 与 ipwho 的 `capital`/`callingCode`/`borders` |
| src/lib/ipQuery.ts | fetchNetcoffee 消费 trust_score/intelligence（threats 归一为文本）/10 项 flag/registered_country_code；mergePrimary 携带 risk；fetchIpwho 增首都/区号/邻国；`isIpLiteral` 导出（供源链复用） |
| src/lib/risk.ts（新） | 纯函数分级：信任分定档 + 命中项向下封顶 + 封顶原因；公共基础服务不评级；源缺失不可用 |
| src/lib/myIp.ts（新） | 「我的 IP」源表链：antping → ipify → ipapi.is → ipwho.is → ipapi.co；字面量校验 + 双源交叉验证 + 12s 预算/5s 单源超时；全部失败抛聚合错误 |
| src/lib/webrtc.ts（新） | STUN 双服务器探针（可注入 RTC 构造器）；候选解析 srflx/prflx/host + mDNS 识别；出口一致性；结算即 close() |
| src/components/ResultPanel.vue | 风险画像分区（分级徽章 + 信任分 + 10 flag 矩阵 + 威胁 + 封顶原因）；ipwho 三行；多源行「antping（默认中国）」标注；copyAll 增风险分级行 |
| src/components/LeakTest.vue（新） | 泄漏检测面板：点击运行、双 STUN 结果、与页面出口对比、DNS 泄漏明示不可用 |
| src/App.vue | getMyIp 改从 lib/myIp 导入（返回 `{ip, source, verified}`）；挂载 LeakTest；页脚隐私披露补「我的 IP / STUN」 |
| src/style.css | 风险画像（grade/flag 矩阵/封顶）与泄漏检测面板样式 |
| src/lib/*.test.ts | risk 14 + myIp 11 + webrtc 13 + registry S3 分支 1 + ipQuery risk/ipwho/ip-api 分支 → 113 测试 |
| .verify/verify-ui.mjs | 97 断言：风险画像 3 + 第 10 节 8.8.8.8 正对照/无错误提示 + 泄漏检测 3；底图切换测量前 scrollIntoView；注释行号修正 |
| .verify/seo-check.mjs | index.html 存在断言改相对路径（不泄露本机路径） |
| package.json / CHANGELOG / docs/release-notes-v3.3.0.md / evidence/v3.3.0-verification.json | 3.3.0 版本、发布说明与验证证据 |
| README / policy / test_ledger / workflow_status / tested-scope / verified-scope / decisions(D35) / known-issues / skills | 113 单测、97 E2E、覆盖率与新接缝（风险画像/我的IP源链/泄漏检测）同步；批次 4 顺延 v3.4.0 |

- 修复（v3.2.1 复验 Suggestions S1-S8）：registry abuse 无 email 递归用例（变异验证）/ change-index 残留行 / tested-scope 基线 / E2E 正对照+静默断言 / 注释行号 / antping 标注 / SEO 相对路径 / 报告标签版本化
- 发布：commit a742061；CI run 46855119092 5/5（Ubuntu e2e 97/97）；Deploy run 46855068996 success；线上 7/7；tag/release v3.3.0 = a742061
- 回滚点：v3.2.1（abc8a7d）；`git revert <bad-sha> && git push origin main`

## v3.4.0（2026-12-02）：源健康 + 足迹地图 + 报告导出 + 预算/一致语义修正

| 文件 | 变更 |
|---|---|
| src/lib/sources.ts | 新增：TIMEOUTS 超时梯度（primary 10s / fallback 8s / probe 5s / bundle 120s）+ SourceTrace 类型 + 状态文案 |
| src/lib/ipQuery.ts | queryIp 每源 track（状态/耗时/原因），`IpInfo.traces`；6 处超时字面量 → TIMEOUTS；https 下 ip-api 记为跳过（不再混入错误聚合） |
| src/lib/myIp.ts | 总预算在请求内生效（min(timeout, remaining)，耗尽即停）；MyIpResult.traces；TIMEOUTS.probe |
| src/lib/webrtc.ts | judgeConsistency：≥2 探测 + 地址族分组；TIMEOUTS.probe |
| src/lib/registry.ts / qqwry.ts | 超时 → TIMEOUTS.primary / TIMEOUTS.bundle |
| src/lib/visits.ts | 新增：足迹存储（去重/上限 20/损坏容错）+ CSV 导出 |
| src/lib/report.ts | 新增：buildReport Markdown 报告（全段落导出） |
| src/lib/risk.ts | FLAG_LABELS 导出（矩阵与报告共用） |
| src/lib/types.ts | IpInfo.traces |
| src/components/ResultPanel.vue | 源健康区块（data-source-health / 状态徽章 / 耗时 / 原因）、我的 IP 来源行、导出报告按钮 |
| src/components/HistoryMap.vue | 新增：足迹地图（按国家聚合气泡 + tooltip + CSV 导出 + 清空，异步 chunk） |
| src/components/LeakTest.vue | 文案如实（我的 IP 源 HTTP 对比）；verdict 按地址族比较；隐私文案修正 |
| src/components/SearchBar.vue | clearHistory emit cleared + expose |
| src/App.vue | visits 记录/清空同步、myIpInfo 贯通、HistoryMap 挂载、页脚隐私文案 |
| src/style.css | source-health / history-map / visit-marker 样式 |
| .verify/verify-ui.mjs | +10 断言（源健康 5 / 我的 IP 1 / 足迹清空 1 / netcoffee 降级契约 3）→ 107 |
| .verify/online-check.mjs | +2 断言（源健康 / 足迹面板）→ 11 |

### v3.4.0 收尾（2026-12-02）：计划文档归档

| 路径 | 变更 |
|---|---|
| `参考的结果计划指南.md`（根目录，原未跟踪） | 逐项复核 25 项全部闭环或决策处置（未闭环 0）后，用户授权删除；归档副本至 `docs/archive/plans/20261202/参考的结果计划指南.md`（SHA-256 1ABD8453…），manifest 在册 |
| docs/archive/plans/20261202/archive-manifest.md | 归档清单/台账/保留项/删除清单/后续变更五处同步 |
| workflow_status.md | 计划文档闭环审计段更新（删除记录） |
