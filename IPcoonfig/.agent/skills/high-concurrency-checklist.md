# 技能：性能 / 高并发 / 可观测性检查清单（静态站裁剪版）

## 适用性声明
本项目为纯静态前端（无后端/无数据库/无 Redis/无消息队列）。
下列通用高并发项**不适用**，原因注明；适用项按序检查。

## 不适用项（原因）
| 项 | 原因 |
|---|---|
| 限流/熔断/连接池/队列积压 | 无自有服务端；流量由 GitHub Pages CDN 承载 |
| DB 复制/分片/慢查询/索引 | 无数据库 |
| Logs+Metrics+Traces | 无服务端；第三方数据源可用性由降级链兜底 |

## 适用项（检查方法）
1. **首屏体积**：CSS gzip ≤ 13kB、JS gzip ≤ 92kB、字体实际下载 ≤ 63kB（当前基线，见 optimization-log.md）；超出先解释再合入；
2. **字体加载**：latin-only subset + font-display: swap；不得引入中文 web font（体积灾难）；
3. **动效性能**：只用 transform/opacity 的 CSS 动画；`prefers-reduced-motion` 全关；禁止 JS 逐帧动画；
4. **第三方依赖健壮性**（等效于"防穿透"）：每个 fetch 有 10s 超时；主源失败走兜底合并；超时不重试直接降级；
5. **CDN 缓存行为**：Pages 对 assets/[hash] 文件长缓存、index.html 短缓存——文件指纹由 vite 保证，不得关闭 hash；
6. **本地压测基线**：`npx vite preview --port 4173` + `node .verify/load-probe.mjs`，并发 20×8s；记录 QPS/P95/错误率到 optimization-log.md；禁止压第三方接口；
7. **错误可观测性（客户端）**：错误信息集中在 .alert-error（role=alert）；控制台无未捕获异常（headless E2E 顺带检查）。

## 验收
压测 0 错误、P95 < 60ms（本地基线参考）；首屏资产体积不超基线 +10%。
