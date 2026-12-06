# v3.1.2 — 超时降级用例补齐

发布日期：2026-12-02
在线地址：<https://lza6.github.io/IPcoonfig/>

## 变更

- **P1 复核**：localStorage 防护与「超时/网络错误直接降级」两项 P1 审计针对的是 v3.0.0 代码，实际已在 v3.1.0（`9930efd`）修复；v3.1.2 仅补 `TimeoutError` 分支缺失的单元测试，无运行时行为变更，产物与 v3.1.1 一致。
- **用例可证伪**：临时删除 `ipQuery.ts` 的 TimeoutError 短路条件后该用例失败（token 被重复签发，tokenCalls=2）；恢复后 45/45 绿。
- **台账同步**：断言数 44→45；tested-scope 失效条件细化——仅改 `*.test.ts` 时跑 test + lint + typecheck（测试文件不进入构建产物，dist 不变）。
- **P1-4 / P2 复核**：截图目录（`.verify/shots` + `SCREENSHOT_DIR`）、输入校验、`res.ok`、启动探测、复制 aria-live、重试入口、preconnect、IPv6 实测八项均已在 v3.1.0 落地；本次仅补 verified-scope 记录，E2E 连跑两次 git 无截图 diff。

## 验证

| 项 | 结果 |
|---|---|
| 单元/夹具 | 45/45；lines 96.55% / functions 91.83% / branches 80.57%（阈值 90/90/80） |
| lint / typecheck | 全绿 |
| E2E（GitHub Actions Ubuntu） | 81/81（CI run 46744729033，对 4c4fb7c 实跑） |
| 部署与线上 | 发布后回填（workflow_status.md「v3.1.2」段） |

## 升级

无运行时变更，升级仅用于获取测试与台账，不影响使用。

## 回滚

- 回滚点：v3.1.1 `56593da`。
- 自 tag v3.1.1 以来仅测试与文档变更，产物逐字节一致，可随时回退。

## 已知限制

与 v3.1.1 相同，见 `docs/release-notes-v3.1.1.md`「已知限制」。
