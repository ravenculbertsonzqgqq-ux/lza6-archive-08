import { beforeEach, describe, expect, it, vi } from "vitest";
import { diverseSources, queryIp, reverseGeocode } from "./ipQuery";
import type { SourceTrace } from "./sources";

vi.stubGlobal("localStorage", {
  getItem: () => null,
  setItem: () => {},
});

type FetchHandler = (url: string) => unknown;

function stubFetch(handler: FetchHandler) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      const body = handler(url);
      if (body instanceof Response) return body;
      if (body instanceof Error) throw body;
      if (body instanceof Uint8Array)
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => body.buffer,
        } as unknown as Response;
      return { ok: true, status: 200, json: async () => body } as Response;
    }),
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
});

describe("queryIp", () => {
  it("antping 成功：拆分 address 为 prov/city，运营商名归入 isp", async () => {
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "上海市/上海市/浦东新区/电信",
            asn: "AS4812",
            asnOwner: "CHINANET-SH",
            lng: "121.47",
            lat: "31.23",
            risk: "低",
            ipSecurity: [],
          },
        };
      throw new Error(`unexpected url ${url}`);
    });

    const info = await queryIp("1.2.3.4");
    expect(info.source).toBe("antping");
    expect(info.prov).toBe("上海市");
    expect(info.city).toBe("上海市");
    expect(info.isp).toBe("电信");
    expect(info.district).toBe("浦东新区");
    expect(info.lat).toBeCloseTo(31.23);
  });

  it("address 第三段是运营商名时归入 isp，district 置空", async () => {
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "北京市/北京市/中国联通",
            lng: "116.4",
            lat: "39.9",
            ipSecurity: [],
          },
        };
      throw new Error(`unexpected url ${url}`);
    });

    const info = await queryIp("1.2.3.4");
    expect(info.isp).toBe("中国联通");
    expect(info.district).toBeUndefined();
  });

  it("antping 失败时兜底 ipwho.is 并合并结果", async () => {
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ipwho.is"))
        return {
          success: true,
          ip: "5.6.7.8",
          country: "德国",
          region: "黑森州",
          city: "法兰克福",
          latitude: 50.11,
          longitude: 8.68,
          continent: "欧洲",
          flag: { emoji: "🇩🇪" },
          timezone: { id: "Europe/Berlin" },
          capital: "柏林",
          calling_code: "49",
          borders: "AT,CH,CZ,DK,FR,LU,NL,PL",
          connection: { isp: "Hetzner", org: "Hetzner Online", asn: 24940 },
        };
      throw new Error("ip-api unreachable");
    });

    const info = await queryIp("5.6.7.8");
    expect(info.source).toBe("ipwho.is");
    expect(info.country).toBe("德国");
    expect(info.isp).toBe("Hetzner");
    expect(info.continent).toBe("欧洲");
    expect(info.flag).toBe("🇩🇪");
    expect(info.timezone).toBe("Europe/Berlin");
    expect(info.capital).toBe("柏林");
    expect(info.callingCode).toBe("49");
    expect(info.borders).toEqual([
      "AT",
      "CH",
      "CZ",
      "DK",
      "FR",
      "LU",
      "NL",
      "PL",
    ]);
    expect(info.notes[0]).toContain("主源不可用");
  });

  it("ip-api 返回 fail 状态时按失败处理，不影响 ipwho 兜底", async () => {
    vi.stubGlobal("location", { protocol: "http:" });
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee"))
        return new Response("err", { status: 500 });
      if (url.includes("ipwho.is"))
        return { success: true, ip: "5.6.7.8", country: "德国" };
      if (url.includes("ip-api.com"))
        return { status: "fail", message: "reserved range" };
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryIp("5.6.7.8");
    expect(info.source).toBe("ipwho.is");
  });

  it("https 环境跳过 ip-api.com：记为跳过而非失败，错误聚合不含协议噪声", async () => {
    vi.stubGlobal("location", { protocol: "https:" });
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee"))
        return new Response("err", { status: 500 });
      if (url.includes("ipwho.is")) return { success: false, message: "限流" };
      throw new Error(`unexpected url ${url}`);
    });
    let message = "";
    try {
      await queryIp("9.9.9.9");
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain("全部数据源查询失败");
    expect(message).not.toContain("ip-api");
  });

  it("全部数据源失败时抛出含各源错误的异常", async () => {
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ipwho.is")) return { success: false, message: "限流" };
      throw new Error("ip-api unreachable");
    });

    await expect(queryIp("9.9.9.9")).rejects.toThrow(/全部数据源查询失败/);
  });

  it("有效 token 缓存命中时不重新签发 token", async () => {
    vi.resetModules();
    const jwt = `h.${btoa(JSON.stringify({ exp: 9_999_999_999 }))}.s`;
    vi.stubGlobal("localStorage", {
      getItem: () => jwt,
      setItem: () => {},
    });
    stubFetch((url) => {
      if (url.includes("ip.net.coffee")) return { ip: "1.2.3.4" };
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: { ip: "1.2.3.4", address: "上海市/上海市/浦东新区/电信" },
        };
      throw new Error(`不应请求 ${url}`);
    });

    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("antping");
  });
});

describe("reverseGeocode", () => {
  it("成功时返回 display_name 并缓存，同坐标不重复请求", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ display_name: "上海市黄浦区人民广场" }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(reverseGeocode(31.2333, 121.475)).resolves.toBe(
      "上海市黄浦区人民广场",
    );
    await expect(reverseGeocode(31.2333, 121.475)).resolves.toBe(
      "上海市黄浦区人民广场",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("请求失败时静默返回 null", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(reverseGeocode(50.11, 8.68)).resolves.toBeNull();
  });

  it("非 2xx 响应静默返回 null 且不写缓存，重试重新请求", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        return { ok: false, status: 503, json: async () => ({}) } as Response;
      }),
    );
    await expect(reverseGeocode(50.12, 8.69)).resolves.toBeNull();
    await expect(reverseGeocode(50.12, 8.69)).resolves.toBeNull();
    expect(calls).toBe(2);
  });

  it("失败不写缓存：同坐标重试会重新请求", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        if (calls === 1) throw new Error("offline");
        return {
          ok: true,
          status: 200,
          json: async () => ({ display_name: "上海市黄浦区" }),
        };
      }),
    );
    await expect(reverseGeocode(41.001, 101.001)).resolves.toBeNull();
    await expect(reverseGeocode(41.001, 101.001)).resolves.toBe("上海市黄浦区");
    expect(calls).toBe(2);
  });

  it("写入第 51 个坐标时驱逐最旧条目，重查最旧坐标重新请求", async () => {
    vi.resetModules();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ display_name: "addr" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const fresh = await import("./ipQuery");
    for (let i = 0; i < 50; i++)
      await fresh.reverseGeocode(10 + i * 0.01, 20 + i * 0.01);
    expect(fetchMock).toHaveBeenCalledTimes(50);
    await fresh.reverseGeocode(10, 20); // 上限内，最旧仍在缓存
    expect(fetchMock).toHaveBeenCalledTimes(50);
    await fresh.reverseGeocode(10.5, 20.5); // 写入第 51 条，驱逐最旧
    expect(fetchMock).toHaveBeenCalledTimes(51);
    await fresh.reverseGeocode(10, 20); // 已被驱逐，重新请求
    expect(fetchMock).toHaveBeenCalledTimes(52);
  });

  it("同坐标并发反向地理编码只发一次请求（单飞）", async () => {
    vi.resetModules();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 30)); // 保持 inflight 窗口
        return {
          ok: true,
          status: 200,
          json: async () => ({ display_name: "X" }),
        };
      }),
    );
    const fresh = await import("./ipQuery");
    const [a, b] = await Promise.all([
      fresh.reverseGeocode(42.1, 102.1),
      fresh.reverseGeocode(42.1, 102.1),
    ]);
    expect(a).toBe("X");
    expect(b).toBe("X");
    expect(calls).toBe(1);
  });
});

describe("queryIp 边界", () => {
  it("缓存的 token 损坏时重新签发", async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", { getItem: () => "bad", setItem: () => {} });
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return { code: 200, data: { ip: "1.2.3.4", address: "上海市/上海市" } };
      if (url.includes("ip.net.coffee")) throw new Error("down");
      throw new Error(`unexpected ${url}`);
    });
    const fresh = await import("./ipQuery");
    await expect(fresh.queryIp("1.2.3.4")).resolves.toMatchObject({
      source: "antping",
    });
  });

  it("ip.net.coffee 非 2xx 时仅返回 antping 结果", async () => {
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return { code: 200, data: { ip: "1.2.3.4", address: "上海市/上海市" } };
      if (url.includes("ip.net.coffee"))
        return new Response("err", { status: 500 });
      throw new Error(`unexpected ${url}`);
    });
    const info = await queryIp("1.2.3.4");
    expect(info.source).toBe("antping");
    expect(info.security).toEqual([]);
  });

  it("双主源失败后 ipwho + ip-api 合并为 mixed", async () => {
    vi.stubGlobal("location", { protocol: "http:" });
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee")) throw new Error("down");
      if (url.includes("ipwho.is"))
        return {
          success: true,
          ip: "1.2.3.4",
          country: "德国",
          region: "黑森",
          city: "法兰克福",
          latitude: 50.1,
          longitude: 8.6,
          connection: { isp: "Hetzner", asn: 24940, org: "Hetzner" },
        };
      if (url.includes("ip-api.com"))
        return {
          status: "success",
          query: "1.2.3.4",
          country: "德国",
          regionName: "黑森州",
          city: "法兰克福",
          lat: 50.11,
          lon: 8.68,
          isp: "Hetzner-API",
          as: "AS24940",
          org: "Hetzner Online",
          proxy: false,
          hosting: true,
        };
      throw new Error(`unexpected ${url}`);
    });
    const info = await queryIp("1.2.3.4");
    expect(info.source).toBe("mixed");
    expect(info.security.some((s) => s.source === "ip-api")).toBe(true);
    expect(info.notes[0]).toContain("主源不可用");
    // 首源已有字段保留，第二源只补空（region"黑森"不被 regionName"黑森州"覆盖）
    expect(info.prov).toBe("黑森");
    expect(info.isp).toBe("Hetzner");
  });

  it("mixed 合并：首源 isp 为空时由第二源补空", async () => {
    vi.stubGlobal("location", { protocol: "http:" });
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee")) throw new Error("down");
      if (url.includes("ipwho.is"))
        return {
          success: true,
          ip: "9.9.9.9",
          country: "美国",
          region: "加州",
          city: "洛杉矶",
          latitude: 34.0,
          longitude: -118.2,
        };
      if (url.includes("ip-api.com"))
        return {
          status: "success",
          query: "9.9.9.9",
          country: "美国",
          regionName: "加州",
          city: "洛杉矶",
          lat: 34.0,
          lon: -118.2,
          isp: "Cloudflare",
          as: "AS13335",
          org: "Cloudflare",
          proxy: false,
          hosting: true,
        };
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryIp("9.9.9.9");
    expect(info.source).toBe("mixed");
    expect(info.isp).toBe("Cloudflare"); // 首源缺 isp，第二源补空
  });
});

describe("queryIp 多主源", () => {
  it("antping 与 ip.net.coffee 并行成功：合并安全矩阵并以 netcoffee 坐标补缺", async () => {
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "8.8.8.8",
            address: "美国/谷歌公司",
            asn: "ASN15169",
            asnOwner: "谷歌公司",
            ipSecurity: [{ source: "scamalytics", score: "0" }],
          },
        };
      if (url.includes("ip.net.coffee/api/ipv2/lookup/8.8.8.8"))
        return {
          ip: "8.8.8.8",
          is_datacenter: true,
          isResidential: false,
          is_proxy: false,
          is_abuser: false,
          is_bogon: false,
          is_mobile: false,
          is_public_service: false,
          is_vpn: false,
          is_tor: false,
          is_crawler: false,
          company_type: "hosting",
          trust_score: 63,
          registered_country_code: "us",
          intelligence: {
            threats: [{ label: "示例威胁", severity: "info" }, "plain-threat"],
            abuser_level: "safe",
          },
          asn: 15169,
          asOrganization: "Google LLC",
          country: "United States",
          countryCode: "us",
          geo_sources: [{ src: "g3", lat: 37.42, lon: -122.08 }],
        };
      throw new Error(`unexpected url ${url}`);
    });

    const info = await queryIp("8.8.8.8");
    expect(info.source).toBe("antping");
    // antping 的 country 恒为「中国」，海外 IP 以 netcoffee 校正
    expect(info.country).toBe("United States");
    expect(info.security.map((s) => s.source)).toEqual([
      "scamalytics",
      "ip.net.coffee",
    ]);
    expect(info.security[1].isServer).toBe(true);
    expect(info.lat).toBeCloseTo(37.42);
    expect(info.lng).toBeCloseTo(-122.08);
    // 多源归属对照：两个主源的国家标注都保留
    expect(info.sources).toEqual([
      { source: "antping", country: "中国", code: "CN" },
      { source: "ip.net.coffee", country: "United States", code: "us" },
    ]);
    // 风险画像：信任分 / 威胁情报归一 / 10 项 flag / 登记国代码
    expect(info.risk).toMatchObject({
      trustScore: 63,
      abuserLevel: "safe",
      threats: ["示例威胁", "plain-threat"],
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
      countryCode: "us",
      registeredCountryCode: "us",
    });
  });

  it("antping 失败而 ip.net.coffee 成功时直接返回 netcoffee 结果", async () => {
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee/api/ipv2/lookup/5.6.7.8"))
        return {
          ip: "5.6.7.8",
          country: "Germany",
          countryCode: "de",
          asn: 24940,
          asOrganization: "Hetzner Online",
          company_type: "hosting",
          is_datacenter: true,
          abuser_score: "0.1 (Low)",
        };
      throw new Error(`unexpected url ${url}`);
    });

    const info = await queryIp("5.6.7.8");
    expect(info.source).toBe("ip.net.coffee");
    expect(info.notes.join(" ")).toContain("使用 ip.net.coffee");
    expect(info.asn).toBe("AS24940");
    expect(info.security[0]).toMatchObject({
      source: "ip.net.coffee",
      isServer: true,
      score: "0.1 (Low)",
    });
  });

  it("ip.net.coffee 多条 geo 源按精度排序，取 accuracy_km 最小的一条", async () => {
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee/api/ipv2/lookup/5.6.7.8"))
        return {
          ip: "5.6.7.8",
          country: "Germany",
          geo_sources: [
            { src: "coarse", lat: 50.0, lon: 8.0, accuracy_km: 50 },
            { src: "precise", lat: 50.11, lon: 8.68, accuracy_km: 5 },
          ],
        };
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryIp("5.6.7.8");
    expect(info.lat).toBeCloseTo(50.11);
    expect(info.lng).toBeCloseTo(8.68);
  });

  it("域名查询时用 antping 解析出的 IP 补查 ip.net.coffee", async () => {
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "上海市/上海市/电信",
            ipSecurity: [],
          },
        };
      if (url.includes("ip.net.coffee/api/ipv2/lookup/1.2.3.4"))
        return { ip: "1.2.3.4", company_type: "isp", asn: 4134 };
      throw new Error(`unexpected url ${url}`);
    });

    const info = await queryIp("example.com");
    expect(info.source).toBe("antping");
    expect(info.security).toHaveLength(1);
    expect(info.security[0].source).toBe("ip.net.coffee");
  });

  it("在线源全部失败时回落到本地纯真离线库", async () => {
    // 最小 qqwry.dat：单条记录 1.0.0.0–1.255.255.255 → "CN-FJ-QZ"/"Telecom"（GBK 对 ASCII 透明）
    const country = "CN-FJ-QZ";
    const area = "Telecom";
    const recLen = 4 + country.length + 1 + area.length + 1;
    const fixture = new Uint8Array(8 + recLen + 7);
    const dv = new DataView(fixture.buffer);
    dv.setUint32(0, 8 + recLen, true);
    dv.setUint32(4, 8 + recLen, true);
    dv.setUint32(8, 0x01ffffff, true); // endIP 1.255.255.255
    fixture.set(new TextEncoder().encode(country), 12);
    fixture.set(new TextEncoder().encode(area), 12 + country.length + 1);
    dv.setUint32(8 + recLen, 0x01000000, true); // startIP
    fixture[8 + recLen + 4] = 8; // 记录偏移低 3 字节
    fixture[8 + recLen + 5] = 0;
    fixture[8 + recLen + 6] = 0;

    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url === "https://ip.net.coffee/api/ipv2/lookup/1.2.3.4")
        throw new Error("down");
      if (url.includes("ipwho.is")) return { success: false, message: "限流" };
      if (url.includes("ip-api.com")) throw new Error("down");
      if (url.includes("qqwry.dat")) return fixture;
      throw new Error(`unexpected url ${url}`);
    });

    const info = await queryIp("1.2.3.4");
    expect(info.source).toBe("qqwry");
    expect(info.country).toBe("CN");
    expect(info.prov).toBe("FJ");
    expect(info.city).toBe("QZ");
    expect(info.isp).toBe("Telecom");
    expect(info.notes[0]).toContain("本地离线库");
  });

  it("localStorage 抛错时仍能从内存 token 完成 antping 查询", async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    });
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "上海市/上海市/电信",
            ipSecurity: [],
          },
        };
      if (url.includes("ip.net.coffee")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("antping");
  });

  it("antping 网络 TypeError 直接降级，不重试 token", async () => {
    vi.resetModules();
    let tokenCalls = 0;
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) {
        tokenCalls++;
        return { code: 200, data: "tok" };
      }
      if (url.includes("/ping/getIpAddress"))
        throw new TypeError("Failed to fetch");
      if (url.includes("ip.net.coffee")) throw new Error("down");
      if (url.includes("ipwho.is"))
        return { success: true, ip: "1.2.3.4", country: "中国" };
      if (url.includes("ip-api.com")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("ipwho.is");
    expect(tokenCalls).toBe(1);
  });

  it("antping 超时直接降级，不重试 token", async () => {
    vi.resetModules();
    let tokenCalls = 0;
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) {
        tokenCalls++;
        return { code: 200, data: "tok" };
      }
      if (url.includes("/ping/getIpAddress"))
        throw new DOMException(
          "The operation was aborted due to timeout.",
          "TimeoutError",
        );
      if (url.includes("ip.net.coffee")) throw new Error("down");
      if (url.includes("ipwho.is"))
        return { success: true, ip: "1.2.3.4", country: "中国" };
      if (url.includes("ip-api.com")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("ipwho.is");
    expect(tokenCalls).toBe(1);
  });

  it("ipwho.is HTTP 500 返回可读错误", async () => {
    vi.resetModules();
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee")) throw new Error("down");
      if (url.includes("ipwho.is")) return new Response("err", { status: 500 });
      if (url.includes("ip-api.com")) throw new Error("down");
      if (url.includes("qqwry.dat")) throw new Error("offline");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    await expect(fresh.queryIp("1.2.3.4")).rejects.toThrow(
      /ipwho\.is HTTP 500/,
    );
  });

  it("并发查询时 token 单飞：签发端点只被调用一次", async () => {
    vi.resetModules();
    let tokenCalls = 0;
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) {
        tokenCalls++;
        return { code: 200, data: "tok" };
      }
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "1.1.1.1",
            address: "上海市/上海市/电信",
            ipSecurity: [],
          },
        };
      if (url.includes("ip.net.coffee")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const [a, b] = await Promise.all([
      fresh.queryIp("1.1.1.1"),
      fresh.queryIp("2.2.2.2"),
    ]);
    expect(a.source).toBe("antping");
    expect(b.source).toBe("antping");
    expect(tokenCalls).toBe(1);
  });

  it("缓存 token 剩余不足 300s 时重新签发", async () => {
    vi.resetModules();
    let tokenCalls = 0;
    // exp 取 now+250：正确实现（余量<300s）重签；阈值若被误改到 ≤250 则会命中缓存
    const almostExpired = `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 250 }))}.s`;
    vi.stubGlobal("localStorage", {
      getItem: () => almostExpired,
      setItem: () => {},
    });
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) {
        tokenCalls++;
        return { code: 200, data: "fresh-token" };
      }
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "上海市/上海市/电信",
            ipSecurity: [],
          },
        };
      if (url.includes("ip.net.coffee")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("antping");
    expect(tokenCalls).toBe(1);
  });

  it("antping 服务端拒答时强刷 token 重试一次成功", async () => {
    vi.resetModules();
    let tokenCalls = 0;
    let pingCalls = 0;
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) {
        tokenCalls++;
        return { code: 200, data: `tok-${tokenCalls}` };
      }
      if (url.includes("/ping/getIpAddress")) {
        pingCalls++;
        if (pingCalls === 1) return new Response("err", { status: 500 });
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "上海市/上海市/电信",
            ipSecurity: [],
          },
        };
      }
      if (url.includes("ip.net.coffee")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("antping");
    expect(pingCalls).toBe(2);
    expect(tokenCalls).toBe(2); // 首签 + 强刷一次
  });

  it("antping HTTP 200 但业务码非 200 时同样强刷 token 重试", async () => {
    vi.resetModules();
    let tokenCalls = 0;
    let pingCalls = 0;
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) {
        tokenCalls++;
        return { code: 200, data: "tok" };
      }
      if (url.includes("/ping/getIpAddress")) {
        pingCalls++;
        if (pingCalls === 1) return { code: 500, data: null };
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "上海市/上海市/电信",
            ipSecurity: [],
          },
        };
      }
      if (url.includes("ip.net.coffee")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("antping");
    expect(tokenCalls).toBe(2);
  });

  it("token 签发响应异常时整体降级且不写入坏 token", async () => {
    vi.resetModules();
    const writes: string[] = [];
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: (_k: string, v: string) => writes.push(v),
    });
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 429, data: null };
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    await expect(fresh.queryIp("1.2.3.4")).rejects.toThrow(
      /全部数据源查询失败/,
    );
    expect(writes).toEqual([]);
  });

  it("强刷 token 重试仍失败时兜底且不无限重试", async () => {
    vi.resetModules();
    let tokenCalls = 0;
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) {
        tokenCalls++;
        return { code: 200, data: "tok" };
      }
      if (url.includes("/ping/getIpAddress"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee")) throw new Error("down");
      if (url.includes("ipwho.is"))
        return { success: true, ip: "1.2.3.4", country: "中国" };
      if (url.includes("ip-api.com")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const fresh = await import("./ipQuery");
    const info = await fresh.queryIp("1.2.3.4");
    expect(info.source).toBe("ipwho.is");
    expect(tokenCalls).toBe(2); // 首签 + 强刷一次后停止
  });
});

describe("diverseSources", () => {
  it("同义国名（中英文）不显示对照行", () => {
    expect(
      diverseSources([
        { source: "antping", country: "中国", code: "CN" },
        { source: "ip.net.coffee", country: "China", code: "cn" },
      ]),
    ).toBeNull();
  });

  it("国家代码不同时返回两源（8.8.8.8 场景）", () => {
    const sources = [
      { source: "antping", country: "中国", code: "CN" },
      { source: "ip.net.coffee", country: "United States", code: "us" },
    ];
    expect(diverseSources(sources)).toEqual(sources);
  });

  it("次源缺国家代码时不显示（无法证明差异）", () => {
    expect(
      diverseSources([
        { source: "antping", country: "中国", code: "CN" },
        { source: "ip.net.coffee", country: "China" },
      ]),
    ).toBeNull();
  });

  it("少于两源时返回 null", () => {
    expect(diverseSources(undefined)).toBeNull();
    expect(
      diverseSources([{ source: "antping", country: "中国", code: "CN" }]),
    ).toBeNull();
  });
});

describe("源健康追踪（traces）", () => {
  const byId = (info: { traces?: SourceTrace[] }) =>
    Object.fromEntries((info.traces ?? []).map((t) => [t.id, t]));

  it("主源全部成功：两主源 ok（含耗时），兜底与离线库 skipped", async () => {
    stubFetch((url) => {
      if (url.includes("/auth/publicKey")) return { code: 200, data: "tok" };
      if (url.includes("/ping/getIpAddress"))
        return {
          code: 200,
          data: {
            ip: "1.2.3.4",
            address: "上海市/上海市/电信",
            ipSecurity: [],
          },
        };
      if (url.includes("ip.net.coffee/api/ipv2/lookup/1.2.3.4"))
        return { ip: "1.2.3.4", company_type: "isp", asn: 4134 };
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryIp("1.2.3.4");
    const t = byId(info);
    expect(t["antping"]!.status).toBe("ok");
    expect(typeof t["antping"]!.ms).toBe("number");
    expect(t["ip.net.coffee"]!.status).toBe("ok");
    expect(t["ipwho.is"]!.status).toBe("skipped");
    expect(t["ip-api"]!.status).toBe("skipped");
    expect(t["qqwry"]!.status).toBe("skipped");
  });

  it("主源失败降级兜底：失败源带原因与耗时，兜底源 ok", async () => {
    stubFetch((url) => {
      if (url.includes("antping.com"))
        return new Response("err", { status: 500 });
      if (url.includes("ip.net.coffee")) throw new Error("down");
      if (url.includes("ipwho.is"))
        return { success: true, ip: "1.2.3.4", country: "中国" };
      if (url.includes("ip-api.com")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryIp("1.2.3.4");
    const t = byId(info);
    expect(t["antping"]!.status).toBe("failed");
    expect(t["antping"]!.detail).toContain("HTTP 500");
    expect(typeof t["antping"]!.ms).toBe("number");
    expect(t["ip.net.coffee"]!.status).toBe("failed");
    expect(t["ipwho.is"]!.status).toBe("ok");
    expect(t["qqwry"]!.status).toBe("skipped");
  });
});
