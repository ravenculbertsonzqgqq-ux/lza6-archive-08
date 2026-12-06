# v3.1.0 — 数据源与质量批

发布日期：2026-12-02
在线地址：<https://lza6.github.io/IPcoonfig/>

## 亮点

- **双主源**：antping 与 ip.net.coffee 并行查询，安全矩阵合并；netcoffee 仅接受 IP 字面量，域名由 antping 解析后补查。
- **离线兜底**：在线源全挂时回落到同源分发的纯真 IP 库（IPv4，27.5MB，懒加载），结果明示来源与降级。
- **容错**：token 存储被禁时退回内存；网络 `TypeError` 直接降级；ipwho.is 状态码检查；坐标精度排序修正。
- **交互**：输入校验与 URL 自动提取 hostname、错误重试、历史清空、复制 aria-live、手动主题三态、Web Share。
- **批量查询**：≤50 条、顺序、500ms 间隔、连续 3 条失败即停、可取消、CSV 导出。
- **工程**：Vitest 40 项、覆盖率 90/90/80 门槛、CI E2E job、启动脚本就绪轮询、E2E 截图外迁。

## 验证

| 项 | 结果 |
|---|---|
| lint / typecheck / build | 全绿 |
| 单元/夹具 | 40/40 |
| 覆盖率 | lines 96.8% / functions 95.65% / branches 80.14% |
| E2E | 81/81（双主源、校验、重试、主题、分享、批量、3D、SEO、移动端） |
| SEO 构建产物 | 16/16 |
| Lighthouse（本地 preview） | Performance 90 / Accessibility 100 / SEO 100；CLS 0；LCP 3.25s |
| 压测（20 并发 ×8s） | index 1487.5 QPS / P95 21.38ms；bundle 524.1 QPS / P95 44.33ms；0 err |
| IPv6 / 域名 | `2400:3200::1` → 阿里云 AS45102；`example.com` → Cloudflare ASN13335 |
| 依赖审计 | 0 high/critical（运行时） |

## 升级

```bash
npm ci
npm run lint && npm run typecheck && npm run test:coverage && npm run build
node .verify/seo-check.mjs
SCREENSHOT_DIR=.verify/shots node .verify/verify-ui.mjs   # 需 dev/preview + Chrome + Node >= 22
```

CI 的 E2E job 使用 `vite preview`（base `/IPcoonfig/`）+ `CHROME_PATH` + `BASE_URL`；截图作为 artifact 上传。

## 回滚

- 回滚点：v3.0.0 `b8b9d5c`。
- `git revert <bad-sha>` + push，或在 Actions 手动运行 Deploy，`ref` 填旧 commit SHA。
- 本次无数据库/后端配置变更；纯真离线库为静态文件，回滚后不再请求。

## 已知限制

- 批量查询顺序执行，50 条最坏约 25s+；连续 3 条失败主动停止，避免对免费接口施压。
- 离线库仅 IPv4，无坐标/风险；仅在线源全挂时加载。
- GitHub Pages 项目页无法控制域名根 robots.txt，限制同 v3.0.0。
