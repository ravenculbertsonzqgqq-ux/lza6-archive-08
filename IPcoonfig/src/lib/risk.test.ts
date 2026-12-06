import { describe, expect, it } from "vitest";
import { gradeRisk } from "./risk";
import type { IpRiskProfile } from "./types";

function profile(overrides: Partial<IpRiskProfile> = {}): IpRiskProfile {
  return {
    trustScore: 80,
    threats: [],
    flags: {
      bogon: false,
      datacenter: false,
      residential: false,
      vpn: false,
      proxy: false,
      tor: false,
      crawler: false,
      abuser: false,
      mobile: false,
      publicService: false,
    },
    ...overrides,
  };
}

describe("gradeRisk", () => {
  it("源未返回：明确不可用，不凑分", () => {
    const v = gradeRisk(undefined);
    expect(v.grade).toBeNull();
    expect(v.score).toBeNull();
    expect(v.tone).toBe("neutral");
    expect(v.label).toContain("不可用");
  });

  it("公共基础服务（DNS/CDN）不参与评级", () => {
    const v = gradeRisk(
      profile({
        trustScore: 63,
        flags: { ...profile().flags, publicService: true, datacenter: true },
      }),
    );
    expect(v.grade).toBeNull();
    expect(v.label).toContain("公共基础服务");
    expect(v.score).toBe(63);
  });

  it("信任分缺失：不评级", () => {
    const v = gradeRisk(profile({ trustScore: undefined }));
    expect(v.grade).toBeNull();
    expect(v.label).toContain("信任分缺失");
  });

  it("S：高信任分 + 住宅 ISP + 登记国一致 + 无命中项", () => {
    const v = gradeRisk(
      profile({
        trustScore: 95,
        companyType: "isp",
        countryCode: "jp",
        registeredCountryCode: "JP",
        flags: { ...profile().flags, residential: true },
      }),
    );
    expect(v.grade).toBe("S");
    expect(v.tone).toBe("good");
    expect(v.capped).toEqual([]);
  });

  it("同分但登记国不一致：S 降为 A", () => {
    const v = gradeRisk(
      profile({
        trustScore: 95,
        companyType: "isp",
        countryCode: "us",
        registeredCountryCode: "de",
        flags: { ...profile().flags, residential: true },
      }),
    );
    expect(v.grade).toBe("A");
  });

  it("A：高信任分但非优选类型", () => {
    const v = gradeRisk(profile({ trustScore: 91 }));
    expect(v.grade).toBe("A");
  });

  it("B：机房网络向下封顶（95 分也只能到 B，并记录封顶原因）", () => {
    const v = gradeRisk(
      profile({
        trustScore: 95,
        companyType: "hosting",
        flags: { ...profile().flags, datacenter: true },
      }),
    );
    expect(v.grade).toBe("B");
    expect(v.tone).toBe("warn");
    expect(v.capped).toContain("机房/托管网络");
  });

  it("C：Tor 出口封顶，即便信任分很高", () => {
    const v = gradeRisk(
      profile({
        trustScore: 99,
        flags: { ...profile().flags, tor: true },
      }),
    );
    expect(v.grade).toBe("C");
    expect(v.tone).toBe("bad");
    expect(v.capped).toContain("命中 Tor 出口");
  });

  it("C：威胁情报命中封顶并列出标签", () => {
    const v = gradeRisk(profile({ trustScore: 88, threats: ["C2 节点"] }));
    expect(v.grade).toBe("C");
    expect(v.capped.join(" ")).toContain("C2 节点");
  });

  it("B：VPN 出口封顶（88 分降为 B）", () => {
    const v = gradeRisk(
      profile({ trustScore: 88, flags: { ...profile().flags, vpn: true } }),
    );
    expect(v.grade).toBe("B");
    expect(v.capped).toContain("命中 VPN 出口");
  });

  it("住宅与机房标记冲突：类型待确认并封顶 B", () => {
    const v = gradeRisk(
      profile({
        trustScore: 96,
        flags: {
          ...profile().flags,
          residential: true,
          datacenter: true,
        },
      }),
    );
    expect(v.grade).toBe("B");
    expect(v.capped).toContain("住宅与机房标记冲突，类型待确认");
  });

  it("非 safe 滥用等级封顶 B", () => {
    const v = gradeRisk(profile({ trustScore: 93, abuserLevel: "medium" }));
    expect(v.grade).toBe("B");
    expect(v.capped).toContain("滥用等级：medium");
  });

  it("companyType=hosting 但 datacenter flag 缺失：同样封顶 B", () => {
    const v = gradeRisk(profile({ trustScore: 95, companyType: "hosting" }));
    expect(v.grade).toBe("B");
    expect(v.capped).toContain("机房/托管网络");
  });

  it("信任分分档：75 分为 B，74 分为 C", () => {
    expect(gradeRisk(profile({ trustScore: 75 })).grade).toBe("B");
    expect(gradeRisk(profile({ trustScore: 74 })).grade).toBe("C");
  });
});
