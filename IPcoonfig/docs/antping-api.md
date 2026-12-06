# antping.com 接口对接说明

本项目的 IP 查询主数据源。以下内容为对 `antping.com` 前端逆向与实测所得，2026-12-01 验证。

## 鉴权：匿名 JWT（M-Token）

所有 `/geek/network-tools-service/*` 接口需要携带 `M-Token` 请求头（值为匿名 JWT）与 `app-id: 2`，否则网关返回 500。

```
GET https://antping.com/geek/network-tools-service/auth/publicKey
→ {"code":200,"data":"<JWT>"}
```

- JWT 为 HS256，payload：`{"ip":"<访客IP>","uuid":"<32hex>","iss":"geek","iat":…,"exp":iat+3600}`，有效期 1 小时。
- 绑定签发时的访客 IP；跨 IP 使用会失效，重新签发即可。
- 前端缓存到 localStorage，剩余有效期 <300 秒时重新签发（见 `src/lib/ipQuery.ts`）。

## IP 归属查询

```
GET https://antping.com/geek/network-tools-service/ping/getIpAddress?target=<IP或域名>
Headers: M-Token: <JWT>   app-id: 2   Accept: application/json
```

响应（`code=200`）：

```json
{
  "code": 200,
  "data": {
    "ip": "27.152.22.69",
    "address": "福建省/泉州市/惠安县/中国电信",
    "asn": "ASN4134",
    "asnOwner": "中国电信",
    "lng": "118.798425",
    "lat": "24.988362",
    "risk": "0",
    "ipSecurity": [
      { "source": "ipapi", "isAbuser": false, "isProxy": false, "ipType": "商业IP", "isServer": false },
      { "source": "ip-api", "isProxy": false, "ipType": "商业IP", "isServer": false },
      { "source": "scamalytics", "isAbuser": false, "isProxy": false, "ipType": "商业IP", "isServer": false, "score": "0" }
    ]
  }
}
```

字段说明：

| 字段 | 说明 |
|---|---|
| `address` | 归属串：省/市/区/运营商（`/` 分隔） |
| `lng` / `lat` | IP 库坐标，WGS-84 口径（与天地图底图一致）；打点至高德等 GCJ-02 底图需转换 |
| `risk` | Scamalytics 欺诈分（0-100，0 为极低风险） |
| `ipSecurity[]` | 三家安全源的代理/服务器/滥用判定 |

注意：

- 缺 `M-Token` / `app-id` 请求头时返回 500（Spring Boot 错误 JSON），不是参数错误。
- 实测对部分无数据 IP 会返回 500，需按失败处理并走兜底源。
- 对 `example.com` 等非法域名会 500，查询前应做输入校验。

## 其它已确认接口（本项目未全部使用）

```
GET /geek/network-tools-service/ntp/times                      # 服务器毫秒时间戳
GET /geek/network-tools-service/node/getNodeList               # 162 个探针节点（电信43/移动37/联通26/多线15/海外41）
GET https://ipv4.antping.com/                                  # 访客出口 IP（免鉴权）
GET /geek/network-tools-service/domain/getIcp?target=<域名>     # ICP 备案（参数名 target；服务端曾 500）
GET /geek/network-tools-service/domain/getExchange             # 汇率
GET /geek/network-tools-service/monitor/*                      # 定时监控任务（需登录账号）
POST /geek/auth-service/user/login|register|resetPassword       # 账号体系
```

## WebSocket 任务协议（Ping/TCP/DNS/测速/路由追踪，本项目未使用）

```
wss://antping.com/ws/
SENT: {"token":"<JWT>","code":3,"data":"223.5.5.5","dns":"","retry":false,"network":"1,2,3,4"}
      code: 3=PING 4=TCP 5=路由追踪 6=网站测速 7=DNS 12=批量PING 13=批量TCP
      network: 1电信 2联通 3移动 4多线 5海外（逗号组合）
RECV: 每节点一条 {"code":200,"data":{"country","prov","city","network","ip","domain","address","speed","status","uuid","family",…}}
限流: code 429 → 24 小时后重试；430 → 1 分钟后重试
```

## CORS

实测 `Access-Control-Allow-Origin` 回显请求 Origin，预检放行 `m-token, app-id, accept` 自定义头，浏览器可直连，无需代理。

## 使用边界

- 匿名接口有站点侧频控，适合个人低频查询，不宜批量压测。
- JWT 与访客 IP 绑定，批量场景请在目标机器上重新签发。
