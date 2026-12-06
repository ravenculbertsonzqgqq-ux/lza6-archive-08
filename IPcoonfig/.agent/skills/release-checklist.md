# 技能：发布检查清单（v3.1.x 实战版）

## 适用
任何要上 main / 出 release 的变更。

## 顺序（不可跳步）
1. `git status` 确认无无关改动、无调试残留、无密钥；`rg "<<<<<<<" src/ .verify/` 无冲突标记；
2. `npm run lint` + `npm run typecheck` + `npm run test:coverage`（129 项，阈值 90/90/80）+ `npm run build` 全绿；
3. dev server 在跑，`node .verify/verify-ui.mjs` 107/107；再用 `vite preview` + `BASE_URL` 跑一遍 107/107；
4. `node .verify/seo-check.mjs` 16/16；
5. commit（约定式提交，中文正文）+ push origin main；
6. 等 Pages：`gh run list --limit 3` → `gh run watch <deploy-id> --exit-status`；ci.yml 配置了 `branches-ignore: [main]`，默认分支需 `gh workflow run ci.yml --ref main` 手动跑五 job（quality/build/test/security/e2e）；
7. 线上终验：`node .verify/online-check.mjs` 9/9；`curl -sI` 检查 sitemap / robots / og.png / qqwry.dat 均 200；
8. `git tag vX.Y.Z && git push origin vX.Y.Z`；
9. `gh release create vX.Y.Z --verify-tag --notes-file docs/release-notes-vX.Y.Z.md`；
10. 回填 CHANGELOG、test_ledger、workflow_status、evidence、`.agent/memory/`（含部署 run URL 与回滚点）。

## 验收标准
- 线上 URL 真实打开可查（不是"应该可以"）；
- release 页面链接可访问；tag 指向包含验证证据的 commit；
- 版本号一致：package.json（含 package-lock）= tag = CHANGELOG 标题。

## 回滚
`git revert --no-edit <bad> && git push origin main` → Actions 自动重部署旧版，约 40-60s。静态站无状态，无数据风险；也可 Actions 手动 Deploy 填旧 commit SHA。

## 常见坑
- 只 push main 不 push tag → release 404；先 push tag 再 `--verify-tag`；
- 文档测试数落后于实测（31/35/40/44 一路改过）——发布前用 `npm test` 实际数对齐；
- Pages 部署完成后 CDN 可能短暂缓存旧版，online-check 失败先等 1-2 分钟再判定；
- CI 在 main 上不会自动跑（`branches-ignore`），不手动 dispatch 就没有默认分支的 CI 留档；
- 发布后文档/台账/记忆同样会过时，需单独审一遍（测试数、CI 触发、审批门、截图路径）。
