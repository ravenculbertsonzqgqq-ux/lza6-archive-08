import { describe, expect, it } from "vitest";
import { parseQqwry } from "./qqwry";

/**
 * 合成最小 qqwry.dat（metowolf 打包格式）：
 * recA 字面量记录体、recB 0x02 双指针、recC 0x01 跳转到 recB 的记录体。
 */
function buildFixture(): Uint8Array {
  const buf = new Uint8Array(70);
  const dv = new DataView(buf.buffer);
  const w = (o: number, ...bytes: number[]) =>
    bytes.forEach((b, i) => (buf[o + i] = b));
  const u32 = (o: number, v: number) => dv.setUint32(o, v, true);

  // 文件头：索引区起点 49，最后一条索引起点 63
  u32(0, 49);
  u32(4, 63);
  // recA @8：endIP 1.255.255.255 + "CN\0ISP\0"
  u32(8, 0x01ffffff);
  w(12, 0x43, 0x4e, 0, 0x49, 0x53, 0x50, 0);
  // recB @19：endIP 2.255.255.255 + 0x02→"US"、0x02→"Google"
  u32(19, 0x02ffffff);
  w(23, 2, 39, 0, 0, 2, 42, 0, 0);
  // recC @31：endIP 3.255.255.255 + 0x01→recB 记录体(23)
  u32(31, 0x03ffffff);
  w(35, 1, 23, 0, 0);
  // 字符串区
  w(39, 0x55, 0x53, 0); // "US"
  w(42, 0x47, 0x6f, 0x6f, 0x67, 0x6c, 0x65, 0); // "Google"
  // 索引区：4B startIP + 3B 记录偏移
  u32(49, 0x01000000);
  w(53, 8, 0, 0);
  u32(56, 0x02000000);
  w(60, 19, 0, 0);
  u32(63, 0x03000000);
  w(67, 31, 0, 0);
  return buf;
}

describe("parseQqwry", () => {
  const db = parseQqwry(buildFixture());

  it("字面量记录体", () => {
    expect(db.search("1.5.0.1")).toEqual({ country: "CN", area: "ISP" });
  });

  it("0x02 双指针记录体", () => {
    expect(db.search("2.5.0.1")).toEqual({ country: "US", area: "Google" });
  });

  it("0x01 跳转到另一记录体", () => {
    expect(db.search("3.5.0.1")).toEqual({ country: "US", area: "Google" });
  });

  it("超出最后一条 endIP 返回 null", () => {
    expect(db.search("4.5.0.1")).toBeNull();
  });

  it("低于首条 startIP 返回 null", () => {
    expect(db.search("0.1.1.1")).toBeNull();
  });

  it("非法输入返回 null", () => {
    expect(db.search("abc")).toBeNull();
    expect(db.search("1.2.3.256")).toBeNull();
    expect(db.search("1.2.3")).toBeNull();
  });

  it("损坏的文件头抛异常", () => {
    const bad = new Uint8Array(16);
    expect(() => parseQqwry(bad)).toThrow(/格式异常/);
  });
});
