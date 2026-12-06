import type { RegistryInfo } from "./types";
import { TIMEOUTS } from "./sources";

/**
 * RDAP 注册信息 + RIPEstat BGP 起源（纯前端增强查询）。
 * 全部失败时返回 null——注册信息是增强项，不得阻塞或污染主查询。
 */

interface BootstrapService {
  /** 该 RIR 负责的网段（bigint 起止） */
  nets: [bigint, bigint][];
  /** RDAP base URL，带尾斜杠 */
  base: string;
  rir: string;
}

const BOOTSTRAP4 = "https://data.iana.org/rdap/ipv4.json";
const BOOTSTRAP6 = "https://data.iana.org/rdap/ipv6.json";

function ipToBigInt(ip: string): bigint | null {
  if (ip.includes(".")) {
    const parts = ip.split(".");
    if (parts.length !== 4) return null;
    let n = 0n;
    for (const p of parts) {
      const v = Number(p);
      if (!Number.isInteger(v) || v < 0 || v > 255) return null;
      n = (n << 8n) | BigInt(v);
    }
    return n;
  }
  if (!ip.includes(":")) return null;
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && left.length !== 8) return null;
  const missing = 8 - left.length - right.length;
  if (halves.length === 2 && missing < 0) return null;
  if (halves.length === 1 && missing !== 0) return null;
  const groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  let n = 0n;
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    n = (n << 16n) | BigInt(parseInt(g, 16));
  }
  return n;
}

function cidrToRange(cidr: string): [bigint, bigint] | null {
  const [net, lenStr] = cidr.split("/");
  const base = ipToBigInt(net);
  if (base === null) return null;
  const bits = net.includes(":") ? 128 : 32;
  const len = Number(lenStr);
  if (!Number.isInteger(len) || len < 0 || len > bits) return null;
  const host = BigInt(bits - len);
  const start = (base >> host) << host;
  return [start, start | ((1n << host) - 1n)];
}

function rirName(base: string): string {
  if (base.includes("ripe")) return "RIPE NCC";
  if (base.includes("arin")) return "ARIN";
  if (base.includes("apnic")) return "APNIC";
  if (base.includes("afrinic")) return "AFRINIC";
  if (base.includes("lacnic")) return "LACNIC";
  return "RDAP";
}

/** bootstrap 表进程内缓存 + 单飞；失败不缓存，下次查询可重试 */
let boot4: Promise<BootstrapService[]> | null = null;
let boot6: Promise<BootstrapService[]> | null = null;

function loadBootstrap(v6: boolean): Promise<BootstrapService[]> {
  const cached = v6 ? boot6 : boot4;
  if (cached) return cached;
  const task = (async () => {
    const res = await fetch(v6 ? BOOTSTRAP6 : BOOTSTRAP4, {
      signal: AbortSignal.timeout(TIMEOUTS.primary),
    });
    if (!res.ok) throw new Error(`bootstrap HTTP ${res.status}`);
    const body = (await res.json()) as { services?: unknown[][] };
    const services: BootstrapService[] = [];
    for (const entry of body?.services ?? []) {
      const [nets, urls] = entry as [string[], string[]];
      if (!Array.isArray(nets) || !Array.isArray(urls) || !urls[0]) continue;
      const ranges = nets
        .map((c) => cidrToRange(c))
        .filter((r): r is [bigint, bigint] => r !== null);
      if (ranges.length)
        services.push({
          nets: ranges,
          base: String(urls[0]).replace(/\/?$/, "/"),
          rir: rirName(String(urls[0])),
        });
    }
    if (!services.length) throw new Error("bootstrap 响应异常");
    return services;
  })().catch((err) => {
    if (v6) boot6 = null;
    else boot4 = null;
    throw err;
  });
  if (v6) boot6 = task;
  else boot4 = task;
  return task;
}

/** 最长前缀匹配：覆盖目标且网段最窄的 RIR */
function pickService(
  services: BootstrapService[],
  ip: bigint,
): BootstrapService | null {
  let best: { service: BootstrapService; width: bigint } | null = null;
  for (const service of services) {
    for (const [start, end] of service.nets) {
      if (ip < start || ip > end) continue;
      const width = end - start;
      if (!best || width < best.width) best = { service, width };
    }
  }
  return best?.service ?? null;
}

function vcardEmail(entity: unknown): string | undefined {
  const vc = (entity as { vcardArray?: unknown[] })?.vcardArray?.[1];
  if (!Array.isArray(vc)) return undefined;
  for (const row of vc) {
    if (Array.isArray(row) && row[0] === "email" && typeof row[3] === "string")
      return row[3];
  }
  return undefined;
}

function findAbuseEmail(entities: unknown[]): string | undefined {
  for (const e of entities) {
    if (!e || typeof e !== "object") continue;
    const ent = e as { roles?: unknown[]; entities?: unknown[] };
    if (Array.isArray(ent.roles) && ent.roles.includes("abuse")) {
      const em = vcardEmail(e);
      if (em) return em;
    }
    const nested = findAbuseEmail(
      Array.isArray(ent.entities) ? ent.entities : [],
    );
    if (nested) return nested;
  }
  return undefined;
}

interface RdapBody {
  handle?: string;
  name?: string;
  startAddress?: string;
  endAddress?: string;
  status?: unknown[];
  entities?: unknown[];
}

async function fetchRdap(base: string, ip: string): Promise<RdapBody> {
  const res = await fetch(`${base}ip/${encodeURIComponent(ip)}`, {
    headers: { Accept: "application/rdap+json, application/json" },
    signal: AbortSignal.timeout(TIMEOUTS.primary),
  });
  if (!res.ok) throw new Error(`RDAP HTTP ${res.status}`);
  return (await res.json()) as RdapBody;
}

async function fetchOriginAsns(
  ip: string,
): Promise<{ asn: number; holder: string }[]> {
  const res = await fetch(
    `https://stat.ripe.net/data/prefix-overview/data.json?resource=${encodeURIComponent(ip)}&sourceapp=ipcoonfig`,
    { signal: AbortSignal.timeout(TIMEOUTS.primary) },
  );
  if (!res.ok) throw new Error(`RIPEstat HTTP ${res.status}`);
  const body = (await res.json()) as {
    data?: { asns?: { asn?: unknown; holder?: unknown }[] };
  };
  return (body?.data?.asns ?? [])
    .filter((a) => typeof a?.asn === "number")
    .map((a) => ({ asn: a.asn as number, holder: String(a.holder ?? "") }));
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v ? v : undefined;
}

export async function queryRegistry(ip: string): Promise<RegistryInfo | null> {
  const ipBig = ipToBigInt(ip);
  if (ipBig === null) return null;
  let service: BootstrapService | null;
  try {
    service = pickService(await loadBootstrap(ip.includes(":")), ipBig);
  } catch {
    return null;
  }
  if (!service) return null;

  const [rdapRes, asnRes] = await Promise.allSettled([
    fetchRdap(service.base, ip),
    fetchOriginAsns(ip),
  ]);
  const rdap = rdapRes.status === "fulfilled" ? rdapRes.value : null;
  const asns = asnRes.status === "fulfilled" ? asnRes.value : [];
  if (!rdap && !asns.length) return null;

  return {
    rir: service.rir,
    handle: str(rdap?.handle),
    name: str(rdap?.name),
    range:
      rdap?.startAddress && rdap?.endAddress
        ? `${rdap.startAddress} – ${rdap.endAddress}`
        : undefined,
    status: Array.isArray(rdap?.status)
      ? rdap.status
          .filter((s): s is string => typeof s === "string")
          .join(" / ") || undefined
      : undefined,
    abuseEmail: rdap ? findAbuseEmail(rdap.entities ?? []) : undefined,
    originAsns: asns.length ? asns : undefined,
  };
}
