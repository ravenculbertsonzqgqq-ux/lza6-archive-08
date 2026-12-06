import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMyIp, MY_IP_SOURCES, type MyIpSource } from "./myIp";

beforeEach(() => {
  vi.unstubAllGlobals();
});

type FetchHandler = (url: string) => unknown;

function stubFetch(handler: FetchHandler) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      const body = handler(url);
      if (body instanceof Response) return body;
      return { ok: true, status: 200, json: async () => body } as Response;
    }),
  );
}

/** 注入式源表：按脚本返回 IP 或抛错，并记录调用顺序 */
function scriptedSources(script: Record<string, string | Error>): {
  sources: MyIpSource[];
  calls: string[];
} {
  const calls: string[] = [];
  const sources = Object.entries(script).map(([id, value]) => ({
    id,
    label: id,
    run: async () => {
      calls.push(id);
      if (value instanceof Error) throw value;
      return value;
    },
  }));
  return { sources, calls };
}

describe("getMyIp 源表链", () => {
  it("首源成功后由第二源交叉验证（verified）", async () => {
    const { sources, calls } = scriptedSources({
      a: "1.1.1.1",
      b: "1.1.1.1",
      c: "9.9.9.9",
    });
    const r = await getMyIp(sources);
    expect(r).toMatchObject({ ip: "1.1.1.1", source: "a", verified: true });
    expect(calls).toEqual(["a", "b"]); // 确认即停，不再试第三个源
    expect(r.traces.map((t) => [t.label, t.status])).toEqual([
      ["a", "ok"],
      ["b", "ok"],
    ]);
  });

  it("单源失败不中止链：下一源接管并被后续源确认", async () => {
    const { sources, calls } = scriptedSources({
      a: new Error("down"),
      b: "2.2.2.2",
      c: "2.2.2.2",
    });
    const r = await getMyIp(sources);
    expect(r).toMatchObject({ ip: "2.2.2.2", source: "b", verified: true });
    expect(calls).toEqual(["a", "b", "c"]);
    expect(r.traces[0]).toMatchObject({
      label: "a",
      status: "failed",
      detail: "down",
    });
    expect(r.traces[1].status).toBe("ok");
  });

  it("非法 IP 被校验拒收，链继续", async () => {
    const { sources, calls } = scriptedSources({
      a: "RateLimited",
      b: "not-an-ip",
      c: "3.3.3.3",
      d: "3.3.3.3",
    });
    const r = await getMyIp(sources);
    expect(r.ip).toBe("3.3.3.3");
    expect(r.verified).toBe(true);
    expect(calls).toEqual(["a", "b", "c", "d"]);
  });

  it("多源出口不一致：最多再试 2 源做确认，仍分歧则返回首候选（未验证）", async () => {
    const { sources, calls } = scriptedSources({
      a: "1.1.1.1",
      b: "2.2.2.2",
      c: "3.3.3.3",
      d: "4.4.4.4",
      e: "5.5.5.5",
    });
    const r = await getMyIp(sources);
    expect(r).toMatchObject({ ip: "1.1.1.1", source: "a", verified: false });
    expect(calls).toEqual(["a", "b", "c"]); // 候选后只额外试 2 个源
    expect(r.traces[1].detail).toContain("不一致");
  });

  it("候选前的失败次数不计入确认预算", async () => {
    const { sources, calls } = scriptedSources({
      a: new Error("down"),
      b: "1.1.1.1",
      c: "2.2.2.2",
      d: "1.1.1.1",
    });
    // 预算只统计候选之后的尝试：c 用掉 1 次，d 用掉第 2 次并确认成功
    const r = await getMyIp(sources);
    expect(r).toMatchObject({ ip: "1.1.1.1", source: "b", verified: true });
    expect(calls).toEqual(["a", "b", "c", "d"]);
  });

  it("预算为 0 时不发起任何请求（总预算在请求内生效）", async () => {
    const { sources, calls } = scriptedSources({
      a: "1.1.1.1",
      b: "1.1.1.1",
    });
    await expect(getMyIp(sources, { budgetMs: 0 })).rejects.toThrow(
      /无法获取本机 IP/,
    );
    expect(calls).toEqual([]);
  });

  it("总预算耗尽后不再确认：拿到候选即停", async () => {
    const calls: string[] = [];
    const sources: MyIpSource[] = [
      {
        id: "slow",
        label: "slow",
        run: async () => {
          calls.push("slow");
          await new Promise((r) => setTimeout(r, 30));
          return "1.1.1.1";
        },
      },
      {
        id: "b",
        label: "b",
        run: async () => {
          calls.push("b");
          return "1.1.1.1";
        },
      },
    ];
    const r = await getMyIp(sources, { budgetMs: 20 });
    expect(r).toMatchObject({ ip: "1.1.1.1", source: "slow", verified: false });
    expect(calls).toEqual(["slow"]); // 预算已耗尽，不再尝试确认源
  });

  it("单源慢不突破总预算：请求超时由剩余预算截断", async () => {
    const hung = (label: string): MyIpSource => ({
      id: label,
      label,
      run: (signal) =>
        new Promise<string>((_, reject) => {
          signal.addEventListener("abort", () =>
            reject(signal.reason ?? new Error("aborted")),
          );
        }),
    });
    const t0 = Date.now();
    await expect(
      getMyIp([hung("a"), hung("b")], { timeoutMs: 5000, budgetMs: 120 }),
    ).rejects.toThrow(/无法获取本机 IP/);
    // 首源以剩余预算（约 120ms）为超时，远小于单源默认 5s
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("全部源失败时抛出含各源原因的聚合错误", async () => {
    const { sources } = scriptedSources({
      a: new Error("timeout"),
      b: "garbage",
    });
    await expect(getMyIp(sources)).rejects.toThrow(/无法获取本机 IP/);
    await expect(getMyIp(sources)).rejects.toThrow(/a: timeout/);
  });
});

describe("getMyIp 默认源表（真实 URL 映射）", () => {
  it("antping 成功 + ipify 确认", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.antping.com"))
        return { code: 200, data: { ip: "1.1.1.1" } };
      if (url.includes("api.ipify.org")) return { ip: "1.1.1.1" };
      throw new Error(`unexpected url ${url}`);
    });
    const r = await getMyIp();
    expect(r).toMatchObject({
      ip: "1.1.1.1",
      source: "antping",
      verified: true,
    });
  });

  it("antping 失败：ipify 出号、ipapi.is 确认", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.antping.com")) throw new Error("down");
      if (url.includes("api.ipify.org")) return { ip: "2.2.2.2" };
      if (url.includes("api.ipapi.is")) return { ip: "2.2.2.2" };
      throw new Error(`unexpected url ${url}`);
    });
    const r = await getMyIp();
    expect(r).toMatchObject({ ip: "2.2.2.2", source: "ipify", verified: true });
    expect(r.traces[0]).toMatchObject({ label: "antping", status: "failed" });
  });

  it("antping 业务码非 200 时按失败处理，链继续", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.antping.com")) return { code: 500 };
      if (url.includes("api.ipify.org")) return { ip: "1.1.1.1" };
      if (url.includes("api.ipapi.is")) return { ip: "1.1.1.1" };
      throw new Error(`unexpected url ${url}`);
    });
    const r = await getMyIp();
    expect(r).toMatchObject({ ip: "1.1.1.1", source: "ipify", verified: true });
  });

  it("ipwho.is 业务失败被跳过，ipapi.co 末端兜底出号（未交叉验证）", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.antping.com")) throw new Error("down");
      if (url.includes("api.ipify.org")) throw new Error("down");
      if (url.includes("api.ipapi.is")) throw new Error("down");
      if (url.includes("ipwho.is")) return { success: false };
      if (url.includes("ipapi.co")) return { ip: "3.3.3.3" };
      throw new Error(`unexpected url ${url}`);
    });
    const r = await getMyIp();
    expect(r).toMatchObject({
      ip: "3.3.3.3",
      source: "ipapi.co",
      verified: false,
    });
  });

  it("ipapi.co 限流响应按失败处理（error:true 不算有效 IP）", async () => {
    stubFetch((url) => {
      if (url.includes("ipv4.antping.com")) throw new Error("down");
      if (url.includes("api.ipify.org")) throw new Error("down");
      if (url.includes("api.ipapi.is")) throw new Error("down");
      if (url.includes("ipwho.is")) throw new Error("down");
      if (url.includes("ipapi.co"))
        return { error: true, reason: "RateLimited" };
      throw new Error(`unexpected url ${url}`);
    });
    await expect(getMyIp()).rejects.toThrow(/ipapi\.co RateLimited/);
  });

  it("源表按优先级排列（antping → ipify → ipapi.is → ipwho.is → ipapi.co）", () => {
    expect(MY_IP_SOURCES.map((s) => s.id)).toEqual([
      "antping",
      "ipify",
      "ipapi.is",
      "ipwho.is",
      "ipapi.co",
    ]);
  });
});
