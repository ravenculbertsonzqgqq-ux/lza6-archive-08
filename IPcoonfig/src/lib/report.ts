import type { IpInfo, RegistryInfo } from "./types";
import { FLAG_LABELS, gradeRisk } from "./risk";
import { SOURCE_STATUS_TEXT } from "./sources";

/** 生成当前查询的 Markdown 报告（源健康、风险画像、注册信息、安全表全量导出） */
export function buildReport(
  info: IpInfo,
  extras: {
    registry?: RegistryInfo | null;
    streetAddress?: string | null;
    /** 「我的 IP」入口的来源与共识状态 */
    myIp?: { source: string; verified: boolean } | null;
  } = {},
): string {
  const { registry, streetAddress, myIp } = extras;
  const verdict = gradeRisk(info.risk);
  const out: string[] = [];
  const region =
    info.address?.replaceAll("/", " / ") ||
    [info.country, info.prov, info.city].filter(Boolean).join(" / ") ||
    "未知";

  out.push("# IPcoonfig 查询报告", "");
  out.push(`生成时间：${new Date().toISOString()}`, "");
  out.push("## 目标", "");
  out.push(`- IP：${info.ip}`);
  out.push(`- 归属地：${region}`);
  if (info.continent)
    out.push(`- 所在洲：${info.flag ? info.flag + " " : ""}${info.continent}`);
  if (info.lat !== undefined && info.lng !== undefined)
    out.push(`- 经纬度（WGS-84）：${info.lng}, ${info.lat}`);
  if (streetAddress)
    out.push(`- 参考地址（OSM 反向地理编码）：${streetAddress}`);
  if (info.timezone) out.push(`- 时区：${info.timezone}`);
  if (info.capital) out.push(`- 首都：${info.capital}`);
  if (info.callingCode) out.push(`- 国际区号：+${info.callingCode}`);
  if (info.borders?.length) out.push(`- 相邻国家：${info.borders.join(" / ")}`);

  out.push("", "## 网络", "");
  if (info.asn) out.push(`- ASN：${info.asn}`);
  if (info.asnOwner || info.isp)
    out.push(`- 运营商：${info.asnOwner || info.isp}`);
  if (info.sources?.length)
    out.push(
      `- 多源归属：${info.sources
        .map((s) =>
          s.source === "antping"
            ? `antping（默认中国）：${s.country}`
            : `${s.source}：${s.country}`,
        )
        .join(" / ")}`,
    );

  out.push("", "## 风险画像", "");
  out.push(`- 分级：${verdict.grade ?? "不评级"}（${verdict.label}）`);
  if (verdict.score !== null) out.push(`- 信任分：${verdict.score}/100`);
  if (info.risk?.abuserLevel) out.push(`- 滥用等级：${info.risk.abuserLevel}`);
  const hitFlags = info.risk
    ? FLAG_LABELS.filter((f) => info.risk!.flags[f.key]).map((f) => f.label)
    : [];
  if (hitFlags.length) out.push(`- 类型命中：${hitFlags.join(" / ")}`);
  if (info.risk?.threats.length)
    out.push(`- 威胁情报：${info.risk.threats.join(" / ")}`);
  for (const c of verdict.capped) out.push(`- 封顶原因：${c}`);

  if (registry) {
    out.push("", "## 注册信息", "");
    out.push(`- RIR：${registry.rir}`);
    if (registry.name || registry.handle)
      out.push(
        `- 登记：${[registry.name, registry.handle].filter(Boolean).join(" · ")}`,
      );
    if (registry.range) out.push(`- 网段：${registry.range}`);
    if (registry.originAsns?.length)
      out.push(
        `- BGP 起源：${registry.originAsns
          .map((a) => `AS${a.asn}${a.holder ? " " + a.holder : ""}`)
          .join(" / ")}`,
      );
    if (registry.abuseEmail) out.push(`- 滥用联系：${registry.abuseEmail}`);
    if (registry.status) out.push(`- 登记状态：${registry.status}`);
  }

  if (info.traces?.length || myIp) {
    out.push("", "## 数据源健康", "");
    if (myIp)
      out.push(
        `- 我的 IP 来源：${myIp.source}（${myIp.verified ? "已交叉验证" : "单源未验证"}）`,
      );
    for (const t of info.traces ?? []) {
      const bits = [
        `- ${t.label}（${t.role}）：${SOURCE_STATUS_TEXT[t.status]}`,
      ];
      if (t.ms !== undefined) bits.push(`${t.ms} ms`);
      if (t.detail) bits.push(t.detail);
      out.push(bits.join("，"));
    }
  }

  if (info.security.length) {
    out.push("", "## 安全分析", "");
    out.push("| 来源 | 代理 | 服务器 | 滥用 | 类型 | 分值 |");
    out.push("|---|---|---|---|---|---|");
    const cell = (v: boolean | null | undefined) =>
      v === true ? "是" : v === false ? "否" : "—";
    for (const s of info.security)
      out.push(
        `| ${s.source} | ${cell(s.isProxy)} | ${cell(s.isServer)} | ${cell(s.isAbuser)} | ${s.ipType ?? "—"} | ${s.score ?? "—"} |`,
      );
  }

  if (info.notes.length) {
    out.push("", "## 备注", "");
    for (const n of info.notes) out.push(`- ${n}`);
  }

  out.push(
    "",
    "---",
    "IP 定位为区县/城市级精度，不代表设备真实位置。报告由 IPcoonfig 在浏览器本地生成。",
    "",
  );
  return out.join("\n");
}
