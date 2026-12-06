import { beforeEach, describe, expect, it, vi } from "vitest";

type Module = typeof import("./registry");
let queryRegistry: Module["queryRegistry"];

type FetchHandler = (url: string) => unknown;

function stubFetch(handler: FetchHandler) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      const body = handler(url);
      if (body instanceof Error) throw body;
      if (body instanceof Response) return body;
      return { ok: true, status: 200, json: async () => body } as Response;
    }),
  );
}

const BOOT4 = {
  version: "1.0",
  services: [
    [["8.0.0.0/8"], ["https://rdap.arin.net/registry/"]],
    [["1.0.0.0/8"], ["https://rdap.apnic.net/"]],
    [["80.0.0.0/8"], ["https://rdap.db.ripe.net/"]],
  ],
};

const BOOT6 = {
  version: "1.0",
  services: [[["2400::/12"], ["https://rdap.apnic.net/"]]],
};

// ARIN 真实响应裁剪（8.8.8.8）
const ARIN_RDAP = {
  objectClassName: "ip network",
  handle: "NET-8-8-8-0-2",
  startAddress: "8.8.8.0",
  endAddress: "8.8.8.255",
  ipVersion: "v4",
  name: "GOGL",
  status: ["active"],
  entities: [
    {
      handle: "GOGL",
      roles: ["registrant"],
      vcardArray: [
        "vcard",
        [
          ["version", {}, "text", "4.0"],
          ["fn", {}, "text", "Google LLC"],
        ],
      ],
    },
    {
      handle: "ABUSE5250-ARIN",
      roles: ["abuse"],
      vcardArray: [
        "vcard",
        [
          ["version", {}, "text", "4.0"],
          ["fn", {}, "text", "Abuse"],
          ["email", {}, "text", "abuse@google.com"],
        ],
      ],
    },
  ],
};

// RIPEstat prefix-overview 真实响应裁剪
const RIPE_ASN = {
  status: "ok",
  data: {
    resource: "8.8.8.0/24",
    asns: [{ asn: 15169, holder: "GOOGLE - Google LLC" }],
    prefixes: [],
  },
};

beforeEach(async () => {
  vi.unstubAllGlobals();
  // bootstrap 缓存在模块级，每个用例必须拿全新模块实例
  vi.resetModules();
  ({ queryRegistry } = await import("./registry"));
});

describe("queryRegistry", () => {
  it("8.8.8.8：合并 RDAP 注册信息与 BGP 起源", async () => {
    const seenUrls: string[] = [];
    stubFetch((url) => {
      seenUrls.push(url);
      if (url.includes("ipv4.json")) return BOOT4;
      if (url.includes("rdap.arin.net")) return ARIN_RDAP;
      if (url.includes("stat.ripe.net")) return RIPE_ASN;
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryRegistry("8.8.8.8");
    expect(info).toMatchObject({
      rir: "ARIN",
      handle: "NET-8-8-8-0-2",
      name: "GOGL",
      range: "8.8.8.0 – 8.8.8.255",
      status: "active",
      abuseEmail: "abuse@google.com",
    });
    expect(info?.originAsns?.[0]).toEqual({
      asn: 15169,
      holder: "GOOGLE - Google LLC",
    });
    // RIPEstat 官方要求带 sourceapp 便于归因
    expect(
      seenUrls.some(
        (u) => u.includes("stat.ripe.net") && u.includes("sourceapp=ipcoonfig"),
      ),
    ).toBe(true);
  });

  it("重叠网段取最长前缀（更窄网段优先）", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json"))
        return {
          version: "1.0",
          services: [
            [["8.0.0.0/8"], ["https://rdap.arin.net/registry/"]],
            [["8.8.8.0/24"], ["https://rdap.apnic.net/"]],
          ],
        };
      if (url.includes("rdap.apnic.net")) return { handle: "APNIC-LABS" };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryRegistry("8.8.8.8");
    expect(info?.rir).toBe("APNIC");
  });

  it("IPv6 走 bootstrap6：2400:3200::1 → APNIC", async () => {
    stubFetch((url) => {
      if (url.includes("ipv6.json")) return BOOT6;
      if (url.includes("rdap.apnic.net")) return { handle: "2400-3200-1" };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryRegistry("2400:3200::1");
    expect(info?.rir).toBe("APNIC");
    expect(info?.handle).toBe("2400-3200-1");
  });

  it("RIPEstat 失败静默：仍返回 RDAP 部分", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json")) return BOOT4;
      if (url.includes("rdap.arin.net")) return ARIN_RDAP;
      if (url.includes("stat.ripe.net"))
        return new Response("err", { status: 500 });
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryRegistry("8.8.8.8");
    expect(info?.handle).toBe("NET-8-8-8-0-2");
    expect(info?.originAsns).toBeUndefined();
  });

  it("RDAP 失败、ASN 成功：返回 BGP 部分", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json")) return BOOT4;
      if (url.includes("rdap.arin.net")) throw new TypeError("Failed to fetch");
      if (url.includes("stat.ripe.net")) return RIPE_ASN;
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryRegistry("8.8.8.8");
    expect(info?.rir).toBe("ARIN");
    expect(info?.handle).toBeUndefined();
    expect(info?.originAsns?.[0].asn).toBe(15169);
  });

  it("RDAP 与 RIPEstat 全部失败时返回 null", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json")) return BOOT4;
      if (url.includes("rdap.arin.net")) throw new Error("down");
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    await expect(queryRegistry("8.8.8.8")).resolves.toBeNull();
  });

  it("bootstrap 无匹配（内网/保留段）返回 null 且不发 RDAP 请求", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json")) return BOOT4;
      throw new Error(`不应请求 ${url}`);
    });
    await expect(queryRegistry("192.168.1.1")).resolves.toBeNull();
  });

  it("bootstrap 失败返回 null，下次查询重新尝试", async () => {
    let calls = 0;
    stubFetch((url) => {
      if (url.includes("ipv4.json")) {
        calls++;
        if (calls === 1) return new Response("err", { status: 500 });
        return BOOT4;
      }
      if (url.includes("rdap.arin.net")) return { handle: "NET-8-8-8-0-2" };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected ${url}`);
    });
    await expect(queryRegistry("8.8.8.8")).resolves.toBeNull();
    const info = await queryRegistry("8.8.8.8");
    expect(info?.handle).toBe("NET-8-8-8-0-2");
    expect(calls).toBe(2);
  });

  it("abuse 联系人嵌套在 registrant 下时递归提取（RIPE 风格；无 email 的 vcard 继续找）", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json")) return BOOT4;
      if (url.includes("rdap.db.ripe.net"))
        return {
          handle: "80-1-2-0-1",
          name: "EXAMPLE-NET",
          startAddress: "80.1.2.0",
          endAddress: "80.1.2.255",
          status: ["assigned"],
          entities: [
            {
              handle: "ORG-EX1",
              roles: ["registrant"],
              // 有 vcard 但无 email：应继续递归而不是就此停止
              vcardArray: [
                "vcard",
                [
                  ["version", {}, "text", "4.0"],
                  ["fn", {}, "text", "Example Org"],
                ],
              ],
              entities: [
                {
                  handle: "ABUSE-EX",
                  roles: ["abuse"],
                  vcardArray: [
                    "vcard",
                    [
                      ["version", {}, "text", "4.0"],
                      ["fn", {}, "text", "Abuse"],
                      ["email", {}, "text", "abuse@example.net"],
                    ],
                  ],
                },
              ],
            },
          ],
        };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryRegistry("80.1.2.3");
    expect(info?.rir).toBe("RIPE NCC");
    expect(info?.abuseEmail).toBe("abuse@example.net");
  });

  it("abuse 角色自身 vcard 无 email 时继续递归子实体（S3 分支）", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json")) return BOOT4;
      if (url.includes("rdap.db.ripe.net"))
        return {
          handle: "80-4-5-0-1",
          entities: [
            {
              handle: "ABUSE-NOEMAIL",
              roles: ["abuse"],
              // abuse 角色的 vcard 有 fn 但无 email：必须继续递归其 entities
              vcardArray: [
                "vcard",
                [
                  ["version", {}, "text", "4.0"],
                  ["fn", {}, "text", "Abuse Desk"],
                ],
              ],
              entities: [
                {
                  handle: "ABUSE-NESTED",
                  roles: ["abuse"],
                  vcardArray: [
                    "vcard",
                    [
                      ["version", {}, "text", "4.0"],
                      ["email", {}, "text", "abuse-nested@example.net"],
                    ],
                  ],
                },
              ],
            },
          ],
        };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const info = await queryRegistry("80.4.5.3");
    expect(info?.abuseEmail).toBe("abuse-nested@example.net");
  });

  it("bootstrap 进程内缓存：连续两个 IP 只拉取一次", async () => {
    let bootCalls = 0;
    stubFetch((url) => {
      if (url.includes("ipv4.json")) {
        bootCalls++;
        return BOOT4;
      }
      if (url.includes("rdap.")) return { handle: "X" };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected ${url}`);
    });
    await queryRegistry("8.8.8.8");
    await queryRegistry("1.1.1.1");
    expect(bootCalls).toBe(1);
  });

  it("并发查询共享同一次 bootstrap 拉取（promise 单飞）", async () => {
    let bootCalls = 0;
    stubFetch((url) => {
      if (url.includes("ipv4.json")) {
        bootCalls++;
        return BOOT4;
      }
      if (url.includes("rdap.")) return { handle: "X" };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    await Promise.all([queryRegistry("8.8.8.8"), queryRegistry("8.4.4.4")]);
    expect(bootCalls).toBe(1);
  });

  it("非法 IP 输入直接返回 null 且不发请求", async () => {
    stubFetch(() => {
      throw new Error("不应发请求");
    });
    await expect(queryRegistry("not-an-ip")).resolves.toBeNull();
    const calls = (fetch as unknown as { mock: { calls: unknown[] } }).mock
      .calls;
    expect(calls).toHaveLength(0);
  });

  it("IPv4 边界：0.0.0.0 与 255.255.255.255 正常解析", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json"))
        return {
          version: "1.0",
          services: [
            [["0.0.0.0/8"], ["https://rdap.arin.net/registry/"]],
            [["255.0.0.0/8"], ["https://rdap.apnic.net/"]],
          ],
        };
      if (url.includes("rdap.arin.net")) return { handle: "NET-ZERO" };
      if (url.includes("rdap.apnic.net")) return { handle: "NET-MAX" };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    await expect(queryRegistry("0.0.0.0")).resolves.toMatchObject({
      handle: "NET-ZERO",
    });
    await expect(queryRegistry("255.255.255.255")).resolves.toMatchObject({
      handle: "NET-MAX",
    });
  });

  it("RIR 名称识别：AFRINIC 与 LACNIC", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.json"))
        return {
          version: "1.0",
          services: [
            [["41.0.0.0/8"], ["https://rdap.afrinic.net/rdap/"]],
            [["179.0.0.0/8"], ["https://rdap.lacnic.net/rdap/"]],
          ],
        };
      if (url.includes("rdap.afrinic.net") || url.includes("rdap.lacnic.net"))
        return { handle: "X" };
      if (url.includes("stat.ripe.net")) throw new Error("down");
      throw new Error(`unexpected url ${url}`);
    });
    const a = await queryRegistry("41.0.0.1");
    const b = await queryRegistry("179.0.0.1");
    expect(a?.rir).toBe("AFRINIC");
    expect(b?.rir).toBe("LACNIC");
  });
});
