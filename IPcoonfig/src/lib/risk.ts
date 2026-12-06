import type { IpRiskProfile } from "./types";

export interface RiskVerdict {
  /** S/A/B/C；null = 不评级（公共基础服务 / 数据不足） */
  grade: "S" | "A" | "B" | "C" | null;
  tone: "good" | "warn" | "bad" | "neutral";
  /** 信任分 0-100（越高越可信）；null = 源未提供 */
  score: number | null;
  /** 一句话结论（分级徽章旁的文案） */
  label: string;
  /** 封顶原因（命中即记录，只降不升） */
  capped: string[];
}

const UNAVAILABLE: RiskVerdict = {
  grade: null,
  tone: "neutral",
  score: null,
  label: "风险画像不可用（ip.net.coffee 未返回）",
  capped: [],
};

/** 10 项类型 flag 的中文标签（结果面板矩阵与导出报告共用） */
export const FLAG_LABELS: {
  key: keyof IpRiskProfile["flags"];
  label: string;
  tone: "warn" | "bad" | "info";
}[] = [
  { key: "datacenter", label: "机房", tone: "warn" },
  { key: "residential", label: "住宅", tone: "info" },
  { key: "mobile", label: "移动网络", tone: "info" },
  { key: "vpn", label: "VPN", tone: "warn" },
  { key: "proxy", label: "代理", tone: "warn" },
  { key: "tor", label: "Tor", tone: "bad" },
  { key: "crawler", label: "爬虫", tone: "warn" },
  { key: "abuser", label: "滥用记录", tone: "bad" },
  { key: "bogon", label: "保留地址", tone: "bad" },
  { key: "publicService", label: "公共基础服务", tone: "info" },
];

const LABELS: Record<"S" | "A" | "B" | "C", string> = {
  S: "优选住宅网络",
  A: "高信誉网络",
  B: "一般信誉网络",
  C: "低信誉或命中风险项",
};

/**
 * 风险分级：信任分定档 + 命中项向下封顶，不凑分。
 * 源未返回 → 明确「不可用」；公共基础服务（DNS/CDN 任播）不参与评级。
 */
export function gradeRisk(risk: IpRiskProfile | undefined): RiskVerdict {
  if (!risk) return UNAVAILABLE;
  const score =
    typeof risk.trustScore === "number" &&
    Number.isFinite(risk.trustScore) &&
    risk.trustScore >= 0 &&
    risk.trustScore <= 100
      ? risk.trustScore
      : null;
  if (risk.flags.publicService)
    return {
      grade: null,
      tone: "neutral",
      score,
      label: "公共基础服务（DNS/CDN 任播），不参与评级",
      capped: [],
    };
  if (score === null)
    return {
      grade: null,
      tone: "neutral",
      score: null,
      label: "信任分缺失，无法评级",
      capped: [],
    };

  const f = risk.flags;
  const hits: string[] = [];
  // 等级序：4=S 3=A 2=B 1=C；封顶只能向下
  let level = 4;
  const cap = (max: 1 | 2, reason: string) => {
    level = Math.min(level, max);
    hits.push(reason);
  };
  if (f.tor) cap(1, "命中 Tor 出口");
  if (f.abuser) cap(1, "命中滥用记录");
  if (risk.threats.length) cap(1, `威胁情报命中：${risk.threats.join(" / ")}`);
  if (f.bogon) cap(1, "保留/未分配地址（Bogon）");
  if (f.vpn) cap(2, "命中 VPN 出口");
  if (f.proxy) cap(2, "命中代理出口");
  if (f.crawler) cap(2, "命中爬虫/机器人标记");
  if (f.datacenter) cap(2, "机房/托管网络");
  else if (risk.companyType?.trim().toLowerCase() === "hosting")
    cap(2, "机房/托管网络");
  if (f.residential && f.datacenter) cap(2, "住宅与机房标记冲突，类型待确认");
  if (risk.abuserLevel && risk.abuserLevel.trim().toLowerCase() !== "safe")
    cap(2, `滥用等级：${risk.abuserLevel}`);

  const sameCountry =
    risk.countryCode && risk.registeredCountryCode
      ? risk.countryCode.toUpperCase() ===
        risk.registeredCountryCode.toUpperCase()
      : null;
  const clean = hits.length === 0;
  const preferred =
    score >= 90 &&
    f.residential &&
    !f.datacenter &&
    !f.mobile &&
    risk.companyType?.trim().toLowerCase() === "isp" &&
    sameCountry === true &&
    clean;

  const base = score >= 90 ? (preferred ? 4 : 3) : score >= 75 ? 2 : 1;
  level = Math.min(base, level);
  const grade = (["C", "B", "A", "S"] as const)[level - 1];
  return {
    grade,
    tone: level >= 3 ? "good" : level === 2 ? "warn" : "bad",
    score,
    label: LABELS[grade],
    capped: hits,
  };
}
