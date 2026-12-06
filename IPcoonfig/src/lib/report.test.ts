import { describe, expect, it } from "vitest";
import { buildReport } from "./report";
import type { IpInfo } from "./types";

const info: IpInfo = {
  ip: "8.8.8.8",
  source: "antping",
  country: "美国",
  asn: "AS15169",
  asnOwner: "Google LLC",
  lat: 37.4,
  lng: -122.1,
  security: [
    {
      source: "ip.net.coffee",
      isProxy: false,
      isServer: true,
      ipType: "机房",
    },
  ],
  notes: ["antping 主源不可用"],
  risk: {
    trustScore: 82,
    abuserLevel: "safe",
    threats: [],
    flags: {
      bogon: false,
      datacenter: true,
      residential: false,
      vpn: false,
      proxy: false,
      tor: false,
      crawler: false,
      abuser: false,
      mobile: false,
      publicService: false,
    },
    companyType: "hosting",
  },
  traces: [
    { id: "antping", label: "antping", role: "主源", status: "ok", ms: 321 },
    {
      id: "ip.net.coffee",
      label: "ip.net.coffee",
      role: "主源",
      status: "failed",
      ms: 8000,
      detail: "HTTP 503",
    },
  ],
};

describe("buildReport", () => {
  it("包含目标 / 网络 / 风险分级 / 注册信息 / 源健康 / 安全表 / 备注", () => {
    const md = buildReport(info, {
      registry: {
        rir: "ARIN",
        range: "8.8.8.0 – 8.8.8.255",
        abuseEmail: "network-abuse@example.com",
      },
      streetAddress: "Mountain View",
      myIp: { source: "antping", verified: true },
    });
    expect(md).toContain("IPcoonfig 查询报告");
    expect(md).toContain("- IP：8.8.8.8");
    expect(md).toContain("归属地：美国");
    expect(md).toContain("经纬度（WGS-84）：-122.1, 37.4");
    expect(md).toContain("ASN：AS15169");
    expect(md).toContain("分级：B（一般信誉网络）");
    expect(md).toContain("信任分：82/100");
    expect(md).toContain("类型命中：机房");
    expect(md).toContain("封顶原因：机房/托管网络");
    expect(md).toContain("RIR：ARIN");
    expect(md).toContain("network-abuse@example.com");
    expect(md).toContain("- antping（主源）：正常，321 ms");
    expect(md).toContain("HTTP 503");
    expect(md).toContain("我的 IP 来源：antping（已交叉验证）");
    expect(md).toContain("| ip.net.coffee | 否 | 是 |");
    expect(md).toContain("antping 主源不可用");
  });

  it("风险画像缺失时明示不可用，不凑分", () => {
    const bare: IpInfo = {
      ip: "1.1.1.1",
      source: "ipwho.is",
      security: [],
      notes: [],
    };
    const md = buildReport(bare);
    expect(md).toContain("风险画像不可用");
    expect(md).not.toContain("信任分");
    expect(md).not.toContain("数据源健康");
  });

  it("无注册信息时不渲染该段", () => {
    const md = buildReport({
      ip: "1.1.1.1",
      source: "ipwho.is",
      security: [],
      notes: [],
    });
    expect(md).not.toContain("## 注册信息");
  });
});
