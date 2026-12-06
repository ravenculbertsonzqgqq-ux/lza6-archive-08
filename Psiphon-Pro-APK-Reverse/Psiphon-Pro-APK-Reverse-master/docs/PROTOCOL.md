# 协议手册 — Psiphon Pro v476

给二次开发 / 对接方的实现手册。看完这一篇就能自己复现整条链路,不需要读逆向过程。

---

## 0. 一句话

Psiphon 客户端是 **psiphon-tunnel-core(Go)编译成 `.so` + Java 壳**。所有行为都在开源仓库
[`Psiphon-Labs/psiphon-tunnel-core`](https://github.com/Psiphon-Labs/psiphon-tunnel-core) 里,
所以「还原」的本质是**把 APK 里的配置常量抠出来**,而不是破解自研协议。

---

## 1. 常量表

全部取自 `com/psiphon3/psiphonlibrary/i1.smali` 的 `u0(...)` 方法(逐字段 `JSONObject.put`)。

| 字段 | 值 | 说明 |
|---|---|---|
| `ClientVersion` | `476` | 与 APK 版本号一致 |
| `ClientPlatform` | `Android` | 影响服务端 tactics 下发 |
| `PropagationChannelId` | `EE0B7486ACAE75AA` | 渠道 ID,服务端校验 |
| `SponsorId` | `6975FDB631EC2E41` | 见 §1.1,实测可用 |
| `RemoteServerListSignaturePublicKey` | `MIICIDANBgkqhkiG9w0BAQEFAAOCAg0A…CAQM=` | RSA-3072,列表包验签 |
| `ServerEntrySignaturePublicKey` | `sHuUVTWaRyh5pZwy4UguSgkwmBe0EHtJJkoF5WrxmvA=` | Ed25519,单条 entry 验签 |
| `ExchangeObfuscationKey` | `DpXzloJk1Hw6aSzmKKky0xcahsEHubch81Mi6K0XMlU=` | 密钥交换混淆 |

### 1.1 SponsorId 的三个候选

`m0$d.smali:75-108` 的 `c()` 是个三分支选择器:

| 条件 | 返回 |
|---|---|
| 地区赞助商态(`m0$e->g`)/ Conduit 态(`m0$e->f`) | `D9ADA62D977224E7` |
| 订阅态(`m0$d->b == true`) | `6975FDB631EC2E41` |
| 兜底(运行期 DataStore) | `e.c` |

**实测 `6975FDB631EC2E41` 可完成 handshake 并建立隧道**。若换 APK 版本,三个都试一遍。

---

## 2. 引导源

### 2.1 远程 server list

`RemoteServerListURLs` 里 `URL` 字段**本身是 base64**:

```
https://s3.amazonaws.com/psiphon/web/iohq-waa4-q4dt/server_list_compressed      SkipVerify=false
https://www.partychildesmulti.com/web/iohq-waa4-q4dt/server_list_compressed     SkipVerify=true
https://www.expertfmghostivy.com/web/iohq-waa4-q4dt/server_list_compressed      SkipVerify=true
https://www.blogsfmcancercitizen.com/web/iohq-waa4-q4dt/server_list_compressed  SkipVerify=true
```

后三条是**域名前置镜像**(用无害域名做 SNI/Host 绕封锁)。`OnlyAfterAttempts: 2` 表示
前两次失败后才用它们。

`ObfuscatedServerListRootURLs` 同构,路径为 `…/q4dt/osl`(混淆列表注册表)。

### 2.2 APK 内嵌 entry

`com/psiphon3/psiphonlibrary/e` 的 `<clinit>` 构造 `String[405]`,每条是
`hex("0 0 0 0 " + entry_json)`。**这些 hex 串在 dex 字符串表里原样存在**,
不需要 apktool —— 直接解析 dex `string_ids` 即可(`tools/extract_all.py` 就是这么做的)。

---

## 3. 数据包格式

### 3.1 远程列表(嵌套两层)

```
HTTP GET  →  371 KB 二进制
  └─ zlib 解压  →  1.3 MB JSON
        {"data": "<hex 行>", "signature": "<RSA 签名>", "signingPublicKeyDigest": "..."}
        └─ data 按 \n 切分,逐行 unhexlify
              └─ "0 0 0 0 " + entry_json
```

**注意两个反直觉点**:
- `URL` 字段是 base64(不是明文 URL)
- `data` 字段是 **hex**(不是 base64)

验签实现在上游 `psiphon/common/authPackage.go:184` `NewAuthenticatedDataPackageReader`:
zlib → JSON → 用 `RemoteServerListSignaturePublicKey` 对 `signature` 做 RSA 校验,
通过后才允许读 payload。单条 entry 再由 `ServerEntrySignaturePublicKey` 验 Ed25519。

### 3.2 节点 entry 字段

```json
{
  "ipAddress": "74.208.181.183",
  "region": "US",
  "providerID": "446DDD7171A60AD3",
  "configurationVersion": 1,

  "sshPort": 22,
  "sshObfuscatedPort": 554,
  "sshObfuscatedQUICPort": 554,
  "meekServerPort": 443,
  "TlsOSSHPort": 443,

  "sshUsername": "psiphon_ssh_<random>",
  "sshPassword": "<random hex>",
  "sshHostKey": "AAAAB3NzaC1yc2E…",
  "sshObfuscatedKey": "<64 hex>",
  "meekObfuscatedKey": "<64 hex>",
  "meekCookieEncryptionPublicKey": "<base64>",

  "capabilities": ["ssh-api-requests","SSH","OSSH","UNFRONTED-MEEK-SESSION-TICKET","QUIC","INPROXY-WEBRTC-SSH"],
  "signature": "<Ed25519>"
}
```

| 字段 | 含义 |
|---|---|
| `ipAddress` | 节点 IP(唯一键,合并去重按它) |
| `region` | ISO 国家码,**服务端按此做 EgressRegion 过滤** |
| `providerID` | 运营方集群 ID,共 13 个 |
| `sshPort` / `sshObfuscatedPort` | 明文 SSH / 混淆 SSH(OSSH) |
| `meekServerPort` / `TlsOSSHPort` | Meek(HTTPS 伪装)/ TLS-OSSH |
| `sshUsername` / `sshPassword` | **服务端随机生成,无用户注册体系** |
| `capabilities` | 该节点支持的隧道协议集合 |
| `signature` | 单条 entry 的 Ed25519 签名 |

**端口是随机化组合**,不是固定 22/443。实测分布:

| OSSH / Meek / TLS | 条数 |
|---|---|
| 53 / 443 / — | 205 |
| 554 / 443 / — | 162 |
| 53 / — / 443 | 82 |
| 554 / — / 443 | 74 |
| 554 / 80 / — | 60 |
| 53 / 80 / — | 54 |
| 443 / 80 / — | 35 |
| 553 / 80 / — | 33 |

---

## 4. 隧道协议栈

客户端不是「连上就能用」,而是多协议并发竞争:

```
OSSH (obfuscated SSH)      ← 主力,端口随机
QUIC-OSSH                  ← UDP
FRONTED-MEEK-OSSH          ← 域名前置 + HTTPS 伪装
UNFRONTED-MEEK-HTTPS-OSSH  ← 无前置 Meek
TLS-OSSH                   ← TLS 伪装
INPROXY-WEBRTC-OSSH        ← 借用 Conduit 用户的浏览器做中继
```

建立顺序由服务端下发的 **tactics** 动态决定,客户端按 `uniqueCandidateEstimate` 调度。
一旦一条隧道 up,后续流量走 SSH 多路复用,客户端在本地开 SOCKS/HTTP 代理。

---

## 5. 最小实现骨架(可直接抄)

```python
import base64, binascii, json, urllib.request, zlib

URL_B64 = "aHR0cHM6Ly9zMy5hbWF6b25hd3MuY29tL3BzaXBob24vd2ViL2lvaHEtd2FhNC1xNGR0L3NlcnZlcl9saXN0X2NvbXByZXNzZWQ="

# 1. 取远程列表（用空 ProxyHandler，别继承环境变量里的代理）
url = binascii.a2b_base64(URL_B64).decode()
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
raw = opener.open(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=25).read()

doc = json.loads(zlib.decompress(raw))          # {"data","signature","signingPublicKeyDigest"}

# 2. data 是 hex 行，不是 base64
entries = []
for line in doc["data"].split("\n"):
    line = line.strip()
    if not line:
        continue
    text = binascii.unhexlify(line).decode()    # "0 0 0 0 {json}"
    entries.append(json.loads(text[text.index("{"):]))

print(len(entries), "entries",
      {e["region"] for e in entries})
```

### 5.1 内嵌 entry 提取

```python
import struct, zipfile

def uleb128(buf, off):
    r = s = 0
    while True:
        b = buf[off]; off += 1
        r |= (b & 0x7F) << s
        if not b & 0x80: return r, off
        s += 7

def dex_strings(buf):
    size, off = struct.unpack_from("<II", buf, 0x38)   # string_ids_size / _off
    for i in range(size):
        data_off = struct.unpack_from("<I", buf, off + 4 * i)[0]
        ln, p = uleb128(buf, data_off)
        yield buf[p:p + ln]

with zipfile.ZipFile("psiphon.apk") as z:
    for name in [n for n in z.namelist() if n.startswith("classes") and n.endswith(".dex")]:
        for s in dex_strings(z.read(name)):
            if len(s) > 200 and s.startswith(b"30203020302030207b22"):   # "0 0 0 0 {"
                print(binascii.unhexlify(s)[7:60])
```

---

## 6. 运行侧:用上游客户端

```bash
git clone --depth 1 https://github.com/Psiphon-Labs/psiphon-tunnel-core.git
cd psiphon-tunnel-core && go build -o ConsoleClient.exe ./ConsoleClient
```

配置(`client.config.example`),然后:

```bash
./ConsoleClient.exe -config client.config \
    -serverList out/entries.hex.txt \
    -dataRootDirectory data -formatNotices
```

成功标志:

```
ListeningSocksProxyPort {"port":11091}
ConnectedServer {"protocol":"FRONTED-MEEK-OSSH","region":"US"}
Tunnels {"count":3}
```

`-serverList` 吃的是**每行一个 hex 串**的文件(`out/entries.hex.txt` 已按此格式生成)。

---

## 7. 必避坑

| # | 坑 | 现象 | 处理 |
|---|---|---|---|
| 1 | `URL` 字段写明文 | `TransferURLs.DecodeAndValidate#79: failed to decode URL: illegal base64 data at input byte 5` | URL 必须 base64 |
| 2 | 把 `data` 当 base64 | `Incorrect padding` / 解出二进制乱码 | `data` 是 hex,逐行 `unhexlify` |
| 3 | 端口写死 22/443 | 大量节点连不上 | 端口在 entry 里,随机化 |
| 4 | `SponsorId` 猜错 | handshake 失败 / 无隧道 | 三个候选逐个试 |
| 5 | 复用同一个 `DataRootDirectory` 跑多个实例 | boltdb 锁冲突 | 每实例独立目录 |
| 6 | 端口被占用 | `Only one usage of each socket address` | 换端口;本机 8931/8932/8951 常被占 |
| 7 | 两个客户端同时跑 | 后启动者 `EstablishTunnelTimeout` | **服务端限制:同一出口 IP 只允许一个客户端握手** |
| 8 | 压测后立刻做大规模测试 | 150s 内全部 TCP 超时、0 隧道 | 本机短时网络冷却,等几分钟;用 `TunnelPoolSize=3` 验证是否恢复 |
| 9 | 拿测速站判活 | SOCKS 回 `0x05` | 客户端 traffic rules 黑名单,不是网络问题 |
| 10 | 测试请求走了环境变量里的代理 | 数据全失真 | 一律 `ProxyHandler({})` 显式清空 |
