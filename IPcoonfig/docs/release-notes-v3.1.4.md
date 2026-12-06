# v3.1.4 发布说明

- 发布日期：2026-12-02
- 版本：3.1.4（补丁；产品运行时零变更，dist 与 v3.1.3 同 hash）
- 回滚点：v3.1.3（b6268f9）；`git revert <bad-sha> && git push origin main`，或 Actions 手动 Deploy 指定 ref

## 变更内容

批次 2 四卡（B1-B4）核对后的真实缺口补齐：Vitest 45→51，锁定此前仅存在于实现、无用例的路径——

- token 单飞：并发两次查询只打一次签发端点
- 缓存 token 剩余 <300s 触发续签
- antping 服务端拒答（HTTP 500）强刷 token 重试一次成功；重试仍失败即兜底，不无限重试
- reverseGeocode 失败不写缓存（可重试）；坐标缓存写入第 51 条时驱逐最旧
- mixed 合并补「首源字段优先、第二源只补空」断言

B2（lint / gitignore）、B3（CI e2e job / CHROME_PATH / --no-sandbox）经核对均为 v3.1.0-v3.1.3 已交付，无改动。

## 验证

| 项 | 命令 | 结果 |
|---|---|---|
| 单元/夹具 | `npm run test:coverage` | 51/51；lines 97.31% / functions 93.87% / branches 82.01%（阈值 90/90/80） |
| Lint / 格式 | `npm run lint` | 绿（ESLint + Prettier） |
| 构建 | `npm run build` | 绿 2.73s；index-BaEwGhTu.js 264.62kB / gzip 98.87（与 v3.1.3 同 hash） |
| E2E（本地 dev） | `node .verify/verify-ui.mjs` | 85/85（含断网重试整链与 theme-color 同步） |
| SEO 构建产物 | `node .verify/seo-check.mjs` | 16/16 |
| CI | `ci.yml` 五 job | run 46761794129：quality / build / test / security / e2e 5/5（Ubuntu e2e 85/85） |
| 部署与线上 | Pages + `node .verify/online-check.mjs` | Deploy 46761792437 success；线上 7/7 |

## 边界

- 测试文件不进入构建产物；dist 字节与 v3.1.3 一致，Lighthouse / 压测证据对相同字节继续有效。
- 剩余风险与 v3.1.3 相同（上游数据源波动、Safari/Firefox 未真机复测），见 `.agent/memory/known-issues.md`。
