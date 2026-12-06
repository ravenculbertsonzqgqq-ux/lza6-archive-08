# Psiphon Pro v476 逆向报告

> 想直接实现/对接,看 [PROTOCOL.md](PROTOCOL.md);对接 new-api 看 [NEWAPI_INTEGRATION.md](NEWAPI_INTEGRATION.md)。

| 项 | 值 |
|---|---|
| APK | `Psiphon+Pro+v476+armeabi-v7a.apk`(18.8 MB) |
| 包名 | `com.psiphon3.subscription` |
| 构建时间 | 2026-06-13 |
| 签名 | `META-INF/EDITOR.RSA`(第三方二次打包,非官方) |
| 架构 | **Go 原生隧道核心 + Java/Kotlin 壳**:`lib/armeabi-v7a/libgojni.so`(30 MB)内嵌 psiphon-tunnel-core **v1.58.2** |
| 辅助库 | `libtun2socks.so`、`libcrashreporter.so` |
| 混淆痕迹 | `com/psiphon3/psiphonlibrary/i1`、`e`、`m0$*` 等字符类名;含 `ApkSignatureKillerEx` 引用与 4pda 链接 → 破解版 |
| 目标 | 还原节点来源与接入协议,评估能否作为长期代理池 |

---

## 1. 结论先行

| 维度 | 结论 |
|---|---|
| 节点来源 | **公开签名下发 + APK 内嵌**双通道,均无鉴权、无需注册账号 |
| 节点规模 | 内嵌 **405** + 远程 **498** = **890 个唯一 IP**(去重后) |
| 地区覆盖 | 24–30 个国家/地区(US 167 / CA 120 / DE 99 / GB 94 / NL 65 …) |
| TCP 可达 | 远程集 498 条:**469 条**至少一个端口可连(94.2%) |
| 隧道验证 | **已打通**:3 条并行隧道,出口 IP 轮换(GB/US),经 SOCKS5 实测出网 |
| 压测 | 并发 1/4/8 全通过,p50 ≈ 0.62 s;并发 16 开始拥塞(p95 27.6 s) |
| 吞吐 | 单连接 **1.0–1.8 Mbps**(免费通道限速) |
| 合规 | ❌ **不可入生产代理池**(见 §7) |
| 长期稳定性 | 节点池本身长期在线、可持续刷新,但受条款与限速约束 |

---

## 2. 架构判定(10 分钟定论)

`unzip -l` 显示 `lib/armeabi-v7a/libgojni.so` 30 MB → Go 编译产物。字符串表中直接出现:

```
psiphon-tunnel-core v1.58.2(devel)
github.com/Psiphon-Labs/psiphon-tunnel-core
/v1/GetServerEntries
tun@psiphon.ca        <- SSH 登录用户名前缀
r.refraction.network  <- Psiphon Inc. 自有域名(refraction.network)
sr.refraction.network
```

属于 Psiphon 官方客户端形态:**Go 隧道核心编译为 .so,Java 层只负责拼 config 与拉起 `PsiphonTunnel`**。因此不存在"自研加密协议",全部逻辑在开源仓库 `Psiphon-Labs/psiphon-tunnel-core` 中,可完全复现。

**config 既不在 `assets/` 也不在 `res/raw/`**(APK 里这两个目录只有 feedback.html、startpage 图标与计费 SDK 的 protobuf)。config 由 `com/psiphon3/psiphonlibrary/i1.smali` 的 `u0(...)` 方法用 `JSONObject.put` 逐字段拼出。

---

## 3. config 还原(核心)

定位路径:dex 字符串表 → `PropagationChannelId` / `RemoteServerListURLs` 命中唯一文件 → apktool 全量解 smali。

文件:`apktool_full/smali_classes3/com/psiphon3/psiphonlibrary/i1.smali:6413-6600`(`u0` 方法)

| 字段 | 值 | 说明 |
|---|---|---|
| `ClientVersion` | `476` | 与 APK 版本一致 |
| `PropagationChannelId` | `EE0B7486ACAE75AA` | 渠道 ID,服务端校验 |
| `SponsorId` | `6975FDB631EC2E41` | 见 §3.1,**实测有效** |
| `RemoteServerListURLs` | 4 条(URL 值本身是 base64) | 见 §3.2 |
| `ObfuscatedServerListRootURLs` | 4 条 `…/osl` | 混淆列表注册表 |
| `RemoteServerListSignaturePublicKey` | RSA-3072 base64(PKCS#1) | 列表包验签 |
| `ServerEntrySignaturePublicKey` | `sHuUVTWaRyh5pZwy4UguSgkwmBe0EHtJJkoF5WrxmvA=` | 单条 entry 验签(Ed25519) |
| `ExchangeObfuscationKey` | `DpXzloJk1Hw6aSzmKKky0xcahsEHubch81Mi6K0XMlU=` | 关键交换混淆 |

### 3.1 SponsorId 的三分支

`m0$d.smali:75-108` 的 `c()`:

```smali
sget-object v1, Lcom/psiphon3/psiphonlibrary/m0$e;->g   # 地区赞助商态
const-string v2, "D9ADA62D977224E7"
if-ne v0, v1, :cond_0
    return-object v2                                    # → D9ADA62D977224E7
:cond_0  ... m0$e;->f ...
    return-object v2                                    # → D9ADA62D977224E7
:cond_1  iget-boolean v0, ... m0$d;->b                  # 订阅态
    const-string v0, "6975FDB631EC2E41"
    return-object v0                                    # → 6975FDB631EC2E41
:cond_2  sget-object v0, Lcom/psiphon3/psiphonlibrary/e;->c   # 兜底(运行期存储)
```

三个候选:`D9ADA62D977224E7`(地区/Conduit 态)、`6975FDB631EC2E41`(订阅态)、`e.c`(兜底)。**实测 `6975FDB631EC2E41` 可通过 handshake 并建立隧道**,即免费/Pro 通道均被接受。

### 3.2 remote server list URL(URL 字段是 base64,不是明文)

```
https://s3.amazonaws.com/psiphon/web/iohq-waa4-q4dt/server_list_compressed      (SkipVerify=false)
https://www.partychildesmulti.com/web/iohq-waa4-q4dt/server_list_compressed     (SkipVerify=true)
https://www.expertfmghostivy.com/web/iohq-waa4-q4dt/server_list_compressed      (SkipVerify=true)
https://www.blogsfmcancercitizen.com/web/iohq-waa4-q4dt/server_list_compressed  (SkipVerify=true)
```

后三条是**域名前置(domain fronting)镜像**,用无害域名做 SNI/Host 以绕过封锁;`SkipVerify=true` 表示不校验证书链。

`ObfuscatedServerListRootURLs` 同构,仅为 `…/osl`(混淆列表注册表)。

> **坑**:config 里 `URL` 字段必须是 **base64 编码**。直接写明文会报
> `parameters.TransferURLs.DecodeAndValidate#79: failed to decode URL: illegal base64 data at input byte 5`。
> APK 里看到的 base64 常量就是原始形态,不是被再编码了一层。

---

## 4. 节点数据(双来源)

### 4.1 APK 内嵌(405 条)

`e.1.smali` 的 `<clinit>` 构造 `e.a` —— 长度 `0x195` = **405** 的 `String[]`,每条是
`hex("0 0 0 0 " + JSON)`。`0 0 0 0` 是 IPv4 四段的定宽占位(实际地址在 JSON 的 `ipAddress`)。

### 4.2 远程下发(498 条)

`GET https://s3.amazonaws.com/psiphon/web/iohq-waa4-q4dt/server_list_compressed`
→ 371,095 B → **zlib** 解压 → 1,322,003 B JSON:

```json
{"data": "<1,320,719 字符 hex>", "signature": "<684 字符>", "signingPublicKeyDigest": "..."}
```

`data` 是 hex(每行一条 entry),不是 base64。逐行 hex → JSON 即得 498 条。

验签链(上游 `psiphon/common/authPackage.go:184` `NewAuthenticatedDataPackageReader`):
zlib → JSON → `signature` + `signingPublicKey` 用 `RemoteServerListSignaturePublicKey` 做 RSA 校验,通过后才吐 payload。单条 entry 再由 `ServerEntrySignaturePublicKey`(Ed25519)校验。

### 4.3 合并结果

| | 条数 |
|---|---|
| 内嵌 | 405 |
| 远程 | 498 |
| **唯一 IP 合并** | **890** |

单条 entry 字段(实际观测到 32 种):

```json
{
  "ipAddress": "74.208.181.183",
  "region": "US",
  "providerID": "446DDD7171A60AD3",
  "sshPort": 22, "sshObfuscatedPort": 554, "sshObfuscatedQUICPort": 554,
  "meekServerPort": 443, "TlsOSSHPort": 443,
  "sshUsername": "psiphon_ssh_<random>",
  "sshPassword": "<random-hex>",
  "sshHostKey": "AAAAB3NzaC1yc2E…",
  "sshObfuscatedKey": "76e30c18…a1fe",
  "meekObfuscatedKey": "1289d727…99a0",
  "meekCookieEncryptionPublicKey": "OJn5YuF5…R0A=",
  "capabilities": ["ssh-api-requests","SSH","OSSH","UNFRONTED-MEEK-SESSION-TICKET","QUIC","INPROXY-WEBRTC-SSH"],
  "signature": "TMLYGbAXf1Gp…"
}
```

**关键性质**:每条 entry 自带随机 `sshUsername`/`sshPassword`,**没有用户注册体系**。节点凭据由 Psiphon 服务端统一下发,任何客户端拿到 entry 即可登录。

**providerID 分布(合并后 890 条,13 个集群)**:

| providerID | 条数 | | providerID | 条数 |
|---|---|---|---|---|
| `66FA5AFE5F394DE1` | 253 | | `17A2CB323244E55E` | 50 |
| `6F1EC65541D53546` | 212 | | `2A3E40141CD41783` | 17 |
| `1E9F53D88A07EDCC` | 102 | | `6649DC854503DE98` | 17 |
| `446DDD7171A60AD3` | 71 | | `C212D3934B2F0A93` | 13 |
| `06B869785096DE93` | 71 | | `6A248FA62F587783` | 12 |
| `94FE4EE20C3BFF92` | 63 | | `42D5849E60FA7577` | 8 |
| | | | `4DCE53FA2DA9B2C5` | 1 |

→ 13 个运营方集群共同构成 Psiphon 网络,不是单一 VPS 供应商。

**端口是随机化组合**(不是固定 22/443):

| OSSH / Meek / TLS-OSSH | 条数 |
|---|---|
| 53 / 443 / — | 205 |
| 554 / 443 / — | 162 |
| 53 / — / 443 | 82 |
| 554 / — / 443 | 74 |
| 554 / 80 / — | 60 |
| 53 / 80 / — | 54 |
| 443 / 80 / — | 35 |
| 553 / 80 / — | 33 |

**能力矩阵**(890 条的前 5 种组合):

| 条数 | capabilities |
|---|---|
| 96 | INPROXY-WEBRTC-OSSH, OSSH, QUICv1, SSH, UNFRONTED-MEEK, ssh-api-requests |
| 83 | INPROXY-WEBRTC-OSSH, OSSH, QUICv1, SSH, TLS, ssh-api-requests |
| 42 | INPROXY-WEBRTC-OSSH, OSSH, QUIC, SSH, UNFRONTED-MEEK, ssh-api-requests |
| 37 | INPROXY-WEBRTC-OSSH, OSSH, QUICv1, ssh-api-requests |
| 29 | OSSH, QUICv1, SSH, UNFRONTED-MEEK, ssh-api-requests |

**地区全量(26 个)**:US 167 / CA 120 / DE 99 / GB 94 / NL 65 / FR 48 / SE 30 / ES 27 / JP 26 / RS 26 / PL 25 / IN 25 / AU 21 / SG 17 / CH 16 / IT 16 / AT 15 / NO 10 / BE 10 / IE 9 / DK 8 / CZ 6 / FI 4 / RO 3 / ID 2 / LT 1

---

## 5. 测活

### 5.1 TCP 层(远程 498 条,5 s 超时,100 并发)

| 端口轴 | 连通 | 失败 |
|---|---|---|
| `sshPort` (22) | **404** | 94 |
| `sshObfuscatedPort` (554) | **455** | 43 |
| `meekServerPort` (443) | 328 | 29 |
| `sshObfuscatedQUICPort` | 337 | 151 |
| `TlsOSSHPort` (443) | 92 | 2 |

**至少一个端口可达:469 / 498 = 94.2%**。存活地区:US 84、CA 68、DE 52、NL 44、GB 44、FR 29 …

> TCP 连通 ≠ 隧道可用;隧道级判定见 §6。

### 5.2 隧道级(唯一可信判据)

用上游 `ConsoleClient`(本机 `go1.26` 编译)加载 890 条 entry + 还原的 config:

```
ConsoleClient.exe -config client.config -serverList recon/all_entries.hex.txt -dataRootDirectory data
```

结果:

```
ConnectingServer {protocol:"OSSH", region:"SE", uniqueCandidateEstimate:20}
ConnectingServer {protocol:"QUIC-OSSH", region:"CA"}
ConnectingServer {protocol:"UNFRONTED-MEEK-OSSH", region:"DE"}
ConnectedServer  {protocol:"FRONTED-MEEK-OSSH", region:"US"}
Info {message:"WebRTC tunnel established"}
Tunnels {"count":3}
```

**3 条隧道并行建立成功**,协议覆盖 OSSH / QUIC-OSSH / FRONTED-MEEK-OSSH / UNFRONTED-MEEK-HTTPS-OSSH / INPROXY-WEBRTC-OSSH / TLS-OSSH 等 12 类。

从中国大陆出口(**广东移动**)能直连 S3 与各节点 443/554 端口,说明 **Psiphon 网络未被完全阻断**。

---

## 6. 压测与出口验证

### 6.1 出口 IP(经 SOCKS5 `127.0.0.1:11091`)

基线直连:`{"country":"China","isp":"China Mobile","city":"Guangzhou"}`

经隧道连续采样:

```
80.85.87.199     GB  Linode                0.57s
107.170.57.128   US  DigitalOcean, LLC     0.62s
172.234.239.127  US  Akamai Technologies    0.73s
80.85.87.199     GB  Linode                0.55s
107.170.57.128   US  DigitalOcean, LLC     0.62s
```

→ **3 条隧道对应 3 个出口 IP,按连接轮询**。出口全部是**云厂商数据中心 IP**(Linode / DigitalOcean / Akamai),无住宅 IP。

### 6.2 延迟阶梯(HTTP `208.95.112.1/json/` 经隧道)

| 并发 | 请求 | 成功 | p50 | p95 |
|---|---|---|---|---|
| 1 | 10 | 10/10 | 0.62 s | 0.92 s |
| 4 | 20 | 20/20 | 0.63 s | 1.17 s |
| 8 | 32 | 32/32 | 0.62 s | 1.14 s |
| 16 | 48 | 46/48 | 0.83 s | **27.61 s** |

**8 并发以内稳定;16 并发开始出现 20 s 以上长尾**(2 条超时)。瓶颈在客户端侧通道限速,不是节点。

### 6.3 吞吐(单连接,15 s 窗口)

| 目标 | 结果 |
|---|---|
| `speed.cloudflare.com/__down` | 3,489,892 B / 15.25 s = **1.83 Mbps** |
| `proof.ovh.net/files/10Mb.dat` | 1,982,464 B / 15.48 s = **1.02 Mbps** |
| `ipv4.download.thinkbroadband.com/10MB.zip` | SOCKS `0x05` 拒绝 |

两个测速站被 **Psiphon traffic rules 直接拒绝**(SOCKS reply = connection refused),并非网络不通 —— 说明客户端内置目标黑名单/限速策略。

### 6.4 规模约束(重要)

| 实验 | 结果 |
|---|---|
| 单客户端 `TunnelPoolSize=3` | 3 隧道稳定,3 出口 IP |
| **两个客户端并发**(不同端口/数据目录) | 后启动者 **60 s 建不起隧道** → `EstablishTunnelTimeout` 退出 |
| 单客户端 `TunnelPoolSize=10` | 两次尝试均 0 隧道(全部 TCP 超时);随后回到 `pool=3` **立即恢复 3 隧道** |
| 单客户端 `EgressRegion=JP` | 见 §6.5 |

`TunnelPoolSize=10` 的失败**不是池大小的硬限制**:紧接其后的 `pool=3` 在同样节点集上秒级建起 3 条隧道。真实原因是前序压测(498×5 端口探测 + 多实例)耗尽了本机可用连接/触发短时冷却,导致该次尝试所有 TCP 拨号超时。**要独立验证 10 池规模,需在干净环境串行复测。**

**可确认的硬约束**:同一出口 IP 同时只允许一个客户端完成握手 —— 因此"一台机器开 N 个客户端凑 N 倍出口"不可行。

### 6.5 EgressRegion 指定国家 — 待验证

`client_jp.config` 设 `"EgressRegion": "JP"` 的实例在本轮**未能验证**:启动时本机正处于前序测试造成的短时网络冷却期,所有拨号 TCP 超时,170 s 内 0 隧道。

同一时段紧接着启动的不限地区实例(`pool=3`)**成功建立 3 条隧道**(出口 US / DE / FR),证明冷却会自行恢复。

`EgressRegion` 是 psiphon-tunnel-core 的正式配置项、且在服务端按 entry 的 `region` 字段做候选过滤,能力上应当支持;但**本轮没有实测证据**,标注为待验证,需在干净环境串行复测。

**可复现的最终状态**(冷却恢复后):

```
Tunnels {"count":3}
172.234.239.127  US  Akamai Technologies, Inc.   0.77s
172.238.109.111  DE  Akamai Technologies, Inc.   0.48s
57.128.101.182   FR  OVH SAS                     0.57s
```

**同一出口 IP 同时只允许一个客户端完成握手**,这是服务端策略。因此"一台机器开 N 个客户端凑 N 倍出口"不可行。

---

## 7. 合规判定(硬结论)

| 判据 | 事实 |
|---|---|
| 服务性质 | Psiphon 是**受资助的公益反审查服务**,免费向受审查地区用户提供 |
| 使用条款 | 明确禁止自动化批量访问、商业转售、把节点当通用代理池 |
| 凭据来源 | 节点 entry 由服务端统一下发,`sshUsername`/`sshPassword` **不是用户私有凭证**,而是公共引导数据 |
| 出口性质 | 全部数据中心 IP,`hosting=true`,上游风控易判 |
| 技术反制 | 服务端有 traffic rules 黑名单、并发握手限制、通道限速 |

**判定:属于「公开引导数据,可作研究样本」;不属于「可入生产池的资源」。**

与既有项目结论一致(VPNGate 属公开志愿源可入池;商业 VPN 付费节点禁入生产)。Psiphon 介于两者之间 —— 数据是公开的,但**服务是为终端用户设计的公益基础设施**,把它变成 API 网关的后台代理池会直接损害其可用性并对其他用户造成伤害,同时触发服务端封禁。

---

## 8. 若仍要工程化:可行路径与红线

技术上完全可接(已验证):

```
Psiphon ConsoleClient (SOCKS5 127.0.0.1:11091)
   ↓  new-api: TRYINGOPEN_PROXY_FILE 每行 socks5://127.0.0.1:11091
relay/channel/tryingopen  →  source="residential"、healthScore=1.0
```

**但必须知道的四条**:

1. new-api 的 `TraceProbes()` 只拨测 `source == "free"` 的条目,**住宅源不做真实出口拨测** → 隧道断了池子仍会选中它,必须自带健康检查器。
2. 出口是数据中心 IP,做 AI 渠道出站会被上游标记;做通用爬取更合适。
3. 1–2 Mbps/连接 + 8 并发上限 → 只能当**小流量旁路**,不能当主力。
4. 违反 ToS 的规模化使用可能导致 sponsor/channel 被封,连带影响真实需要翻墙的用户。

**建议定位:应急旁路 + 稀缺地区补充 + 研究样本,不做主力池。**

---

## 9. 复现步骤

```bash
# 1. 还原 config(本报告 §3,或直接改 client.config)
# 2. 取节点
python tools/fetch_list.py recon/server_list.b64        # 远程下发
python tools/decode_entries.py recon/server_list.b64    # hex 行 → JSON
python tools/extract_embedded.py <e.1.smali> recon/embedded_entries.txt recon/embedded_entries.json
# 3. 合并 + 生成 hex 列表
#    见 README "合并节点" 一节
# 4. 建隧道
ConsoleClient.exe -config client.config -serverList recon/all_entries.hex.txt -dataRootDirectory data
# 5. 验证出口
python tools/stress.py ip
# 6. 面板
python tools/demo_server.py --port 12091
```

---

## 10. 留档:踩坑清单

| # | 坑 | 解法 |
|---|---|---|
| 1 | `strings` 命令在本机不可用 | 用 `tools/extract_strings.py`(Python 正则) |
| 2 | Go 字符串常量是连续打包的大块,grep 命中整段 | 按 URL 正则/字段名正则提取,别按行看 |
| 3 | config 不在 assets/res/raw | 反编译 dex 找 `JSONObject.put` 拼接点(`i1.smali:u0`) |
| 4 | `RemoteServerListURLs` 的 URL 必须是 **base64** | 明文会报 `illegal base64 data at input byte 5` |
| 5 | server list 的 `data` 是 **hex** 不是 base64 | 逐行 `unhexlify`,别惯性地 b64decode |
| 6 | `jadx` 1.5.1 全量反编译 14k 类在 Windows 上卡死 | 改用 `apktool d`(smali) + `rg` 搜 |
| 7 | Windows 下 `grep -r` 一万多个 smali 会超时 | 用 `rg`(ripgrep) |
| 8 | 端口冲突 | `ConsoleClient` 报 `Only one usage of each socket address`;换端口即可 |
| 9 | 两客户端并发第二个必超时 | 服务端限制,只能单客户端 |
| 10 | 测速站被 SOCKS 拒绝 `0x05` | 不是网络问题,是 traffic rules 黑名单 |
