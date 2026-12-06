# 技能：项目审计 SOP（挂机收菜模式）

## 适用
被要求"全量闭环审计/终局验收"时，按此流程执行到证据结案。

## 阶段 0：基线（15 分钟）
1. 读 `.agent/memory/` 全部 7 文件 —— 过时的更新、未过时的跳过重复劳动；
2. 读 `policy.md`（门禁数值）、`workflow_status.md`（看板）、`test_ledger.md`（断言台账）；
3. 扫项目树（排除 node_modules/dist/.git/缓存），列出源码、脚本、配置、文档、CI；
4. 实跑快速启动：`npm run build`、`npm run dev`（后台）、既有 E2E；
5. 输出事实基线（技术栈/分支/部署/测试现状）。

## 阶段 1：需求矩阵 + 最强自我反驳
1. 把用户上下文拆显式/隐式/验收导向/非功能四类，逐条映射到文件+证据+状态；
2. 自我反驳清单：浅实现当完整？只修表面？漏用户路径？断言假阳性？文档与行为不一致？
3. 盲点扫描：空态/错误态/深链/刷新恢复/a11y/超时/竞态/隐私模式…
——本项目已审计过的维度先查 `.agent/memory/audit-history.md` 不重复。

## 阶段 2：修复（P0→P1→P2）
小改逻辑、严禁重构；每项记录 改了什么/为什么/影响/验证/回滚。修复后必须复跑对应验证集（verification-matrix）。

## 阶段 3：独立审查循环
派 reviewer 子代理（只读），给足上下文与"有罪推定"要求；最多 3 轮；Verdict 二段式（Approve / Request Changes）。子代理慢时并行派窄范围定向复验员，先行者为准。

## 阶段 4：部署与发布
按 release-checklist.md 全流程。静态站部署 = push 即上线，回滚 = revert + push。

## 阶段 5：沉淀
1. `.agent/memory/` 更新（审计历史/验证范围/变更索引/测试时间戳）；
2. 新经验 → `.agent/skills/` 对应技能或新增；
3. ICM store 一条 `context-IPcoonfig` 摘要；
4. workflow_status.md 收口。

## 停止条件
P0/P1 清零；构建+E2E+线上全绿；审查 Approve；文档同步；无假实现。达不到就如实报阻塞，不虚报。

## 常见坑
- 长等待用 Monitor until-loop，不要链式 sleep（会被 block）；
- 子代理通知是异步的：不要预测结果，到了再写报告；
- 每轮 commit 前 `grep "<<<<<<<"` 查冲突标记；
- 用户/外部提交的审计报告可能针对旧代码：先对现状逐条取证（file:line + 运行验证）再动手，已在最新版本修复的条目不重复修，只补真实缺口并留记录（2026-12-02 两批 P1/P1-4/P2 审计均如此）；
- 自动化实跑 .bat：本机 `NoDefaultCurrentDirectoryInExePath=1`，`cmd /c xxx.bat` 必须加 `.\` 前缀；中文文件名经 pwsh→cmd 直传会乱码——用同目录字节一致 ASCII 副本执行、跑完删除；结束按端口查 PID 清理残留服务进程。
