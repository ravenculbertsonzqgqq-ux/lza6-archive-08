# 技能：验证矩阵与验收标准

## 适用
任何代码变更后的验证决策：跑什么、不跑什么、什么算过。

## 门槛数值（来自 policy.md，硬性）
| 项 | 阈值 |
|---|---|
| Lint / 类型 | `npm run lint`、`npm run typecheck` exit 0 |
| 构建 | `npm run build` exit 0；初始 JS gzip ≤118 kB、CSS gzip ≤16 kB |
| 单元/夹具 | Vitest 129 项全绿；lines 90 / functions 90 / branches 80 |
| E2E | `node .verify/verify-ui.mjs` 0 失败（107 项；含注册源拦截降级静默、风险画像分级/矩阵、netcoffee 降级契约、源健康状态行、足迹写入与清空、泄漏检测结算与 DNS 不可用标注） |
| SEO | `node .verify/seo-check.mjs` 16/16 |
| 线上 | `node .verify/online-check.mjs` 9/9；静态资产 200 |
| 文本对比度 | ≥ 4.5:1（渲染级 8 组×2 主题 + token 级 3 组×2 主题） |
| 无横向滚动 | 390px 与 1440px |
| reduced-motion | transition/animation ≤ 0.05s；地球不挂载 |

## 按风险选择最小验证集
| 变更 | 必跑 |
|---|---|
| 仅文档（.md） | 无需重跑 |
| CSS 令牌/颜色 | build + E2E（对比度断言会自动红） |
| 组件模板/逻辑 | lint + typecheck + test + build + 全量 E2E |
| lib/ipQuery、qqwry、batch | 单测 + build + 全量 E2E（批量语义由 runBatch 单测覆盖） |
| vite/部署配置 | build + push 后看 Actions + online-check |
| E2E 脚本自身 | 连跑两次（验证无 flaky） |
| 版本/发布相关 | 上述全量 + CI 实跑 + 部署 + 线上 + release 可访问 |

## 断言有效性规则（P0/P1 事故教训）
1. 每条断言必须能回答：功能坏掉时它怎么失败；
2. 禁止用"上一次查询的旧值"当期望值——必须要求状态变化（before 值比对）；
3. 禁止依赖外部实例/残留 localStorage 的状态——验收实例必须自持（随机端口+全新 profile）；
4. `document.fonts.check()` 不会为未注册字体返回 false——用 FontFace 枚举 + status==='loaded'；
5. 表行断言排除空态行（查 `.tag` 单元格，不数 `tr`）；批量行数断言同理，失败项也产出行，必须另测成功语义；
6. 3D/spring 断言：先 `scrollIntoView({ block: 'center' })`，再派发真实鼠标事件，轮询 transform 变化（≤2s），不要固定 sleep；
7. 设备能力用事件属性（`pointerType`），不要用 headless 下不可靠的 `(hover:hover)+(pointer:fine)`；
8. reduced-motion 的 CSS 过渡断言有效；运行中动画断言在稳态下接近恒真，改交互后需重新评估。

## 证据
每次验证把命令+结果写入 `.agent/memory/tested-scope.md`；「通过」必须有当次运行的输出，不许复述旧结果。
