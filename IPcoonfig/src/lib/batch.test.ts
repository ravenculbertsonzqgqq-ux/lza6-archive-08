import { describe, expect, it } from "vitest";
import {
  batchCsv,
  parseBatchTargets,
  runBatch,
  type BatchResult,
} from "./batch";
import type { IpInfo } from "./types";

const okInfo = (ip: string): IpInfo => ({
  ip,
  source: "antping",
  security: [],
  notes: [],
});

describe("parseBatchTargets", () => {
  it("按换行/逗号/空格拆分并去重", () => {
    expect(parseBatchTargets("8.8.8.8\n1.1.1.1, 8.8.8.8")).toEqual([
      "8.8.8.8",
      "1.1.1.1",
    ]);
  });

  it("丢弃空白、超长与非法字符", () => {
    expect(parseBatchTargets("hello world\nhttps://x/y\na.com")).toEqual([
      "a.com",
    ]);
  });

  it("按 max 截断", () => {
    expect(parseBatchTargets("1.1.1.1\n2.2.2.2\n3.3.3.3", 2)).toEqual([
      "1.1.1.1",
      "2.2.2.2",
    ]);
  });
});

describe("batchCsv", () => {
  it("转义引号并带 BOM", () => {
    const csv = batchCsv([
      {
        target: "1.1.1.1",
        info: {
          ip: "1.1.1.1",
          source: "antping",
          country: "澳大利亚",
          asn: "AS13335",
          asnOwner: 'Cloud"flare',
          security: [],
          notes: ["a,b"],
        },
      },
      { target: "bad", error: '失败 "500"' },
    ]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Cloud""flare"');
    expect(csv).toContain('"失败 ""500"""');
    expect(csv).toContain('"a,b"');
  });
});

describe("runBatch", () => {
  it("顺序执行且条间等待 intervalMs", async () => {
    const calls: string[] = [];
    const results: BatchResult[] = [];
    const sleeps: number[] = [];
    await runBatch(["a", "b", "c"], {
      query: async (target) => {
        calls.push(target);
        return okInfo(target);
      },
      onResult: (result) => results.push(result),
      isCancelled: () => false,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(calls).toEqual(["a", "b", "c"]);
    expect(results).toHaveLength(3);
    expect(sleeps).toEqual([500, 500]);
  });

  it("连续 3 条失败即停，不再发起后续目标", async () => {
    const calls: string[] = [];
    const results: BatchResult[] = [];
    await runBatch(["a", "b", "c", "d"], {
      query: async (target) => {
        calls.push(target);
        throw new Error("boom");
      },
      onResult: (result) => results.push(result),
      isCancelled: () => false,
      sleep: async () => {},
    });
    expect(calls).toEqual(["a", "b", "c"]);
    expect(results).toHaveLength(3);
    expect(results.every((r) => r.error === "boom")).toBe(true);
  });

  it("成功会重置连续失败计数", async () => {
    const sequence = ["err", "err", "ok", "err", "err", "err", "never"];
    let index = 0;
    const calls: string[] = [];
    await runBatch(["a", "b", "c", "d", "e", "f", "g"], {
      query: async (target) => {
        calls.push(target);
        if (sequence[index++] === "err") throw new Error("fail");
        return okInfo(target);
      },
      onResult: () => {},
      isCancelled: () => false,
      sleep: async () => {},
    });
    expect(calls).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("取消后不再发起下一个目标，也不再等待", async () => {
    const calls: string[] = [];
    let cancelled = false;
    await runBatch(["a", "b", "c"], {
      query: async (target) => {
        calls.push(target);
        if (target === "a") cancelled = true;
        return okInfo(target);
      },
      onResult: () => {},
      isCancelled: () => cancelled,
      sleep: async () => {
        throw new Error("should not sleep after cancel");
      },
    });
    expect(calls).toEqual(["a"]);
  });
});
