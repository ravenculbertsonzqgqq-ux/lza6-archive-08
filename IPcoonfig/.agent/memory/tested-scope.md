| 2026-12-02 22:0x | 压测（本地 preview，v3.4.0 产物） | `node .verify/load-probe.mjs` | index 2284.2 QPS / P95 12.12ms；bundle 560.5 QPS / P95 43.5ms；0 err（机器负载波动，量级同 v3.3.0 基线） |
| 2026-12-02 22:0x | Lighthouse（本地 preview，v3.4.0 产物） | `npx lighthouse …` | Perf 87 / A11y 100 / SEO 100；CLS 0；LCP 3.6s（.verify/lighthouse-v3.4.0.json；Perf 无硬门禁） |
| 2026-12-02 22:0x | 计划文档审计（终极提示词第十节） | 全量 md 扫描（find + rg） | 2 个归档目录完好（archive-manifest 在册）；`参考的结果计划指南.md` 保留例外（用户材料；批次 4 四项中三项已闭环、五态状态机按 D36 简化处置）；无新增待执行计划文档 → 零删除 |
| 2026-12-02 21:0x | CI（5c9d313，v3.4.0） | `gh run watch 46883612531` | 5/5 success（Ubuntu e2e 107/107；首轮 46880713917 仅 3D 倾斜 flake 红，已加固） |
| 2026-12-02 21:1x | Pages 部署（5c9d313） | `gh run view 46883580837` | success |
| 2026-12-02 21:2x | 线上 11 项 | `node .verify/online-check.mjs` | 11/11（含源健康/足迹面板） |
| 2026-12-02 21:2x | Release | `gh release view v3.4.0` | tag v3.4.0 = 5c9d313 |
# tested-scope.md — 测试范围与时间戳

> 避免重复跑同一个验证；代码相关变更后对应行需重跑。当前基线：v3.3.0。

| 时间 | 范围 | 命令 | 结果 |
|---|---|---|---|
| 2026-12-02 18:0x | 启动.bat / 停止.bat 实跑（v3.3.0 轮） | ASCII 副本经 PowerShell 实跑 | 启动：vite ready 531ms → HTTP 200（PID 25640）；停止：识别 PID 并结束，端口 5173 释放确认 |
| 2026-12-02 17:35 | 压测（本地 preview） | `node .verify/load-probe.mjs` | index 2753.8 QPS / P95 9.57ms；bundle 643 QPS / P95 37.13ms；0 err |
| 2026-12-02 17:36 | Lighthouse（本地 preview） | `npx lighthouse …` | Perf 89 / A11y 100 / SEO 100；CLS 0；LCP 3.3s |
| 2026-12-02 17:25 | CI（a742061，v3.3.0） | `gh run watch 46855119092` | 5/5 success（Ubuntu e2e 97/97） |
| 2026-12-02 17:24 | Pages 部署（a742061） | `gh run view 46855068996` | success |
| 2026-12-02 17:26 | 线上 7 项 | `node .verify/online-check.mjs` | 7/7（首次 2/4 系 CDN 传播窗口，~1min 后恢复） |
| 2026-12-02 17:27 | Release | `gh release view v3.3.0` | tag v3.3.0 = a742061 |
| 2026-12-02 17:10 | E2E 97 项（preview，v3.3.0） | `BASE_URL=http://localhost:4173 node .verify/verify-ui.mjs` | 97/97（新增风险画像 3 + 泄漏检测 3 + 第 10 节无错误 1 条 PASS；中途一次 95/97 系 netcoffee 源端 8.2s 延迟，复跑全绿） |
| 2026-12-02 17:08 | 单元/夹具 113 项（v3.3.0） | `npm run test:coverage` | 113/113；lines 99.19% / func 97.84% / branch 86.08% |
| 2026-12-02 17:09 | lint / typecheck / build（v3.3.0） | `npm run lint` / `npm run typecheck` / `npm run build` | 全绿；index-DxNeFgWt.js 282.80 kB / gzip 104.95 kB |
| 2026-12-02 17:10 | SEO 构建产物（v3.3.0） | `node .verify/seo-check.mjs` | 16/16（结果文件相对路径） |
| 2026-12-02 16:5x | 数据源 CORS/字段实测 | curl + Origin ×8 | ipify/ipapi.is/ipwho/antping 可用；myip.com/seeip/ip.sb 不采纳；netcoffee/ipwho 新字段确认 |
| 2026-12-02 07:40 | 单元/夹具 74 项（v3.2.1） | `npm run test:coverage` | 74/74；lines 98.40% / func 97.14% / branch 83.94% |
| 2026-12-02 07:47 | lint / typecheck / build（v3.2.1） | `npm run lint` / `npm run typecheck` / `npm run build` | 全绿；index-BzPgvuaD.js 271.64 kB / gzip 100.88 kB |
| 2026-12-02 07:50 | SEO 构建产物（v3.2.1） | `node .verify/seo-check.mjs` | 16/16 |
| 2026-12-02 07:0x | E2E 88 项（dev，v3.2.0 批次 2/3） | `node .verify/verify-ui.mjs` | 88/88（注册信息/多源对照 3 条真实网络断言 PASS） |
| 2026-12-02 07:0x | 单元/夹具 67 项（v3.2.0） | `npm run test:coverage` | 67/67；lines 98.38% / func 97.01% / branch 83.25% |
| 2026-12-02 07:0x | lint / typecheck / build（v3.2.0） | `npm run lint` / `npm run typecheck` / `npm run build` | 全绿；初始 JS gzip 100.9 kB |
| 2026-12-02 06:56 | 注册信息三源 CORS 实测 | `curl -H "Origin: …"` ×4 | IANA/ARIN/APNIC/RIPEstat 均 200 + ACAO `*` |
| 2026-12-02 06:37 | SEO 构建产物（v3.1.4） | `node .verify/seo-check.mjs` | 16/16 |
| 2026-12-02 06:36 | E2E 85 项（dev，v3.1.4） | `node .verify/verify-ui.mjs` | 85/85 |
| 2026-12-02 06:31 | 构建（v3.1.4） | `npm run build` | 绿 2.73s；index-BaEwGhTu.js 与 v3.1.3 同 hash（测试文件不入产物） |
| 2026-12-02 06:30 | lint（v3.1.4） | `npm run lint` | 绿（ESLint + Prettier） |
| 2026-12-02 06:30 | 单元/夹具 51 项（批次 2 补测 +6） | `npm run test:coverage` | 51/51；lines 97.31% / func 93.87% / branch 82.01% |
| 2026-12-02 06:19 | CI（8e816ce，复审轮 85 项） | `gh run watch 46758097645` | 5/5 success（e2e 85/85） |
| 2026-12-02 06:19 | Pages 部署（8e816ce） | `gh run view 46758096573` | success |
| 2026-12-02 06:20 | E2E 85 项（dev，复审补强后） | `node .verify/verify-ui.mjs` | 85/85 |
| 2026-12-02 06:21 | 构建（复审轮） | `npm run build` | 绿 2.47s；index-BaEwGhTu.js 与 v3.1.2 同 hash（dist 一致性实证） |
| 2026-12-02 06:05 | 启动.bat 双分支实跑 | `cmd /c .\run-start-temp.bat`（字节一致 ASCII 副本） | already-running 分支 exit 0；冷启动分支 vite ready 504ms、Local 就绪、就绪轮询开浏览器；进程已清理 |
| 2026-12-02 05:44 | E2E 83 项（dev，含断网重试整链） | `node .verify/verify-ui.mjs` | 83/83 |
| 2026-12-02 05:46 | A8 探针（headless 真实查询 ×3） | 临时脚本（不入库） | IPv6/域名/8.8.8.8 均 antping 主源、4 源安全表、无降级 |
| 2026-12-02 05:50 | CI（b6268f9，v3.1.3） | `gh run watch 46753170354` | 5/5 success（e2e 83/83） |
| 2026-12-02 05:50 | Pages 部署（b6268f9） | `gh run view 46753168652` | success |
| 2026-12-02 05:52 | 线上 7 项 | `node .verify/online-check.mjs` | 7/7 |
| 2026-12-02 05:52 | Release | `gh release view v3.1.3` | tag v3.1.3 = b6268f9 |
| 2026-12-02 05:27 | 构建（v3.1.2 dist） | `npm run build` | 绿 1.81s；与 v3.1.1 同 hash（index-BaEwGhTu.js），gzip 98.87 kB |
| 2026-12-02 05:29 | SEO 构建产物 | `node .verify/seo-check.mjs` | 16/16 |
| 2026-12-02 05:30 | 压测（vite preview） | `node .verify/load-probe.mjs` | index 1704.2 QPS / P95 17.82ms；bundle 498.8 QPS / P95 50.89ms；0 err |
| 2026-12-02 05:34 | Lighthouse（preview） | `npx lighthouse ...` | Perf 84（首测 79 系压测尾负载）/ A11y 100 / SEO 100；CLS 0；LCP 3.4s |
| 2026-12-02 05:15 | E2E 81 项 ×2（dev，截图目录验收） | `node .verify/verify-ui.mjs` ×2 | 81/81 ×2；截图落 `.verify/shots`，git 无截图类 diff |
| 2026-12-02 05:21 | CI（e31530b，v3.1.2） | `gh run watch 46747988770` | 5/5 success（e2e 81/81） |
| 2026-12-02 05:22 | Pages 部署（e31530b） | `gh run view 46747953250` | success |
| 2026-12-02 05:23 | 线上 7 项 | `node .verify/online-check.mjs` | 7/7 |
| 2026-12-02 05:23 | Release | `gh release view v3.1.2` | tag v3.1.2 = e31530b |
| 2026-12-02 05:05 | 单元/夹具 45 项（+antping 超时降级用例） | `npm run test:coverage` | 45/45；lines 96.55% / functions 91.83% / branches 80.57% |
| 2026-12-02 05:05 | lint + typecheck | `npm run lint` / `npm run typecheck` | 绿 |
| 2026-12-02 04:08 | 单元/夹具 44 项 + 覆盖率 | `npm run test:coverage` | 44/44；lines 96.55% / functions 91.83% / branches 80.57% |
| 2026-12-02 04:10 | 构建 | `npm run build` | 绿；初始 JS gzip 98.87 kB |
| 2026-12-02 04:12 | E2E 81 项（vite preview） | `BASE_URL=http://localhost:4173 node .verify/verify-ui.mjs` | 81/81，exit 0 |
| 2026-12-02 04:12 | SEO 构建产物 | `node .verify/seo-check.mjs` | 16/16 |
| 2026-12-02 04:13 | Lighthouse（preview） | `npx lighthouse ...` | 92 / 100 / 100；CLS 0；LCP 3.2s |
| 2026-12-02 04:13 | 压测 | `node .verify/load-probe.mjs` | index 2596.6 QPS；bundle 706.6 QPS；0 err |
| 2026-12-02 04:16 | CI（main, 56593da） | `gh run watch 46736167346` | 5/5 success（e2e 81/81） |
| 2026-12-02 04:17 | Pages 部署 | `gh run view 46736132739` | success |
| 2026-12-02 04:18 | 线上 7 项 + 资产 | `node .verify/online-check.mjs` + `curl -sI` | 7/7；sitemap/robots/og/qqwry.dat 均 200 |
| 2026-12-02 04:19 | Release | `gh release view v3.1.1` | tag v3.1.1 = 56593da |

## 历史（v3.0 / v3.1.0，已归档）

| 时间 | 范围 | 结果 |
|---|---|---|
| 2026-12-02 03:05 | v3.1.0 单元/覆盖率 | 40/40；96.8 / 95.65 / 80.14 |
| 2026-12-02 03:06 | v3.1.0 E2E（dev） | 81/81 |
| 2026-12-02 03:07 | v3.1.0 构建 | 98.75 kB gzip |
| 2026-12-02 03:08 | v3.1.0 Lighthouse / 压测 | 90/100/100；1487.5 / 524.1 QPS |
| 2026-12-02 03:40 | v3.1.0 CI（main） | run 46728891136 5/5 |
| 2026-12-02 03:41 | v3.1.0 部署 + 线上 | run 46728861651；7/7 |
| 2026-12-02 01:13 | v3.0.0 E2E / SEO | 68/68；16/16 |

## 失效条件（重跑触发）

- 修改 `src/` 非测试文件 → lint + typecheck + test + build + 全量 E2E；仅改 `*.test.ts` → test + lint + typecheck
- 修改 `.verify/*.mjs` → 重跑对应脚本（E2E 脚本自身连跑两次防 flaky）
- 修改 `vite.config` / workflow → build，push 后看 Actions；CI 在 main 需手动 dispatch
- 修改 `content/site.json` → build + seo-check + E2E FAQ/JSON-LD 断言
- 仅改文档 → 无需重跑
| 2026-12-02 19:2x | 单元/夹具 129 项（v3.4.0） | `npm run test:coverage` | 129/129；lines 98.08% / func 96.72% / branch 83.93% |
| 2026-12-02 19:2x | lint / typecheck / build（v3.4.0） | `npm run lint` / `npm run typecheck` / `npm run build` | 全绿；index-BsTOFe3k.js 291.48 kB / gzip 108.03 kB；CSS gzip 14.83 kB |
| 2026-12-02 20:3x | E2E 107 项 ×2（preview，v3.4.0） | `BASE_URL=http://localhost:4173 node .verify/verify-ui.mjs` | 107/107 ×2（多源归属/flag 矩阵两条改为源状态一致性断言：ok→渲染、failed→明示不可用；外部源 SLA 不再绑架门禁，netcoffee→risk 映射正确性由单测锁定；直连实验确认浏览器代理叠加使 7s 源延迟超 10s 超时） |
| 2026-12-02 19:0x | 变异验证（v3.4.0） | webrtc finish 三路 close / consistent 旧语义 / myIp 预算截断 | 分别 3/2/1 条断言杀死，恢复后全绿 |
| 2026-12-02 19:0x | netcoffee 延迟实测 | curl ×3 | 冷响应 7.33s（HTTP 200）——E2E 两红的源端原因 |
