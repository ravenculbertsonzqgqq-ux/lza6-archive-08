import { describe, expect, it } from "vitest";
import { detectWebRtcLeak, parseCandidate } from "./webrtc";

type FakePc = {
  onicecandidate:
    ((e: { candidate?: { candidate: string } | null }) => void) | null;
  closed: boolean;
};

/** 构造一个可编排的假 RTCPeerConnection 类（emit 在 setLocalDescription 时触发） */
function makeFakeRtc(emitOnDescription: (pc: FakePc) => void) {
  return class FakePC implements FakePc {
    static all: FakePC[] = [];
    onicecandidate: FakePc["onicecandidate"] = null;
    closed = false;
    constructor() {
      FakePC.all.push(this);
    }
    createDataChannel() {
      /* noop */
    }
    async createOffer() {
      return { type: "offer", sdp: "fake" };
    }
    async setLocalDescription() {
      emitOnDescription(this);
    }
    close() {
      this.closed = true;
    }
  } as unknown as typeof RTCPeerConnection;
}

function emit(pc: FakePc, type: "host" | "srflx" | "relay", address: string) {
  pc.onicecandidate?.({
    candidate: { candidate: `candidate:1 1 udp 1 ${address} 5000 typ ${type}` },
  });
}

describe("detectWebRtcLeak", () => {
  it("环境无 RTCPeerConnection：supported=false（隐私加固浏览器路径）", async () => {
    const r = await detectWebRtcLeak({ rtc: undefined });
    expect(r.supported).toBe(false);
    expect(r.publicIps).toEqual([]);
  });

  it("两个 STUN 回显同一出口：consistent=true，连接全部关闭，host 候选被收集", async () => {
    const Rtc = makeFakeRtc((pc) => {
      emit(pc, "host", "abcd-1234.local");
      emit(pc, "srflx", "203.0.113.7");
    });
    const r = await detectWebRtcLeak({
      rtc: Rtc,
      servers: ["stun:a.example:3478", "stun:b.example:3478"],
      timeoutMs: 1000,
    });
    expect(r.supported).toBe(true);
    expect(r.publicIps).toEqual(["203.0.113.7"]);
    expect(r.consistent).toBe(true);
    expect(r.localAddresses).toContain("abcd-1234.local");
    const instances = (Rtc as unknown as { all: FakePc[] }).all;
    expect(instances).toHaveLength(2);
    expect(instances.every((pc) => pc.closed)).toBe(true);
  });

  it("两个 STUN 回显不同出口：consistent=false（分流/代理链旁证）", async () => {
    let n = 0;
    const Rtc = makeFakeRtc((pc) => {
      n++;
      emit(pc, "srflx", n === 1 ? "203.0.113.7" : "198.51.100.9");
    });
    const r = await detectWebRtcLeak({
      rtc: Rtc,
      servers: ["stun:a.example:3478", "stun:b.example:3478"],
      timeoutMs: 1000,
    });
    expect(r.publicIps).toHaveLength(2);
    expect(r.consistent).toBe(false);
  });

  it("STUN 无响应：超时归 null，consistent=null，不抛错，超时路径同样 close", async () => {
    const Rtc = makeFakeRtc(() => {
      /* 不回任何候选 */
    });
    const r = await detectWebRtcLeak({
      rtc: Rtc,
      servers: ["stun:a.example:3478"],
      timeoutMs: 20,
    });
    expect(r.probes).toEqual([{ url: "stun:a.example:3478", ip: null }]);
    expect(r.consistent).toBeNull();
    const instances = (Rtc as unknown as { all: FakePc[] }).all;
    expect(instances.length).toBeGreaterThan(0);
    expect(instances.every((pc) => pc.closed)).toBe(true);
  });

  it("仅一个探测成功：consistent=null（无法交叉验证）", async () => {
    const Rtc = makeFakeRtc((pc) => {
      emit(pc, "srflx", "203.0.113.7");
    });
    const r = await detectWebRtcLeak({
      rtc: Rtc,
      servers: ["stun:a.example:3478"],
      timeoutMs: 1000,
    });
    expect(r.publicIps).toEqual(["203.0.113.7"]);
    expect(r.consistent).toBeNull();
  });

  it("双栈各回显 v4/v6：consistent=true（地址族不同不算不一致）", async () => {
    let n = 0;
    const Rtc = makeFakeRtc((pc) => {
      n++;
      emit(pc, "srflx", n === 1 ? "203.0.113.7" : "2001:db8::9");
    });
    const r = await detectWebRtcLeak({
      rtc: Rtc,
      servers: ["stun:a.example:3478", "stun:b.example:3478"],
      timeoutMs: 1000,
    });
    expect(r.publicIps).toHaveLength(2);
    expect(r.consistent).toBe(true);
  });

  it("构造函数抛错：按单源失败处理", async () => {
    class ThrowingPC {
      constructor() {
        throw new Error("blocked");
      }
    }
    const r = await detectWebRtcLeak({
      rtc: ThrowingPC as unknown as typeof RTCPeerConnection,
      servers: ["stun:a.example:3478"],
      timeoutMs: 20,
    });
    expect(r.probes).toEqual([{ url: "stun:a.example:3478", ip: null }]);
  });

  it("隐私扩展桩（缺 createDataChannel）：该源按失败处理，桩连接同样 close", async () => {
    const created: { closed: boolean }[] = [];
    class StubPC {
      closed = false;
      constructor() {
        created.push(this);
      }
      close() {
        this.closed = true;
      }
    }
    const r = await detectWebRtcLeak({
      rtc: StubPC as unknown as typeof RTCPeerConnection,
      servers: ["stun:a.example:3478"],
      timeoutMs: 20,
    });
    expect(r.probes).toEqual([{ url: "stun:a.example:3478", ip: null }]);
    expect(created).toHaveLength(1);
    expect(created[0].closed).toBe(true);
  });

  it("createOffer 失败：该源按失败处理，失败路径同样 close", async () => {
    class BadOfferPC extends (makeFakeRtc(() => {
      /* noop */
    }) as unknown as new () => Record<string, unknown>) {
      async createOffer() {
        throw new Error("offer failed");
      }
    }
    const r = await detectWebRtcLeak({
      rtc: BadOfferPC as unknown as typeof RTCPeerConnection,
      servers: ["stun:a.example:3478"],
      timeoutMs: 20,
    });
    expect(r.probes).toEqual([{ url: "stun:a.example:3478", ip: null }]);
    const instances = (BadOfferPC as unknown as { all: FakePc[] }).all;
    expect(instances.length).toBeGreaterThan(0);
    expect(instances.every((pc) => pc.closed)).toBe(true);
  });
});

describe("parseCandidate", () => {
  it("srflx 候选取 STUN 回显的出口地址", () => {
    const c =
      "candidate:842163049 1 udp 1677729535 203.0.113.7 54321 typ srflx raddr 10.0.0.5 rport 54321 generation 0 ufrag abcd network-id 1";
    expect(parseCandidate(c)).toEqual({
      type: "srflx",
      address: "203.0.113.7",
      mdns: false,
    });
  });

  it("host 候选识别 mDNS 遮蔽别名", () => {
    const c =
      "candidate:1 1 udp 2122260223 8f2e3a1b-1234.local 54321 typ host generation 0";
    expect(parseCandidate(c)).toEqual({
      type: "host",
      address: "8f2e3a1b-1234.local",
      mdns: true,
    });
  });

  it("IPv6 候选地址", () => {
    const c = "candidate:2 1 udp 2122260223 2001:db8::1 54321 typ host";
    expect(parseCandidate(c)).toEqual({
      type: "host",
      address: "2001:db8::1",
      mdns: false,
    });
  });

  it("relay 候选类型", () => {
    const c = "candidate:3 1 udp 41885439 198.51.100.10 50000 typ relay";
    expect(parseCandidate(c).type).toBe("relay");
  });

  it("未知类型按 unknown 处理", () => {
    const c = "candidate:4 1 udp 1 203.0.113.9 1 typ weird";
    expect(parseCandidate(c).type).toBe("unknown");
  });

  it("畸形输入不抛错", () => {
    expect(parseCandidate("")).toEqual({
      type: "unknown",
      address: null,
      mdns: false,
    });
  });
});
