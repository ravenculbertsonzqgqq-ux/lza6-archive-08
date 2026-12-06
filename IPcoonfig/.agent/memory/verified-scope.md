# verified-scope.md — 已验证范围（附命令与结果）

> 时间戳：2026-12-02（v3.4.0 发布轮）。重复验证前先读此文件；代码变更后相关行失效需重跑。

| 验证项 | 命令 | 结果 |
|---|---|---|
| Lint / 格式 | `npm run lint` | 绿（ESLint + Prettier） |
| 类型检查 | `npm run typecheck` | 绿（vue-tsc -b） |
| 单元/夹具 | `npm run test:coverage` | 129/129；lines 98.08% / functions 96.72% / branches 83.93%（阈值 90/90/80） |
| 构建 | `npm run build` | 绿；初始 JS gzip 108.03 kB；CSS 14.83 kB；HistoryMap 2.03 kB / leaflet 43.35 kB（异步 chunk） |
| E2E（本地 preview） | `BASE_URL=http://localhost:4173 node .verify/verify-ui.mjs` | 107/107（v3.4.0：源健康 5 条、我的 IP 来源行 1 条、足迹清空同步 1 条、netcoffee 降级契约 3 条 PASS） |
| 「我的 IP」源表 | curl + Origin ×8 | antping / ipify / ipapi.is / ipwho.is 可用且 CORS `*`；ipapi.co CORS 回显但限流（末端兜底）；myip.com / seeip / ip.sb 无 CORS 或 403 不采纳 |
| netcoffee 风险字段 | `curl https://ip.net.coffee/api/ipv2/lookup/8.8.8.8` | trust_score=63 / intelligence.threats=[] / abuser_level=safe / 10 项 flag / registered_country_code / is_public_service 均在响应中 |
| ipwho.is 字段 | `curl https://ipwho.is/?lang=zh-CN` | capital / calling_code / borders（逗号分隔）在响应中 |
| WebRTC 泄漏检测 | E2E「泄漏检测结算并给出结论」 | 本机 headless 实测 STUN 回显与页面出口一致（112.47.195.73），未检出泄漏；DNS 泄漏标注不可用 |
| E2E（本地 dev） | `node .verify/verify-ui.mjs` | 88/88（v3.2.0 记录 ×2；v3.2.1 走 preview 路径） |
| E2E（GitHub Actions） | run 46753170354 / 46758097645 / 46761794129 / 46768349166 / 46773852236 e2e job | success；83/83（46753170354）；85/85（46758097645、46761794129）；88/88（46768349166，v3.2.0）；90/90（46773852236，v3.2.1，含降级静默断言，Ubuntu + `vite preview`） |
| E2E 截图目录 | 连跑两次 + `git status` | 截图写 `.verify/shots/`（gitignored，SCREENSHOT_DIR 可覆盖）；git 无截图类 diff |
| IPv6 实测 | 真实查询 `2400:3200::1` | antping 主源直持 IPv6；浙江/杭州/阿里云计算有限公司 AS45102；坐标 120.15,30.29；安全表 4 源（ipapi/ip-api/scamalytics/ip.net.coffee）；无降级 |
| 域名实测 | 真实查询 `example.com` | antping 主源；解析 172.66.147.243；美国 Cloudflare ASN13335；坐标与 4 源安全表齐全；无降级 |
| 常规 IP 实测 | 真实查询 `8.8.8.8` | antping 主源；美国/谷歌 ASN15169；坐标与 4 源安全表齐全；注册信息 ARIN：GOGL · NET-8-8-8-0-2 · 8.8.8.0–8.8.8.255 · abuse network-abuse@google.com · BGP AS15169 GOOGLE - Google LLC；多源归属 antping 中国 / ip.net.coffee United States |
| 注册信息数据源 CORS | `curl -H "Origin: https://lza6.github.io"` ×4 | IANA bootstrap ipv4/ipv6 200 + ACAO `*`；ARIN RDAP 200 + `*`；APNIC RDAP 200 + `*`；RIPEstat prefix-overview 200 + `*`（2026-12-02 实测） |
| SEO 构建产物 | `node .verify/seo-check.mjs` | 16/16 |
| Lighthouse（v3.4.0 复测） | `npx lighthouse http://localhost:4173/ …` | Performance 87（v3.4.0 产物；随本机负载波动，无硬门禁）；Accessibility 100 / SEO 100；CLS 0；LCP 3.6s（.verify/lighthouse-v3.4.0.json） |
| 压测（v3.4.0 复测） | `node .verify/load-probe.mjs` | index 2284.2 QPS / P95 12.12ms；bundle 560.5 QPS / P95 43.5ms；0 err（v3.4.0 产物；机器负载波动，量级同 v3.3.0 基线 2753.8/643） |
| 线上 E2E | `node .verify/online-check.mjs` | 11/11（https://lza6.github.io/IPcoonfig/；含风险画像/泄漏检测/源健康/足迹面板） |
| 线上静态资产 | `curl -sI` | sitemap.xml 242B / robots.txt 78B / og.png 291,059B / qqwry.dat 27,579,273B，均 200 |
| Pages 部署 | `gh run view 46728861651` / `46736132739` / `46761792437` / `46768347946` / `46773750079` | 均 success |
| Release | `gh release view v3.4.0` | tag v3.4.0 = 5c9d313；release 可访问 |

## E2E 覆盖分组（90 项）

- 功能：深链查询、信息行、安全表、marker、瓦片（DOM 挂载语义，不依赖高德占位图）、双底图切换（attribution 硬断言）、错误态、我的 IP 新值比对
- 注册信息：RDAP 实时加载、ARIN 内容与网段、多源归属对照（antping vs ip.net.coffee 国家代码差异）、**源全部不可达时降级静默（主结果完整 + 注册块不渲染）**
- 数据源：双主源合并、antping 失败降级 note、离线库来源标注、输入校验/URL 提取、重试
- 重试整链：CDP 断网 → 错误态 + 重试按钮可见 → 恢复网络 → 点击重试成功出结果
- 主题同步：手动亮/暗与「自动 + 系统偏好」切换时 data-theme 与 theme-color meta 一致
- 交互：键盘 Tab/`/`/`Esc`、真实鼠标点击、历史 chips、清空、主题三态、Web Share 能力分支
- 批量：2 条真实查询、CSV 可用、取消按钮存在
- 视觉/动效：对比度渲染级 8×2 + token 级 3×2、reduced-motion、3D 倾斜（真实鼠标）、轨道板、地球/回退
- SEO：静态壳清除、FAQ、JSON-LD（WebApplication/FAQPage）、canonical/OG/Twitter/robots、sitemap/og 200
- 布局：390px / 1440px 无横向滚动

## 已验证但不纳入常规回归

- antping 匿名 JWT 签发/续签：单测覆盖单飞、<300s 续签与强刷重试；线上主链路实测
- Actions 部署链：push main → build → deploy-pages → 线上 200
- 压测：本地 vite preview，见 optimization-log.md

## 明确未验证（边界）

- 真实移动设备触摸（仅 390px 视口模拟）
- 高德瓦片在真实浏览器中的渲染（headless 防盗链占位图；真实浏览器不受影响）
- Nominatim 限流行为
- Safari / Firefox 的 CSV 下载与 Web Share 真机表现（代码按能力分支与延迟 revoke 处理，未真机复测）
