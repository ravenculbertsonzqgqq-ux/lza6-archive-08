# audit-history.md — 审计历史

## 2026-12-01 · v2.0.0 界面重构终局审计

**范围**：全站（Vue 3.5 + TS + Vite 6 + Leaflet，src/ 约 850 行源码 + 850 行 CSS + 400 行验收脚本）。
**方式**：独立 reviewer 子代理两轮（完整审查 + 完整复验）+ 定向复验员 8 点复核；主控 52 项 CDP headless E2E；线上 E2E 7 项 ×3 轮。
**结论**：P0/P1 清零，双 Approve，无阻塞问题。发布 v2.0.0。

### 关键发现（已全部修复）

| 级别 | 发现 | 根因 |
|---|---|---|
| P0 | 「我的 IP」自 v1 起从未执行查询 | `queryMyIp` 先置 `loading=true` 再调 `doSearch`，被其入口守卫短路；旧验收断言用上次查询旧值，假阳性放行 |
| P0 | 验收脚本可附着外部浏览器 | 硬编码 9333 端口，本机被他项目遗留 Chrome 占用；历史/存储断言借用外部 profile 状态 |
| P1 | 对比度 5 组不足 AA | 亮 good 4.22 / 暗 muted 4.41 / placeholder 4.28 / chip hover 4.05 / risk-none 3.94 |
| P1 | fetch 全链无超时 | 弱网下 loading 永久卡死 |
| P1 | 反向地理编码竞态 | 慢响应覆盖后一次查询的参考地址 |
| P1 | MapView popup 不随 IP 更新 | watch 只跟 lat/lng |
| P1 | history 损坏/存储禁用丢结果 | 非数组 JSON 或 setItem 抛错落入查询 catch |

### 教训（供未来审计复用）

1. **绿灯必须能证伪**：断言在"必然通过"的状态上（旧值相等、外部实例残留状态、不会失败的 check API）等于没测。每条断言要能回答"如果功能坏了，它怎么失败"。
2. **测试基建也是被测对象**：端口/环境/实例归属先于断言可信度。
3. **功能存在 ≠ 功能工作**：README 写了的功能也要逐条真实点击验证。

## 2026-12-02 · v3.0.0 / v3.1.0 终局审计与发布

**范围**：全站（src 约 1.5k 行 + style.css + .verify 81 断言）+ 发布链（CI / Pages / release）+ 文档与记忆层。
**方式**：独立 reviewer 只读审查（Approve，2 个 P2 已修复）；本地 lint/typecheck/test 40/coverage/build；E2E 81/81（dev、preview）；CI run 46728891136（quality/build/test/security/e2e 5/5，Ubuntu preview E2E 81/81）；Pages 部署 run 46728861651 / 46730075631；线上 online-check 7/7；Lighthouse 90/100/100；本地压测 0 err。
**结论**：v3.0.0、v3.1.0 相继发布（tag v3.1.0 = b2e08b1），无 P0/P1。

### 关键发现（已全部修复）

| 级别 | 发现 | 根因 / 修复 |
|---|---|---|
| P1 | CI Ubuntu headless 下 3D 倾斜 E2E 假失败 | `(hover:hover)+(pointer:fine)` 在 Linux headless 判定不可靠；改用 `PointerEvent.pointerType === 'mouse'`，E2E 先 `scrollIntoView` 再轮询 spring |
| P2 | 批量面板关闭后循环仍在跑 | `onBeforeUnmount` 置 `cancelled` |
| P2 | 文档测试数 35 与实测 40 不一致 | CHANGELOG / release notes / ledger / evidence / change-index 全部对齐 40 |
| P2 | 隐私文案称离线库「不产生任何网络请求」 | 库文件实际同源 fetch；改为「随站点同源加载，不向第三方发送目标 IP」（FAQ / README / qqwry 文档） |
| P2 | AGENTS.md / CLAUDE.md 停留在 v2 基线（54 E2E、无测试框架、工程批未合入） | 按 v3.1.0 重写并与 CLAUDE.md 同步 |
| P2 | test_ledger「已知不覆盖」仍写「项目无测试框架」 | 更新为 Vitest 覆盖 `src/lib/**` |
| P2 | docs/ci-cd 称 main「人工审批后部署」，实际 production 环境无保护规则 | `gh api .../environments` 核实后按实际改写（审批为可选配置） |

### 教训

1. 设备能力探测不要用媒体查询跨平台判定，用事件自身属性（pointerType）；E2E 的 3D/spring 断言必须滚动就位并轮询，固定 sleep 在慢 runner 上会假阴性。
2. 发布后要单独审计「文档 / 台账 / 记忆」这一层：代码不变，它们也会过时。
3. `ci.yml` 若 `branches-ignore: [main]`，默认分支必须 `gh workflow run ci.yml --ref main` 实跑一次才算留档。

### 2026-12-02 · v3.1.1 补丁审计（三轮）

- reviewer 第 1 轮 Request Changes：5 项 Required（test_ledger 68/无测试框架、known-issues 截图路径、change-index 待提交、policy 批量覆盖声明超出实际断言）。
- 修复：批量循环抽成 `runBatch` + 4 项语义单测（44 单测）；CSV revoke 延迟 1s；隐私文案同源加载；台账与记忆全量校正。
- 第 2 轮 Request Changes：AGENTS/CLAUDE 仍写 v3.1.0/40；tested-scope 未随提交入库。修复后第 3 轮 Approve，无未闭环项。
- 发布 v3.1.1（56593da）：CI 46736167346 5/5；Pages 46736132739；线上 7/7；Lighthouse 92/100/100。

### 2026-12-02 · 计划文档审计与清理

- 扫描全部 Markdown（排除 node_modules/dist/coverage/graft）：2 份计划书、1 份根目录参考分析、1 份既有归档、长期台账与门面文档。
- `计划书/下一步改进指南.md`（25 项）与 `计划书/IPcoonfig-v3-视觉动效与SEO升级计划指南.md`（22 项）全部闭环/决策/转移，归档到 `docs/archive/plans/20261202/` 后删除原文件；manifest 含逐组台账与回滚命令。
- 根目录 `参考的结果计划指南.md`（Phase A，A4-A7 未闭环、未跟踪）保留并标记阻塞；既有 20261201 归档保留。
- 长期维护项（Search Console 季度复核、依赖升级窗口）先转入 known-issues 再删计划。
- 2026-12-02 用户点名要求恢复 v3 计划：从归档原样放回 `计划书/`，文件头标注「已实施、当前基线 v3.1.1、非待执行任务卡」；归档副本保留，`下一步改进指南.md` 仍在归档目录。
- 2026-12-02 用户确认全部完成后要求删除：v3 计划已再次 `git rm`，`计划书/` 清空，归档副本（3916E557…）保留。

### 2026-12-02 · P1 复核（localStorage 防护 / 降级语义）

- 用户提交的 P1-1/P1-2 审计基于 v3.0.0 代码；核对确认 `9930efd`（v3.1.0 批次 1）已实现 safeStorage 内存镜像与 `TimeoutError || TypeError` 短路，对应验收用例已在 `ipQuery.test.ts` 且通过。
- 真实缺口：`TimeoutError` 分支无测试钉住（全仓库仅源码引用）→ 补 1 项（DOMException TimeoutError → 不重试 token，直接降级 ipwho.is）；45/45，覆盖率不变。
- 仅测试文件变更：lint、typecheck、test:coverage 实跑；dist 不变未重跑 build/E2E（沿用同 HEAD 前次 81/81）。
- 同日 P1-4 / P2 批复核（截图目录、输入校验、res.ok、启动探测、复制 aria、重试、preconnect、IPv6）：八项均为 `9930efd` 已实现；E2E 连跑两次 git 无截图 diff；补 verified-scope 的 IPv6 / 域名 / 截图目录记录。

### 2026-12-02 · v3.1.3 增量复审

- 只读 reviewer 复审 05bf86c..796bdfa（断网重试 E2E 第 9 节 + 台账），**Approve**，无阻塞。
- 2 Required（P3，已修）：test_ledger CI 接缝行仍指旧 run 46728891136/81；`clickAt('.alert-retry')` 未包 try 致失败路径断言计数口径漂移（82/83 混淆）。
- 4 Suggestions（全部处置）：补 theme-color meta 手动/自动 2 断言（E2E 83→85）；裸 IDN 差异记入 known-issues；dist 一致性经重建比对同 hash（index-BaEwGhTu.js）由推断变实证；第 9 节前恢复桌面视口。

### 2026-12-02 · 批次 2（B1-B4）核对与收口

- 四张卡描述的是 v3.1.0 前基线（branch 64.86% / E2E 54 / CI 无 e2e job / verify-ui 硬编码 Chrome 路径）；逐项核对后 B2（lint / gitignore）、B3（CI e2e job + CHROME_PATH/BASE_URL/SCREENSHOT_DIR + `--no-sandbox`）、B4（policy 门禁 / decisions / verified-scope）均由 v3.1.0-v3.1.3 交付，无改动。
- 真实缺口：6 条用例（token 单飞、<300s 续签、HTTP 500 强刷重试成功 / 仍失败兜底、geocode 失败可重试、第 51 条驱逐）+ mixed「首源优先」断言；Vitest 45→51，branches 80.57%→82.01%。
- 四绿实测：51/51、lint、build（index-BaEwGhTu.js 与 v3.1.3 同 hash）、E2E 85/85；SEO 16/16。
- 发布 v3.1.4（d9d8379）：CI 46761794129 5/5（Ubuntu e2e 85/85）；Deploy 46761792437 success；线上 7/7；tag/release v3.1.4。
