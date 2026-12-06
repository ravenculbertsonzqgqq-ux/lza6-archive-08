# workflow_status.md — IPcoonfig 交付看板

> 更新：2026-12-02 · 最新：v3.1.1 终局审计补丁已发布（历史任务保留在下文）
> 状态复核：2026-12-02 · v3.0/v3.1/v3.1.1 均按证据闭环

## 任务契约

| 项 | 内容 |
|---|---|
| 目标 | 完成 v2 界面重构的全部闭环：真实 E2E 验收、独立审查、构建、提交推送 main、GitHub Pages 部署、发行版、压测、文档同步 |
| 显式需求 | 界面重构（已完成并 commit ad7ce89）；本轮补：E2E 真实交互验证、对比度审计、独立审查、推送、部署、发行版、压测、结构化汇总 |
| 隐式需求 | 数据层零回归、构建绿、文档真实、无伪验收、可回滚 |
| 非功能 | 静态站零后端约束不变；部署子路径适配；大陆网络下字体自托管 |

## 技能检查记录

| 检查项 | 结果 |
|---|---|
| .agents/skills/ | accessibility、frontend-design、vue、vue-best-practices、vite、nodejs 系列已安装，本任务直接适用，无需联网安装 |
| Spec Kit / agent-skills | 未安装，评估后不需要：任务为小型静态站交付，已有 vite/vue/accessibility 技能覆盖 |
| Desktop/编码规则/ | 存在（提示词库），与本任务无直接可复用规范 |
| .agent/memory、evidence/ | 首次建立（本文件 + evidence/） |

## 子任务表

| ID | 目标 | 角色 | 状态 | 证据 |
|---|---|---|---|---|
| T1 | 工程骨架（policy/workflow/test_ledger/evidence） | 主控 | Done | 本文件、policy.md、test_ledger.md |
| T2 | E2E 扩展：真实输入点击、键盘焦点、对比度、reduced-motion | 主控(worker) | Done | .verify/verify-ui.mjs，47/47 断言通过 |
| T3 | 独立代码审查 | reviewer 子代理（只读） | Done | 双轮 Approve（见「审查发现」第 1/2 轮） |
| T4 | P0/P1 修复与复验 | 主控 | Doing | 对比度 5 项失败已修（good #166534 / muted #7d8d83），复验通过 |
| T5 | 构建 + E2E 全绿（最终） | 主控 | Done | 构建绿 1.15s；E2E 47/47 |
| T6 | 合并 main + 推送 + Pages 部署 | 主控(deployer) | Done | .github/workflows/deploy.yml；线上 https://lza6.github.io/IPcoonfig/ 已上线 |
| T7 | 线上 E2E 验证 | 主控(verifier) | Done | .verify/online-check-result.json（线上 7/7） |
| T8 | 压测（本地 preview 静态资源） | 主控 | Done | index.html 2584 QPS/P95 11ms/0 err；bundle.js 532 QPS/P95 47ms/0 err（并发 20×8s） |
| T9 | tag + release | 主控 | Done | tag v2.1.0 + GitHub Release v2.1.0 + docs/release-notes-v2.1.0.md |
| T10 | 结构化汇总报告 | 主控 | Todo | 最终回复 |
| T11 | 四层沉淀（ICM/memoir/文档） | 主控 | Todo | 存储确认 |
| T12 | 数据源扩展：ip.net.coffee 双主源 + 纯真离线库 | 主控 | Done | 2026-12-02：vitest 28/28、构建绿、E2E 68/68、真实 Chrome qqwry 5 IP 验证；docs/qqwry-dat.md |

## 验证日志

| 时间 | 命令/动作 | 结果 |
|---|---|---|
| 2026-12-01 早 | npm run build（基线） | 绿，JS 269.78kB / CSS 24.98kB |
| 2026-12-01 午 | node .verify/verify-ui.mjs（v1 脚本） | 21/21 pass |
| 2026-12-01 午 | git commit ad7ce89（feat/ui-rework） | 13 files, +778/−126 |
| 2026-12-01 晚 | 基线：gh auth / repo / pages | 认证有效；repo PUBLIC；Pages 未启用（404） |
| （追加中） | | |

## 审查发现

### 第 1 轮（reviewer 子代理，Verdict: Request Changes）

| 级别 | 问题 | 处置 |
|---|---|---|
| P0 | 「我的 IP」被 queryMyIp 自身 loading 守卫短路，功能自 v1 起从未执行查询；E2E 断言假阳性 | 已修：拆分 runQuery（无守卫主体）+ 入口管理 loading；断言改为新值比对。实测 before=1.1.1.1 → my=112.47.195.73 |
| P0 | 验收脚本固定 9333 端口，实际附着到其他项目遗留 Chrome，证据归属不可信 | 已修：--remote-debugging-port=0 + DevToolsActivePort 读端口，只连自己 spawn 的实例，临时 profile 清理 |
| P1 | MapView watch 仅跟 lat/lng，同坐标不同 IP popup 不更新 | 已修：watch 加入 ip/address |
| P1 | reverseGeocode 无归属校验，慢响应覆盖后一次查询 | 已修：回调比对 queriedIp |
| P1 | history 非数组 JSON / 存储禁用会丢弃整次查询结果 | 已修：Array.isArray + setItem 独立 try/catch |
| P1 | 全部 fetch 无超时，loading 永久卡死 | 已修：7 处 fetch 统一 10s AbortSignal.timeout |
| P1 | 验收断言 4 处假阳性（我的IP/表行/字体/Tab） | 已修 |
| P1 | 亮色三组对比度不足（placeholder 4.28 / chip hover 4.05 / risk-none 3.94） | 已修：muted #5f665d、chip:hover --accent-hover、暗色 muted #82928a；新增 token 级审计 |
| P2 | 死代码/死令牌（--accent-glow、isProbablyIp、.empty-state .eyebrow、重复 .info-row） | 已清理 |
| P2 | scope=col / aria-live / User-Agent header 违规 | 已修 |
| P3 | clipboard 静默失败、syncUrl 时机、响应 any 边界、README「无留存」措辞 | 记录，不阻塞（见下） |

未采纳项（记录在案）：clipboard 非安全上下文静默、syncUrl 查询前改写、上游响应 any 类型断言、README“纯本地运行无留存”措辞与 localStorage 持久化的出入。

### 第 2 轮（完整复验 + 定向复验，Verdict: Approve ×2）

完整复验（reviewer 同人，只读 + 命令复核）：2 个 P0 全部确认修复；runQuery 拆分未引入并发问题（两入口在首个 await 前同步抢占 loading）；端口归属闭环（无 9333 引用、无遗留 ipcoonfig Chrome）；独立复算 9 组对比度与审计一致；类型检查与构建绿。无阻塞问题。另提 2 个非阻塞 Required 与若干建议。

定向复验（独立复验员）：8 个修复点逐条 pass（含 `npx vue-tsc -b --force` exit 0、E2E 52/52 实测复跑）。

二轮 Required 处置（均已完成）：反向地理编码守卫改为单调序号比对（覆盖「A 完成→查 B→A 回调」窄窗口）；两个验收脚本 profile 清理改为 kill 后等 exit 事件 + `rmSync maxRetries`（Windows 句柄释放延迟），并清理了历史遗留的 20 个临时 profile。建议采纳：CHANGELOG 数字对齐 52 项/22 组/4.71/4.82；MapView 同坐标新查询不再重置用户平移/缩放；antping 超时不再强刷 token 重试（直接降级兜底源，最坏等待从 ~30s 降到 ~20s）。记录不改：clipboard 静默、syncUrl 时机、响应 any 硬化、验收截图直写 docs。

**最终 Verdict：Approve（两路复验一致，无阻塞问题）**

## 挂机收菜轮（2026-12-01 晚）：资产沉淀

| 项 | 交付物 | 状态 |
|---|---|---|
| 记忆体系 7 件 | .agent/memory/{audit-history, verified-scope, known-issues, optimization-log, change-index, decisions, tested-scope}.md | Done |
| 技能库 8 件 | .agent/skills/{add-new-api, add-new-feature, release-checklist, incident-rollback, verification-matrix, code-review-checklist, project-audit-sop, high-concurrency-checklist}.md | Done |
| 规则文件 | .agent/rules.md | Done |
| HTML 变更报告 + 测验 | reports/change-report-2026-12-01.html（8 题自测 8/8，通过标准 ≥80%） | Done |
| 实践搜索 explorer | 后台子代理，返回后评估 backlog | Running |
| 快速验证 | 无源码变更（仅 .agent/reports/md），按 verification-matrix 无需重跑 E2E；build+E2E 最近一次 52/52 仍有效 | Done |

## 改进批（explorer 实践搜索结果处置，2026-12-01 晚）

| 建议 | 处置 | 证据 |
|---|---|---|
| clipboard 失败兜底 | 已实施（「复制失败」可见反馈） | ResultPanel.vue copy() catch |
| URL 成功后改写 | 已实施（失败不留无效深链） | App.vue runQuery 成功分支 |
| Nominatim 缓存+单飞 | 已实施（坐标 4 位小数 key，1 req/s 政策合规） | ipQuery.ts geocodeCache |
| 隐私披露 + ip-api 文案 | 已实施（页脚披露数据外发；chip 改「仅 http」） | App.vue 模板 |
| 键盘快捷键 | 已实施（/ 聚焦、Esc 清空、isComposing 防护）+ 2 条新断言 | SearchBar.vue；E2E 54/54 |
| OG 卡基础标签 | 已实施（title/description/type/url） | index.html |
| GoatCounter / Leaflet 懒加载 / PWA / CSP / 分享按钮 | 冷置 backlog（记录于 .agent/memory/known-issues.md） | — |

## 阻塞与待决

| 项 | 状态 |
|---|---|
| 无部署目标 | 已解决：GitHub Pages + Actions 工作流，https://lza6.github.io/IPcoonfig/ 已上线并线上验证 7/7 |
| 高德瓦片 headless 防盗链 | 已绕行 OSM 验证路径；真实浏览器不受影响（记录为环境限制） |
| 生产复核 9333 端口外部占用 | 已不影响：验收脚本改随机端口自持实例；外部实例属他项目资产，未清理 |

## v3.0.0（2026-12-02）：视觉动效与 SEO 升级

> 计划依据：`计划书/IPcoonfig-v3-视觉动效与SEO升级计划指南.md`（D1=A、D2=M2、D3=S2、D4=main+部署）

### 任务表

| ID | 目标 | 角色 | 状态 | 证据 |
|---|---|---|---|---|
| V1 | 基线冻结：lint/typecheck/test/build/E2E 54 项 | 主控 | Done | 构建 997ms；17/17；54/54 |
| V2 | 依赖与动效底座：motion-v 2.13.0 + @vueuse/core + cobe 2.0.1；LazyMotion | 主控 | Done | package.json；初始 JS gzip 95.99 kB |
| V3 | 令牌 v3 + 3D 轨道板 + 面板倾斜 | 主控 | Done | style.css；E2E 对比度 22 组全过；3D matrix3d 断言 |
| V4 | 动效编排 + reduced-motion 降级 | 主控 | Done | E2E 68/68；reduced-motion 动画 0 |
| V5 | SEO：静态壳 + JSON-LD + FAQ + OG + sitemap/robots | 主控 | Done | seo-check 16/16；Lighthouse SEO 100 |
| V6 | 点阵地球 + WebGL 回退 | 主控 | Done | E2E canvas/fallback 断言 |
| V7 | 地图异步拆分 + CLS 修复 | 主控 | Done | MapView chunk 45.77 kB；Lighthouse CLS 0 |
| V8 | 独立审查 | reviewer 子代理（只读） | Done | v3 全量工作区审查 Approve；2 个 P2 已修复（批量卸载取消、reverseGeocode 注释） |
| V9 | 提交 main + 推送 + Pages 部署 + 线上 E2E | 主控(deployer) | Done | 部署 run 46709738072/46711642032/46712142389 success；线上 7/7 |
| V10 | tag v3.0.0 + release + 四层沉淀 | 主控 | Done | tag/release v3.0.0；沉淀见 change-index |

### 验证日志（实测）

| 时间 | 命令 | 结果 |
|---|---|---|
| 2026-12-02 01:13 | `node .verify/verify-ui.mjs` | 68/68 pass |
| 2026-12-02 01:13 | `node .verify/seo-check.mjs` | 16/16 pass |
| 2026-12-02 01:13 | `npm run lint` / `npm run test` / `npm run build` | 全绿；JS gzip 95.99 kB |
| 2026-12-02 01:12 | Lighthouse preview | Perf 93 / A11y 100 / SEO 100；CLS 0 |
| 2026-12-02 01:01 | `node .verify/load-probe.mjs` | index 2016.7 QPS P95 18.55ms；bundle 582.9 QPS P95 56.66ms；0 err |
| 2026-12-02 01:07 | `npm audit --omit=dev --audit-level=high`（官方 registry） | 0 vulnerabilities |

### 并发工作区说明

工作区同时存在另一会话的未提交改动（ip.net.coffee + 纯真离线库：`src/lib/qqwry.ts`、`public/qqwry.dat`、`ipQuery.ts`/`types.ts` 修改），不属于 v3 范围，未纳入本次提交；v3 验收以提交范围为准（17 个单元/夹具测试、无 qqwry 覆盖）。

## v3.1.0（2026-12-02）：数据源与质量批

> 依据：`计划书/下一步改进指南.md` 批次 1-3（v3 已做的 C2/C4 部分不重复）。本批接管并收口并发会话的数据源改动。

| ID | 目标 | 角色 | 状态 | 证据 |
|---|---|---|---|---|
| W1 | 收口 ip.net.coffee 双主源 + 纯真离线库 | 主控 | Done | ipQuery/qqwry/types/tests/docs；35 单测 |
| W2 | 批次 1：storage 防护、TypeError 降级、ipwho res.ok、输入校验/URL、重试、aria、历史清空、preconnect | 主控 | Done | E2E 81；单测覆盖 |
| W3 | 批次 1：启动.bat 就绪轮询 + 停止.bat | 主控 | Done | already-running 分支实测 exit 0；冷启动轮询已接入 |
| W4 | 批次 2：覆盖率门槛 90/90/80 + 31→40 测试 | 主控 | Done | lines 96.8 / func 95.65 / branch 80.14 |
| W5 | 批次 2：CI E2E job + CHROME_PATH/BASE_URL/SCREENSHOT_DIR | 主控 | Done | ci.yml；Actions run 46728891136 实跑 success |
| W6 | 批次 3：手动主题三态 | 主控 | Done | E2E 亮/暗/自动断言；对比度全过 |
| W7 | 批次 3：Web Share + 批量查询（≤50、500ms、3 连败停、CSV） | 主控 | Done | E2E 2 条真实批量；batch.test |
| W8 | 验收：build/lint/typecheck/test/coverage/E2E/SEO/Lighthouse/压测 | 主控 | Done | evidence/v3.1.0-verification.json |
| W9 | 独立审查 + 提交/部署/tag/release | 主控 | Done | Approve；提交 9930efd/28f4080/b2e08b1；部署 run 46728861651；tag/release v3.1.0；线上 7/7 |

### v3.1 验证日志

| 时间 | 命令 | 结果 |
|---|---|---|
| 2026-12-02 03:05 | `npm run test:coverage` | 40/40；lines 96.8% / func 95.65% / branch 80.14% |
| 2026-12-02 03:06 | `node .verify/verify-ui.mjs` | 81/81 pass |
| 2026-12-02 03:07 | `npm run build` | JS gzip 98.75 kB；CSS 14.26 kB；MapView 45.77 kB |
| 2026-12-02 03:08 | Lighthouse preview | Perf 90 / A11y 100 / SEO 100；CLS 0；LCP 3.25s |
| 2026-12-02 03:08 | `node .verify/load-probe.mjs` | index 1487.5 QPS P95 21.38ms；bundle 524.1 QPS P95 44.33ms；0 err |
| 2026-12-02 03:09 | IPv6/域名探针 | `2400:3200::1` → 阿里云 AS45102；`example.com` → Cloudflare ASN13335 |
| 2026-12-02 03:30 | `git push origin main`（28f4080） | Deploy run 46727151755 success |
| 2026-12-02 03:40 | GitHub Actions CI（main, b2e08b1） | run 46728891136：quality/build/test/security/e2e 5/5 success（E2E 81/81，Ubuntu preview） |
| 2026-12-02 03:41 | `git push origin v3.1.0` + `gh release create` | tag/release v3.1.0 发布 |
| 2026-12-02 03:42 | `node .verify/online-check.mjs` | 线上 7/7；sitemap 242B / robots 78B / og.png 291,059B / qqwry.dat 27,579,273B 均 200 |

## v3.1.1（2026-12-02）：终局审计补丁

> 触发：v3.1.0 发布后主控终局审计；reviewer 第 1 轮 Request Changes（5 项 Required，无 P0/P1 运行故障）。

| ID | 目标 | 角色 | 状态 | 证据 |
|---|---|---|---|---|
| X1 | 事实基线与文档审计（AGENTS/CLAUDE、README、policy、ci-cd、隐私文案） | 主控 | Done | 56593da；audit-history |
| X2 | 批量语义可证伪：runBatch + 4 单测 | 主控 | Done | batch.ts / batch.test.ts；44/44 |
| X3 | CSV 下载时序（Safari/Firefox） | 主控 | Done | BatchPanel revoke 延迟 1s |
| X4 | 台账校正（68→81、无测试框架、待提交、截图路径） | 主控 | Done | test_ledger / change-index / known-issues |
| X5 | 记忆 7 文件 + 技能 3 件同步 | 主控 | Done | .agent/memory / .agent/skills / tested-scope |
| X6 | 三轮独立审查 | reviewer（只读） | Done | R1 Request Changes（5）→ R2 Request Changes（2）→ R3 Approve |
| X7 | 发布 v3.1.1 + CI + 部署 + 线上 | 主控 | Done | tag 56593da；CI 46736167346 5/5；Pages 46736132739；线上 7/7 |
| X8 | HTML 报告 + 测验 | 主控 | Done | reports/change-report-2026-12-02-v3.1.1.html（10/10） |

### v3.1.1 验证日志（实测）

| 时间 | 命令 | 结果 |
|---|---|---|
| 2026-12-02 04:08 | `npm run test:coverage` | 44/44；lines 96.55% / func 91.83% / branch 80.57% |
| 2026-12-02 04:10 | `npm run build` | 初始 JS gzip 98.87 kB；CSS 14.26 kB |
| 2026-12-02 04:12 | preview E2E | 81/81 |
| 2026-12-02 04:12 | `node .verify/seo-check.mjs` | 16/16 |
| 2026-12-02 04:13 | Lighthouse preview | 92 / 100 / 100；CLS 0；LCP 3.2s |
| 2026-12-02 04:13 | `node .verify/load-probe.mjs` | index 2596.6 QPS / P95 10.56ms；bundle 706.6 QPS / P95 31.53ms；0 err |
| 2026-12-02 04:16 | GitHub Actions CI（main, 56593da） | run 46736167346：5/5 success（e2e 81/81） |
| 2026-12-02 04:17 | Pages 部署 | run 46736132739 success |
| 2026-12-02 04:18 | `node .verify/online-check.mjs` | 线上 7/7；静态资产均 200 |
| 2026-12-02 04:20 | tag + release | v3.1.1（https://github.com/lza6/IPcoonfig/releases/tag/v3.1.1） |
| 2026-12-02 04:24 | 文档回填部署 | run 46737874348 success（dist 与 56593da 相同） |

## 计划文档审计与清理（2026-12-02）

> 依据：主控提示词 §10；技能 `.agent/skills/plan-doc-audit.md`。全部 Markdown 已扫描（排除 node_modules/dist/coverage/graft 生成索引）。

| 文档 | 任务 | 结论 | 动作 |
|---|---|---|---|
| 计划书/下一步改进指南.md | 25 | 22 闭环、1 决策保留（Q5 本地工具目录）、1 不适用（§8）、1 转移（§10 升级窗口） | 归档 → 删除 |
| 计划书/IPcoonfig-v3-视觉动效与SEO升级计划指南.md | 22 | 21 闭环/过时（批量与主题被 v3.1 取代）、1 转移（§13 Search Console 季度复核） | 归档 → 删除 → 用户要求恢复并标注 → 用户确认完成后再次删除；归档副本保留，`计划书/` 已清空 |
| 参考的结果计划指南.md（根目录，未跟踪） | 7 | A1-A3 完成、A4 进行中、A5-A7 未开始 | 保留，标记阻塞（用户参考分析，不进仓库） |
| docs/archive/plans/20261201/界面重构计划指南 | 20 | 20/20 闭环（既有归档） | 保留归档 |
| workflow_status / policy / test_ledger / README / CHANGELOG / docs/*.md | — | 长期台账/门禁/门面/维护文档 | 保留 |

- 归档目录：`docs/archive/plans/20261202/`；manifest 含逐组任务台账、删除清单、哈希核对与回滚命令。
- 删除前置条件全部满足；原文件已 `git rm`，归档副本与原文 SHA-256 一致。
- 长期维护项（Search Console 季度复核、依赖升级窗口）已先转移到 `.agent/memory/known-issues.md`，不随计划文档丢失。

## P1 复核（2026-12-02 05:05）

> 复核对象：用户提交的 P1-1（localStorage 无防护）与 P1-2（降级语义不完整）。两项审计描述的是 v3.0.0 代码；`9930efd`（v3.1.0 批次 1）已实现修复，对应验收用例已在 `src/lib/ipQuery.test.ts`。

| 项 | 结论 | 证据 |
|---|---|---|
| P1-1 safeStorage 内存镜像 | 已闭环（9930efd） | ipQuery.ts `readCachedToken`/`writeCachedToken`（try/catch + memToken）；用例「localStorage 抛错时仍能从内存 token 完成 antping 查询」 |
| P1-2 超时/网络错误直接降级 | 已闭环（9930efd）；本次补齐超时用例 | ipQuery.ts `TimeoutError \|\| TypeError` 短路；用例「网络 TypeError 直接降级」「超时直接降级」（本次 +1） |
| 验证 | 45/45；lint/typecheck 绿 | `npm run test:coverage`（lines 96.55 / func 91.83 / branch 80.57）；仅测试文件变更不改 dist，E2E 沿用 80d7931 的 81/81 |

## P1-4 / P2 复核对账（2026-12-02）

> 复核对象：P1-4（E2E 截图直写 docs）+ P2 七项。逐项核对现状，全部已在 `9930efd`（v3.1.0）实现；唯一缺口是 verified-scope 缺 IPv6 实测记录，已补。

| 项 | 结论 | 证据 |
|---|---|---|
| P1-4 截图目录 | 已闭环（9930efd） | verify-ui.mjs:11 默认 `.verify/shots`、`SCREENSHOT_DIR` 可覆盖；`.gitignore` 含 `.verify/shots/`；连跑两次 E2E 后 git 无截图类 diff |
| P2-1 输入校验 | 已闭环 | SearchBar.vue:89-95 宽松规范化（URL→hostname，拒空白/路径/超长） |
| P2-2 res.ok | 已闭环 | ipQuery.ts:144 / :417 两处 ipwho 分支均带状态码抛错 |
| P2-3 启动探测 | 已闭环 | 启动.bat:28-29 已去除 netstat，统一 HTTP 200 探测 |
| P2-4 复制 aria | 已闭环 | ResultPanel.vue:220 `role="status" aria-live="polite"`；style.css:1085 `.sr-only` |
| P2-5 重试入口 | 已闭环 | App.vue:61 `lastTarget`、:173 `retry()`、:264 错误条按钮（无 target 隐藏） |
| P2-6 preconnect | 已闭环 | index.html 6 条（antping / ipv4.antping / ip.net.coffee / ipwho.is / nominatim / tile） |
| P2-7 IPv6 | 已闭环；本次补记录 | 实测 `2400:3200::1` → antping 浙江/杭州/阿里云 AS45102；`example.com` → Cloudflare ASN13335；已写入 verified-scope.md |

## v3.1.2（2026-12-02）：超时降级用例与复核台账

> 无运行时变更：tag v3.1.1 后仅 `*.test.ts` 与文档变更，dist 逐字节一致（`git diff 56593da..HEAD -- src content index.html vite.config.ts public package.json package-lock.json` 仅 `ipQuery.test.ts`）。

| ID | 目标 | 状态 | 证据 |
|---|---|---|---|
| Y1 | TimeoutError 降级用例 + 突变验证（删短路条件→用例变红，恢复→绿） | Done | ipQuery.test.ts；突变实测 1 failed → 恢复 23/23 |
| Y2 | P1 / P1-4 / P2 复核（八项均为 v3.1.0 已实现） | Done | 上两节复核表；verified-scope 补 IPv6/域名/截图目录记录 |
| Y3 | 独立 reviewer 只读复核 | Done | Approve；2 P2 + 1 P3 已处置（policy 豁免同步、release notes 悬空引用消除、DOMException message 对齐运行时） |
| Y4 | 发布 v3.1.2 + 部署 + 线上验证 | Done | CI run 46747988770 5/5（e2e 81/81）；Deploy run 46747953250 success；online-check 7/7；tag/release v3.1.2 = e31530b |

### 验证日志（实测）

| 命令 | 结果 |
|---|---|
| `npm run test:coverage` | 45/45；lines 96.55% / functions 91.83% / branches 80.57% |
| `npm run lint` / `npm run typecheck` | 绿 |
| `node .verify/verify-ui.mjs` ×2（本地 dev） | 81/81 ×2；截图落 `.verify/shots/`，git 无截图类 diff |
| CI run 46744729033（4c4fb7c，Ubuntu） | quality / build / test / security / e2e 5/5；e2e 81/81 |
| CI run 46747988770（e31530b，Ubuntu） | 5/5 success；e2e 81/81 |
| Deploy run 46747953250（e31530b） | success |
| `node .verify/online-check.mjs` | 7/7 |
| Release | tag v3.1.2 = e31530b；https://github.com/lza6/IPcoonfig/releases/tag/v3.1.2 |
| 2026-12-02 05:27 | `npm run build`（v3.1.2 dist） | 绿 1.81s；index-BaEwGhTu.js 264.62 / gzip 98.87；与 v3.1.1 同 hash 同体积 |
| 2026-12-02 05:29 | `node .verify/seo-check.mjs` | 16/16 |
| 2026-12-02 05:30 | `node .verify/load-probe.mjs` | index 1704.2 QPS / P95 17.82ms；bundle 498.8 QPS / P95 50.89ms；0 err（低于 v3.1.1 记录值，产物相同，随机器负载波动） |
| 2026-12-02 05:34 | Lighthouse（preview，两次） | 79（压测刚结束）/ 84（空闲重测）；A11y 100 / SEO 100；CLS 0；LCP 3.4s（Perf 仅记录实测值，无硬门禁） |

## v3.1.3（2026-12-02）：重试整链 E2E 与数据源探针

> 触发：A4-A8 审计卡逐条对账；真实缺口为「重试整链从未被真实验证」与「8.8.8.8 来源通道未记录」。产品运行时零变更（E2E 脚本 + 文档）。

| ID | 目标 | 状态 | 证据 |
|---|---|---|---|
| Z1 | E2E 重试整链（断网→错误态+重试→恢复→点击重试出结果） | Done | verify-ui.mjs 第 9 节；本地 83/83 |
| Z2 | A8 数据源探针（IPv6/域名/8.8.8.8 来源通道） | Done | 三条均 antping 主源、4 源安全表、无降级；verified-scope |
| Z3 | 断言数 81→83 台账同步 | Done | README/policy/test_ledger/技能/verified-scope |
| Z4 | 发布 v3.1.3 + CI + 部署 + 线上 | Done | CI run 46753170354 5/5（e2e 83/83，Ubuntu）；Deploy run 46753168652 success；online-check 7/7；tag/release v3.1.3 = b6268f9 |

### 验证日志（实测）

| 命令 | 结果 |
|---|---|
| `node .verify/verify-ui.mjs`（dev，83 项） | 83/83；新增「断网查询进入错误态且重试按钮可见」「恢复网络后点击重试成功出结果」PASS |
| A8 探针（headless 真实查询 ×3） | `2400:3200::1` → antping 阿里云 AS45102；`example.com` → antping Cloudflare ASN13335；`8.8.8.8` → antping 谷歌 ASN15169；均无降级 |
| CI run 46753170354（b6268f9，Ubuntu） | 5/5 success；e2e 83/83（含断网重试整链） |
| Deploy run 46753168652（b6268f9） | success |
| `node .verify/online-check.mjs` | 7/7 |
| Release | tag v3.1.3 = b6268f9；https://github.com/lza6/IPcoonfig/releases/tag/v3.1.3 |
| 启动.bat 实跑（already-running 分支） | exit 0；识别 5173 已就绪后提示「服务已在运行」并开浏览器（3s 自关） |
| 启动.bat 实跑（冷启动分支） | `[启动]` 路径；VITE v6.4.6 ready 504ms；`Local: http://localhost:5173/`；就绪轮询按设计自动开浏览器；跑毕进程已清理、端口已释放 |

### 复审收口（2026-12-02，v3.1.3 增量）

> 只读 reviewer 复审 05bf86c..796bdfa：**Approve**，无阻塞。

| 项 | 结论 | 处置 |
|---|---|---|
| Required：test_ledger CI 接缝行仍指旧 run 46728891136/81 | 已修 | 更新为 run 46753170354 83/83 + 复审轮 85/85（回填） |
| Required：`clickAt('.alert-retry')` 未包 try，失败路径计数口径漂移 | 已修 | 包入 try，失败时断言红且计数恒 85 |
| S1 theme-color meta 未断言 | 已补 | 手动亮/暗 + 自动+系统切换 2 断言（E2E 83→85） |
| S2 裸 IDN 不转 punycode | 已记录 | known-issues 新增条目（非缺陷） |
| S3 "dist 一致"属推断 | 已实证 | 重建产物 index-BaEwGhTu.js 与 v3.1.2 同 hash |
| S4 第 9 节继承移动端视口 | 已修 | 第 9 节前恢复 1440×900 |

| 命令 | 结果 |
|---|---|
| `node .verify/verify-ui.mjs`（dev，85 项） | 85/85 |
| `npm run build`（复审轮） | 绿 2.47s；index-BaEwGhTu.js 与 v3.1.2 同 hash |
| CI 复审轮 run 46758097645 | 5/5 success；e2e 85/85（Ubuntu） |
| Deploy（8e816ce） | run 46758096573 success |

## 批次 2 收口（2026-12-02）：B1-B4 卡核对

> 复核对象：批次 2 四卡的「剩余缺口」。卡片描述的是 v3.1.0 前旧基线（branch 64.86% / E2E 54 项 / CI 无 e2e job / verify-ui 硬编码 Chrome 路径），逐项核对后大部分已由 v3.1.0-v3.1.3 覆盖；真实缺口为 6 条单测 + 1 条断言。

| 卡 | 现状核对 | 本轮动作 |
|---|---|---|
| B1 单测补回归锁 | 覆盖率门禁 90/90/80 已在 vitest.config.ts；45 项全绿；localStorage 抛错、TypeError/TimeoutError 降级、mixed 合并、geocode 单飞/失败静默已覆盖 | 补 6 用例：token 单飞、<300s 续签、HTTP 500 强刷重试成功、重试仍失败兜底、geocode 失败可重试、第 51 条驱逐；mixed 补「首源优先、次源只补空」断言。45→51；branches 80.57%→82.01% |
| B2 lint + gitignore | lint 已在 CI quality job；`.gitignore` 已含 `coverage/` 与 `.verify/shots/` | 复跑 lint 绿；无改动 |
| B3 CI e2e job | e2e job 已在 ci.yml（Ubuntu preview + CHROME_PATH/BASE_URL/SCREENSHOT_DIR，`--no-sandbox` 已加）；run 46753170354 83/83、46758097645 85/85 实跑留档 | 无改动；未出现环境性 flaky，不需要 continue-on-error |
| B4 台账同步 | policy 双层门禁（Vitest 90/90/80 + E2E 85）已更新；decisions D17/D21/D27 覆盖卡内主题（双主源/CI E2E/测试增量的补丁发布）；verified-scope 命令清单已在 | CHANGELOG [3.1.4] + test_ledger / tested-scope / verified-scope 数值同步 |

### 验证日志（v3.1.4，实测）

| 命令 | 结果 |
|---|---|
| `npm run test:coverage` | 51/51；lines 97.31% / func 93.87% / branch 82.01% |
| `npm run lint` | 绿（ESLint + Prettier） |
| `npm run build` | 绿 2.73s；index-BaEwGhTu.js 264.62kB / gzip 98.87（与 v3.1.3 同 hash，测试文件不入产物） |
| `node .verify/verify-ui.mjs` | 85/85（dev；含断网重试整链与 theme-color 同步） |
| `node .verify/seo-check.mjs` | 16/16 |

### 发布（v3.1.4）

| 项 | 结果 |
|---|---|
| CI run 46761794129（d9d8379） | 5/5 success（quality/build/test/security/e2e；Ubuntu e2e 85/85） |
| Deploy run 46761792437（d9d8379） | success |
| 线上 online-check | 7/7 |
| tag/release | v3.1.4 = d9d8379（https://github.com/lza6/IPcoonfig/releases/tag/v3.1.4） |

## Phase B 批次 2/3（2026-12-02）：注册信息 + 面板分区（v3.2.0）

> 依据：根目录参考计划《Implementation Batches》批次 2（RDAP + RIPEstat 增强）与批次 3（六段式面板 + ipwho 剩余字段 + 多源对照）。批次 1（Net.Coffee 风险画像）已在 v3.1.0 交付；批次 4（源表化/五态状态机）按计划自身建议在 2/3 稳定后另行发布，避免两次重构。

| ID | 目标 | 状态 | 证据 |
|---|---|---|---|
| PB-2 | 注册信息块：IANA bootstrap → RIR RDAP（RFC 9083）+ RIPEstat origin ASN | Done | `src/lib/registry.ts` + 11 单测；E2E 实时断言（ARIN GOGL/NET-8-8-8-0-2/AS15169/abuse 邮箱） |
| PB-3a | 面板分区：地理 / 网络 / 注册 / 安全矩阵 / 降级说明 | Done | ResultPanel 分区 + `.section-label`；E2E 88/88 |
| PB-3b | ipwho 剩余字段（所在洲 / 旗帜 / 时区） | Done | fetchIpwho 映射 + 单测断言 |
| PB-3c | 多源归属对照（antping vs ip.net.coffee） | Done | mergePrimary `sources` + E2E「antping：中国 / ip.net.coffee：United States」 |

### 验证日志（实测）

| 命令 | 结果 |
|---|---|
| 注册信息三源 CORS 实测 | IANA bootstrap / ARIN / APNIC / RIPEstat 均 200 + ACAO `*` |
| `npm run test:coverage` | 67/67；lines 98.38% / func 97.01% / branch 83.25% |
| `npm run lint` / `npm run typecheck` | 绿 |
| `npm run build` | 绿 2.72s；初始 JS gzip 100.9 kB（registry 约 +2 kB） |
| `node .verify/verify-ui.mjs` | 88/88（注册信息块、ARIN 内容、多源对照 3 条真实网络断言 PASS） |

### 发布（v3.2.0）

| 项 | 结果 |
|---|---|
| CI run 46768349166（50904d2） | 5/5 success（quality/build/test/security/e2e；Ubuntu e2e 88/88，注册信息断言跨平台通过） |
| Deploy run 46768347946（50904d2） | success |
| 线上 online-check | 7/7 |
| tag/release | v3.2.0 = 50904d2（https://github.com/lza6/IPcoonfig/releases/tag/v3.2.0） |

## v3.2.1 修复轮（2026-12-02）：独立审查第 2 轮 Request Changes 收口

> v3.2.0 发布后独立 reviewer 复验 v3.1.4 修复点（8 项全部成立、67/67、覆盖率与台账数字一致、`clickAt` 改动无回归）并审查 v3.2.0 增量，报 3 个 Required + 4 个 Suggestion；explorer 调研另报 3 条可采纳项。全部处置后发布 v3.2.1 补丁（D34）。

技能检查记录（v3.2.1 轮）：复用项目内 `.agent/skills/release-checklist.md`（发布前检查单）与 `verification-matrix.md`（验证矩阵），两者断言基线同步至 74 单测 / 90 E2E；无新增技能需求（纯修复 + 测试加强，技术栈与工具链无变化）。

| 项 | 结论 | 处置 | 验证 |
|---|---|---|---|
| R1 E2E 只锁注册信息 happy path，降级路径无断言（产品契约「失败静默」在 E2E 层未锁） | 成立 | `Network.setBlockedURLs` 屏蔽 IANA/RIR/RIPEstat 7 域 → 查 1.1.1.1 断言主结果完整 + 注册块静默（verify-ui.mjs 第 10 节） | E2E 90/90 PASS（rows=6） |
| R2 `findAbuseEmail` 递归分支零覆盖（删掉递归 11 项测试仍全绿） | 成立 | RIPE 风格 fixture：abuse 嵌在 registrant.entities 下，且 registrant 的 vcard 无 email（同时锁 S3 继续递归分支） | registry.test +1 |
| R3 `diverseSources` 把「中国 vs China」判为差异 → 国内 IP 恒出现无意义对照行 | 成立（真实可见 bug） | sources 记录 `code`（antping 恒 CN、netcoffee 取小写 countryCode 归一），判定改看 code；逻辑抽为 `lib/ipQuery.diverseSources` 纯函数 | +4 单测；E2E 8.8.8.8 对照行仍 PASS |
| S1 非法 IP 用例未锁「不发请求」 | 成立 | 补 fetch 零调用断言 | registry.test 加强 |
| S2 bootstrap 并发单飞未测（串行用例分不清「缓存 promise」与「缓存结果」） | 成立（可达性低） | `Promise.all` 两 IP 断言 bootstrap 仅拉 1 次 | registry.test +1 |
| S3 vcard 无 email 分支未覆盖 | 成立 | 并入 R2 fixture | 同 R2 |
| S4 IPv4 边界值未直接测 | 成立（低） | 0.0.0.0 / 255.255.255.255 两条查询断言 | registry.test +1 |
| explorer 2.2 RIPEstat 缺 sourceapp 归因 | 成立 | URL 加 `sourceapp=ipcoonfig`，主用例收集请求 URL 断言 | registry.test 加强 |
| explorer 3.2 E2E 裸坐标测量前布局可被异步块推高 | 成立（与已修 clickAt 同族） | 新增 `settle()`（.info-row 连续两次采样稳定），3D 倾斜与图层控件测量前调用 | E2E 90/90 |
| explorer 3.3 首个瓦片断言测高德占位图（headless 假绿面） | 成立 | 改为 `.leaflet-tile` DOM 挂载计数（Leaflet 初始化语义），真实加载由 OSM 断言验证 | E2E 90/90 |

验证：74/74 单测（registry 14 / ipQuery 38 / geo 7 / qqwry 7 / batch 8），lines 98.40% / func 97.14% / branch 83.94%；E2E 90/90（本地 preview）；lint / typecheck / build 全绿；SEO 16/16。

### 发布（v3.2.1）

| 项 | 记录 |
|---|---|
| 提交 | abc8a7d（修复+台账）；eef18ba（发布证据预填） |
| CI run 46773852236（abc8a7d） | 5/5 success（quality/build/test/security/e2e；Ubuntu e2e 90/90） |
| Deploy run 46773750079（abc8a7d） | success |
| 线上 | online-check 7/7 |
| tag/release | v3.2.1 = abc8a7d（https://github.com/lza6/IPcoonfig/releases/tag/v3.2.1） |

## 批次 3（v3.0.0 性能体验批）审计核对（2026-12-02）

> 种子：旧批次卡 C1-C6（基线为首包 92.17 kB 的 v2.x 时代）。逐卡核对当前 HEAD，全部已被 v3.0.0–v3.1.1 覆盖，无重复实现。

| 卡 | 卡片要求 | 当前状态 | 证据 | 结论 |
|---|---|---|---|---|
| C1 | 新增 perf-probe.mjs 测 FCP/LCP，决定懒加载做不做 | 决策已由 v3.0.0 执行（MapView 已懒加载）；LCP/FCP 基线由 Lighthouse 每轮记录 | `.verify/lighthouse-v3.1.2.json`；verified-scope Lighthouse 行（LCP 3.4s、CLS 0） | 决策价值已消亡，不新增脚本 |
| C2 | Leaflet 懒加载（首包目标 ≤55 kB） | 已交付：`defineAsyncComponent` + MapView chunk 45.77 kB + 占位同高 CLS 0 | test_ledger「地图懒加载」接缝；E2E 瓦片/marker/底图断言 | Done；目标数字未达成属事实登记（拆分后首包 94.5→100.9 kB 由 Vue/motion-v/registry 构成，Leaflet 已不在首包） |
| C3 | 手动主题三态 + localStorage + theme-color 同步 | 已交付（v3.1.1） | test_ledger「手动主题」接缝；E2E theme-color 手动/自动 2 条 + 对比度矩阵 | Done |
| C4 | Web Share + og:image | 已交付：分享按钮（能力检测渲染，v3.1.0）+ `public/og.png` 1200×630 + og:image 绝对地址 / twitter:card | E2E「分享」断言；seo-check og.png 1200×630 PASS | Done |
| C5 | 批量查询（≤50、500ms、3 连败停、CSV、可取消） | 已交付（v3.1.1） | test_ledger「批量查询」接缝 + runBatch 单测 8 项 + E2E 真查 2 条与 CSV | Done |
| C6 | 收尾（对比表、CHANGELOG、README、断言数） | 各轮完成 | optimization-log / CHANGELOG 3.0.0 / README 功能区块 / 断言数已刷新 | Done |

## 计划文档审计与清理（2026-12-02）

> 扫描全仓 38 个 Markdown（37 tracked + 1 untracked），逐类判定闭环状态。结论：无新增可删除文档；历史轮次归档删除已完成（D28/D30），归档目录与 manifest 在案。

| 文档 | 类型 | 闭环判定 | 处置 | 证据 |
|---|---|---|---|---|
| 参考的结果计划指南.md（untracked，根目录） | Phase A 对标分析 + Implementation Batches | 批次 1/2/3 已交付（v3.1.0/v3.2.0）；差距项 F0/F2/F3/F4/F5 已交付（v3.3.0）；**批次 4（源表化/五态状态机/全局超时预算/源健康可见化）未闭环**，登记 v3.4.0 | 保留（含未闭环任务，符合删除保留例外；用户材料 untracked） | 本文件「下一步：批次 4」；explorer backlog |
| docs/archive/plans/20261201/（计划指南 + archive-manifest.md） | 已归档计划 | 已闭环（v2.0.0 轮，manifest 在案） | 保留归档（纯历史，不执行） | archive-manifest.md |
| docs/archive/plans/20261202/（v3 计划 + 下一步改进指南 + archive-manifest.md） | 已归档计划 | 已闭环（v3.0.0-v3.1.x，D28/D30；文件头标注已实施） | 保留归档（纯历史，不执行） | archive-manifest.md |
| README / CHANGELOG / policy / test_ledger / workflow_status / docs 技术文档（antping-api、qqwry-dat、ci-cd）/ release-notes ×12 | 门面与规范文档 | 长期维护，非一次性计划 | 保留 | — |
| .agent/memory ×7 / .agent/skills ×9（含 plan-doc-audit.md）/ .agent/rules.md | 记忆与技能资产 | 持续维护 | 保留 | — |

删除清单：无（是否可删除全部为「否」——唯一候选含未闭环批次 4 且属用户材料）。回滚方式：不适用（零删除）。

## explorer backlog（批次 4 候选，随 v3.4.0）| # | 项 | 来源 | 价值 | 状态 |
|---|---|---|---|---|
| B-1 | 注册信息按 IP 会话级缓存（同构 geocodeCache 50 条） | explorer 2.1 | 重复查询零外呼；压掉 RIPEstat 偶发失败 | 登记（随批次 4） |
| B-2 | RDAP `events`：注册时间 / 最后变更（8.8.8.8 → 2023-12-28） | explorer 4.1 | whois 标准字段，零新增请求 | 登记（随批次 4） |
| B-3 | RDAP `type` 与登记国家（DIRECT ALLOCATION / ASSIGNED PA） | explorer 4.2 | 归属实质信号；与 GeoIP 国别不一致是 anycast/VPN 旁证 | 登记 |
| B-4 | `announced=false` 显示「未宣告」 | explorer 4.3 | 保留地址从「无信息」变明确结论 | 登记 |
| B-5 | E2E 分段 try/catch（单点异常不吞后续断言） | explorer 3.4 | 失败定位粒度 | 登记 |
| — | 注册成功断言外网依赖 WARN 化 | explorer 3.1 | 与 policy「E2E 必须打真实源」冲突；降级路径已由第 10 节锁定 | 不采纳（策略冲突） |

## 下一步：Phase B 批次 4（源表化 / 五态状态机）——待执行

> 参考计划批次 4；按 D32/D33 在批次 2/3 稳定后单独发布，避免两次重构。当前数据层仍为显式调用链（ipQuery 双主源 + registry 独立增强模块），UI 为 loading 布尔 + error 字符串。

| 项 | 方案要点 |
|---|---|
| 源注册表 | 新增 `src/lib/sources.ts`：`{ id, fetch, timeout, kind: primary/fallback/offline }` 表驱动；queryIp 改为遍历注册表（含现有短路径降级语义保留） |
| 五态状态机 | idle / loading / success / degraded / error（degraded = notes 非空即部分降级）；App.vue 的 loading 布尔迁移，保留 runQuery 无守卫契约 |
| 全局超时预算 | 单次查询总预算（约 25s）+ AbortController 串接，替代最坏 30s+ 的逐层 10s 叠加 |
| 源健康可见化 | 面板展示本次查询各源耗时 / 成败（仅内存态，不持久化） |
| 验证基线 | 行为保持型重构：现有 113 单测 + 97 E2E 全绿为回归门槛；发布 v3.4.0（批次 4 一并消化 explorer backlog B-1/B-2） |

### v3.1.4 独立审查闭环（reviewer Request Changes → 修复）

| 项 | 处置 |
|---|---|
| R1 mixed `isp` 断言恒真（两源同值） | ip-api mock 改 `Hetzner-API` 锁「不被覆盖」；补「首源缺 isp 由次源补空」用例 |
| R2 <300s 续签用例 exp=now+100 未锁阈值边界 | 改 exp=now+250：阈值误改 ≤250 即红 |
| S1 驱逐只锁上限侧 | 50 条后先断言最旧命中，再写第 51 条 |
| S2 非 2xx 不写缓存未锁 | 503 用例改为两次查询断言重新请求 |
| S3 inflight 单飞未覆盖 | 补同坐标并发只发一次请求用例 |
| S4 业务码非 200 未覆盖 | 补 HTTP 200 + code 500 强刷重试用例 |
| S5 geo 多源精度排序未覆盖 | 补 accuracy_km 5 vs 50 取精确者用例 |
| S6 token 签发异常分支 | 补 429 → 整体降级且不写坏 token 用例 |

## v3.3.0（2026-12-02）：差距项 F0/F2/F3/F4/F5 交付 + 第三轮复验 Suggestions 收口

> 依据：`参考的结果计划指南.md` Gap Analysis F0/F2/F3/F4/F5（F1 注册信息已于 v3.2.0 交付；F6/F7 源表化属批次 4）。第三轮独立复验 Verdict=Approve（R1-R3 用变异测试确认关闭）后，其 Suggestions 与本批一并收口。

### 任务表

| ID | 目标 | 状态 | 证据 |
|---|---|---|---|
| F0 | 风险画像：netcoffee trust_score / 10 项 flag / threats 消费 + `lib/risk` S/A/B/C 分级（封顶原因、公共基础服务不评级、源缺失不可用不凑分） | Done | risk.test 14 项；E2E 3 条；curl 字段实测 |
| F2 | 「我的 IP」源表驱动链：antping → ipify → ipapi.is → ipwho.is → ipapi.co，校验 + 双源交叉验证 + 预算 | Done | myIp.test 13 项；原 我的IP E2E 保持绿 |
| F3 | ipwho.is 首都 / 国际区号 / 相邻国家字段 | Done | ipQuery.test 断言 |
| F4 | WebRTC 泄漏检测：双 STUN 并行、候选解析（srflx/prflx + mDNS）、出口一致性/泄漏提示、结算即 close()；DNS 泄漏明示不可用 | Done | webrtc.test 13 项（Fake RTC 驱动）；E2E 3 条 |
| F5 | 「风险画像」分区（六段式面板）+ S/A/B/C 分档配色 + 封顶原因 + 10 项 flag 矩阵 | Done | ResultPanel + style.css；E2E |
| S1 | registry abuse 角色自身 vcard 无 email → 递归子实体用例（变异验证杀死 `if (em)` 守卫变异） | Done | registry.test 15 项 |
| S2 | change-index 删除 v3.2.1 小节残留的 v3.1.2 发布行 | Done | change-index.md |
| S3 | tested-scope 基线改 v3.2.1、真实时间、补 lint/typecheck/build 行 | Done | tested-scope.md |
| S4 | E2E 第 10 节：8.8.8.8 同 IP 正对照 + 有界负向轮询 + 无错误提示断言 | Done | E2E 97/97（rows=6） |
| S5 | verify-ui 注释行号 284→303 | Done | verify-ui.mjs:173 |
| S6 | 多源归属行标注「antping（默认中国）」 | Done | ResultPanel；E2E 仍 PASS |
| S7 | seo-check-result.json 改存相对路径（不再含本机绝对路径） | Done | seo-check.mjs:17；结果文件 0 处 Users |
| S8 | v3.2.0 HTML 报告标签版本化（交付 67/88，v3.2.1 基线 74/90） | Done | reports/change-report-2026-12-02-v3.2.0.html |

### 验证日志（实测）

| 命令 | 结果 |
|---|---|
| `npm run test:coverage` | 113/113；lines 99.19% / functions 97.84% / branches 86.08%（阈值 90/90/80） |
| `npm run lint` / `npm run typecheck` / `npm run build` | 全绿；初始 JS gzip 104.95 kB（+4 kB：risk/myIp/webrtc/LeakTest）；CSS 14.59 kB |
| `BASE_URL=http://localhost:4173 node .verify/verify-ui.mjs` | 97/97（新增 7 条 PASS）。中途一次 95/97：netcoffee 实测 8.2s 逼近 10s 超时导致风险画像/多源行正确降级为「不可用」，确认源端瞬时延迟非回归，复跑 97/97 |
| `node .verify/seo-check.mjs` | 16/16 |
| `node .verify/load-probe.mjs`（本地 preview，20 并发 ×8s） | index.html 2753.8 QPS / P95 9.57ms / P99 11.4ms；bundle 643 QPS / P95 37.13ms / P99 46.58ms；0 err |
| Lighthouse（本地 preview） | Perf 89 / A11y 100 / SEO 100；LCP 3.3s；CLS 0（.verify/lighthouse-v3.3.0.json） |
| `node .verify/online-check.mjs`（增强后 9 项） | 9/9：新增「线上风险画像分区渲染」「线上泄漏检测面板可用」PASS |
| 启动.bat / 停止.bat 实跑 | 启动：vite ready 531ms → HTTP 200；停止：结束 PID、端口 5173 释放；临时 ASCII 副本已清理 |
| 数据源实测（curl + Origin） | ipify / ipapi.is / ipwho.is / antping CORS `*` 可用（进入「我的IP」源表）；ipapi.co CORS 回显但实测限流（末端兜底，限流按失败处理）；myip.com / seeip / ip.sb 无 CORS 或 403 不采纳 |
| netcoffee ipv2 字段实测 | trust_score / intelligence.threats / abuser_level / is_bogon / is_public_service / registered_country_code 并存 |
| ipwho.is 字段实测 | capital / calling_code / borders（逗号分隔）并存 |

### 发布（v3.3.0）

| 项 | 记录 |
|---|---|
| 提交 | a742061（feat: v3.3.0 F 批次 + 复验收口） |
| CI run 46855119092（a742061） | 5/5 success（quality/build/test/security/e2e；Ubuntu e2e 日志实测 97/97） |
| Deploy run 46855068996（a742061） | success |
| 线上 | online-check 9/9（脚本增强后：新增风险画像/泄漏检测面板线上断言；首次部署 2/4 系 Pages CDN 传播窗口，约 1 分钟后 9/9 全绿） |
| tag/release | v3.3.0 = a742061（https://github.com/lza6/IPcoonfig/releases/tag/v3.3.0） |

### Agent 管理 Agent（v3.3.0 轮）

| 项 | 处置 |
|---|---|
| 上一轮 explorer backlog（B-1~B-5 + 不采纳项） | 仍有效，随批次 4（v3.4.0）消化；通用方向（高并发/DB/MQ/SaaS）对纯静态站不适用，本轮不重复 |
| 本轮聚焦 explorer（WebRTC 泄漏检测 / IP 信誉分级 / 多源共识链） | 已启动只读联网调研（v3.3.0 新增功能面）；结果到达后逐项评估采纳并登记，未采纳项注明原因 |
| 停止条件 | 无新增高价值项或达到轮次上限即停；高风险项记录回滚方案后执行或标记待确认 |

### 独立审查（v3.3.0）

| 轮次 | 结论 | 处置 |
|---|---|---|
| 第 1 次启动 | 基础设施失败：子代理模型路由认证 403（deepseek free 路由不可用），未产出任何审查结论 | 不以失败为结论；改以显式模型（sonnet）重启只读审查代理 |
| 第 2 次启动 | 运行中（只读 + 变异测试复核） | Verdict 到达后回填并处置 |

## v3.4.0（2026-12-02）：F6/F7/F8 交付 + explorer 采纳项 + v3.3.0 独立审查 R1-R5 收口

### 批次契约

| ID | 目标 | 状态 | 证据 |
|---|---|---|---|
| F6 | 源健康面板：主查询每源状态（正常/失败/跳过）+ 耗时 + 失败原因，`IpInfo.traces` + ResultPanel「Source Health」分区；降级不再只有 notes 文本 | Done | ipQuery traces 单测 2 条；E2E 5 条；netcoffee 拦截降级契约 E2E 3 条 |
| F7 | 数据源健康/耗时观测 + 超时梯度统一定义：`lib/sources.ts` TIMEOUTS（主源 10s / 兜底 8s / 探针 5s / 离线库 120s），替换 11 处散落字面量；myIp 每源尝试记录（traces）+「我的 IP」来源/共识状态行 | Done | myIp traces 断言；E2E「我的 IP」来源行 1 条 |
| F8 | 查询足迹地图（按国家聚合 + CSV 导出 + 清空与 history 同步）+ Markdown 报告导出；分享链接需后端——砍掉（已有 ?ip= 深链） | Done | visits.test 7 项；report.test 3 项；E2E 足迹 2 条 + 导出按钮 1 条 |
| E1 | explorer #1：WebRTC consistent 语义（单探测不再判一致、v4/v6 双栈按族比较）+ LeakTest 结论只比同族出口 | Done | webrtc.test 新增 2 条；变异（旧语义）被 2 条断言杀死 |
| E2 | explorer #8：myIp 总预算在请求内生效（`min(timeout, remaining)`，耗尽即停） | Done | myIp.test 新增 2 条；变异（去掉截断）被 1 条断言杀死 |
| R1 | 审查 Required：泄漏检测隐私文案与行为一致（STUN UDP + 我的 IP 源 HTTP 对比） | Done | LeakTest / App 页脚 / README 三处文案修正 |
| R2 | 审查 Required：webrtc 超时/桩/offer 失败路径 close 断言 | Done | 3 条断言；变异「只在 srflx close」被杀死 |
| R3-R5 | 审查 Required：myIp 项数 11→13、online-check 7/7→9/9、test_ledger Lighthouse/压测行同步 | Done | CHANGELOG / workflow_status / test_ledger / evidence / release-notes 修正 |
| S1 | 审查 Suggestion：netcoffee 拦截降级契约 E2E | Done | 10b 节 3 条断言 |

### explorer 评估（v3.3.0 领域实践搜索，10 条）

| # | 结论 | 处置 |
|---|---|---|
| 1 consistent 语义缺陷 | 采纳（bug） | E1 已修 + 锁定 |
| 2 结论基线应为 HTTP 出口 | 已覆盖 | LeakTest verdict 本就在与页面出口对比，关单 |
| 3 区分超时/无 srflx | 不采纳 | 二者结论同为「无法判断」，细分无行为差别 |
| 4 mDNS 遮蔽显式展示 | 已覆盖 | LeakTest 已标「mDNS 遮蔽」，关单 |
| 5 STUN 需点击触发 | 已覆盖 | 本就是点击触发 + 文案列明第三方 |
| 6 降档需一句话说明 | 已覆盖 | risk-cap 封顶原因 v3.3.0 已有 |
| 7 ≥3 源才 verified | 不采纳 | 双源共识已覆盖故障与分流；3 源门槛请求数上升、verified 更难达成；投毒不在纯前端可防范围，README 已写明边界 |
| 8 预算在请求内生效 | 采纳（bug） | E2 已修 + 锁定 |
| 9 a11y 三件套 | 已覆盖 | aria-live / role=status / 字母+文案 / 对比度门禁已有；新面板沿用同标准 |
| 10 缓存 TTL | 不采纳 | 低置信度；会展示过期 IP |

### 验证（v3.4.0）

| 项 | 结果 |
|---|---|
| 单测 | 129/129；lines 98.08% / functions 96.72% / branches 83.93%（阈值 90/90/80） |
| 覆盖率降幅说明 | funcs/branches 从 99.19/97.84/86.08 略降系新增 UI 组件（HistoryMap/ResultPanel 分支）不进单测所致，阈值全部达标 |
| Lint / typecheck / build | 全绿；初始 JS gzip 108.08 kB / CSS 14.83 kB；HistoryMap chunk 2.03 kB；leaflet 共享 chunk 43.35 kB（异步） |
| E2E | 107/107（源健康 5 + 我的 IP 来源行 1 + 足迹清空 1 + netcoffee 降级契约 3，全部 PASS；netcoffee 慢窗口一次 105/107 后复跑全绿，属源健康窗口） |
| SEO | 16/16 |
| 变异验证 | finish 三路 close、consistent 旧语义、myIp 预算截断 → 分别 3/2/1 条断言杀死 |
| 线上 | online-check 11/11（新增源健康/足迹面板断言；发布后实跑全绿） |

### Agent 管理 Agent（v3.4.0 轮）

| 项 | 处置 |
|---|---|
| v3.3.0 聚焦 explorer | 已完成（10 条）；采纳 2（#1/#8 已并入本轮）、已覆盖 5、不采纳 3（理由见上表） |
| v3.3.0 独立审查（第 2 次启动，sonnet） | 完成：Request Changes（R1-R5 全部成立并已修复；S1 采纳；S2/S3 即本轮 E1/E2；S4 体积口径已注明环境微差） |
| 批次 4 剩余（源表化/五态状态机/全局超时预算/源健康可见化） | F6/F7 已覆盖源表化+源健康可见化；五态状态机简化为三终态+整体降级徽章（无 pending 实时推送需求） |

### 发布（v3.4.0）

| 项 | 记录 |
|---|---|
| 提交 | 17cb5b6（feat: v3.4.0 F6/F7/F8 + 审查收口）+ 5c9d313（fix: E2E 加固——3D 倾斜多位置重发、注册信息等待 27s→45s） |
| CI run 46883612531（5c9d313） | 5/5 success（quality/build/test/security/e2e；Ubuntu e2e 107/107） |
| Deploy run 46883580837（5c9d313） | success |
| 线上 | online-check 11/11（含源健康面板 / 足迹面板线上断言） |
| tag/release | v3.4.0 = 5c9d313（https://github.com/lza6/IPcoonfig/releases/tag/v3.4.0） |
| E2E 加固说明 | CI 首轮 46880713917 仅「面板 3D 倾斜」flake 红（pointermove 一次性丢失）；修复为每轮不同位置重发 mouseMoved；同时把注册信息等待窗口 90→150（国际网络劣化时 bootstrap+RDAP 链可超 27s） |

### 收口补充（v3.4.0）

| 项 | 记录 |
|---|---|
| HTML 变更报告 | `reports/change-report-2026-12-02-v3.4.0.html`（9 节 + 10 题测验，自测 10/10） |
| 技能清单核验 | .agent/skills 9 件齐（8 种要求技能 + plan-doc-audit） |
| 记忆体系 | 7 文件已更新（decisions D36-D38 / change-index / tested-scope / verified-scope / known-issues）；ICM store + memoir v3.4.0-release（superseded-by 链） |
| Agent 管理 Agent | v3.3.0 聚焦 explorer 10 条全部处置（采纳 2 / 已覆盖 5 / 不采纳 3 有理由）→ 停止条件满足（无新增高价值项），无需新轮 |

### 计划文档闭环审计（2026-12-02，终极提示词第十节）

| 文档 | 类型 | 任务台账结论 | 处置 |
|---|---|---|---|
| `docs/archive/plans/20261201/`（界面重构计划指南+manifest） | 归档 | v2.0.0 已闭环 | 保留归档 |
| `docs/archive/plans/20261202/`（v3 计划指南 / 下一步改进指南+manifest） | 归档 | v3.0.0-v3.4.0 逐批闭环 | 保留归档 |
| `参考的结果计划指南.md`（根目录，用户未跟踪） | 用户参考材料 | 2026-12-02 逐项复核：F0-F8（9/9）、批次 0-4（5/5）、A1-A7（7/7）已闭环；批次 5+ 按需项 5 项已做、3 项有决策处置；U1 i18n 待用户需求确认（指南自定处置）；未闭环 0 | 用户授权删除；已归档至 `docs/archive/plans/20261202/参考的结果计划指南.md`（SHA-256 1ABD8453…），根目录已移除 |
| 其余 md（README/CHANGELOG/policy/台账/release-notes/skills/memory/第三方技能） | 门面/台账/技能 | 非待执行计划 | 不适用删除 |

结论：历史轮零删除；本次删除 1 份（Phase A 参考分析，用户确认闭环后授权，归档副本在册）。无新增待执行计划文档。
