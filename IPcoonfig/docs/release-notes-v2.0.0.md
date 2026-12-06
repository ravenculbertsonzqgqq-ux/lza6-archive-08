# IPcoonfig v2.0.0 — 航位报告 / 制图台

在线体验：<https://lza6.github.io/IPcoonfig/>

## 界面重构

- 双主题设计体系：「纸面」（暖纸 `#f2eee3` + 墨黑 + 信号橙 `#c2410c`）与「夜航」（深绿黑 `#0d1210` + 发光橙 `#ff8a3d`），弃用通用蓝
- 字体：Space Grotesk 标题 + JetBrains Mono 全部读数（IP/坐标/ASN/评分），`@fontsource` 自托管 latin subset
- 设备标签式 eyebrow（POSITION REPORT / TARGET / COORDINATES / SECURITY MATRIX）、面板四角角标、坐标网格背景、查询扫描线、声呐双环 pin、结果行 stagger 入场
- WCAG AA 对比度全量达标：实测 22 组组合，亮色最低 4.71:1，暗色最低 4.82:1
- `prefers-reduced-motion` 下全部动效关闭

## 缺陷修复

- **「我的 IP」自 v1 起从未真正查询**：`queryMyIp` 先置 loading 再调 `doSearch`，被后者守卫短路。已拆分 `runQuery` 主体，实测点击后出口 IP 正确出结果
- 地图：`.map-wrap.leaflet-container` 选择器导致高度塌陷；同坐标不同 IP 时 popup 不更新
- 网络：全部 fetch 增加 10s 超时（弱网不再永久卡 loading）；移除被 Fetch 规范禁止的 `User-Agent` header
- 数据：历史记录非数组 JSON / 存储禁用不再丢弃查询结果；反向地理编码慢响应不再覆盖后一次查询

## 工程与部署

- 验收套件 52 项断言：`.verify/verify-ui.mjs`（零依赖 Node CDP headless，随机调试端口自持实例，杜绝附着外部浏览器）
- GitHub Pages 自动部署：push main → Actions 构建 → 30s 级上线
- 工程门禁：`policy.md` / `workflow_status.md` / `test_ledger.md` / `evidence/`
- 独立审查两轮（第 1 轮 Request Changes 全部闭环）

## 验证数据

| 项 | 结果 |
|---|---|
| 单测/E2E | 52/52 断言通过（本地 headless） |
| 线上 E2E | 7/7（https://lza6.github.io/IPcoonfig/） |
| 构建 | vue-tsc + vite build 绿，CSS 36.44kB / JS 270.29kB |
| 压测（本地 preview, 20 并发） | index.html 2,584 QPS / P95 10.97ms / 0 错误；bundle 532 QPS / P95 47.37ms / 0 错误 |

## 回滚

静态站无状态。回滚到上一版本：

```bash
git revert --no-edit <本次合并提交>
git push origin main   # Actions 自动重新部署旧版本
```
