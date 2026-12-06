# v3.2.0 发布说明

- 发布日期：2026-12-02
- 版本：3.2.0（minor；参考计划 Phase B 批次 2/3）
- 回滚点：v3.1.4（d9d8379）；`git revert <bad-sha> && git push origin main`，或 Actions 手动 Deploy 指定 ref

## 变更内容

参考计划《Implementation Batches》批次 2 与批次 3 落地（批次 1 已在 v3.1.0 交付；批次 4 源表化按计划依赖建议另行发布）：

- **注册信息块**：IANA bootstrap（`data.iana.org/rdap/ipv4|ipv6.json`，进程内缓存）最长前缀匹配定位五大 RIR → RDAP（RFC 9083）解析登记名 / 网段 / 状态 / abuse 联系人（vcard 递归），RIPEstat `prefix-overview` 并行补充 BGP 起源 ASN 与 holder；任一成功即展示，全失败返回 null 静默隐藏，不阻塞主结果
- **面板分区**：地理信息 / 网络信息 / 注册信息 / 安全矩阵 / 降级说明五组呈现（`.section-label`），替代单卡片平铺
- **多源归属对照**：`mergePrimary` 记录各源国家标注，antping 与 ip.net.coffee 不一致时并列展示（8.8.8.8 → antping 中国 / ip.net.coffee United States）
- **ipwho.is 剩余字段**：兜底路径消费所在洲 / 旗帜 emoji / IANA 时区

## 验证

| 项 | 命令 | 结果 |
|---|---|---|
| 单元/夹具 | `npm run test:coverage` | 67/67；lines 98.38% / functions 97.01% / branches 83.25%（阈值 90/90/80） |
| Lint / 类型 | `npm run lint` / `npm run typecheck` | 绿 |
| 构建 | `npm run build` | 绿；初始 JS gzip 100.9 kB（registry 约 +2 kB） |
| E2E（本地 dev） | `node .verify/verify-ui.mjs` | 88/88（注册信息块、ARIN 内容、多源归属对照 3 条真实网络断言） |
| SEO 构建产物 | `node .verify/seo-check.mjs` | 16/16 |
| 数据源 CORS | `curl -H "Origin: …"` ×4 | IANA / ARIN / APNIC / RIPEstat 均 200 + ACAO `*` |
| CI / 部署 / 线上 | `ci.yml` 五 job + Pages + online-check | CI run 46768349166 5/5（Ubuntu e2e 88/88）；Deploy 46768347946 success；线上 7/7 |

## 边界

- 注册信息属增强查询：RIR 长尾 CORS 不可靠时该块静默隐藏（主要 RIR 已实测放行）。
- RDAP / RIPEstat 数据随注册局与 BGP 状态变化，非稳定契约。
- 剩余风险与 v3.1.x 相同（上游数据源波动、Safari/Firefox 未真机复测），见 `.agent/memory/known-issues.md`。
