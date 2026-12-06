import type { IpInfo, IpSource, SecurityEntry } from "./types";
import { loadQqwry } from "./qqwry";
import { TIMEOUTS, type SourceTrace } from "./sources";

const ANTPING = "https://antping.com/geek/network-tools-service";
const NETCOFFEE = "https://ip.net.coffee/api/ipv2/lookup";
const TOKEN_KEY = "ipcoonfig:mtoken";

interface AntpingIpData {
  ip: string;
  address: string;
  asn: string;
  asnOwner: string;
  lng: string;
  lat: string;
  risk: string;
  ipSecurity: SecurityEntry[];
}

/** 解析 JWT payload（不校验签名，只读 exp） */
function jwtExp(token: string): number {
  try {
    const payload = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    return Number(payload.exp) || 0;
  } catch {
    return 0;
  }
}

let tokenInflight: Promise<string> | null = null;
let memToken = "";

/** 存储被禁（隐私模式/企业策略）时退回内存镜像，仅损失跨刷新复用 */
function readCachedToken(): string {
  if (memToken) return memToken;
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function writeCachedToken(token: string) {
  memToken = token;
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* 存储不可用时 token 仅在本次会话内有效 */
  }
}

/** antping 匿名 JWT：缓存到 localStorage，剩余 <300s 重取 */
async function getAntpingToken(force = false): Promise<string> {
  if (!force) {
    const cached = readCachedToken();
    if (cached && jwtExp(cached) - 300 > Date.now() / 1000) return cached;
  }
  if (!tokenInflight) {
    tokenInflight = (async () => {
      const res = await fetch(`${ANTPING}/auth/publicKey`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUTS.primary),
      });
      if (!res.ok) throw new Error(`token 签发失败 HTTP ${res.status}`);
      const body = await res.json();
      if (body?.code !== 200 || typeof body.data !== "string")
        throw new Error("token 签发响应异常");
      writeCachedToken(body.data);
      return body.data as string;
    })().finally(() => {
      tokenInflight = null;
    });
  }
  return tokenInflight;
}

async function fetchAntping(target: string): Promise<IpInfo> {
  const run = async (token: string) => {
    const res = await fetch(
      `${ANTPING}/ping/getIpAddress?target=${encodeURIComponent(target)}`,
      {
        headers: {
          Accept: "application/json",
          "M-Token": token,
          "app-id": "2",
        },
        signal: AbortSignal.timeout(TIMEOUTS.primary),
      },
    );
    if (!res.ok) throw new Error(`antping HTTP ${res.status}`);
    const body = await res.json();
    if (body?.code !== 200 || !body.data)
      throw new Error(`antping code ${body?.code ?? "?"}`);
    return body.data as AntpingIpData;
  };
  let data: AntpingIpData;
  try {
    data = await run(await getAntpingToken());
  } catch (err) {
    // 超时/网络层失败直接降级到兜底源；仅服务端拒答（token 失效等）才强刷 token 重试一次
    if ((err as Error)?.name === "TimeoutError" || err instanceof TypeError)
      throw err;
    data = await run(await getAntpingToken(true));
  }
  const [prov, city, district, ...rest] = String(data.address || "").split("/");
  return {
    ip: data.ip || target,
    source: "antping",
    address: data.address,
    country: "中国",
    prov: prov || undefined,
    city: city || undefined,
    isp: rest.length
      ? rest.join("/")
      : district && isMainlandIsp(district)
        ? district
        : undefined,
    district: district && !isMainlandIsp(district) ? district : undefined,
    asn: data.asn,
    asnOwner: data.asnOwner,
    lat: toNum(data.lat),
    lng: toNum(data.lng),
    riskScore: data.risk,
    security: Array.isArray(data.ipSecurity) ? data.ipSecurity : [],
    notes: [],
  };
}

function isMainlandIsp(s: string): boolean {
  return /电信|联通|移动|广电网|铁通|教育网/.test(s);
}

function toNum(v: unknown): number | undefined {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : undefined;
}

async function fetchIpwho(target: string): Promise<IpInfo> {
  const res = await fetch(
    `https://ipwho.is/${encodeURIComponent(target)}?lang=zh-CN`,
    { signal: AbortSignal.timeout(TIMEOUTS.fallback) },
  );
  if (!res.ok) throw new Error(`ipwho.is HTTP ${res.status}`);
  const body = await res.json();
  if (!body?.success)
    throw new Error(`ipwho.is ${body?.message || "查询失败"}`);
  return {
    ip: body.ip || target,
    source: "ipwho.is",
    country: body.country,
    prov: body.region,
    city: body.city,
    isp: body.connection?.isp || body.connection?.org,
    asn: body.connection?.asn ? `AS${body.connection.asn}` : undefined,
    asnOwner: body.connection?.org,
    lat: toNum(body.latitude),
    lng: toNum(body.longitude),
    continent: body.continent || undefined,
    flag: body.flag?.emoji || undefined,
    timezone: body.timezone?.id || undefined,
    capital: typeof body.capital === "string" ? body.capital : undefined,
    callingCode:
      typeof body.calling_code === "string" ? body.calling_code : undefined,
    borders:
      typeof body.borders === "string"
        ? body.borders
            .split(",")
            .map((s: string) => s.trim())
            .filter(Boolean)
        : undefined,
    security: [],
    notes: [],
  };
}

/** ip-api.com 仅 http 可用（免费版不支持 https）；https 页面自动跳过 */
async function fetchIpApiCom(target: string): Promise<IpInfo> {
  if (location.protocol !== "http:")
    throw new Error("https 环境无法直连 ip-api.com");
  const res = await fetch(
    `http://ip-api.com/json/${encodeURIComponent(target)}?lang=zh-CN&fields=status,message,country,regionName,city,district,lat,lon,isp,org,as,asname,proxy,hosting,mobile,query`,
    { signal: AbortSignal.timeout(TIMEOUTS.fallback) },
  );
  const body = await res.json();
  if (body?.status !== "success")
    throw new Error(`ip-api ${body?.message || "查询失败"}`);
  return {
    ip: body.query || target,
    source: "ip-api",
    country: body.country,
    prov: body.regionName,
    city: body.city,
    isp: body.isp,
    asn: body.as,
    asnOwner: body.org || body.asname,
    lat: toNum(body.lat),
    lng: toNum(body.lon),
    security: [
      {
        source: "ip-api",
        isProxy: !!body.proxy,
        isServer: !!body.hosting,
        ipType: body.hosting ? "托管IP" : body.mobile ? "移动网络" : "商业IP",
      },
    ],
    notes: [],
  };
}

/** IPv4/IPv6 字面量判断：ip.net.coffee 只接受 IP，不接受域名 */
export function isIpLiteral(t: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(t)) {
    return t.split(".").every((p) => Number(p) <= 255);
  }
  return (
    t.includes(":") && /^[0-9a-fA-F:]+$/.test(t) && t.split(":").length <= 8
  );
}

interface NetcoffeeGeoSource {
  src: string;
  lat: number | null;
  lon: number | null;
  accuracy_km?: number;
}

interface NetcoffeeData {
  ip: string;
  is_bogon?: boolean;
  is_public_service?: boolean;
  is_datacenter?: boolean;
  isResidential?: boolean;
  is_vpn?: boolean;
  is_proxy?: boolean;
  is_tor?: boolean;
  is_crawler?: boolean;
  is_abuser?: boolean;
  is_mobile?: boolean;
  company_type?: string;
  abuser_score?: string;
  trust_score?: number;
  registered_country_code?: string;
  intelligence?: {
    threats?: (string | { label?: string; severity?: string })[];
    abuser_level?: string;
  };
  asn?: number;
  asOrganization?: string;
  country?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  isp?: string;
  geo_sources?: NetcoffeeGeoSource[];
}

async function fetchNetcoffee(target: string): Promise<IpInfo> {
  if (!isIpLiteral(target)) throw new Error("ip.net.coffee 仅接受 IP 字面量");
  const res = await fetch(`${NETCOFFEE}/${encodeURIComponent(target)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUTS.primary),
  });
  if (!res.ok) throw new Error(`ip.net.coffee HTTP ${res.status}`);
  const d = (await res.json()) as NetcoffeeData;
  if (!d?.ip) throw new Error("ip.net.coffee 响应异常");
  // 坐标取精度最高（accuracy_km 最小）的 geo 记录
  const geo = (d.geo_sources ?? [])
    .filter((g) => g.lat !== null && g.lon !== null)
    .sort(
      (a, b) => (a.accuracy_km ?? Infinity) - (b.accuracy_km ?? Infinity),
    )[0];
  const tags = [
    d.company_type,
    d.is_mobile && "移动网络",
    d.is_vpn && "VPN",
    d.is_tor && "Tor",
    d.is_crawler && "爬虫",
  ].filter(Boolean);
  // 威胁情报归一：字符串直接用，对象取 label（severity=info 也保留，画像矩阵中如实展示）
  const threats = (d.intelligence?.threats ?? [])
    .map((t) => (typeof t === "string" ? t : t?.label))
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map((s) => s.trim());
  return {
    ip: d.ip,
    source: "ip.net.coffee",
    country: d.country,
    countryCode: d.countryCode,
    prov: d.region || undefined,
    city: d.city || undefined,
    isp: d.isp || d.asOrganization,
    asn: d.asn ? `AS${d.asn}` : undefined,
    asnOwner: d.asOrganization,
    lat: geo?.lat ?? undefined,
    lng: geo?.lon ?? undefined,
    risk: {
      trustScore: typeof d.trust_score === "number" ? d.trust_score : undefined,
      abuserLevel: d.intelligence?.abuser_level,
      threats,
      flags: {
        bogon: Boolean(d.is_bogon),
        datacenter: Boolean(d.is_datacenter),
        residential: Boolean(d.isResidential),
        vpn: Boolean(d.is_vpn),
        proxy: Boolean(d.is_proxy),
        tor: Boolean(d.is_tor),
        crawler: Boolean(d.is_crawler),
        abuser: Boolean(d.is_abuser),
        mobile: Boolean(d.is_mobile),
        publicService: Boolean(d.is_public_service),
      },
      companyType: d.company_type,
      countryCode: d.countryCode,
      registeredCountryCode: d.registered_country_code,
    },
    security: [
      {
        source: "ip.net.coffee",
        isProxy: Boolean(d.is_proxy || d.is_vpn || d.is_tor),
        isServer: Boolean(d.is_datacenter),
        isAbuser: Boolean(d.is_abuser),
        ipType: tags.join(" / ") || undefined,
        score: d.abuser_score || undefined,
      },
    ],
    notes: [],
  };
}

/** 主源合并：antping 字段优先，ip.net.coffee 补缺并追加一行安全分析 */
function mergePrimary(a: IpInfo, n: IpInfo | null): IpInfo {
  if (!n) return a;
  const merged: IpInfo = {
    ...a,
    security: [...a.security, ...n.security],
    notes: [...a.notes, ...n.notes],
  };
  merged.prov ||= n.prov;
  merged.city ||= n.city;
  merged.isp ||= n.isp;
  merged.asn ||= n.asn;
  merged.asnOwner ||= n.asnOwner;
  merged.lat ??= n.lat;
  merged.lng ??= n.lng;
  // 风险画像完全来自 ip.net.coffee（antping 无此数据），缺失即不可用
  merged.risk ??= n.risk;
  // antping 的 country 恒为「中国」，海外 IP 以 ip.net.coffee 为准
  if (a.country === "中国" && n.country && n.country !== "中国")
    merged.country = n.country;
  merged.sources = [
    // antping 的 country 恒为「中国」（见上），国家代码固定 CN
    { source: "antping", country: a.country, code: "CN" },
    ...(n.country
      ? [{ source: "ip.net.coffee", country: n.country, code: n.countryCode }]
      : []),
  ];
  return merged;
}

/** 多源归属对照：仅当各源国家代码存在差异时展示（「中国」与 "China" 是语言差异而非标注冲突） */
export function diverseSources(
  sources: IpSource[] | undefined,
): IpSource[] | null {
  if (!sources || sources.length < 2) return null;
  const codes = new Set(
    sources
      .map((s) => s.code?.toUpperCase())
      .filter((c): c is string => Boolean(c)),
  );
  return codes.size >= 2 ? sources : null;
}

/** 本地离线兜底：纯真 IP 库（无坐标与风险数据） */
async function fetchQqwryLocal(target: string): Promise<IpInfo> {
  const db = await loadQqwry();
  const hit = db.search(target);
  if (!hit?.country) throw new Error("离线库无该 IP 记录");
  const segs = hit.country.split(/[–-]/);
  return {
    ip: target,
    source: "qqwry",
    country: segs[0] || hit.country,
    prov: segs[1] || undefined,
    city: segs[2] || undefined,
    isp: hit.area || undefined,
    security: [],
    notes: [
      "在线数据源全部不可用，已切换本地离线库（纯真 IP 库，无坐标与风险评分）",
    ],
  };
}

/** 追踪单源调用：记录状态与耗时，错误原样抛出 */
async function track<T>(tr: SourceTrace, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try {
    const v = await fn();
    tr.status = "ok";
    tr.ms = Math.round(performance.now() - t0);
    return v;
  } catch (e) {
    tr.status = "failed";
    tr.ms = Math.round(performance.now() - t0);
    tr.detail = (e as Error)?.message || String(e);
    throw e;
  }
}

/** 主查询：antping 与 ip.net.coffee 并行，失败自动兜底 ipwho.is / ip-api.com，最后回落本地纯真离线库 */
export async function queryIp(target: string): Promise<IpInfo> {
  const traces: SourceTrace[] = [
    { id: "antping", label: "antping", role: "主源", status: "pending" },
    {
      id: "ip.net.coffee",
      label: "ip.net.coffee",
      role: "主源",
      status: "pending",
    },
    {
      id: "ipwho.is",
      label: "ipwho.is",
      role: "兜底",
      status: "skipped",
      detail: "主源可用，未尝试",
    },
    {
      id: "ip-api",
      label: "ip-api",
      role: "兜底",
      status: "skipped",
      detail: "主源可用，未尝试",
    },
    {
      id: "qqwry",
      label: "纯真离线库",
      role: "离线库",
      status: "skipped",
      detail: "在线源可用，未尝试",
    },
  ];
  const tr = (id: string) => traces.find((t) => t.id === id)!;
  const errors: string[] = [];
  const [primary, netcoffee] = await Promise.allSettled([
    track(tr("antping"), () => fetchAntping(target)),
    track(tr("ip.net.coffee"), () => fetchNetcoffee(target)),
  ]);
  if (primary.status === "rejected")
    errors.push(
      `antping: ${(primary.reason as Error)?.message || String(primary.reason)}`,
    );
  if (netcoffee.status === "rejected")
    errors.push(
      `ip.net.coffee: ${(netcoffee.reason as Error)?.message || String(netcoffee.reason)}`,
    );

  if (primary.status === "fulfilled") {
    let nc = netcoffee.status === "fulfilled" ? netcoffee.value : null;
    // 域名查询时 netcoffee 因非 IP 字面量失败，用 antping 解析出的 IP 补查一次
    if (
      !nc &&
      primary.value.ip &&
      primary.value.ip !== target &&
      isIpLiteral(primary.value.ip)
    ) {
      try {
        nc = await track(tr("ip.net.coffee"), () =>
          fetchNetcoffee(primary.value.ip),
        );
        tr("ip.net.coffee").detail = "域名查询：按 antping 解析出的 IP 补查";
      } catch {
        /* 补查失败保持 failed，不影响主结果 */
      }
    }
    return { ...mergePrimary(primary.value, nc), traces };
  }
  if (netcoffee.status === "fulfilled")
    return {
      ...netcoffee.value,
      traces,
      notes: [
        ...netcoffee.value.notes,
        `antping 主源不可用，使用 ip.net.coffee（${errors[0]}）`,
      ],
    };

  // 兜底链：ip-api 免费版仅 http 页面可用
  const canIpApi =
    typeof location === "undefined" || location.protocol === "http:";
  const fallbackTraces: SourceTrace[] = [tr("ipwho.is")];
  if (canIpApi) fallbackTraces.push(tr("ip-api"));
  else tr("ip-api").detail = "免费版仅 http 页面可用，已在 https 下跳过";
  const results = await Promise.allSettled(
    fallbackTraces.map((t) =>
      track(t, () =>
        t.id === "ip-api" ? fetchIpApiCom(target) : fetchIpwho(target),
      ),
    ),
  );
  const ok = results
    .filter(
      (r): r is PromiseFulfilledResult<IpInfo> => r.status === "fulfilled",
    )
    .map((r) => r.value);
  results.forEach((r) => {
    if (r.status === "rejected")
      errors.push((r.reason as Error)?.message || String(r.reason));
  });
  if (ok.length) {
    const [first, second] = ok;
    const merged: IpInfo = {
      ...first,
      source: ok.length > 1 ? "mixed" : first.source,
      security: ok.flatMap((r) => r.security),
      notes: [
        ...first.notes,
        `antping / ip.net.coffee 主源不可用，已切换兜底数据源（${errors[0]}）`,
      ],
    };
    if (second) {
      merged.prov ||= second.prov;
      merged.city ||= second.city;
      merged.isp ||= second.isp;
      merged.asn ||= second.asn;
      merged.asnOwner ||= second.asnOwner;
      merged.lat ??= second.lat;
      merged.lng ??= second.lng;
    }
    return { ...merged, traces };
  }
  const local = await track(tr("qqwry"), () => fetchQqwryLocal(target)).catch(
    () => null,
  );
  if (local) return { ...local, traces };
  throw new Error(`全部数据源查询失败（${errors.join("；")}）`);
}

/** OSM 街道/村庄级地址增强（尽力而为，失败静默）。
 * Nominatim 公共实例限速 1 req/s：成功结果按坐标(4 位小数)缓存 + 同 key 单飞；
 * 失败不缓存以便重试，单飞仍限制并发放大。 */
const geocodeCache = new Map<string, string | null>();
const geocodeInflight = new Map<string, Promise<string | null>>();

export async function reverseGeocode(
  lat: number,
  lng: number,
): Promise<string | null> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (geocodeCache.has(key)) return geocodeCache.get(key)!;
  const running = geocodeInflight.get(key);
  if (running) return running;
  const task = (async () => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&accept-language=zh-CN`,
        { signal: AbortSignal.timeout(TIMEOUTS.primary) },
      );
      if (!res.ok) return null;
      const body = await res.json();
      const addr: string | null = body?.display_name || null;
      if (geocodeCache.size >= 50) {
        const oldest = geocodeCache.keys().next().value;
        if (oldest !== undefined) geocodeCache.delete(oldest);
      }
      geocodeCache.set(key, addr);
      return addr;
    } catch {
      return null;
    } finally {
      geocodeInflight.delete(key);
    }
  })();
  geocodeInflight.set(key, task);
  return task;
}
