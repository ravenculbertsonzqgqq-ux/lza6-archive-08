# v3.3.0 发布说明

- 发布日期：2026-12-02
- 版本：3.3.0（minor；参考计划差距项 F0/F2/F3/F4/F5 交付）
- 回滚点：v3.2.1（abc8a7d）；`git revert <bad-sha> && git push origin main`，或 Actions 手动 Deploy 指定 ref

## 变更内容

- **风险画像（F0）**：消费 ip.net.coffee 信任分 / 10 项类型 flag / 威胁情报 / 登记国代码；`lib/risk.ts` 纯函数分级（S/A/B/C + 命中项向下封顶 + 封顶原因）；公共基础服务不评级；源缺失明示「不可用」不凑分
- **「我的 IP」源表链（F2）**：`lib/myIp.ts` 五源链式（antping → ipify → ipapi.is → ipwho.is → ipapi.co），IP 字面量校验 + 双源交叉验证，单源失败不中止，12s 预算 / 5s 单源超时
- **ipwho.is 剩余字段（F3）**：首都 / 国际区号 / 相邻国家（累计 continent/flag/timezone + 三项新增）
- **环境泄漏检测（F4）**：`lib/webrtc.ts` + `LeakTest.vue`；双 STUN 并行探测、候选解析（srflx/prflx + mDNS 识别）、出口一致性/泄漏提示、结算即 close()；DNS 泄漏明确标注不可用（无权威 DNS 后端，不做伪检测）
- **面板六段式（F5）**：「风险画像」分区 + S/A/B/C 分档配色 + 封顶原因 + 10 项 flag 矩阵；多源归属行标注 antping 默认值
- **修复（v3.2.1 复验 Suggestions）**：registry 补 abuse 角色无 email 递归用例（变异验证）；E2E 底图切换测量前滚入视口；台账残留与绝对路径清理

## 验证

| 项 | 命令 | 结果 |
|---|---|---|
| 单元/夹具 | `npm run test:coverage` | 113/113；lines 99.19% / functions 97.84% / branches 86.08%（阈值 90/90/80） |
| Lint / 类型 | `npm run lint` / `npm run typecheck` | 全绿 |
| 构建 | `npm run build` | 绿；初始 JS gzip 104.95 kB（+4 kB：risk/myIp/webrtc/LeakTest） |
| E2E（本地 preview） | `BASE_URL=http://localhost:4173 node .verify/verify-ui.mjs` | 97/97 |
| SEO 构建产物 | `node .verify/seo-check.mjs` | 16/16 |
| 数据源可用性 | curl 实测 | ipify / ipapi.is / ipwho.is / antping CORS `*` 且可用（进入「我的IP」源表）；myip.com / seeip / ip.sb 无 CORS 或 403 不采纳 |
| netcoffee 字段 | curl 实测 | trust_score / intelligence.threats / 10 项 flag / registered_country_code 均在 ipv2 响应中 |
| ipwho 字段 | curl 实测 | capital / calling_code / borders 均在响应中 |
| CI（五 job） | run 46855119092（a742061） | 5/5 success（Ubuntu e2e 日志实测 97/97） |
| 部署 | Pages run 46855068996（a742061） | success |
| 线上 | `node .verify/online-check.mjs` | 9/9（含风险画像/泄漏检测面板；首次 2/4 系 CDN 传播窗口，约 1 分钟后恢复） |
