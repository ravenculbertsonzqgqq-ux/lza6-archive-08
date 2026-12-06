# v3.2.1 发布说明

- 发布日期：2026-12-02
- 版本：3.2.1（patch；独立审查第 2 轮修复 + 断言加强）
- 回滚点：v3.2.0（3fe3d53）；`git revert <bad-sha> && git push origin main`，或 Actions 手动 Deploy 指定 ref

## 变更内容

- **修复：多源归属对照误报。** 此前按国名字符串判差异，「中国」与 ip.net.coffee 的 "China" 被判为标注冲突，国内 IP 恒出现无意义对照行。改为按国家代码判定（antping 恒 `CN`，ip.net.coffee 取 `countryCode` 归一比较），判定逻辑抽为 `lib/ipQuery.diverseSources` 纯函数并有 4 项单测钉住
- **测试补强**（审查 R2 / S1-S4）：abuse 联系人嵌套递归（RIPE 风格 fixture，含「vcard 无 email 继续递归」分支）、bootstrap 并发单飞、IPv4 边界（0.0.0.0 / 255.255.255.255）、非法 IP 零请求断言
- **E2E 88→90**：注册源全部不可达时主结果完整 + 注册块静默（CDP `Network.setBlockedURLs` 屏蔽 IANA/RIR/RIPEstat 7 域）；首个瓦片断言改为 `.leaflet-tile` DOM 挂载计数（高德 headless 占位图下旧断言恒真）；3D 倾斜与底图切换测量前等布局稳定（`settle()`）
- RIPEstat 请求加 `sourceapp=ipcoonfig`（官方归因参数）

## 验证

| 项 | 命令 | 结果 |
|---|---|---|
| 单元/夹具 | `npm run test:coverage` | 74/74；lines 98.40% / functions 97.14% / branches 83.94%（阈值 90/90/80） |
| Lint / 类型 | `npm run lint` / `npm run typecheck` | 全绿 |
| 构建 | `npm run build` | 绿；初始 JS gzip 100.88 kB |
| E2E（本地 preview） | `BASE_URL=http://localhost:4173 node .verify/verify-ui.mjs` | 90/90 |
| SEO 构建产物 | `node .verify/seo-check.mjs` | 16/16 |
| CI（五 job） | run 46773852236（abc8a7d） | 5/5 success（quality/build/test/security/e2e；Ubuntu e2e 90/90） |
| 部署 | Pages run 46773750079（abc8a7d） | success |
| 线上 | `node .verify/online-check.mjs` | 7/7 |
