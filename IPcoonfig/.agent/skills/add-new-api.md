# 技能：新增数据源 / API 接入

## 适用
为 IPcoonfig 增加或替换查询数据源（如新增 ipinfo.io、替换 antping 主源）。

## 前置
1. 读 `.agent/memory/decisions.md` 与 `known-issues.md`，确认不是已否决方案；
2. 读 `src/lib/types.ts`（IpInfo 契约）与 `src/lib/ipQuery.ts`（现有合并策略）；
3. 查 `docs/antping-api.md` 了解现有主源的鉴权与响应形状。

## 步骤
1. 浏览器 DevTools 抓目标源的真实请求/响应，记录 CORS（Access-Control-Allow-Origin 是否放行、预检头）；
2. 写 `fetch<Source>(target): Promise<IpInfo>`：所有 fetch 必须带 `AbortSignal.timeout(10_000)`；
3. 接入 `queryIp`：主源走 try/catch 链，兜底源并入 `Promise.allSettled` 合并逻辑；`source` 字段与 `notes` 降级说明必须准确；
4. 更新 `IpInfo['source']` 联合类型（types.ts）；
5. 安全字段（security 数组）沿用 SecurityEntry 形状，不要新造结构；
6. 在 E2E 错误态场景之后加一条真实查询断言（用真实可达 IP，验证该源单独可用）。

## 验收
- `npm run build` 绿；`node .verify/verify-ui.mjs` 全绿；
- 断网或源失败时页面显示兜底合并结果与 notes，不是白屏/永久 loading；
- README 数据源表同步更新。

## 回滚
数据源接入是加法：revert 对应提交即回滚，无需数据迁移。

## 常见坑
- ip-api.com 仅 http：https 页面必须跳过，静默降级不是 bug；
- 响应 body 是 any——字段拿不到的边界值要 `toNum`/兜底，不要直接断言；
- 匿名接口有频控：禁止在 E2E 里对第三方源做并发压测。

## v3.3.0 实战补充（2026-12-02）

### CORS 实测是采纳的硬前提
任何候选源在登记前必须 `curl -s <url> -H "Origin: https://lza6.github.io" -D -` 实测响应头：
- `Access-Control-Allow-Origin: *`（或回显 Origin）且响应可解析出目标字段才可采纳；
- 本轮实测淘汰：myip.com / seeip（无 CORS 头）、ip.sb（403）；ipapi.co（CORS 放行但限流严格，只可作末端兜底，限流响应按失败处理）。
- 全部候选源与实测结果记录在 evidence/ 对应版本 JSON，禁止凭「文档说有 CORS」采纳。

### 降级契约：不可用 ≠ 凑分
数据源缺失/超时/限流时，UI 必须明确呈现「不可用/无法判断」，禁止用默认值、0 分或其他源分数代替。
参考实现：`lib/risk.ts`（画像不可用文案）、`LeakTest.vue`（STUN 无结果=无法判断，不显示「安全」）。

### 源表驱动 + 校验 + 交叉验证（取号类接入）
同一信息多源可取时用源表结构（参考 `lib/myIp.ts`）：
- 源表 `{id,label,run}`；`run` 抛错 = 该源失败，链不中止；
- 每源结果过 IP 字面量校验（`isIpLiteral`），非法即跳过；
- 首候选后至多 2 源交叉验证，共识优先；无共识返回首候选并标记 `verified:false`（不阻塞，不抛错）；
- 总预算 + 单源超时双层约束，防止长尾源拖死交互。

### 浏览器专属 API 的可测性设计
`RTCPeerConnection` 这类 node 环境不存在的 API，模块暴露 `opts.rtc` 注入点（`lib/webrtc.ts`），
测试用 Fake 类编排成功/超时/异常/桩缺 API 各路径，把「结算必 close()」等资源纪律变成断言；
否则新模块会把覆盖率拖破阈值，而调低阈值属于削弱门禁（禁止）。

### 新模块进仓的三件套
新增 lib 模块必须同步：① 单测（含失败/边界路径）；② 若涉及外部源，E2E 至少一条真实网络断言（含降级态）；③ types.ts 契约字段 + README 目录/数据源表 + test_ledger 接缝行。缺一不可。
