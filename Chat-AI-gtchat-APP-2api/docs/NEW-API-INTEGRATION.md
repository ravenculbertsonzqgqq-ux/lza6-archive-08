# new-api 对接交接包 · Chat AI (com.chat.gtp) 2API

> 给"负责接 new-api 的那个会话"看的一份文档。看完就能接，不需要再读逆向报告。
> 逆向细节（协议/端点/缺陷）：`docs/ANALYSIS.md`

---

## 0. 一句话背景

把 Android App **Chat AI / Ask Anything**（`com.chat.gtp` v2.9.9）的上游接口封成了
**OpenAI 兼容 HTTP 服务**。new-api 只需把它当成一个"OpenAI 渠道"接入。

---

## 1. 先跑起来网关

```bash
cd chatai-gtp-2api
pip install -r requirements.txt
python run.py
```

默认监听 `127.0.0.1:8907`。跨机/容器访问时：

```bash
GATEWAY_HOST=0.0.0.0 GATEWAY_PORT=8907 GATEWAY_KEY=<随机串> python run.py
```

### 自检（必须全绿再接）

```bash
# 1) 号池就绪
curl -s http://<ip>:8907/healthz
# 期望: {"ok":true,"accounts":>=1,"rate_limit":10,"rate_remaining":N,"rate_reset_in":..}

# 2) OpenAI 兼容（非流式）
curl -s http://<ip>:8907/v1/chat/completions \
  -H 'Authorization: Bearer <GATEWAY_KEY>' \
  -H 'Content-Type: application/json' \
  -d '{"model":"gtchat-standard","messages":[{"role":"user","content":"hi"}]}'

# 3) 模型列表
curl -s http://<ip>:8907/v1/models -H 'Authorization: Bearer <GATEWAY_KEY>'
```

`ok:true` + `choices[0].message.content` 非空 → 可以接 new-api 了。

---

## 2. 渠道配置（照抄）

new-api 后台 → **渠道** → **添加渠道**：

| 字段 | 填什么 | 注意 |
|---|---|---|
| 类型 | `OpenAI` | 对应 `ChannelTypeOpenAI = 1` |
| 名称 | `ChatAI-gtchat` | 随便 |
| 密钥 | 网关的 `GATEWAY_KEY` | 网关没设 key 就填 `sk-local` 占位 |
| Base URL / 代理 | `http://<ip>:8907` | **绝对不要带 `/v1`**，new-api 自己会拼 `/v1/chat/completions` |
| 模型 | `gtchat-standard` | 就这一个 |
| 分组 | 单独建一个（如 `gtchat`） | 便于限流隔离 |

保存 → 点 **测试**。返回 200 即通路。

### 想用 `gpt-4o` 这类名字（可选）

渠道里的 **模型重定向**：

```json
{"gpt-4o": "gtchat-standard", "gpt-4o-mini": "gtchat-standard"}
```

⚠️ **不建议**。这个上游实际是自研小模型，映射成 `gpt-4o` 会让调用方误判输出质量。

### 也可以用 Custom 渠道（想保留原生字段时）

| 字段 | 值 |
|---|---|
| 类型 | `Custom`（`ChannelTypeCustom = 8`） |
| Base URL | `http://<ip>:8907/v2/chat` |

原生接口：`POST /v2/chat`，体 `{"prompt":"...","system":"...","stream":false}` → `{"text":"..."}`

---

## 3. 参数建议（重要，别用默认值）

| 项 | 建议 | 为什么 |
|---|---|---|
| 超时 | **180s** | 网关在配额耗尽时会替客户端等最多 20s，加上游推理 2–6s |
| 重试次数 | **1** 或 0 | 429 重试只会继续撞墙，没有意义 |
| 渠道权重 | 调低（如 1） | 它是 10 rpm 的小水管，别当主力 |
| 流式 | 可开 | 网关真流式转发，`stream:true` 已验证 |

**该渠道能支持的模型能力**：纯文本对话。**没有** function calling、没有 vision、
没有 `temperature`/`max_tokens` 的实际效果（上游不收这些参数，网关会忽略）。

---

## 4. 硬约束：必须提前接受

### 4.1 吞吐天花板 = 10 请求 / 窗口 / 出口 IP

上游限流**按出口 IP 全局计算，不按账号**（实测：两个不同 token 在同一 IP 交替并发 16 次
只成功 8 次）。所以：

- 单出口 IP 的稳定吞吐约 **10 RPM**
- **在 new-api 里加多个网关渠道不会提升吞吐**（只要它们共用同一出口 IP）
- 网关会本地预限流，超了直接回 `429 + Retry-After`，new-api 侧会记失败

要扩容**唯一**的办法：把网关部署到多个出口 IP（多实例 / 代理池），每个实例独立 10 RPM，
再在 new-api 里加多个渠道做负载均衡。

### 4.2 输出质量

上游是自研小模型，实测：

| 请求 | 返回 |
|---|---|
| `Count from 1 to 3.` | `One,,.` |
| `Reply with just: pong` | `Pong?` |
| `Say exactly: HELLO WORLD` | `LO WORLD?` |

结论：**不适合当主力模型渠道**，建议只挂在测试分组。

### 4.3 已知无法修复的缺陷

上游稳定**丢响应开头 1–3 个字符**（丢第一个词块）。App 客户端同样丢，说明是服务端问题，
网关无法补偿（信息已丢失）。如果调用方对输出完整性敏感，需要在上层提示。

---

## 5. 故障速查

| 现象 | 原因 | 处理 |
|---|---|---|
| `/healthz` `ok:false` / `accounts:0` | 自动发号失败 | 查网关日志，确认能访问 `ai.dataplazma.com` |
| 大量 `502 upstream rejected: 401` | token 全失效 | 删 `data/pool.json` 重启，自动重新发号 |
| `429 号池配额耗尽 Ns` | 撞上游 10/窗口 | 等 `Retry-After` 秒；或加出口 IP |
| 回复缺开头几个字 | 上游缺陷 4.3 | 无解 |
| 回复答非所问 | 上游就是小模型 | 无解 |
| new-api 渠道测试 404 | Base URL 多写了 `/v1` | 改成 `http://<ip>:8907` |
| new-api 渠道测试 401 | `GATEWAY_KEY` 对不上 | 两边一致，或网关不设 key 时随便填 |

---

## 6. 验收清单（交给对接会话逐条打勾）

- [ ] `curl /healthz` → `ok:true` 且 `accounts>=1`
- [ ] `curl /v1/chat/completions`（非流式）→ 返回 `choices[0].message.content`
- [ ] `curl /v1/chat/completions`（`stream:true`）→ 连续 `data: {...}` + 结尾 `data: [DONE]`
- [ ] `curl /v1/models` → 含 `gtchat-standard`
- [ ] new-api 添加 OpenAI 渠道 → 测试按钮返回 200
- [ ] new-api 用 `gtchat-standard` 发一次对话 → 有内容返回
- [ ] 连发 12 次 → 观察到 429 且带 `Retry-After`（这是**正确**行为，证明限流生效）
- [ ] 渠道权重已调低、重试次数已改为 1

---

## 7. 网关接口速查（给排查用）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/v1/chat/completions` | 有 key 则需 | OpenAI 兼容，stream 真/假 |
| GET | `/v1/models` | 同上 | `gtchat-standard` |
| POST | `/v2/chat` | 同上 | 原生 `{prompt,system,stream}` |
| GET | `/healthz` | 无 | 号池 + 配额（`rate_remaining` / `rate_reset_in`） |
| GET | `/admin/pool` | 同上 | 号池状态 |
| POST | `/admin/pool/add` | 同上 | 手动补一个上游账号 |
