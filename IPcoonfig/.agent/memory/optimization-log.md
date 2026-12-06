# optimization-log.md — 优化与压测记录

## 2026-12-01 · v2.0.0 基线

### 本地压测（vite preview，dist 产物，20 并发 × 8s）

| 目标 | 请求数 | QPS | P50 | P95 | P99 | 错误率 |
|---|---|---|---|---|---|---|
| index.html | 20,675 | 2,583.7 | 7.28ms | 10.97ms | 14.09ms | 0% |
| bundle.js (270KB) | 4,263 | 531.5 | 36.89ms | 47.37ms | 54.69ms | 0% |

命令：`node .verify/load-probe.mjs`（需先 `npx vite preview --port 4173`）。
边界：本地静态服务相对参考值；未压任何第三方接口（antping 等为匿名免费服务，policy.md 禁止）。

### 产物体积基线

| 资产 | v1.0.0 | v2.0.0 |
|---|---|---|
| CSS | 24.98 kB (gzip 8.98) | 36.44 kB (gzip 12.91) |
| JS | 269.78 kB (gzip 91.51) | 270.42 kB (gzip 91.75) |
| 字体（实际下载 latin） | 0 | 62.7 kB woff2 |

### 已实施的性能相关决策

- 字体 latin-only subset，`font-display: swap`，不阻塞首绘
- 动效仅 4 处高价值位置；`prefers-reduced-motion` 全关
- 无 JS 动画（全部 CSS transform/opacity）

### 未来优化候选（未实施，按需）

- 地图组件懒加载（当前 Leaflet 在首包内，~150KB 源码级；如需进一步压缩首屏可动态 import）
- grid 背景与 glow 合并为单层伪元素（微优化，收益 < 1ms）

## 2026-12-02 · v3.0.0 / v3.1.0 基线

### 本地压测（vite preview，dist 产物，20 并发 × 8s）

| 目标 | 请求数 | QPS | P50 | P95 | P99 | 错误率 |
|---|---|---|---|---|---|---|
| index.html（v3.0） | — | 2,016.7 | — | 18.55ms | — | 0% |
| bundle（v3.0） | — | 582.9 | — | 56.66ms | — | 0% |
| index.html（v3.1） | — | 1,487.5 | — | 21.38ms | — | 0% |
| bundle（v3.1） | — | 524.1 | — | 44.33ms | — | 0% |

命令：`node .verify/load-probe.mjs`（需先 `npx vite preview --port 4173`）。
边界：本地静态服务相对参考值；未压任何第三方接口（antping 等为匿名免费服务，policy.md 禁止）。

### 产物体积

| 资产 | v3.0.0 | v3.1.0 |
|---|---|---|
| 初始 JS | 95.99 kB gzip（MapView 拆分后 94.54） | 98.75 kB gzip |
| CSS | 14.01 kB gzip | 14.26 kB gzip |
| MapView chunk | 45.77 kB | 45.77 kB |
| cobe chunk | 5.95 kB gzip | 5.95 kB gzip |

### Lighthouse（本地 preview）

v3.0：Performance 93 / Accessibility 100 / SEO 100；CLS 0；LCP 3.06s。
v3.1：Performance 90 / Accessibility 100 / SEO 100；CLS 0；LCP 3.25s（新增交互与数据源逻辑，仍在门禁内）。

### 已实施的性能相关决策

- MapView 异步 chunk + 同高占位（CLS 0.159 → 0）
- motion-v `LazyMotion` 控制包体；cobe 桌面懒加载；字体 latin-only + `font-display: swap`
- antping/ipwho/Nominatim 全部 10s 超时；qqwry 懒加载单飞（120s）
- 批量查询顺序 500ms + 连续 3 失败停，避免免费接口压力
