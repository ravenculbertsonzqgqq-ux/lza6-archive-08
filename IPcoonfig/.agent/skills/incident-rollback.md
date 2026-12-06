# 技能：故障回滚 SOP

## 适用
线上（GitHub Pages）出现功能故障、渲染错误、数据源异常时的快速处置。

## 分级
| 症状 | 处置 |
|---|---|
| 页面 404 / 构建失败 | 查 Actions run 日志；修复后重新 push；如需立即恢复，revert 最近提交 |
| 查询全挂 | 先看第三方源状态（antping/ipwho.is 手动 curl），再判断是否本站问题；本站代码问题才回滚 |
| 渲染错乱 / 主题失效 | revert 最近样式提交 |
| 慢 / 卡 loading | 检查是否超时逻辑被破坏（fetch 必须带 AbortSignal.timeout） |

## 回滚步骤
1. 确定坏提交：`git log --oneline -5`；
2. `git revert --no-edit <bad-sha>`（禁止 force push / reset --hard）；
3. `git push origin main`；
4. 等部署：`gh run watch <new-run-id>`；
5. `node .verify/online-check.mjs` 确认线上恢复 9/9；
6. 在 `.agent/memory/audit-history.md` 记录：时间、症状、根因、回滚 SHA。

## 回滚点速查
- v1.0.0 基线：`042fe26`
- v2.0.0 发布：`3f17396`
- 回滚后如需重新发布：走 release-checklist，版本号递增（不重发同版本 tag）。

## 常见坑
- Pages 部署有 ~30s 延迟：revert 后立即查仍见旧版属正常，等 run 完成；
- 浏览器缓存：验证时用 --headless 全新 profile 或带 cache-buster；
- 回滚后必须复验线上 E2E，不能只看 Actions 绿。
