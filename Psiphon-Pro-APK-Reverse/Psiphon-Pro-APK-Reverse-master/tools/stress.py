"""Stress test through the Psiphon local SOCKS5 proxy.

Implements SOCKS5 inline (no PySocks dependency) so the measurement does not depend
on any third-party client behaviour. Reports success rate and latency percentiles
across concurrency levels, plus throughput on a fixed payload.
"""
import concurrent.futures as cf
import json
import socket
import ssl
import struct
import sys
import time
import urllib.request

SOCKS_HOST, SOCKS_PORT = "127.0.0.1", 11091


def socks5_connect(target_host, target_port, timeout=30):
    s = socket.create_connection((SOCKS_HOST, SOCKS_PORT), timeout=timeout)
    s.settimeout(timeout)
    s.sendall(b"\x05\x01\x00")
    resp = s.recv(2)
    if resp != b"\x05\x00":
        s.close()
        raise RuntimeError("socks greeting failed: %r" % resp)
    req = b"\x05\x01\x00\x03" + bytes([len(target_host)]) + target_host.encode()
    req += struct.pack(">H", target_port)
    s.sendall(req)
    reply = s.recv(4)
    if len(reply) < 2 or reply[1] != 0:
        s.close()
        raise RuntimeError("socks connect failed: %r" % reply)
    atyp = reply[3]
    if atyp == 1:
        s.recv(4)
    elif atyp == 3:
        ln = s.recv(1)[0]
        s.recv(ln)
    elif atyp == 4:
        s.recv(16)
    s.recv(2)
    return s


def http_get_via_socks(host, port, path, use_tls, timeout=30):
    t0 = time.time()
    s = socks5_connect(host, port, timeout=timeout)
    try:
        if use_tls:
            ctx = ssl.create_default_context()
            s = ctx.wrap_socket(s, server_hostname=host)
        req = ("GET %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: stress/1.0\r\nConnection: close\r\n\r\n" % (path, host))
        s.sendall(req.encode())
        chunks = []
        while True:
            b = s.recv(65536)
            if not b:
                break
            chunks.append(b)
        raw = b"".join(chunks)
        body = raw.split(b"\r\n\r\n", 1)[1] if b"\r\n\r\n" in raw else raw
        return time.time() - t0, body
    finally:
        try:
            s.close()
        except OSError:
            pass


def one_request(target):
    host, port, path, tls = target
    try:
        dt, body = http_get_via_socks(host, port, path, tls)
        return {"ok": True, "secs": dt, "bytes": len(body)}
    except Exception as exc:
        return {"ok": False, "secs": None, "err": "%s: %s" % (type(exc).__name__, exc)}


def percentile(vals, p):
    if not vals:
        return None
    vals = sorted(vals)
    k = max(0, min(len(vals) - 1, int(round((p / 100.0) * (len(vals) - 1)))))
    return vals[k]


def run_level(target, concurrency, total):
    results = []
    with cf.ThreadPoolExecutor(max_workers=concurrency) as pool:
        futs = [pool.submit(one_request, target) for _ in range(total)]
        for f in cf.as_completed(futs):
            results.append(f.result())
    ok = [r for r in results if r["ok"]]
    lat = [r["secs"] for r in ok]
    print(
        "  concurrency=%-2d requests=%-3d ok=%d/%d  p50=%.2fs p95=%.2fs"
        % (
            concurrency,
            total,
            len(ok),
            total,
            percentile(lat, 50) or -1,
            percentile(lat, 95) or -1,
        )
    )
    errs = {}
    for r in results:
        if not r["ok"]:
            errs[r["err"][:70]] = errs.get(r["err"][:70], 0) + 1
    for e, n in sorted(errs.items(), key=lambda kv: -kv[1])[:3]:
        print("      err x%d: %s" % (n, e))
    return {"concurrency": concurrency, "total": total, "ok": len(ok),
            "p50": percentile(lat, 50), "p95": percentile(lat, 95),
            "min": min(lat) if lat else None, "max": max(lat) if lat else None}


def exit_ip_samples(n=6):
    ips = []
    for _ in range(n):
        try:
            dt, body = http_get_via_socks("208.95.112.1", 80, "/json/", False)
            d = json.loads(body.decode("utf-8", "replace"))
            ips.append((d.get("query"), d.get("countryCode"), d.get("isp"), round(dt, 2)))
        except Exception as exc:
            ips.append((None, None, "%s" % exc, None))
    return ips


def throughput(target_bytes_host="speed.hetzner.de", path="/100MB.bin", seconds=15):
    """Download as much as possible within `seconds` and report Mbps."""
    try:
        t0 = time.time()
        total = 0
        s = socks5_connect(target_bytes_host, 80, timeout=30)
        req = ("GET %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: stress/1.0\r\nConnection: close\r\n\r\n"
               % (path, target_bytes_host))
        s.sendall(req.encode())
        s.settimeout(seconds)
        while time.time() - t0 < seconds:
            b = s.recv(262144)
            if not b:
                break
            total += len(b)
        dt = time.time() - t0
        s.close()
        return {"bytes": total, "secs": round(dt, 2), "mbps": round(total * 8 / dt / 1e6, 2)}
    except Exception as exc:
        return {"error": "%s: %s" % (type(exc).__name__, exc)}


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    target = ("208.95.112.1", 80, "/json/", False)

    if mode in ("all", "ip"):
        print("=== exit IP samples (via Psiphon SOCKS5) ===")
        for ip, cc, isp, dt in exit_ip_samples():
            print("  %-16s %-3s %-28s %.2fs" % (ip, cc, isp, dt or -1))

    if mode in ("all", "lat"):
        print("\n=== latency ladder (HTTP via tunnel) ===")
        out = []
        for c, t in [(1, 10), (4, 20), (8, 32), (16, 48)]:
            out.append(run_level(target, c, t))
        print("\nsummary:", json.dumps(out))

    if mode in ("all", "tput"):
        print("\n=== throughput (15s max) ===")
        for host, path in [("speed.hetzner.de", "/100MB.bin"), ("proof.ovh.net", "/files/100Mb.dat")]:
            print(" ", host, throughput(host, path))
