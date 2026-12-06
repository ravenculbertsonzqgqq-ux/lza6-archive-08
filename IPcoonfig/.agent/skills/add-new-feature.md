# 技能：新增功能

## 适用
为 IPcoonfig 增加用户可见功能（如复制分享链接、批量查询、导出）。

## 前置
1. 读 `.agent/memory/known-issues.md` 与 `decisions.md`；确认功能不在"明确不做"清单（无后端约束内吗？）；
2. 读 `src/App.vue` 的入口函数结构：`doSearch`/`queryMyIp` 是入口（管理 loading 守卫），`runQuery` 是主体（无守卫）——新入口必须遵循该模式。

## 步骤
1. 先在 `.verify/verify-ui.mjs` 写失败断言（真实用户路径：真实键盘/鼠标事件，不是 evaluate 直改 state）；
2. 最小实现：优先复用现有组件与 CSS 令牌，不引入新依赖；状态放入 App.vue 顶层 ref；
3. 竞态防护：任何异步回调写入前先取查询序号或比对身份（参考 runQuery 的 `seq === querySeq` 模式）；
4. a11y：新控件有 aria、键盘可达、focus 可见；状态变化区域有 aria-live；
5. 更新 README 功能清单与 E2E 台账（test_ledger.md）。

## 验收
- 新断言在"功能坏了"时能真实失败（自问：把它注释掉会红吗？）；
- 全量 52+ 断言绿、build 绿、暗/亮双主题截图目检；
- 对比度新增组合进 tokenAudit（如需新颜色）。

## 回滚
revert 提交；localStorage 新增 key 需兼容已存在用户（读取失败一律 try/catch 兜底空值）。

## 常见坑（来自「我的 IP」P0 事故）
- 断言用"上一次查询的旧值"会假阳性：等待条件必须要求状态**变化**（beforeIp 比对）；
- 两个入口函数互相调用时，过滤条件（loading 守卫）只能留在最外层，主体不得再判断；
- 历史/profile 残留会让断言借旧状态通过：验收必须用干净实例（见 verify-ui.mjs 的随机端口方案）。
