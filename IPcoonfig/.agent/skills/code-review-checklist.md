# 技能：代码审查清单（本项目实战版）

## 适用
任何对 src/ 或 .verify/ 的变更提交前的自查，或派发独立 reviewer 时的审查维度。

## 必查项（按本项目高发缺陷排序）

### 1. 状态机与入口守卫
- loading 守卫只能在入口层（doSearch/queryMyIp），主体 runQuery 不得再判断；
- 两个入口互调时检查"先置 loading 再调入口"的短路模式（v1「我的 IP」P0 事故原型）；
- 每个入口各自 finally 释放 loading，不依赖被调方。

### 2. 异步竞态
- 任何 `.then` 回调写入共享 ref 前，必须校验"是否仍是最后一次请求"（序号或身份比对）；
- reverseGeocode 类慢接口：序号守卫（seq === querySeq），不是 IP 比对（窄窗口失效）。

### 3. 断言质量（.verify/）
- 等待条件必须要求状态变化，不能是恒定成立的旧值；
- 涉及实例归属：随机调试端口 + DevToolsActivePort，检查无硬编码端口；
- 字体/元素存在性断言用不会恒真的 API。

### 4. 网络
- 所有 fetch 带超时（第三方 10s；qqwry.dat 27.5MB 用 120s），`grep fetch(` 与 `AbortSignal.timeout` 数量对得上；
- 不得设置 User-Agent（Fetch 规范禁止，静默丢弃）；
- 重试策略：超时类错误直接降级，不无条件重试。

### 5. 存储与用户数据
- localStorage 读取：JSON.parse + 类型校验（Array.isArray）+ try/catch；
- 写入：独立 try/catch，失败不打断业务（隐私模式）。

### 6. 样式与可访问性
- 新颜色必须同时检查亮/暗背景（渲染级 + token 级对比度 ≥4.5）；
- 焦点样式 accent 边框 + 光环；Tab 键盘可到达；
- 动态区域 aria-live；表格 scope="col"；reduced-motion 覆盖。

### 7. 安全
- popup/innerHTML 拼接必须经 escapeHtml（& < > " '）；
- 无 v-html；深链参数经 URLSearchParams；
- JWT 只读 exp 不验签（客户端无需，服务端校验）。

## 严重级定义
阻塞：功能不可用、数据错乱、竞态覆盖、验证造假。
需改：边界未处理、类型 any 扩散、命名不清。
建议：clippy 级优化、文档措辞。

## 输出格式
Summary / Critical Issues (file:line + 失败场景) / Required Changes / Suggestions / Verdict(3 档)。
