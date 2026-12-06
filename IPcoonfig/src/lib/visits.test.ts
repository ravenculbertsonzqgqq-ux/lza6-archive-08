import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearVisits,
  readVisits,
  recordVisit,
  visitsCsv,
  VISITS_MAX,
} from "./visits";

function stubStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("查询足迹存储", () => {
  it("记录后按时间倒序读回，同 IP 去重移前并更新数值", () => {
    stubStorage();
    recordVisit({
      ip: "1.1.1.1",
      country: "中国",
      code: "CN",
      lat: 30,
      lng: 120,
      ts: 1,
    });
    recordVisit({
      ip: "8.8.8.8",
      country: "美国",
      code: "US",
      lat: 37,
      lng: -95,
      ts: 2,
    });
    const list = recordVisit({
      ip: "1.1.1.1",
      country: "中国",
      code: "CN",
      lat: 31,
      lng: 121,
      ts: 3,
    });
    expect(list.map((v) => v.ip)).toEqual(["1.1.1.1", "8.8.8.8"]);
    expect(list[0].lat).toBe(31);
    expect(readVisits()).toHaveLength(2);
  });

  it("超过上限淘汰最旧", () => {
    stubStorage();
    for (let i = 0; i < VISITS_MAX + 5; i++)
      recordVisit({ ip: `10.0.0.${i}`, ts: i });
    const list = readVisits();
    expect(list).toHaveLength(VISITS_MAX);
    expect(list[0].ip).toBe(`10.0.0.${VISITS_MAX + 4}`);
    expect(list.at(-1)?.ip).toBe("10.0.0.5");
  });

  it("损坏的存储内容按空处理", () => {
    const store = stubStorage();
    store.set("ipcoonfig:visits", "{not json");
    expect(readVisits()).toEqual([]);
  });

  it("非对象/缺字段条目被过滤", () => {
    const store = stubStorage();
    store.set(
      "ipcoonfig:visits",
      JSON.stringify([
        { ip: "1.1.1.1" },
        { ip: "2.2.2.2", ts: 1 },
        "junk",
        null,
      ]),
    );
    expect(readVisits().map((v) => v.ip)).toEqual(["2.2.2.2"]);
  });

  it("clearVisits 清空存储", () => {
    stubStorage();
    recordVisit({ ip: "1.1.1.1", ts: 1 });
    clearVisits();
    expect(readVisits()).toEqual([]);
  });

  it("CSV 含 BOM、表头、引号转义与四位坐标", () => {
    const csv = visitsCsv([
      {
        ip: "1.1.1.1",
        country: '中国"大陆"',
        code: "CN",
        lat: 30.12345,
        lng: 120.5,
        ts: 0,
      },
    ]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"IP"');
    expect(csv).toContain('"1.1.1.1"');
    expect(csv).toContain('"中国""大陆"""');
    expect(csv).toContain('"30.1234"');
    expect(csv).toContain('"120.5000"');
    expect(csv).toContain("1970-01-01T00:00:00.000Z");
  });

  it("存储抛错时返回内存态且读回为空（安全降级）", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    });
    const list = recordVisit({ ip: "1.1.1.1", ts: 1 });
    expect(list[0].ip).toBe("1.1.1.1");
    expect(readVisits()).toEqual([]);
    expect(() => clearVisits()).not.toThrow();
  });
});
