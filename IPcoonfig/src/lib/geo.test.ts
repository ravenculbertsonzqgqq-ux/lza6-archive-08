import { describe, expect, it } from "vitest";
import { outOfChina, wgs84ToGcj02 } from "./geo";

describe("outOfChina", () => {
  it("北京在中国境内", () => {
    expect(outOfChina(116.404, 39.915)).toBe(false);
  });

  it("东京在中国境外", () => {
    expect(outOfChina(139.6917, 35.6895)).toBe(true);
  });

  it("伦敦在中国境外", () => {
    expect(outOfChina(-0.1276, 51.5072)).toBe(true);
  });

  it("边界值：经度下限 72.004 不算境外（闭区间外）", () => {
    expect(outOfChina(72.004, 30)).toBe(false);
    expect(outOfChina(72.0, 30)).toBe(true);
  });
});

describe("wgs84ToGcj02", () => {
  it("境内坐标产生 GCJ-02 偏移（数百米量级）", () => {
    const [lng, lat] = wgs84ToGcj02(116.404, 39.915);
    expect(Math.abs(lng - 116.404)).toBeGreaterThan(0.001);
    expect(Math.abs(lng - 116.404)).toBeLessThan(0.02);
    expect(Math.abs(lat - 39.915)).toBeGreaterThan(0.0005);
    expect(Math.abs(lat - 39.915)).toBeLessThan(0.02);
  });

  it("境外坐标原样返回", () => {
    expect(wgs84ToGcj02(-0.1276, 51.5072)).toEqual([-0.1276, 51.5072]);
    expect(wgs84ToGcj02(139.6917, 35.6895)).toEqual([139.6917, 35.6895]);
  });

  it("偏移方向正确：北京 GCJ 经度大于 WGS 经度", () => {
    const [lng] = wgs84ToGcj02(116.404, 39.915);
    expect(lng).toBeGreaterThan(116.404);
  });
});
