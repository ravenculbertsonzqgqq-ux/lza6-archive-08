/** WebRTC/STUN 泄漏检测（纯浏览器能力；DNS 泄漏需要自有权威 DNS 后端，静态站不具备） */

import { TIMEOUTS } from "./sources";

export interface CandidateInfo {
  type: "host" | "srflx" | "prflx" | "relay" | "unknown";
  /** 候选地址；mDNS 遮蔽时为 *.local 别名 */
  address: string | null;
  mdns: boolean;
}

/** ICE candidate 行解析（候选语法固定：candidate:... <address> <port> typ <type> ...） */
export function parseCandidate(candidate: string): CandidateInfo {
  const parts = candidate.trim().split(/\s+/);
  const raw = parts[7];
  const type =
    raw === "host" || raw === "srflx" || raw === "prflx" || raw === "relay"
      ? raw
      : "unknown";
  const address = parts[4] || null;
  return { type, address, mdns: !!address && address.endsWith(".local") };
}

export interface StunProbe {
  url: string;
  /** srflx/prflx 回显的公网 IP；null = 超时/失败 */
  ip: string | null;
}

export interface WebRtcReport {
  /** 浏览器是否提供 RTCPeerConnection（隐私加固配置可能禁用） */
  supported: boolean;
  probes: StunProbe[];
  /** host 候选地址（mDNS 遮蔽时为 *.local 别名） */
  localAddresses: string[];
  /** 各 STUN 服务器回显的出口 IP（去重） */
  publicIps: string[];
  /** 多服务器出口是否一致；null = 无结果无法判断 */
  consistent: boolean | null;
}

const STUN_URLS = [
  "stun:stun.l.google.com:19302",
  "stun:stun.cloudflare.com:3478",
];

function probeServer(
  url: string,
  timeoutMs: number,
  localAddresses: Set<string>,
  RTCCtor: typeof RTCPeerConnection,
): Promise<StunProbe> {
  return new Promise((resolve) => {
    let pc: RTCPeerConnection | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const finish = (ip: string | null) => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      try {
        pc?.close();
      } catch {
        /* 关闭失败不影响检测结论 */
      }
      resolve({ url, ip });
    };
    try {
      pc = new RTCCtor({ iceServers: [{ urls: url }] });
      // 隐私扩展可能用缺少真实 API 的桩替换构造函数：视为不可用
      if (
        typeof pc.createDataChannel !== "function" ||
        typeof pc.createOffer !== "function"
      ) {
        finish(null);
        return;
      }
      pc.onicecandidate = (event) => {
        if (!event.candidate || settled) return;
        const info = parseCandidate(event.candidate.candidate);
        if (info.type === "host") {
          if (info.address) localAddresses.add(info.address);
          return;
        }
        // 只有 srflx/prflx 是 STUN 回显的出口地址；host 不证明 STUN 生效
        if ((info.type === "srflx" || info.type === "prflx") && info.address)
          finish(info.address);
      };
      pc.createDataChannel("");
      pc.createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => finish(null));
      timer = setTimeout(() => finish(null), timeoutMs);
    } catch {
      finish(null);
    }
  });
}

/** 多服务器出口一致性：按地址族分组、各族内唯一才一致（双栈 v4/v6 并存不是不一致）；
 * 不足两个成功探测时无法交叉验证，返回 null */
function judgeConsistency(probes: StunProbe[]): boolean | null {
  const ips = probes
    .map((p) => p.ip)
    .filter((v): v is string => typeof v === "string");
  if (ips.length < 2) return null;
  const v4 = new Set(ips.filter((ip) => !ip.includes(":")));
  const v6 = new Set(ips.filter((ip) => ip.includes(":")));
  return v4.size <= 1 && v6.size <= 1;
}

/**
 * 并行探测多个 STUN 服务器：回显出口 IP + 本地候选收集。
 * 清理：每个连接在结算时立即 close()，超时/异常路径同样关闭。
 * 整体不会抛出；WebRTC 不可用时返回 supported=false。
 */
export async function detectWebRtcLeak(
  opts: {
    timeoutMs?: number;
    servers?: string[];
    /** 测试注入用；默认取全局 RTCPeerConnection */
    rtc?: typeof RTCPeerConnection;
  } = {},
): Promise<WebRtcReport> {
  const servers = opts.servers ?? STUN_URLS;
  const timeoutMs = opts.timeoutMs ?? TIMEOUTS.probe;
  const rtc =
    opts.rtc ??
    (typeof RTCPeerConnection === "function" ? RTCPeerConnection : undefined);
  if (!rtc)
    return {
      supported: false,
      probes: [],
      localAddresses: [],
      publicIps: [],
      consistent: null,
    };
  try {
    const localAddresses = new Set<string>();
    const probes = await Promise.all(
      servers.map((url) => probeServer(url, timeoutMs, localAddresses, rtc)),
    );
    const publicIps = [
      ...new Set(
        probes
          .map((p) => p.ip)
          .filter((v): v is string => typeof v === "string"),
      ),
    ];
    return {
      supported: true,
      probes,
      localAddresses: [...localAddresses],
      publicIps,
      consistent: judgeConsistency(probes),
    };
  } catch {
    return {
      supported: true,
      probes: [],
      localAddresses: [],
      publicIps: [],
      consistent: null,
    };
  }
}
