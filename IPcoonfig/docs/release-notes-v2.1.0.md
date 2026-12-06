# IPcoonfig v2.1.0 — 实践改进批

在线体验：<https://lza6.github.io/IPcoonfig/>

## 新增

- **键盘快捷键**：`/` 聚焦搜索框、`Esc` 清空输入（带 isComposing 防护，不打断中文输入法）
- **OG 分享卡基础标签**：分享链接现在携带标题与描述
- **隐私披露**：页脚明确标注查询目标会发送至 antping / ipwho.is / OpenStreetMap，历史与匿名令牌仅保存在本机浏览器

## 修复与改进

- 复制按钮在 clipboard 不可用（非安全上下文/权限被拒）时显示「复制失败」，不再静默无反应
- 深链 URL 改为查询成功后才改写：失败的查询不再留下指向无效目标的地址
- Nominatim 反向地理编码增加坐标级缓存与同 key 单飞，符合公共实例 1 req/s 限速政策（合规风险修复）
- 顶栏数据源标注修正：ip-api 免费接口仅 http 环境可用

## 验证

| 项 | 结果 |
|---|---|
| E2E（本地，54 项断言） | 54/54 |
| 线上冒烟（7 项） | 7/7 |
| 构建 | 绿 911ms（CSS 36.44kB / JS 271.28kB gzip 92.16kB） |
| 压测（本地 preview 20 并发） | index 2,402 QPS / P95 13.16ms；bundle 594 QPS / P95 47.39ms；0 错误 |

## 冷置 backlog（评估后暂不实施）

GoatCounter 统计、Leaflet 懒加载（需先测 LCP）、PWA 离线壳、CSP meta（需与 E2E 同批）、分享按钮 + og:image 静态图。

## 回滚

```bash
git revert --no-edit <commit> && git push origin main
```

回滚点：v2.0.0 = `3f17396`；v1.0.0 = `042fe26`。
