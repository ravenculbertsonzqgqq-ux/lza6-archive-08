# known-issues.md — 已知问题与风险

> 更新：2026-12-02（v3.1.2 发布）

## 产品行为（记录在案，非阻塞）

| 项 | 说明 |
|---|---|
| 上游响应 any | `ipQuery.ts` 各 fetch body 未做形状校验，上游字段变化只会渲染空值不报错 |
| 裸 IDN 不转 punycode | 裸输入 `例子.测试` 原样交上游判定；`http://例子.测试` 由 URL 解析转 punycode。README 未承诺 IDN 支持，行为差异记录在案（2026-12-02 复审发现，非缺陷） |
| 历史仅内存级去重 | 跨标签页不同步（localStorage 无 storage 事件监听） |
| Web Share 能力分支 | 仅在 secure context 且 `navigator.share` 可用时显示按钮；桌面 Firefox 等不显示，结果仍可一键复制 |
| 批量取消粒度 | 取消在下一个目标前生效；在途请求不中断（受 `queryIp` 10s 超时约束） |
| 离线库首次加载 | 在线源全挂才 fetch 27.5MB；GitHub Pages 实测支持 Range 206，但当前仍全量下载 + 单飞缓存；慢网首查可能 >10s（fetch 超时 120s） |
| CSV 下载 | `URL.revokeObjectURL` 延迟 1s，兼容 Safari/Firefox 的下载启动时序；未真机复测 |
| netcoffee 源端慢窗口 | 2026-12-02 v3.4.0 轮实测源端冷响应 6-7.7s（平时 <1s），本机浏览器叠加系统代理后请求超 10s 超时——产品降级行为正确（风险画像=不可用、多源归属缺失、源健康面板如实显示 failed+耗时），但本地 E2E 的「多源归属对照」「flag 矩阵」两条断言在该窗口内会红（v3.3.0 已有同源记录）；处置：等源端恢复后复跑全绿再发布 |
| 足迹地图无坐标来源 | ip-api / 离线库无坐标，其查询不进足迹地图聚合，但仍在历史 chips 中；足迹上限 20 条（按 IP 去重） |

## Backlog（2026-12-02 审计评估）

| 项 | 结论 |
|---|---|
| GoatCounter 轻量统计 | 以后（先有第二版功能再谈数据） |
| Leaflet 懒加载 | v3.0.0 已落地：MapView 异步 chunk + 同高占位，CLS 0 |
| PWA 离线壳 | 以后（核心功能依赖外部 API，离线收益低） |
| CSP meta | 以后：meta 形式忽略 `frame-ancestors`，内联主题脚本需 hash；项目无用户输入回显到 DOM，XSS 面小 |
| 分享按钮 | v3.1.0 已做 Web Share；og:image 与 Twitter 卡 v3.0.0 已有 |
| qqwry Range 分段加载 | 暂缓：Pages 支持 206，但需 async range reader + 块缓存 + 206/416/回退全量测试；兜底命中率未度量，收益不确定 |
| ip-api 45 req/min 节流 | 暂缓：仅 http 部署且在线主源全挂时可达，连续 3 失败停已限幅；生产 https 下该源被跳过 |
| 字体 preload | 暂缓：需构建期注入 hashed 路径，且需先确认 LCP 元素是文字；当前已 `font-display: swap` |
| prefers-contrast / aria-live 收敛 | 暂缓：`result-grid` 的 `aria-live` 播报面偏宽，改动需屏幕阅读器真机验证 |
| sitemap lastmod | 不做：单页工具价值低，且需随实质更新维护，避免噪声 |
| Referrer-Policy / WCAG AAA / 自建监控 | 明确不做（收益≈0 / 与层次感冲突 / 需服务端） |

## v3.0 / v3.1 新增边界

| 项 | 说明 |
|---|---|
| 项目页 robots.txt | GitHub Pages 项目页无法控制域名根 robots；`/IPcoonfig/robots.txt` 仅供审计/子路径，真实索引依赖 `meta robots` 与 Search Console |
| 点阵地球 WebGL | ≥1100px 桌面指针设备且非 reduced-motion 才挂载；WebGL 失败回退静态 SVG；移动端不加载 |
| 动效包体 | motion-v + LazyMotion 后初始 JS gzip 98.75 kB（v3.1）；MapView 拆包抵消首屏阻塞 |
| 静态壳与页面 FAQ 双渲染路径 | 共用 `content/site.json` + E2E 防重复节点断言；改文案必须改该文件并重跑 seo-check |
| 离线库隐私文案 | 库文件同源 fetch；对外文案统一为「随站点同源加载，不向第三方发送目标 IP」 |
| production 环境 | 当前无 Required reviewers，push main 自动部署；需要审批门时在 Settings 手动配置（docs/ci-cd.md 已注明） |

## 长期维护（从已归档计划转移，2026-12-02）

| 项 | 节奏 | 说明 |
|---|---|---|
| Search Console 复核 | 每季度一次 | 看标题 CTR、曝光词、落地页；只改文案层（title/description/FAQ），同步 `content/site.json` 与可见 FAQ |
| 依赖升级窗口 | 不排期，按需 | 升级单独分支/提交，先查官方 migration，跑全量门禁（lint/typecheck/test/build/E2E/SEO），任何回归即回滚；不为升级而升级 |

## 环境限制

| 项 | 说明 |
|---|---|
| 高德瓦片防盗链 | 无浏览器 UA/Referer 的请求返回 179B 占位图；headless 首屏瓦片断言只锁 `.leaflet-tile` DOM 挂载（不依赖占位图语义），真实加载由 OSM 路径断言验证 |
| ip-api.com 仅 http | 线上（https）自动跳过该兜底源，设计行为非缺陷 |
| Pages CDN 容量 | 压测数字为本地相对参考，不代表线上 CDN 能力 |

## 工程卫生

| 项 | 说明 |
|---|---|
| 验收截图 | E2E 默认写 `.verify/shots`（`SCREENSHOT_DIR` 可覆盖），不再污染受版本控制的 docs 截图 |
| 裸 `tsc --noEmit` 报错 | 项目类型门禁是 `vue-tsc -b`；裸 tsc 会误报 .vue 模块 TS2307，属工具不兼容非代码缺陷 |
| AGENTS.md / CLAUDE.md | 仅存本机（`.git/info/exclude`），发布前需与当前基线同步 |

## v3.3.0 已知限制

| 项 | 说明 |
|---|---|
| 风险画像强依赖 ip.net.coffee | 该源慢/限流/宕机时画像明示「不可用」；实测曾出现 8.2s 逼近 10s 超时（E2E 一次 95/97 复跑恢复），属源端波动，产品按超时降级处理不重试 |
| DNS 泄漏检测不可用 | 需要自有权威 DNS 服务（通配子域回显 resolver IP），纯静态站无法如实实现；LeakTest 面板与 README 明确标注，不用 DoH 查询冒充 |
| WebRTC 检测受网络环境影响 | UDP 被屏蔽时 STUN 无结果，界面显示「无法判断」而非「安全」；headless/CI 环境 STUN 可用性不稳定属预期 |
| 「我的 IP」源一致性 | 代理分流场景下各源出口可能不同，链返回双源共识；若始终无共识则返回首候选并标记未验证（不阻塞使用） |
