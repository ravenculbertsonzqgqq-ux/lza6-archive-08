# policy.md — IPcoonfig 工程门禁（可执行数值）

> 2026-12-01 建立，挂机收菜轮按模板补结构。所有数值为硬门禁，不允许"适当/尽量"。

## 覆盖率门禁（本项目适配）

| 项 | 规则 |
|---|---|
| 单元+集成+E2E 合计 | 单元由 Vitest 覆盖 `src/lib`（阈值 lines 90 / functions 90 / branches 80）；E2E 107 项断言覆盖查询/风险画像（分级 + 10 项 flag 矩阵 + 不可用降级 + netcoffee 拦截降级契约）/源健康面板（每源状态 + 耗时、失败可见）/注册信息（含源不可达降级静默）/泄漏检测（WebRTC 结算态 + DNS 不可用标注）/查询足迹（写入 + 清空同步）/兜底/渲染/地图/存储/动效/SEO/批量入口/主题/断网重试/theme-color 同步/多源对照；批量执行语义（500ms 间隔、连续 3 失败停、取消）由 `runBatch` 单元测试覆盖 |
| 覆盖范围 | 正常路径、边界（无坐标/空 security/坏输入）、错误场景（源全挂）、超时、竞态（连查/慢回调）、存储禁用/损坏、XSS 面（popup 转义）、3D/地球降级、reduced-motion、批量限速/取消 |
| 付费 API | 本项目无付费接口（antping 匿名免费），mock 场景清单不适用；第三方 mock 禁止用于验收——E2E 必须打真实源或按降级链真实验证 |
| 批量查询 | 上限 50 条，顺序执行、条间隔 ≥500ms，连续 3 条失败即停；禁止并发轰炸外部接口 |

## 任务分级

| 级别 | 特征 | 处理 |
|---|---|---|
| trivial | 改 ≤2 个文档/样式文件，不涉接口/配置 | 直接做，构建或无需验证 |
| standard | 常规代码改动；仅改 `*.test.ts` 时验证降为 test + lint + typecheck（测试文件不进入构建产物） | 构建 + 对应 E2E 断言 |
| complex | 查询链路/部署链/验收脚本 | 全量 E2E + 独立审查 |
| high-risk | 发布、删除、部署配置 | 方案 + 回滚 + 证据 + 用户授权（本轮已获全文授权） |

## 验证门禁

| 门禁 | 阈值 | 验证方式 |
|---|---|---|
| 构建 | `vue-tsc -b && vite build` 退出码 0 | npm run build |
| 单元/集成 | Vitest 全绿；coverage lines 90 / functions 90 / branches 80 | npm run test:coverage |
| E2E 断言 | 100% 通过（0 失败），当前 107 项 | `node .verify/verify-ui.mjs` 退出码 0 |
| SEO 构建产物 | `seo-check.mjs` 100% 通过（当前 16 项） | `node .verify/seo-check.mjs` |
| Lighthouse（本地 preview） | SEO ≥95、Accessibility ≥95；Performance 记录实测值（v3 基线 90） | npx lighthouse |
| 产物体积 | 初始 JS gzip ≤118 kB；CSS gzip ≤16 kB；cobe chunk ≤10 kB gzip | 构建输出 |
| 文本对比度 | 主要文本组合 ≥ 4.5:1 | 脚本内计算，亮/暗双主题各测 |
| 大文本/非文本对比度 | ≥ 3:1 | 同上 |
| 布局 | 390px 与 1440px 下无横向滚动 | scrollWidth ≤ innerWidth + 1 |
| 动效降级 | prefers-reduced-motion 下 transition/animation ≤ 0.05s 且运行中动画 ≤50ms | computed style + getAnimations 断言 |

## 付费与外部接口

| 项 | 规则 |
|---|---|
| 真实付费 API 调用 | 0 次（本项目无付费接口；antping 为匿名免费接口） |
| 第三方接口压测 | 禁止。压测仅针对本地 vite preview 静态资源，第三方只做单次功能验证 |
| 本地压测上限 | 并发 ≤ 50，时长 ≤ 30s |

## 审查门禁

| 项 | 规则 |
|---|---|
| 独立审查 | 必须由只读 reviewer 角色输出 Verdict；Approve 才能标记 Done |
| Request Changes | 退回实现阶段，修复后复验 |
| Needs Discussion | 记录阻塞决策，不擅自替用户拍板 |
| 审查轮次上限 | 3 轮，超过则记录未解决项与原因 |
| 严重级 | P0 阻塞（构建/核心链路/数据破坏/验证造假）立即修复；P1 本轮修复；P2 记录；P3 建议 |

## 证据门禁

| 项 | 规则 |
|---|---|
| 通过声明 | 必须附真实命令、退出码、输出摘要；无输出不得声明通过 |
| evidence JSON | 不得伪造退出码/测试输出；无法计算的值填 null 并在 limitations 说明 |
| 静态阅读 | 不得描述为运行验证 |

## 版本控制与发布

| 项 | 规则 |
|---|---|
| 默认行为 | 默认不推送、不发布、不合并、不创建 commit |
| 授权例外 | 用户/工作流明确授权时（2026-12-01 挂机收菜轮；2026-12-02 v3.0/v3.1.x（含 v3.1.1-v3.1.4 补丁）全流程均已全文授权推送/发布/部署） |
| 提交前检查 | `git status` + diff 无无关改动、无密钥、无调试残留、无冲突标记 |
| force push | 禁止 |
| 发布 | 语义化 tag + release notes；发布前构建与 E2E 必须绿；版本号三处一致（package.json/tag/CHANGELOG） |
| 回滚 | 每次部署记录回滚点（上一个提交 SHA）与回滚命令；静态站回滚 = revert + push |
