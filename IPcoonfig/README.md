# IPcoonfig

IPcoonfig 是一个纯前端的 IP / 域名归属查询工具：在浏览器里输入 IP 或域名，即可查看归属地、ASN、运营商与风险评分，并在地图上定位。界面采用「轨道制图台 2.0」双主题、motion-v 动效与 3D 交互，构建期注入可抓取的 SEO 内容。面向需要快速排查 IP 归属的开发者、运维和普通用户，不需要 API Key，也不需要自建后端。

在线地址：<https://lza6.github.io/IPcoonfig/> · 版本历史见 [CHANGELOG.md](CHANGELOG.md)

## 预览

桌面（纸面亮色 / 夜航暗色，跟随系统自动切换）：

![桌面端亮色](docs/screenshots/desktop.png)

![桌面端暗色](docs/screenshots/desktop-dark.png)

小屏自动切换单列布局，信息卡与地图纵向排布：

<p>
<img src="docs/screenshots/mobile.png" width="390" alt="移动端亮色" />
<img src="docs/screenshots/mobile-dark.png" width="390" alt="移动端暗色" />
</p>

## 功能

- **归属查询**：IP 或域名（支持 IPv4 / IPv6）→ 省/市/区、ASN、运营商、经纬度
- **风险评估**：Scamalytics 0–100 风险分档（低 / 中 / 高）；三源安全分析表逐项列出是否代理、是否服务器、IP 类型、滥用记录与评分
- **风险画像**：ip.net.coffee 信任分（0–100）+ 10 项类型 flag 矩阵（机房 / 住宅 / 移动 / VPN / 代理 / Tor / 爬虫 / 滥用 / 保留地址 / 公共基础服务）+ 威胁情报 + S/A/B/C 纯函数分级；命中项只能向下封顶并列出封顶原因，数据源缺失时明示「不可用」不凑分
- **地图定位**：Leaflet 双底图（高德 GCJ-02 / OSM WGS-84），选用高德底图时自动完成 WGS84 → GCJ-02 坐标转换，打点精确到 IP 库坐标
- **街道级地址增强**：OpenStreetMap 反向地理编码补充村 / 路级参考地址，失败静默、不影响主结果
- **多源兜底**：antping 与 ip.net.coffee 双主源并行查询并合并安全矩阵；主源全部失败时自动切换 ipwho.is / ip-api.com 兜底，仍失败则回落到随站点分发的纯真 IP 离线库，结果中标注实际来源与降级原因；ipwho.is 兜底路径消费所在洲 / 旗帜 / 时区 / 首都 / 国际区号 / 邻国
- **源健康面板**：每次查询按源记录状态（正常 / 失败 / 跳过）、耗时与失败原因，主源 / 兜底 / 离线库分角色展示——降级不再只有一条文字说明；超时梯度统一定义（主源与信息增强 10s / 兜底 8s / 探针 5s / 离线库 120s）
- **查询足迹地图**：每次成功查询按国家/地区聚合到 Leaflet 世界地图（圆点大小 = 查询次数，点击查看 IP 列表），足迹仅存本机 localStorage，可导出 CSV、一键清空（与历史 chips 同步清空）
- **报告导出**：结果面板一键导出当前查询的完整 Markdown 报告（归属 / 网络 / 风险画像 / 注册信息 / 源健康 / 安全表 / 备注）
- **我的 IP 多源取号链**：antping / ipify / ipapi.is / ipwho.is / ipapi.co 源表驱动，逐源 IP 字面量校验 + 双源交叉验证（防止代理分流取到错误出口），单源失败不中止链；12s 总预算在每次请求内生效，来源与共识状态（已交叉验证 / 单源未验证）在结果面板可见
- **泄漏检测**：WebRTC / STUN 并行探测多个 STUN 服务器的实际出口地址，与页面 HTTP 出口对比；多服务器出口不一致（分流 / 代理链）或与页面出口不一致时给出泄漏提示，检测结束立即关闭全部 PeerConnection；双栈 v4/v6 同时回显与单探测不足两个时按「地址族不同 / 无法交叉验证」如实呈现；DNS 泄漏需要自有权威 DNS 服务，界面明确标注不可用
- **注册信息**：RDAP（IANA bootstrap 定位五大 RIR）+ RIPEstat BGP 起源，展示登记名 / 网段 / 滥用联系人 / 登记状态 / origin ASN；增强查询失败时静默隐藏，不影响主结果
- **多源归属对照**：主源与 ip.net.coffee 的国家标注不一致时，面板并列展示两源归属并保留校正说明
- **查本机 IP**：一键获取当前出口 IP 并直接查询
- **深链与历史**：`?ip=8.8.8.8` 打开即出结果，可分享、可收藏；localStorage 保存最近 8 条查询，可一键清空
- **键盘快捷键**：`/` 聚焦搜索框，`Esc` 清空输入（isComposing 防护，不打断中文输入法）
- **输入校验**：非法输入前端拦截；粘贴完整 URL 自动提取 hostname；错误条支持重试
- **批量查询**：≤50 条、顺序执行、条间隔 500ms、连续 3 条失败即停、可取消并导出 CSV
- **主题**：自动 / 亮 / 暗三态，localStorage 记忆，首屏内联脚本防闪烁
- **分享**：支持 Web Share 的设备在结果面板显示分享按钮
- **复制**：坐标与整条结果一键复制；clipboard 不可用（非安全上下文 / 权限被拒）时显示「复制失败」，不静默
- **深浅色与响应式**：跟随系统或手动切换，桌面双栏 / 小屏单列
- **动效与 3D**：motion-v 驱动首屏 stagger、结果切换、信息行入场、风险分数滚动与复制反馈；hero 轨道板指针视差、结果面板 3D 倾斜；cobe 点阵地球在桌面懒加载并转向查询坐标，WebGL 失败回退 SVG
- **SEO**：构建期静态壳（H1 / 简介 / FAQ 可被非 JS 抓取器读取）、JSON-LD `WebApplication` + `FAQPage`、canonical、OG / Twitter 卡、sitemap 与 1200×630 分享图

## 快速开始

前置条件：Node.js（版本要求见下方「环境要求」）。Windows 用户可直接双击一键启动。

### Windows 一键启动

双击根目录 `启动.bat`：自动检测 Node、首次运行自动安装依赖、启动开发服务器，轮询到 HTTP 就绪后才打开浏览器；若 5173 已是本服务则直接打开。`停止.bat` 可按端口结束残留进程。

### 手动启动

```bash
npm install
npm run dev        # http://localhost:5173
```

### 构建与本地预览

```bash
npm run build      # vue-tsc 类型检查 + 构建，产物在 dist/
npm run preview    # 本地预览构建产物
```

### 部署（GitHub Pages，可选）

仓库自带 `.github/workflows/deploy.yml`：push 到 `main` 自动构建并部署到 GitHub Pages（也可在 Actions 页面手动触发）。fork 本仓库后需把 `vite.config.ts` 中 `base` 的 `/IPcoonfig/` 改为自己仓库名，否则子路径资源会 404。

## 环境要求

| 名称 | 版本 / 范围 | 是否必需 | 说明 |
|---|---|---|---|
| Node.js | `^18.0.0 \|\| ^20.0.0 \|\| >=22.0.0` | 必需（开发 / 构建） | Vite 6 的 engines 约束；GitHub Actions 工作流使用 Node 22 |
| npm | 随 Node.js 附带 | 必需（开发 / 构建） | 仓库含 `package-lock.json`，CI 使用 `npm ci` |
| 现代浏览器 | 支持 ES2022 与现代 Web API 的近期版本 | 必需（运行） | Chrome / Edge / Firefox / Safari 均可；具体最低版本未逐一实测 |
| 可直连数据源的网络 | — | 必需（运行） | 无后端，浏览器直接请求 antping.com、ip.net.coffee、ipwho.is、ip-api.com、data.iana.org / 各 RIR RDAP / stat.ripe.net（注册信息增强）、OSM / 高德瓦片与 nominatim.openstreetmap.org；ip-api.com 仅 http 页面可用；纯真离线库随站点同源分发，无需联网（加载时除外） |
| Chrome（Windows） | 默认路径或 `CHROME_PATH` 环境变量 | 可选 | 仅 `.verify/verify-ui.mjs` 验收脚本使用 |
| Node.js ≥ 22 | — | 可选 | 仅验收脚本需要（依赖 Node 22+ 内置 WebSocket）；应用本身不受此限制 |

## 数据源与降级策略

| 优先级 | 数据源 | 提供内容 | CORS |
|---|---|---|---|
| 主 1 | antping.com `getIpAddress` | 归属/ASN/经纬度/风险/三源安全分析 | 放行（回显 Origin） |
| 主 2 | ip.net.coffee `api/ipv2/lookup/{ip}` | VPN/代理/Tor/机房/滥用标记、ASN 组织、地理多源与信任分（并行补充安全矩阵；仅 IP 字面量，域名由 antping 解析后补查） | `*` |
| 兜底 1 | ipwho.is | 国家/省/市/ISP/ASN/坐标 | `*` |
| 兜底 2 | ip-api.com | 同左（仅 http 页面可用，https 下自动跳过） | `*` |
| 离线兜底 | 纯真 IP 库 `public/qqwry.dat` | 国内省/市/运营商（无坐标与风险数据；在线源全挂时启用，懒加载） | 同源分发，无跨域 |
| 地址增强 | Nominatim (OpenStreetMap) | 村/路级参考地址 | `*` |
| 注册信息 | IANA bootstrap（`data.iana.org/rdap`）+ 五大 RIR RDAP | 登记名 / 网段 / 状态 / abuse 联系人（RFC 9083；CI 实测 ARIN / APNIC ACAO `*`） | 放行（`*`） |
| BGP 起源 | RIPEstat `prefix-overview` | origin ASN 与 holder | `*` |

antping 接口使用匿名 JWT（`auth/publicKey` 签发，绑定访客 IP，有效期 1 小时，自动续签），详见 [docs/antping-api.md](docs/antping-api.md)。
纯真离线库的数据格式、解析原理与更新方法见 [docs/qqwry-dat.md](docs/qqwry-dat.md)。

## 目录结构

```
src/
  lib/ipQuery.ts     # 数据层：token 管理、双主源并行合并、兜底链、源健康追踪、地址增强
  lib/sources.ts     # 超时梯度统一定义 + 源健康类型（状态 / 耗时 / 原因）
  lib/myIp.ts        # 「我的 IP」源表驱动取号链（校验 + 双源交叉验证 + 总预算）
  lib/risk.ts        # 风险画像纯函数分级（信任分 + flag 命中的向下封顶）
  lib/webrtc.ts      # WebRTC/STUN 泄漏探测（候选解析 + 多服务器出口对比 + 清理）
  lib/registry.ts    # 注册信息：IANA bootstrap → RIR RDAP + RIPEstat BGP 起源（失败静默）
  lib/qqwry.ts       # 纯真 IP 库解析（二分 + GBK 解码 + 懒加载）
  lib/batch.ts       # 批量输入解析与 CSV 生成
  lib/visits.ts      # 查询足迹存储与 CSV 导出（仅本机）
  lib/report.ts      # Markdown 报告生成（单条查询全量导出）
  lib/geo.ts         # WGS84 → GCJ-02 坐标转换、IP 格式判断
  lib/types.ts       # 统一数据模型
  components/
    SearchBar.vue    # 搜索框 + 校验 + 快捷项 + 历史 + 小地球
    ResultPanel.vue  # 归属信息卡 + 风险画像 + 源健康 + 3D 倾斜 + 复制/分享/导出
    SecurityTable.vue# 三源安全分析表
    LeakTest.vue     # 环境泄漏检测面板（WebRTC/STUN）
    HistoryMap.vue   # 查询足迹地图（按国家聚合，异步 chunk）
    MapView.vue      # Leaflet 双底图打点（异步 chunk）
    BatchPanel.vue   # 批量查询（限速/取消/CSV）
    OrbitalPlate.vue # 3D 轨道板背景
    GlobeView.vue    # cobe 点阵地球（懒加载 + SVG 回退）
    FaqSection.vue   # 可见 FAQ（与 JSON-LD 同源）
  App.vue            # 页面编排 + MotionConfig / LazyMotion
  style.css          # 设计变量 + 全局样式（亮/暗 + v3 3D）
content/site.json    # SEO / FAQ 单一内容源（构建期静态壳 + 页面共用）
docs/antping-api.md  # antping 接口说明（逆向所得）
docs/qqwry-dat.md    # 纯真离线库格式与更新说明
scripts/make-og.mjs  # 生成 public/og.png（1200×630，headless Chrome）
```

## 开发与验收

```bash
npm run lint        # ESLint + Prettier check
npm run typecheck   # vue-tsc -b
npm run test:coverage # Vitest + 覆盖率（阈值 90/90/80）
npm run build       # 类型检查 + 构建，产物在 dist/
node .verify/seo-check.mjs    # 构建产物 SEO 断言（16 项）
node .verify/verify-ui.mjs    # 真实浏览器 E2E（107 项；需 dev server 5173 + Chrome + Node ≥ 22）
```

- UI 验收：`.verify/verify-ui.mjs`（零依赖 headless Chrome CDP，107 项断言：查询链路、双主源/兜底、风险画像（分级 + 10 项 flag 矩阵）、源健康面板（每源状态 + 耗时、netcoffee 拦截降级契约）、注册信息（RDAP 实时，含源不可达时的降级静默）、多源归属对照、输入校验、重试（含断网恢复整链）、主题三态与 theme-color 同步、批量、分享、泄漏检测（WebRTC 结算态 + DNS 不可用标注）、查询足迹（写入与清空同步）、对比度、reduced-motion、3D/地球、SEO、移动端）
- SEO 验收：Lighthouse 本地 preview（Performance 90 / Accessibility 100 / SEO 100）+ `.verify/seo-check.mjs`
- 压测：`node .verify/load-probe.mjs`（本地 preview，20 并发 ×8s）
- 工程门禁与验证记录：[policy.md](policy.md) / [test_ledger.md](test_ledger.md) / [workflow_status.md](workflow_status.md) / `evidence/`
- CI：`.github/workflows/ci.yml`（quality / build / test / security / e2e）；PR 与非 main 分支 push 自动触发，main 可用 `gh workflow run ci.yml --ref main` 手动留档；详见 [docs/ci-cd.md](docs/ci-cd.md)

## 已知限制

- IP 定位精度为区县/城市级（数据源本身的粒度），不代表设备真实位置
- ip-api.com 免费接口不支持 https，部署为 https 站点时该兜底自动跳过（ipwho.is 仍可用）
- 高德瓦片仅用于个人/内部工具场景，商用请遵守高德服务条款或改用官方 API
- Nominatim 公共实例限速 1 req/s，代码内置按坐标缓存 + 同 key 单飞规避，但仍不适合高频批量查询
- 点阵地球仅在 ≥1100px 的桌面指针设备挂载；WebGL 不可用时回退静态 SVG，移动端不加载
- GitHub Pages 项目页无法控制域名根 `robots.txt`：`/IPcoonfig/robots.txt` 只服务子路径与审计，真实索引依赖页面 `meta robots` 与 Search Console 手动提交 sitemap
- `public/og.png` 由 `node scripts/make-og.mjs` 生成，需要本机 Chrome；改版后需重新生成并提交
- MapView 为异步 chunk（Leaflet 不阻塞首屏），弱网下地图会比信息卡晚出现，占位面板显示「地图加载中…」
- 批量查询为顺序执行且条间隔 500ms，50 条最坏约 25s+；连续 3 条失败会主动停止，避免对免费接口连续施压
- 风险画像完全依赖 ip.net.coffee：该源超时或限流时面板明示「不可用」，不回退估算、不凑分
- 泄漏检测依赖 STUN（UDP）出网：网络屏蔽 UDP 时显示「无法判断」而非「安全」；DNS 泄漏检测需要自有权威 DNS 服务，纯静态站不提供，界面明确标注

## 隐私与数据去向

无后端。查询目标会发送至 antping、ip.net.coffee、ipwho.is、ip-api、注册信息（IANA / RIR RDAP / RIPEstat）与 OpenStreetMap 等上表数据源；纯真离线库随站点同源加载，命中查询在浏览器内完成，不向第三方发送目标 IP；「我的 IP」只确认本机出口、不发送查询目标；泄漏检测会向 STUN 服务器（Google / Cloudflare）发送 UDP 探测，并向「我的 IP」源请求本机出口用于对比，不发送查询目标；查询历史、足迹、主题与 antping 匿名令牌仅保存在本机浏览器 localStorage。

## 许可证

[MIT](LICENSE)
