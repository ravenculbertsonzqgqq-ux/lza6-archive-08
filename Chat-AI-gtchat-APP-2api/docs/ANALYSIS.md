# Chat AI (com.chat.gtp) v2.9.9 逆向分析报告

> 目标 APK：`chat-ai-ask-anything-v2-9-9-mod-apkvision.apk`（48.9 MB，ApkVision 修改版）
> 分析日期：2026-10-29
> 结论等级标注：`已验证`（真实运行观察）/ `静态确认`（读代码确认）/ `合理推断` / `待验证`

---

## 1. 应用画像（已验证）

| 项 | 值 |
|---|---|
| 包名 | `com.chat.gtp` |
| versionName / code | `2.9.9` / `42` |
| minSdk / targetSdk | 23 / 34 |
| 体积 / dex | 48.9 MB / 9 个 dex |
| ABI | arm64-v8a, armeabi-v7a |
| 壳 | **无壳**。dex 完整可读，类名/包名未混淆（`com.chat.gtp.ui.chat.ChatGptViewModel` 等原名保留） |
| 额外 so | `libSignatureKiller.so`（mod 注入的签名校验绕过，非原厂） |
| 技术栈 | Kotlin、Retrofit2 + OkHttp + Gson + RxJava2、ObjectBox、Room、CameraX、Adapty（订阅）、Firebase、Amazon Polly（TTS 预签名 + Cognito）、ML Kit |
| 厂商标识 | 官网 `gtchat.ai`、公司 `eleventhirteen.co`、客服 `help@gtchat.ai` |

`libSignatureKiller.so` 说明：ApkVision 的 mod 版重签名后需要绕过原厂签名校验，与本项目无关，但意味着**该 APK 的 API 行为与官方包一致**（签名校验只影响启动，不影响协议）。

---

## 2. 后端拓扑（静态确认 + 已验证）

```
com/chat/gtp/webservice/data/RestService.kt
    URL        = https://ai.dataplazma.com/        ← 主 API
    URL_VERSION= api/v2/                            ← 已下线
    BASE_URL   = https://ai.dataplazma.com/
    ELEVEN_LAB_URL = https://elevenlabs.dataplazma.com/  ← ElevenLabs TTS 代理
```

五个 OkHttp 客户端变体，差别只在拦截器：

| 客户端 | 拦截器 | 用途 |
|---|---|---|
| `okHttpClient` | `BasicAuthInterceptor` | v2 老接口（已 401） |
| `okHttpClientV3` | `BasicAuthV3Interceptor` | **v3 主接口** |
| `okHttpClientStream` | `ChunksInterceptor` + `BasicAuthInterceptorStream` | 流式 |
| `okHttpClientStreamV2` | `ChunksInterceptor` + `BasicAuthInterceptor` | 流式 v2 |
| `okHttpClientElevenLab` | `ElevenLabAuthInterceptor` | TTS |

`BasicAuthV3Interceptor` 核心（`BasicAuthV3Interceptor.java:33-52`）：

```java
String accessToken = userData.getAccessToken();
if (accessToken != null && accessToken.length() != 0)
    builder.addHeader("Authorization", "Bearer " + accessToken);
```

**没有任何签名、设备指纹、时间戳校验** —— 纯 Bearer Token。这是整个 2API 方案成立的前提。

---

## 3. 鉴权链与发号路径（已验证）

### 3.1 正常链路

```
POST /api/v3/auth/register            (form: first_name,last_name,email,password)
    → 201 UserData{ is_confirmed: false }   ← 不含 access_token
POST /api/v3/auth/send-confirmation-code (form: email) → {"status":"ok"}
POST /api/v3/auth/confirm-email       (form: email, code) → UserData{ access_token }
POST /api/v3/auth/login               (JSON: email,password) → UserData{ access_token }
```

**实测：`is_confirmed=false` 时 login 返回 200 但响应里没有 `access_token`** —— 邮箱验证是硬门槛。
测试用两个临时邮箱服务的域名（`<tmpmail-domain-a>`、`<tmpmail-domain-b>`）注册后，`send-confirmation-code`
稳定返回 `{"status":"ok"}` 但**验证码邮件从未送达**（等待 72s + 多次轮询无果）。`待验证`：需要自建域名邮箱才能走通。

### 3.2 关键缺陷：google-auth 完全不校验社交凭证

```
POST /api/v3/auth/google-auth        (form: first_name,last_name,email,google_identifier)
    → 200 UserData{ is_confirmed: true, access_token: "<HS256 JWT>" }
```

客户端只需自报一个 `google_identifier`（任意数字串）。服务端**不校验它是否来自真实 Google ID token**，
并且**直接把 `is_confirmed` 置为 true 下发 access_token**。

实测：用一个随机 21 位数字 + 任意格式合法邮箱，立刻拿到可用 token，无需收信。
这是整条链路上唯一的零人工环节，也是本网关号池的发号来源。

> 这是上游的**身份校验缺陷**，不是我们构造的绕过技巧 —— 客户端本来就只发这个字段。

### 3.3 Token 形态（已验证）

HS256 JWT，payload 实测：

```json
{"id":<user_id>,"first_name":"Ga","last_name":"Probe","nickname":null,
 "email":"<test>@<tmp-domain>","image_url":null,"os":"ios",
 "is_confirmed":true,"iat":<unix_ts>}
```

**注意：没有 `exp` 字段** —— JWT 本身不过期（服务端是否有其它踢出逻辑 `待验证`）。
`os` 字段固定为 `ios`，说明服务端不区分平台。

---

## 4. 端点全表（静态确认，来自 `IService.java` 的 Retrofit 注解）

### 认证 `/api/v3/auth/*`
| 方法 | 路径 | 编码 | 说明 |
|---|---|---|---|
| POST | `auth/register` | form | 注册，返回无 token |
| POST | `auth/send-confirmation-code` | form | 发送验证码 |
| POST | `auth/confirm-email` | form | 校验验证码 → 发 token |
| POST | `auth/login` | JSON | 登录 |
| POST | `auth/google-auth` | form | **免验证发号入口** |
| POST | `auth/password-recovery-request` | form | 找回密码 |
| POST | `auth/set-new-password` | form | 重置密码 |
| PATCH | `auth/update` / `auth/update-account` | form | 改资料 |
| DELETE | `auth/delete` | — | 注销账号 |

### 对话
| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v3/completions-stream?is_subscribed=0` | **唯一存活的对话入口**（JSON 体） |
| POST | `/api/{version}/completions-stream` | 版本为路径参数，`v2` 已 401，`v3` 可用 |
| POST | `/api/v3/multichats/{id}/completion-stream` | 多人物对话 |
| POST | `/api/v2/completions` | **已下线**，实测 404 |
| POST | `/api/v2/completions-stream` | **已下线**，实测 401 |

### 会话容器 / 历史 / 其它
`/api/v3/chat/chatbots`（GET/POST/PATCH/DELETE）、`/api/v3/chat/chatbots/{id}/history`、
`history/bulk`、`history/clear`、`/api/v3/multichats/...`、`/api/v3/chat/actors`（角色/Lora 预设）、
`/api/v3/chat/sequence`、`/api/v3/chat/shortcuts`、`/api/v3/upload`（multipart）、
`/api/v3/voiceover/settings|update-balance`、
`/api/v1/reference`（**免鉴权**，返回 app 配置/文案）、
`/api/v2/articles`（帮助文档）、`elevenlabs/v1/*`（TTS）。

---

## 5. 对话协议（已验证）

### 5.1 没有"模型"概念

`MessageReq` 的全部字段（`models/reqModel/MessageReq.java`）：

```json
{"chatbot_id": 1997370, "prompt": "…", "actor": "…", "prefix": "…", "suffix": "…", "actor_id": "…"}
```

**没有 model / temperature / max_tokens / messages**。模型由服务端固定分配，
客户端只能通过 `POST /api/v3/chat/chatbots` 建容器时传 `prompt_prefix`（= system prompt）。

`CreateChatBotReq`：`{name, prompt_prefix, actor_id, shortcut_id}`，其中 `actor_id` **必填且必须是数字**
（传 `null` 返回 `422 "actor_id" must be a number`）。`actor_id: 378` 是默认角色（Selena 预设），实测可用。

### 5.2 流式格式：宣称 SSE，实际是裸文本

```
Content-Type: text/event-stream; charset=utf-8
Content-Type 撒谎：没有 data: 前缀，没有 event:，没有 id:
```

实测原始字节（`我在用中文问"你是谁"` 的响应）：

```
e68891 e698af e4bda0 e79a84 e8999a e68b9f e58aa9 e6898b e38082  "我是你的虚拟助手。"
5b444f4e455d20 0a0a                                           "[DONE] \n\n"
5b484953544f52595f49443a31373032323931395d200a0a              "[HISTORY_ID:17022919] \n\n"
```

- 正文 = 裸文本增量
- `[DONE]` 终止
- 尾部 `[HISTORY_ID:<id>]` 供客户端同步服务端历史（App 里会 strip 掉再展示）

### 5.3 上游缺陷：首部字符丢失（已验证，稳定复现）

| 请求 | 实际响应 |
|---|---|
| `Say exactly: HELLO WORLD` | `LO WORLD?` ← 丢 2 字符 |
| `Say exactly one word: PONG` | `ONG` ← 丢 1 字符 |
| `Count from 1 to 3.` | `, two, three.` ← 丢 3 字符 |

丢的是**开头的一个词块**，不是随机丢字节。客户端 App 也会丢（`ChunksInterceptor` 直接转发），
说明问题在服务端。**网关无法补偿**（信息已丢失），只能在上层容忍。

### 5.4 模型质量（已验证）

这是本方案最大的价值约束。实测输出：

| Prompt | 响应 |
|---|---|
| `Say hello in exactly 5 words.` | `,s How are you?` |
| `Count from 1 to 3.` | `One,,.` / `One,, three.` |
| `Reply with just: pong` | `Pong?` |
| `Summarize: The quick brown fox jumps over the lazy dog.` ×20 | `The quick brown fox repeatedly jumps over the dog.` |

结论（合理推断）：上游是**自研/廉价小模型**，不是 GPT-4/Claude 级别。`is_subscribed=1` 与 `0` 无差异。
`prompt_prefix` 能生效（设为"只回 PONG"时确实只回 ONG），但模型对指令的服从度很低。

---

## 6. 限流与配额（已验证，定量）

### 6.1 按出口 IP 的全局滑动窗口，10 请求/窗口

```
HTTP/1.1 429 Too Many Requests
RateLimit-Limit: 10
RateLimit-Remaining: 0
RateLimit-Reset: 4
Retry-After: 60
{"message":"Request limit exceeded. Please try again in a minute."}
```

**200 响应同样带 `RateLimit-Remaining` / `RateLimit-Reset`**，可实时校准。
`RateLimit-Reset` 是"距窗口重置还有几秒"。

### 6.2 关键对照实验：限流不是按号，是按 IP

| 实验 | 结果 |
|---|---|
| 单 token 顺序发 25 次（间隔≈2.5s） | 25/25 全部 200 |
| 单 token 并发 6 | 6/6 全部 200 |
| 单 token 并发 12 | 5×200 + 7×429 |
| **两个不同 token（同出口 IP）交替并发 16 次** | **8×200 + 8×429** |

若按 token 计（10/token），两号并发 16 次应全部 200。实测只成功 8 次，
恰好等于 `10 - 2`（此前建了 2 个 bot 消耗 2 次配额）。

**结论：号池在同一出口 IP 下不会扩容。** 多开号只对"故障隔离"有效。

### 6.3 配额消耗范围

建 bot、建账号（`google-auth`）、流式对话**共享同一个 10 次窗口**。

### 6.4 未见每日总量限制

单账号累计 60+ 次请求后仍正常，未见日额度字段。`待验证`：长时间跑是否触发风控。

---

## 7. 可行性判定

| 维度 | 结论 |
|---|---|
| 协议可复现性 | **高**。纯 HTTP + Bearer，无签名/无设备指纹/无证书绑定 |
| 发号成本 | **零**。`google-auth` 免验证，无需邮箱基础设施 |
| 模型能力 | **低**。自研小模型，丢首词、答非所问，不能当 GPT 替代品 |
| 吞吐天花板 | **10 req / 窗口 / 出口 IP**。单 IP 约 10 RPM，多出口才能线性扩 |
| 运营风险 | 中高。违反上游 ToS；伪造 `google_identifier` 属于冒用第三方身份标识 |

**适用场景**：教学/研究性质的多账号代理网关原型；内部低流量实验。
**不适用场景**：拿它冒充 GPT-4 对外售卖（模型质量会立刻暴露）。

---

## 8. 未验证项（诚实标注）

| 项 | 原因 |
|---|---|
| `confirm-email` 真实验证码流程 | 临时邮箱收不到上游邮件，需自建域名 catch-all |
| Adapty 订阅 / `original_transaction_id` 提权 | 涉及真实付费，红线内不做 |
| ElevenLabs TTS 代理 `/v1/text-to-speech/{voice_id}` | 需订阅，且 `ElevenLabAuthInterceptor` 另需凭证 |
| Amazon Polly TTS（Cognito 预签名） | 同上 |
| `/api/v3/upload` 多模态上传 | 未测 |
| 单账号长期（>24h）可用性与风控 | 时间不够 |
| JWT 是否服务端可撤销 | 无黑名单接口证据 |
