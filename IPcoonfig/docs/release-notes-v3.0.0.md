# v3.0.0 — 轨道制图台 2.0 · 动效 / 3D / SEO

发布日期：2026-12-02
在线地址：<https://lza6.github.io/IPcoonfig/>

## 亮点

- **视觉 v3**：保留纸面 / 夜航双主题与信号橙，新增航道青与极光渐变；hero 三层轨道板指针视差、结果面板 3D 倾斜与跟随高光。
- **motion-v 动效**：Framer Motion 官方 Vue 包（`m` + `LazyMotion` + `domAnimation`）；首屏 stagger、错误条进出场、信息行 stagger、风险分数滚动、复制反馈；reduced-motion 全关闭。
- **点阵地球**：cobe 2.0.1，桌面 ≥1100px 懒加载，查询后转向目标坐标；WebGL 失败回退 SVG，移动端不加载。
- **SEO**：构建期静态壳（H1 / 简介 / FAQ 可被非 JS 抓取器读取）、JSON-LD `WebApplication` + `FAQPage`、canonical、OG / Twitter 卡、sitemap、robots、1200×630 OG 图。
- **性能**：MapView / Leaflet 异步 chunk，初始 JS gzip 94.54 kB；占位面板同高，CLS 0。

## 验证

| 项 | 结果 |
|---|---|
| lint / typecheck | 全绿 |
| 单元/夹具测试 | 17/17（v3 范围） |
| 覆盖率（v3 范围） | lines 85.82% / functions 100% / branches 64.86% |
| E2E（真实 headless Chrome） | 68/68 |
| SEO 构建产物 | 16/16 |
| Lighthouse（本地 preview） | Performance 90 / Accessibility 100 / SEO 100；CLS 0；LCP 3.26s |
| 压测（20 并发 ×8s） | index 2342.2 QPS / P95 11.78ms；bundle 598 QPS / P95 43.3ms；0 err |
| 依赖审计 | 0 high/critical（运行时） |

## 升级

```bash
npm ci
npm run lint && npm run typecheck && npm run test
npm run build
node .verify/seo-check.mjs
node .verify/verify-ui.mjs   # 需 dev server 5173 + Chrome + Node >= 22
```

## 回滚

- 部署前回滚点：上一个正常版本 commit SHA（GitHub Actions 运行记录中可查）。
- 静态站回滚：`git revert <bad-sha>` 并 push main，触发 Pages 重新部署；或在 Actions 手动运行 Deploy，`ref` 填旧 commit SHA。
- 本次不涉及数据迁移或后端配置变更。

## 已知限制

- GitHub Pages 项目页无法控制域名根 `robots.txt`；子路径 robots 仅用于审计/子路径，真实索引依赖 `meta robots` 与 Search Console 手动提交 sitemap。
- 点阵地球依赖 WebGL；不可用时回退静态 SVG。移动端不加载。
- Lighthouse 与压测为本地 preview 实测，不代表 GitHub Pages CDN 与真机 GPU 表现。
