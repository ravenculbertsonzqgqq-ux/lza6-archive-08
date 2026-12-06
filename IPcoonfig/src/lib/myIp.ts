import { isIpLiteral } from "./ipQuery";
import { TIMEOUTS } from "./sources";

/** 「我的 IP」源表项：run 抛错 = 该源失败，链自动前进 */
export interface MyIpSource {
  id: string;
  label: string;
  run: (signal: AbortSignal) => Promise<string>;
}

/** 单源尝试记录：我的 IP 链的源健康（状态 / 耗时 / 失败原因） */
export interface MyIpTrace {
  label: string;
  status: "ok" | "failed";
  ms?: number;
  detail?: string;
}

export interface MyIpResult {
  ip: string;
  source: string;
  /** 有第二个源返回相同 IP（交叉验证通过） */
  verified: boolean;
  /** 各源尝试记录（含获选源与未确认的分歧源） */
  traces: MyIpTrace[];
}

export const MY_IP_SOURCES: MyIpSource[] = [
  {
    id: "antping",
    label: "antping",
    run: async (signal) => {
      const res = await fetch("https://ipv4.antping.com/", {
        headers: { Accept: "application/json" },
        signal,
      });
      const body = await res.json();
      if (body?.code !== 200 || !body.data?.ip)
        throw new Error("antping 响应异常");
      return String(body.data.ip);
    },
  },
  {
    id: "ipify",
    label: "ipify",
    run: async (signal) => {
      const res = await fetch("https://api.ipify.org?format=json", { signal });
      const body = await res.json();
      return String(body?.ip ?? "");
    },
  },
  {
    id: "ipapi.is",
    label: "ipapi.is",
    run: async (signal) => {
      const res = await fetch("https://api.ipapi.is/", { signal });
      const body = await res.json();
      return String(body?.ip ?? "");
    },
  },
  {
    id: "ipwho.is",
    label: "ipwho.is",
    run: async (signal) => {
      const res = await fetch("https://ipwho.is/?lang=zh-CN", { signal });
      const body = await res.json();
      if (!body?.success || !body.ip) throw new Error("ipwho.is 响应异常");
      return String(body.ip);
    },
  },
  {
    id: "ipapi.co",
    label: "ipapi.co",
    run: async (signal) => {
      const res = await fetch("https://ipapi.co/json/", { signal });
      const body = await res.json();
      // 限流时返回 { error: true, reason: "RateLimited" }，校验层会按无效拒收
      if (!body?.ip) throw new Error(`ipapi.co ${body?.reason || "响应异常"}`);
      return String(body.ip);
    },
  },
];

/**
 * 源表驱动取号链：逐源尝试 + IP 字面量校验 + 双源共识。
 * - 任一源抛错/返回非法格式 → 跳过继续；链本身不因单源失败中止
 * - 拿到首个候选后再试至多 2 个源做交叉验证（对抗代理分流导致的出口不一致）
 * - budgetMs 是整条链的总时长上限，在每次请求内部生效（单源超时不超过剩余预算）
 * - 全部失败才抛出（错误信息含各源失败原因）
 */
export async function getMyIp(
  sources: MyIpSource[] = MY_IP_SOURCES,
  opts: { timeoutMs?: number; budgetMs?: number } = {},
): Promise<MyIpResult> {
  const timeoutMs = opts.timeoutMs ?? TIMEOUTS.probe;
  const deadline = Date.now() + (opts.budgetMs ?? 12_000);
  const errors: string[] = [];
  const traces: MyIpTrace[] = [];
  let candidate: { ip: string; source: string } | null = null;
  let extraTries = 0;
  for (const src of sources) {
    if (candidate && (extraTries >= 2 || Date.now() >= deadline)) break;
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    if (candidate) extraTries++;
    const t0 = Date.now();
    const tr: MyIpTrace = { label: src.label, status: "failed" };
    traces.push(tr);
    try {
      const ip = (
        await src.run(AbortSignal.timeout(Math.min(timeoutMs, remaining)))
      ).trim();
      if (!isIpLiteral(ip))
        throw new Error(`返回无效 IP「${ip.slice(0, 40)}」`);
      tr.status = "ok";
      if (!candidate) candidate = { ip, source: src.label };
      else if (ip === candidate.ip)
        return { ...candidate, verified: true, traces };
      else {
        tr.detail = `与首候选（${candidate.ip}）不一致`;
        errors.push(`${src.label} 返回不一致 IP（${ip}）`);
      }
    } catch (e) {
      tr.detail = (e as Error)?.message || String(e);
      errors.push(`${src.label}: ${(e as Error)?.message || String(e)}`);
    } finally {
      tr.ms = Date.now() - t0;
    }
  }
  if (candidate) return { ...candidate, verified: false, traces };
  throw new Error(`无法获取本机 IP（${errors.join("；")}）`);
}
