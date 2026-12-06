# new-api 对接指南

给「对接会话」的执行手册。**读完这一篇就能完成对接,不需要读逆向报告。**
按 0→10 顺序走,每一步都有命令和判据。

---

## 0. 边界声明

| 项 | 结论 |
|---|---|
| 要不要改 new-api 业务代码 | **不用改一行**。`relay/channel/tryingopen` 原生支持 `socks5://` 行 |
| 唯一改动点 | `TRYINGOPEN_PROXY_FILE` 指向的清单文件(每行一个 `socks5://host:port`) |
| 谁负责存活 | **你自己**。new-api 不验住宅源(见 §7),死条目会被反复选中 |
| 节点来源 | Psiphon 公开下发的引导列表 |
| 合规 | ⚠️ **不可作生产主力池**。详见本仓库 README「合规声明」与 §8 |

> 一句话:技术上把 `socks5://127.0.0.1:<port>` 写进清单即可;但**能不能这么用**是另一回事,
> 本仓库只做研究样本,生产决策由运营方自担。

---

## 1. 现状

| 组件 | 状态 | 产物 |
|---|---|---|
| 节点清单 | ✅ | `out/entries.public.json`(890 节点 / 26 国) |
| 隧道客户端 | ✅ | `ConsoleClient.exe`,SOCKS5 监听 `127.0.0.1:11091` |
| 实测出口 | ✅ | GB / US / DE / FR(数据中心 IP) |
| 契约测试 | ✅ | 8 并发 32/32,p50 0.62s |
| 健康检查器 | ✅ | `tools/health_check.py`(本仓库提供) |

**先跑一轮,确认隧道活着再谈对接:**

```bash
# 1) 起隧道
./ConsoleClient.exe -config client.config -serverList out/entries.hex.txt \
    -dataRootDirectory data -formatNotices

# 2) 等这条日志出现
#    Tunnels {"count":3}

# 3) 验出口(必须和直连 IP 不同)
python tools/stress.py ip
```

判据:`Tunnels count > 0` **且** 出口国家 ≠ 本机国家。两者缺一,后面全白做。

---

## 2. 部署形态

`ConsoleClient` 只监听 loopback,所以 new-api 怎么访问它是核心问题。

### 形态 A:裸跑(同一台机器,推荐起步)

```
ConsoleClient → 127.0.0.1:11091
new-api       → 127.0.0.1:11091
```

清单文件 `proxies.txt`:

```
socks5://127.0.0.1:11091
```

`.env`:

```
TRYINGOPEN_PROXY_FILE=/opt/psiphon/proxies.txt
```

### 形态 B:new-api 在 Docker、ConsoleClient 在宿主机

**⚠️ 这是首次对接最常见的失败点:容器内的 `127.0.0.1` 是容器自己的 loopback,
不是宿主机。** `socks5://127.0.0.1:11091` 在容器里必然连不上。

三种解法,任选:

**B1. `extra_hosts` + 端口绑 `0.0.0.0`(改动最小)**

```yaml
services:
  new-api:
    extra_hosts:
      - "host.docker.internal:host-gateway"
```

清单里写 `socks5://host.docker.internal:11091`。
但 `ConsoleClient` 默认只绑 loopback,需要额外暴露端口 —— **最省事的做法是用 socat 在宿主侧转发**:

```bash
socat TCP-LISTEN:11092,bind=0.0.0.0,fork,reuseaddr TCP:127.0.0.1:11091
```

然后清单写 `socks5://host.docker.internal:11092`。**注意只绑到内网/防火墙白名单,别裸奔公网。**

**B2. `network_mode: host`(最干净,但会失去端口隔离)**

```yaml
services:
  new-api:
    network_mode: host
```

之后 `127.0.0.1:11091` 直接可用。

**B3. 同 compose 网络**

把 ConsoleClient 包一层容器,和 new-api 同网络,通过服务名互访。
Psiphon 需要 UDP(QUIC)和大量出站连接,容器网络要放开,成本最高。

**建议**:先 A 跑通,上生产再考虑 B2。

---

## 3. 环境变量

| 变量 | 必填 | 说明 |
|---|---|---|
| `TRYINGOPEN_PROXY_FILE` | ✅ | 逗号分隔**多文件**;**`origin` 取文件名**,所以每份清单在后台各自成一张卡片 |
| `TRYINGOPEN_PROXIES` | ⬜ | 逗号分隔行内清单,`origin="env"` |
| `TRYINGOPEN_FREE_CACHE_FILE` | ⬜ | 免费源拨测缓存,别和本项目混用 |

清单格式(`proxy_pool.go:384` 起):

```
# 注释行以 # 开头,加载时跳过
socks5://127.0.0.1:11091
```

`LoadProxies()` 会对每行做 `url.Parse` 校验,非法行静默丢弃 —— **拼错协议头不会报错,只是条目消失**,
排查时先数条目数。

加载后该条目被标记为:

- `source = "residential"`(`proxy_pool.go:404`)
- `healthScore = 1.0` → **池内最高权重档**

---

## 4. 三层验收

只看池快照有条目 ≠ 流量真走了它。三层都要过。

### 4.1 隧道层

```bash
curl.exe -s --max-time 25 --socks5 127.0.0.1:11091 http://208.95.112.1/json/
```

判据:返回 JSON 且 `query` ≠ 本机公网 IP。

### 4.2 池层

```bash
curl -s -b "session=<admin-cookie>" \
  http://<host>/api/twoapi_panel/proxy_pool | jq '.data.total, .data.available'
```

或者直接看后台「代理池」卡片(React Query key `twoapi-proxy-pool`,30s 刷新)。
判据:能看到 `origin` 为你清单文件名的卡片,条目数 = 清单行数。

改完清单要重载:

```bash
curl -s -X POST -b "session=<admin-cookie>" \
  http://<host>/api/twoapi_panel/proxy_pool/reload
```

### 4.3 业务层(**最容易漏**)

发一次真实中继请求,然后去**上游侧**核对来源 IP。只有这一步能证明流量真的走了隧道。

判据:上游看到的来源 IP ∈ 隧道出口列表,而不是你的服务器 IP。

---

## 5. 常驻健康检查(必须,不是可选)

### 为什么要

`relay/channel/tryingopen/proxy_pool.go:1162` `TraceProbes()`:

```go
for _, e := range proxyPool {
    if e.source != "free" {      // ← 1180 行
        continue                  //    住宅源直接跳过,不做任何拨测
    }
    ...
}
```

而 `TRYINGOPEN_PROXY_FILE` 加载的条目 `source` 恒为 `"residential"`。
**后果:隧道断了,池子照样把它当健康节点反复选中** —— 表现为「渠道高概率超时」,
而且后台看不到任何异常。

### 怎么做

用本仓库的 `tools/health_check.py`:

```bash
# 每 5 分钟跑一轮，只把真实可用的行写回清单
python tools/health_check.py --socks 127.0.0.1:11091 --out /opt/psiphon/proxies.txt
```

它做四件事(四要素缺一即为假实现):

1. **真实 SOCKS5 握手 + 目标站可达**,不是只测 TCP 连通;
2. **出口 IP 校验**,拿不到出口或出口漂移 → 摘除;
3. **双阈值**:连续 N 轮失败才摘,但「从未通过过」的条目首轮就不写入;
4. **`os.replace` 原子重写**,避免 new-api 读到半个文件。

### 怎么让它生效

`LoadProxies()` **只在启动或配置变更时调用**,不会热感知文件变化。所以:

```
方案 1（简单）：cron 每轮健康检查后，若清单有变化 → 重启 new-api 容器
方案 2（不重启）：健康检查后调 POST /api/twoapi_panel/proxy_pool/reload
```

**推荐方案 2**,健康检查脚本已内置该调用(`--reload-url` 参数)。

---

## 6. 故障排查表

| 症状 | 原因 | 处理 |
|---|---|---|
| 池里条目数 = 0 | 清单路径容器内不可见 / 协议头拼错 | 进容器 `cat` 一次清单;确认每行 `socks5://` |
| 条目在但请求全超时 | 容器的 `127.0.0.1` 是容器自己 | 见 §2 形态 B |
| 条目在但报 `connection refused` | ConsoleClient 没起 / 端口变了 | `netstat -ano \| grep 11091` |
| 偶尔能通、大量超时 | 隧道抖动,无健康检查 | 上 §5 |
| 整池突然"没可用" | 同一代理连续失败 5 次 → 10 分钟全局熔断(`globalFailThreshold`, `proxy_pool.go:63`) | 等熔断结束;或降并发 |
| 池子快速冷却 | 429 冷却按当日使用次数递增 | 加节点或控并发 |
| 上游 403 / 风控 | **出口是数据中心 IP** | 这不是 bug,是本质限制(§8) |
| 后台看到 `Tunnels` 掉到 0 | Psiphon 服务端重建隧道 | 正常波动,健康检查会兜住 |

---

## 7. 池内行为(读源码确认,不要猜)

| 行为 | 事实 | 出处 |
|---|---|---|
| 住宅源是否拨测 | **否**,`TraceProbes` 只处理 `source == "free"` | `proxy_pool.go:1180` |
| 住宅源初始权重 | `healthScore = 1.0`(最高档) | `proxy_pool.go:404` |
| 多文件如何区分 | `origin = filepath.Base(file)`,每份清单一张卡片 | `proxy_pool.go:403` |
| 加载时机 | 启动 / 配置变更 / 手动 reload,**不监听文件变化** | `LoadProxies()` `proxy_pool.go:348` |
| 全渠道熔断 | 同一代理连续失败 **5** 次 → 10 分钟 | `globalFailThreshold` `proxy_pool.go:63` |
| 429 冷却 | 按当日使用次数递增(0/30/90/300/900s 阶梯) | `cooldownSteps` `loadCooldownSteps()` |
| 单代理日用量上限 | `maxUsePerDay` | `proxy_pool.go:352` |

---

## 8. 红线

1. **不要改 `TraceProbes()` 去"顺手支持住宅源"** —— 那会让上游免费源的拨测逻辑变复杂,
   而且住宅清单规模大时会把网关拖死。健康检查放外部进程做。
2. **不要把这批节点当生产主力池**。出口全是 Linode / DigitalOcean / Akamai 数据中心 IP;
   1–2 Mbps/连接;8 并发以上出 20s 长尾;违反 Psiphon 服务条款。
3. **不要把 `entries.json` / `entries.hex.txt` 提交或外发** —— 含节点 SSH 凭据。
4. **不要在同一出口 IP 上起第二个 ConsoleClient** —— 服务端限制,第二个必超时。
5. **不要在压测/大批量探测后立刻做池规模实验** —— 会触发本机短时网络冷却,
   表现为「全部节点突然死」,极易误判。

---

## 9. 验收清单

- [ ] `ConsoleClient` 起隧道,日志出现 `Tunnels {"count":N}`,`N > 0`
- [ ] `curl --socks5 127.0.0.1:11091 http://208.95.112.1/json/` 出口国家 ≠ 本机
- [ ] 清单文件路径在 new-api 进程内可读,条目数 = 清单行数
- [ ] `/api/twoapi_panel/proxy_pool` 能看到以清单文件名命名的卡片
- [ ] 发真实中继请求,**上游侧来源 IP 与隧道出口一致**
- [ ] `health_check.py` 已挂 cron / systemd timer,清单在动
- [ ] 健康检查后能触发 `POST /proxy_pool/reload`(或重启容器)
- [ ] 已确认该用途符合运营方合规要求

---

## 10. 复现上游

节点全挂了要重新收割:

```bash
# 一条命令：从 APK 出完整清单（内嵌 405 + 远程 498 → 890）
python tools/extract_all.py /path/to/PsiphonPro.apk -o out

# 验活
python tools/probe.py                # TCP 层（快，但只证明端口通）
python tools/stress.py ip            # 隧道层（慢，但可信）

# 生成 hex 列表供 ConsoleClient 用（extract_all.py 已一并生成）
ls out/entries.hex.txt
```

> 换 APK 版本时:`SponsorId` 三个候选都试(§1.1 见 PROTOCOL.md);
> `ClientVersion` 改成 APK 的版本号;`RemoteServerListURLs` 可能换 bucket 前缀。
