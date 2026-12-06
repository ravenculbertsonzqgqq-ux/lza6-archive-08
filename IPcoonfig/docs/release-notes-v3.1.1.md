# v3.1.1 — 测试补齐与台账校正

发布日期：2026-12-02
在线地址：<https://lza6.github.io/IPcoonfig/>

## 亮点

- **批量语义可证伪**：执行循环抽成 `runBatch`，新增 4 项确定性单测（500ms 间隔、连续 3 失败停止、成功重置计数、取消后不再发起下一目标）。此前 E2E 只断言表格行数，查询全失败也会产出行，属于假阳性。
- **CSV 下载兼容**：`revokeObjectURL` 延迟 1s，避免 Safari / Firefox 在下载启动前丢失 Blob URL。
- **隐私文案纠正**：离线库加载是同源 fetch，统一表述为「随站点同源加载，不向第三方发送目标 IP」，不再声称「不产生任何网络请求」。
- **台账与记忆校正**：AGENTS/CLAUDE 更新到 v3.1 基线；test_ledger 移除「项目无测试框架」与 68 项旧断言数；docs/ci-cd 按实际状态改写 production 审批门并补 e2e job。

## 验证

| 项 | 结果 |
|---|---|
| lint / typecheck / build | 全绿 |
| 单元/夹具 | 44/44 |
| 覆盖率 | lines 96.55% / functions 91.83% / branches 80.57%（阈值 90/90/80） |
| E2E | 81/81（本地 dev + preview + GitHub Actions Ubuntu） |
| SEO 构建产物 | 16/16 |
| Lighthouse（本地 preview） | Performance 90 / Accessibility 100 / SEO 100；CLS 0 |
| 压测（20 并发 ×8s） | index 1487.5 QPS / P95 21.38ms；bundle 524.1 QPS / P95 44.33ms；0 err |
| 线上 | online-check 7/7；sitemap / robots / og / qqwry.dat 均 200 |

## 升级

```bash
npm ci
npm run lint && npm run typecheck && npm run test:coverage && npm run build
node .verify/seo-check.mjs
node .verify/verify-ui.mjs   # 需 dev/preview + Chrome + Node >= 22
```

## 回滚

- 回滚点：v3.1.0 `b2e08b1`。
- `git revert <bad-sha>` + push，或在 Actions 手动运行 Deploy，`ref` 填 `b2e08b1`。
- 本次无数据与配置变更；纯静态产物可即时回退。

## 已知限制

- 批量取消在下一个目标前生效，在途请求不中断（受 10s 超时约束）。
- CSV 下载时序修复未在 Safari/Firefox 真机复测。
- qqwry 离线库仍全量懒加载（27.5MB），Range 分段加载列为评估项未实施。
