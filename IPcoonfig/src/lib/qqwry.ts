import { TIMEOUTS } from "./sources";

export interface QqwryHit {
  country: string;
  area: string;
}

export interface QqwryDb {
  search(ip: string): QqwryHit | null;
}

function read3(buf: Uint8Array, o: number): number {
  return buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16);
}

/**
 * 解析纯真 IP 库二进制（metowolf/qqwry.dat 打包格式）：
 * 8 字节头（首/末索引偏移）→ 记录区 → 索引区（4B startIP + 3B 记录偏移）。
 * 每条记录 = 4B endIP + 记录体；记录体首字节 0x01 跳转到另一记录体、
 * 0x02 后跟 3B 国家指针（地区指针同构），否则为 GBK 字符串。查询走二分。
 */
export function parseQqwry(buf: Uint8Array): QqwryDb {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const first = dv.getUint32(0, true);
  const last = dv.getUint32(4, true);
  if (first < 8 || last < first || last + 7 > buf.length)
    throw new Error("qqwry.dat 格式异常");
  const count = Math.floor((last - first) / 7) + 1;
  const dec = new TextDecoder("gbk");

  function readStr(o: number): string {
    if (buf[o] === 2) return readStr(read3(buf, o + 1));
    let e = o;
    while (e < buf.length && buf[e] !== 0) e++;
    return dec.decode(buf.subarray(o, e)).trim();
  }

  function readBody(b: number): QqwryHit {
    const flag = buf[b];
    if (flag === 1) return readBody(read3(buf, b + 1));
    if (flag === 2) {
      return {
        country: readStr(read3(buf, b + 1)),
        area: buf[b + 4] === 2 ? readStr(read3(buf, b + 5)) : readStr(b + 4),
      };
    }
    const country = readStr(b);
    let e = b;
    while (e < buf.length && buf[e] !== 0) e++;
    const areaAt = e + 1;
    return {
      country,
      area:
        buf[areaAt] === 2 ? readStr(read3(buf, areaAt + 1)) : readStr(areaAt),
    };
  }

  function search(ip: string): QqwryHit | null {
    const parts = ip.split(".");
    if (parts.length !== 4) return null;
    let n = 0;
    for (const p of parts) {
      if (!/^\d{1,3}$/.test(p)) return null;
      const v = Number(p);
      if (v > 255) return null;
      n = ((n << 8) | v) >>> 0;
    }
    // 二分定位最后一个 start <= n 的索引，再用记录内 endIP 校验命中
    let lo = 0;
    let hi = count - 1;
    let pos = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const start = dv.getUint32(first + mid * 7, true);
      if (start <= n) {
        pos = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (pos < 0) return null;
    const idx = first + pos * 7;
    const geoOff = read3(buf, idx + 4);
    if (n > dv.getUint32(geoOff, true)) return null;
    return readBody(geoOff + 4);
  }

  return { search };
}

let dbPromise: Promise<QqwryDb> | null = null;

/** 懒加载离线库（单飞）；数据随站点同源分发，不跨域请求第三方 */
export function loadQqwry(): Promise<QqwryDb> {
  dbPromise ??= (async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}qqwry.dat`, {
      signal: AbortSignal.timeout(TIMEOUTS.bundle),
    });
    if (!res.ok) throw new Error(`qqwry.dat 加载失败 HTTP ${res.status}`);
    return parseQqwry(new Uint8Array(await res.arrayBuffer()));
  })().catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}
