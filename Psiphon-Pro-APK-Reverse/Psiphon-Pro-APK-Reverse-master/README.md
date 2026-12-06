# Psiphon Pro v476 — 协议还原与节点池研究

对 `com.psiphon3.subscription`(Psiphon Pro v476, armeabi-v7a)的完整协议还原、节点提取与真实隧道实测。

> **性质:安全研究样本。** 节点数据来自 Psiphon 公开下发的引导列表,可复现、可研究,
> 但**不适合作为生产代理池**,理由见 [合规声明](#合规声明)。

**想直接实现?** → [docs/PROTOCOL.md](docs/PROTOCOL.md)(30 行骨架 + 10 个坑)
**要接 new-api?** → [docs/NEWAPI_INTEGRATION.md](docs/NEWAPI_INTEGRATION.md)(十节,不读逆向也能做完)
**逆向全过程?** → [docs/REVERSE_REPORT.md](docs/REVERSE_REPORT.md)

---

## 三十秒上手

```bash
# 1. 从 APK 出节点清单（内嵌 405 + 远程 498 → 890 唯一 IP）
python tools/extract_all.py /path/to/PsiphonPro.apk -o out

# 2. 编译上游客户端（这是官方开源代码，不是破解）
git clone --depth 1 https://github.com/Psiphon-Labs/psiphon-tunnel-core.git
cd psiphon-tunnel-core && go build -o ../ConsoleClient ./ConsoleClient && cd ..

# 3. 起隧道（SOCKS5 在 127.0.0.1:11091）
cp client.config.example client.config
./ConsoleClient -config client.config -serverList out/entries.hex.txt \
    -dataRootDirectory data -formatNotices

# 4. 验出口
python tools/stress.py ip
#   直连 CN → 隧道出口 US/DE/FR 才叫通
```

面板:`python tools/demo_server.py --port 12091` → http://127.0.0.1:12091

---

## 状态

| 环节 | 状态 | 证据 |
|---|---|---|
| 架构判定 | ✅ | `libgojni.so` 30MB = psiphon-tunnel-core v1.58.2 |
| config 还原 | ✅ | `i1.smali:6413` `u0()` 逐字段 `JSONObject.put` |
| 节点 · 内嵌 | ✅ | dex 字符串表 `hex("0 0 0 0 "+JSON)` × **405** |
| 节点 · 远程 | ✅ | `server_list_compressed` → zlib → hex 行 × **498** |
| 合并去重 | ✅ | **890 唯一 IP / 26 国 / 13 providerID** |
| TCP 测活 | ✅ | 469/498 至少一端口可连 (94.2%) |
| 隧道建立 | ✅ | `Tunnels {"count":3}`,12 种协议 |
| 出口验证 | ✅ | 直连 CN → 隧道 GB/US/DE/FR 轮询 |
| 压测 | ✅ | 8 并发 32/32,p50 0.62s |
| 吞吐 | ✅ | 1.0–1.8 Mbps/连接 |
| 健康检查器 | ✅ | `tools/health_check.py`(双阈值实测通过) |
| 生产可用性 | ❌ | 数据中心 IP + ToS + 限速 |

---

## 目录

```
docs/
  PROTOCOL.md            协议手册：常量表 / 数据包格式 / 最小实现 / 必避坑
  REVERSE_REPORT.md      完整逆向报告（含 10 个踩坑点）
  NEWAPI_INTEGRATION.md  new-api 对接十节（交接包）
tools/
  extract_all.py         ★ APK → 节点清单，一条命令（无需 apktool/jadx）
  fetch_list.py          拉远程 server list
  decode_entries.py      列表 payload 解析（hex 行 → JSON）
  probe.py               TCP 多端口并发测活
  stress.py              SOCKS5 延迟阶梯 / 吞吐 / 出口采样
  health_check.py        清单健康检查 + 原子重写 + 触发 reload
  demo_server.py         本地面板服务
  demo.html              面板前端
  extract_strings.py     二进制可打印串提取（本机 strings 不可用）
  find_urls.py           从 Go 字符串表提 URL
  dex_strings.py         dex string_ids 直读（秒级，免全量反编译）
client.config.example    可直接用的 ConsoleClient 配置（已含还原常量）
```

---

## 实测数据

**节点**:890 唯一 IP,US 167 / CA 120 / DE 99 / GB 94 / NL 65 / FR 48 / JP 26 / SG 17 …
13 个运营方集群,端口随机化(OSSH 走 53/443/553/554)。

**出口**(经 SOCKS5,按连接轮询):

```
直连基线  CN  中国移动
隧道出口  GB  Linode  |  US  DigitalOcean / Akamai  |  DE  Akamai  |  FR  OVH
```

**延迟阶梯**(HTTP 经隧道):

| 并发 | 成功 | p50 | p95 |
|---|---|---|---|
| 1 | 10/10 | 0.62 s | 0.92 s |
| 4 | 20/20 | 0.63 s | 1.17 s |
| 8 | 32/32 | 0.62 s | 1.14 s |
| 16 | 46/48 | 0.83 s | **27.61 s** |

**吞吐**:Cloudflare 1.83 Mbps / OVH 1.02 Mbps(单连接)。
部分测速站被客户端 traffic rules 直接拒绝(SOCKS `0x05`),不是网络问题。

---

## 合规声明

- 本项目仅做协议还原与可用性评估,**不提供规模化使用方案**。
- 节点 entry 是 Psiphon **公开下发**的引导数据,不含用户私有凭证;但 Psiphon 是为受审查地区
  用户提供的**公益服务**。
- 把这些节点接入自建网关当后台代理池,违反其服务条款,会挤占真实用户的带宽并触发服务端封禁。
- 逆向所得常量仅用于研究复现;生产环境请使用有明确授权或公开许可(如 VPNGate)的节点源。

---

## 已知限制

| 限制 | 说明 |
|---|---|
| 单客户端 3 隧道 | 同一出口 IP 不允许第二个客户端同时完成握手 |
| 1–2 Mbps/连接 | 免费通道限速,8 并发以上出现 20 s 长尾 |
| 数据中心 IP | Linode / DigitalOcean / Akamai / OVH,上游风控易判 |
| 目标黑名单 | 客户端内置 traffic rules,部分站点直接拒绝 |
| 节点会漂移 | 服务端定期轮换 entry,需按 server list 刷新 |

---

## 路线图

- [ ] 干净环境串行复测 `TunnelPoolSize=10`,确认单客户端最大出口数
- [ ] `EgressRegion` 逐国验证(本轮因本机网络冷却未测出,见 REVERSE_REPORT §6.5)
- [ ] server list 定时刷新 + 节点增删趋势
- [ ] `health_check.py` 增加出口地区白名单模式
