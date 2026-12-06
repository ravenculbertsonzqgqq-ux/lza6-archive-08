#!/usr/bin/env python3
"""Health checker / rewriter for a new-api `TRYINGOPEN_PROXY_FILE` list.

Why this exists: new-api's `TraceProbes()` (relay/channel/tryingopen/proxy_pool.go:1180)
skips every entry whose `source != "free"`. Everything loaded from
`TRYINGOPEN_PROXY_FILE` has source == "residential", so **new-api never probes them**.
A dead SOCKS proxy therefore stays in the pool and keeps getting selected, which shows
up as "channel randomly times out" with nothing wrong in the admin UI.

Four properties, all required or the check is fake:

  1. Real SOCKS5 handshake + target reachability (not just TCP connect).
  2. Exit IP must differ from the direct IP — catches dead tunnels and, importantly,
     traffic silently falling back to the host's real IP.
  3. Double threshold: remove only after N consecutive failures, but an entry that has
     NEVER passed is not written on the first round either.
  4. os.replace() atomic rewrite so new-api never reads a half-written file.

Usage:
  python health_check.py --list /opt/psiphon/proxies.txt
  python health_check.py --list proxies.txt --reload-url http://127.0.0.1:3000 \
      --token <admin-session-cookie> --threshold 3 --interval 300
"""
import argparse
import json
import os
import socket
import struct
import sys
import tempfile
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

DEFAULT_CHECK_URL = "http://208.95.112.1/json/"   # small JSON echo endpoint


def socks5_connect(proxy_host, proxy_port, target_host, target_port, timeout=15):
    s = socket.create_connection((proxy_host, proxy_port), timeout=timeout)
    s.settimeout(timeout)
    s.sendall(b"\x05\x01\x00")
    if s.recv(2) != b"\x05\x00":
        s.close()
        raise RuntimeError("socks5 greeting rejected")
    hb = target_host.encode()
    s.sendall(b"\x05\x01\x00\x03" + bytes([len(hb)]) + hb + struct.pack(">H", target_port))
    reply = s.recv(4)
    if len(reply) < 2 or reply[1] != 0:
        s.close()
        raise RuntimeError("socks5 connect rejected code=%s" % (reply[1] if len(reply) > 1 else "?"))
    atyp = reply[3]
    if atyp == 1:
        s.recv(4)
    elif atyp == 3:
        s.recv(s.recv(1)[0])
    elif atyp == 4:
        s.recv(16)
    s.recv(2)
    return s


def http_get_via(proxy_host, proxy_port, url, timeout=15):
    u = urlparse(url)
    port = u.port or 80
    path = (u.path or "/") + (("?" + u.query) if u.query else "")
    s = socks5_connect(proxy_host, proxy_port, u.hostname, port, timeout=timeout)
    try:
        s.sendall(("GET %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: healthcheck/1.0\r\n"
                   "Connection: close\r\n\r\n" % (path, u.hostname)).encode())
        buf = b""
        while True:
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
        return buf
    finally:
        try:
            s.close()
        except OSError:
            pass


def direct_exit_ip(check_url):
    """Exit IP with all proxies explicitly disabled — never inherit env vars."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(check_url, timeout=20) as r:
        return json.loads(r.read().decode()).get("query")


def check_one(proxy_url, check_url, direct_ip, timeout):
    u = urlparse(proxy_url)
    if not u.hostname or not u.port:
        return {"ok": False, "reason": "unparsable"}
    try:
        body = http_get_via(u.hostname, u.port, check_url, timeout=timeout)
    except Exception as exc:
        return {"ok": False, "reason": "%s: %s" % (type(exc).__name__, exc)}
    try:
        doc = json.loads(body.split(b"\r\n\r\n", 1)[1])
        exit_ip = doc.get("query")
    except Exception:
        return {"ok": False, "reason": "bad response body"}
    if not exit_ip:
        return {"ok": False, "reason": "no exit ip in response"}
    if direct_ip and exit_ip == direct_ip:
        return {"ok": False, "reason": "exit_mismatch (fell back to direct %s)" % exit_ip}
    return {"ok": True, "exit_ip": exit_ip, "cc": doc.get("countryCode")}


def atomic_write(path, lines):
    d = os.path.dirname(os.path.abspath(path)) or "."
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".proxies-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + ("\n" if lines else ""))
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def load_state(path):
    if os.path.exists(path):
        try:
            return json.load(open(path, encoding="utf-8"))
        except Exception:
            pass
    return {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", required=True, help="TRYINGOPEN_PROXY_FILE target")
    ap.add_argument("--state", default=None, help="state file (default: <list>.state.json)")
    ap.add_argument("--check-url", default=DEFAULT_CHECK_URL)
    ap.add_argument("--threshold", type=int, default=3, help="consecutive failures before removal")
    ap.add_argument("--timeout", type=float, default=15.0)
    ap.add_argument("--concurrency", type=int, default=16)
    ap.add_argument("--interval", type=int, default=0, help=">0 runs forever every N seconds")
    ap.add_argument("--reload-url", default="", help="e.g. http://127.0.0.1:3000")
    ap.add_argument("--token", default="", help="admin session cookie value for reload")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    state_path = args.state or (args.list + ".state.json")

    def run_once():
        if not os.path.exists(args.list):
            print("[fatal] list not found: %s" % args.list)
            return 1
        raw = [l.strip() for l in open(args.list, encoding="utf-8")]
        proxies = [l for l in raw if l and not l.startswith("#")]

        try:
            direct_ip = direct_exit_ip(args.check_url)
        except Exception as exc:
            print("[warn] cannot determine direct exit IP (%s); skipping exit-mismatch check" % exc)
            direct_ip = None
        print("[info] direct exit ip: %s | checking %d proxies" % (direct_ip, len(proxies)))

        state = load_state(state_path)
        results = {}
        with ThreadPoolExecutor(max_workers=args.concurrency) as pool:
            futs = {p: pool.submit(check_one, p, args.check_url, direct_ip, args.timeout)
                    for p in proxies}
            for p, f in futs.items():
                results[p] = f.result()

        keep, now = [], time.time()
        for p in proxies:
            r = results[p]
            st = state.setdefault(p, {"fails": 0, "ever_ok": False, "exit_ip": None})
            if r["ok"]:
                st["fails"] = 0
                st["ever_ok"] = True
                st["exit_ip"] = r["exit_ip"]
                st["last_ok"] = now
                keep.append(p)
                print("  OK    %-32s exit=%s %s" % (p, r["exit_ip"], r.get("cc") or ""))
                continue
            st["fails"] += 1
            print("  FAIL  %-32s %s (fails=%d)" % (p, r["reason"], st["fails"]))
            # Double threshold: never-passed entries stay out from round 1;
            # previously-good entries get `threshold` consecutive chances.
            if st["ever_ok"] and st["fails"] < args.threshold:
                keep.append(p)
                print("        -> kept (grace %d/%d)" % (st["fails"], args.threshold))

        json.dump(state, open(state_path, "w", encoding="utf-8"), indent=1)

        dropped = [p for p in proxies if p not in keep]
        if args.dry_run:
            print("[dry-run] would write %d entries, drop %d" % (len(keep), len(dropped)))
            return 0
        atomic_write(args.list, keep)
        print("[done] wrote %d entries to %s (dropped %d)" % (len(keep), args.list, len(dropped)))

        if dropped and args.reload_url:
            url = args.reload_url.rstrip("/") + "/api/twoapi_panel/proxy_pool/reload"
            req = urllib.request.Request(url, method="POST")
            if args.token:
                req.add_header("Cookie", "session=" + args.token)
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            try:
                with opener.open(req, timeout=15) as f:
                    print("[reload] %s -> %s" % (url, f.status))
            except Exception as exc:
                print("[reload] failed: %s (reload is needed — LoadProxies caches at startup)" % exc)
        elif dropped:
            print("[warn] entries changed but no --reload-url given; new-api will NOT notice "
                  "until restart or a POST /api/twoapi_panel/proxy_pool/reload")
        return 0

    if args.interval <= 0:
        return run_once()
    while True:
        try:
            run_once()
        except Exception as exc:
            print("[error] round failed: %s" % exc)
        time.sleep(args.interval)


if __name__ == "__main__":
    sys.exit(main())
