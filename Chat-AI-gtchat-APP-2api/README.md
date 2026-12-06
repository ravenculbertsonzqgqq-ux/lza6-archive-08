# Chat AI (com.chat.gtp v2.9.9) → 2API 网关

把 Android 应用 **Chat AI / Ask Anything**（`com.chat.gtp`）逆向成一个 OpenAI 兼容的 HTTP 服务。

- 协议全还原：见 [`docs/ANALYSIS.md`](docs/ANALYSIS.md)
- 接 new-api：见 [`docs/NEW-API-INTEGRATION.md`](docs/NEW-API-INTEGRATION.md)

> ⚠️ **先说结论，别浪费你时间**：这个上游是**自研小模型**，输出质量远不如 GPT-4/Claude，
> 而且**限流是 10 请求/窗口/出口 IP**（不是按账号）。它能跑通、能并发、能接网关，
> 但**不适合当主力模型渠道**。详见分析报告第 7 节。

---

## 快速开始

```bash
pip install -r requirements.txt
python run.py
# → http://127.0.0.1:8907      demo 页
# → http://127.0.0.1:8907/docs Swagger
```

首次启动会自动用免验证发号路径建 1 个上游账号（`POOL_MIN_ACCOUNTS`）。

```bash
curl http://127.0.0.1:8907/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"gtchat-standard","stream":true,
       "messages":[{"role":"user","content":"你好"}]}'
```

流式（OpenAI 格式）：

```
data: {"id":"chatcmpl-…","choices":[{"delta":{"role":"assistant"}}]}
data: {"id":"chatcmpl-…","choices":[{"delta":{"content":"我是你的"}}]}
data: {"id":"chatcmpl-…","choices":[{"delta":{},"finish_reason":"stop"}]}
data: [DONE]
```

---

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/v1/chat/completions` | OpenAI 兼容，`stream` 真/假都支持 |
| GET | `/v1/models` | 返回 `gtchat-standard` |
| POST | `/v2/chat` | 原生接口：`{prompt, system, stream}` |
| GET | `/healthz` | 号池 + 配额状态（无需鉴权） |
| GET | `/admin/pool` | 同上（需 key） |
| POST | `/admin/pool/add` | 手动补一个上游账号 |
| GET | `/` | demo 页 |

---

## 配置（全环境变量，无硬编码）

| 变量 | 默认 | 说明 |
|---|---|---|
| `GATEWAY_HOST` / `GATEWAY_PORT` | `127.0.0.1` / `8907` | 监听地址 |
| `GATEWAY_KEY` | 空 | 设置后 `/v1/*` 需要 `Authorization: Bearer <key>` |
| `POOL_FILE` | `./data/pool.json` | 账号与 bot 槽位持久化 |
| `POOL_MIN_ACCOUNTS` | `1` | 启动时至少保有的上游账号数 |
| `POOL_MAX_ACCOUNTS` | `8` | 补号上限 |
| `RATE_MAX_WAIT` | `20` | 配额耗尽时最多替客户端等多久（秒），超时直接回 429 |
| `GTCHAT_ACTOR_ID` | `378` | 建 chatbot 必填的 actor |
| `GTCHAT_RETRIES` | `2` | 空响应/5xx 的重试次数 |
| `GTCHAT_STREAM_VERSION` | `v3` | 上游版本（v2 已下线） |

> **`POOL_MIN_ACCOUNTS` 调大不会提升吞吐**。上游限流按出口 IP 全局计算，
> 多开号只提升故障隔离能力。要超过 10 RPM 必须换出口 IP。

---

## 已内置的上游缺陷补偿

| 上游毛病 | 网关处理 |
|---|---|
| 偶发只回 `[DONE]` 的空响应（≈5%） | 未吐内容前换号重试，最多 `GTCHAT_RETRIES` 次 |
| 429 限流（10/窗口/IP） | 本地滑动窗口预限流，靠 `RateLimit-Remaining/Reset` 响应头实时校准；耗尽时回 429 + `Retry-After` |
| 连接抖动 / 5xx | 指数退避重试 |
| token 失效（401/403） | 移出号池并自动补号 |
| 尾部 `[HISTORY_ID:n]` 污染正文 | 流式解析层剥离 |
| 响应尾部多余换行 | 剥离后再交付 |
| 首 1–3 字符丢失 | **无法补偿**（信息已丢），见分析报告 5.3 |

---

## 压测结果（本机实测，2026-10-29）

环境：Windows 10，8 个上游账号，单出口 IP。

| 场景 | 并发 | 成功率 | TTFB p50/p95 | 总耗时 p50/p95 |
|---|---|---|---|---|
| 配额内 10 请求 | 5 | **10/10 (100%)** | 6896 / 8851 ms | 6898 / 8867 ms |
| 超配额 20 请求（网关自动等待窗口） | 10 | **20/20 (100%)** | 13797 / 28856 ms | 13802 / 28857 ms |
| 超配额 12 请求（`RATE_MAX_WAIT=0`，不等待） | 12 | 10/12 (83%) | — | — |

第三行是刻意关掉等待，用来验证限流契约：**恰好 10 个 200 + 2 个 429**，
429 响应带 `Retry-After: 54`，与上游 `RateLimit-Limit: 10` 完全一致。

```bash
python bench/loadtest.py -n 10 -c 5     # 配额内
python bench/loadtest.py -n 20 -c 10    # 超配额
```

原始数据落在 `benches/loadtest-*.json`。

**性能结论**：单出口 IP 的稳定吞吐约 **10 请求/分钟**。
延迟构成：上游推理 2–5 s（单发）+ 排队；并发 5 时 p50 抬到 ~7 s。
这不是网关瓶颈，是上游串行化 + 廉价推理。

---

## 目录

```
app/
  config.py     环境变量配置
  upstream.py   上游协议客户端（发号 / 建 bot / 流式对话）
  pool.py       号池 + 全局配额哨兵 RateGuard
  main.py       FastAPI 路由（OpenAI 兼容 + 原生 + 运维）
web/index.html  demo 页（单文件，无外部依赖）
bench/loadtest.py  压测脚本
docs/          分析报告 + new-api 对接指南
```

---

## 合规声明

本项目仅用于协议分析与互操作性研究。上游 `google-auth` 端点不校验第三方身份标识，
属于**上游自身的身份校验缺陷**；将其用于生产流量分发违反上游服务条款，
且存在冒用第三方身份标识的法律风险。自行评估后使用。
