"""Psiphon Pro v476 — research demo server.

Serves a small dashboard over the local Psiphon SOCKS5 proxy started by
ConsoleClient (see README). Read-only: it never joins the Psiphon network
itself, it only reads node metadata and probes through the existing tunnel.

Run:  python tools/demo_server.py [--port 8931]
"""
import argparse
import json
import os
import re
import socket
import ssl
import struct
import threading
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RECON = os.path.join(WORK, "recon")
SOCKS_HOST, SOCKS_PORT = "127.0.0.1", 11091

_cache = {"nodes": None, "nodes_mtime": 0}
_lock = threading.Lock()


def load_nodes():
    path = os.path.join(RECON, "all_entries.json")
    if not os.path.exists(path):
        return []
    mtime = os.path.getmtime(path)
    with _lock:
        if _cache["nodes"] is not None and _cache["nodes_mtime"] == mtime:
            return _cache["nodes"]
        nodes = json.load(open(path, encoding="utf-8"))
        _cache["nodes"] = nodes
        _cache["nodes_mtime"] = mtime
        return nodes


def socks5_connect(target_host, target_port, timeout=25):
    s = socket.create_connection((SOCKS_HOST, SOCKS_PORT), timeout=timeout)
    s.settimeout(timeout)
    s.sendall(b"\x05\x01\x00")
    if s.recv(2) != b"\x05\x00":
        s.close()
        raise RuntimeError("socks greeting rejected")
    host_b = target_host.encode()
    s.sendall(b"\x05\x01\x00\x03" + bytes([len(host_b)]) + host_b + struct.pack(">H", target_port))
    reply = s.recv(4)
    if len(reply) < 2 or reply[1] != 0:
        s.close()
        raise RuntimeError("socks connect rejected: %r" % reply)
    atyp = reply[3]
    if atyp == 1:
        s.recv(4)
    elif atyp == 3:
        s.recv(s.recv(1)[0])
    elif atyp == 4:
        s.recv(16)
    s.recv(2)
    return s


def fetch_via_tunnel(url, timeout=25):
    u = urlparse(url)
    port = u.port or (443 if u.scheme == "https" else 80)
    path = u.path or "/"
    if u.query:
        path += "?" + u.query
    t0 = time.time()
    s = socks5_connect(u.hostname, port, timeout=timeout)
    try:
        if u.scheme == "https":
            s = ssl.create_default_context().wrap_socket(s, server_hostname=u.hostname)
        s.sendall(("GET %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: psiphon-demo/1.0\r\n"
                   "Connection: close\r\n\r\n" % (path, u.hostname)).encode())
        buf = b""
        while True:
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
    finally:
        try:
            s.close()
        except OSError:
            pass
    head, _, body = buf.partition(b"\r\n\r\n")
    status = head.split(b"\r\n", 1)[0].decode("iso-8859-1", "replace")
    return {"status": status, "secs": round(time.time() - t0, 3), "bytes": len(body),
            "body": body[:4000].decode("utf-8", "replace")}


def exit_info(samples=3):
    out = []
    for _ in range(samples):
        try:
            r = fetch_via_tunnel("http://208.95.112.1/json/")
            out.append(json.loads(r["body"]))
        except Exception as exc:
            out.append({"error": "%s: %s" % (type(exc).__name__, exc)})
    return out


LOG = os.path.join(RECON, "client_live.log")


def tunnel_state():
    if not os.path.exists(LOG):
        return {"tunnel_count": None, "note": "client log not found"}
    tail = open(LOG, encoding="utf-8", errors="replace").read()[-200000:]
    counts = re.findall(r'Tunnels \{"count":(\d+)\}', tail)
    regions = re.findall(r'"protocol":"([A-Z0-9\-]+)","region":"([A-Z]{2})"', tail)
    return {
        "tunnel_count": int(counts[-1]) if counts else None,
        "peak_concurrent": len(regions),
        "recent_protocols": sorted({p for p, _ in regions})[:12],
        "recent_regions": sorted({r for _, r in regions})[:20],
        "log_bytes": os.path.getsize(LOG),
    }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False, indent=1).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        qs = parse_qs(u.query)

        if u.path in ("/", "/index.html"):
            html_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "demo.html")
            body = open(html_path, "rb").read()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if u.path == "/api/status":
            nodes = load_nodes()
            self._json({
                "tunnel": tunnel_state(),
                "nodes_total": len(nodes),
                "nodes_by_region": Counter(n.get("region") for n in nodes).most_common(25),
                "socks": "%s:%d" % (SOCKS_HOST, SOCKS_PORT),
            })
            return

        if u.path == "/api/exit":
            self._json({"samples": exit_info(int(qs.get("n", ["3"])[0]))})
            return

        if u.path == "/api/nodes":
            nodes = load_nodes()
            region = qs.get("region", [None])[0]
            if region:
                nodes = [n for n in nodes if n.get("region") == region]
            safe = [{
                "ip": n.get("ipAddress"), "region": n.get("region"),
                "sshPort": n.get("sshPort"), "osshPort": n.get("sshObfuscatedPort"),
                "meekPort": n.get("meekServerPort"), "tlsOsshPort": n.get("TlsOSSHPort"),
                "providerID": n.get("providerID"), "capabilities": n.get("capabilities"),
            } for n in nodes]
            self._json({"count": len(safe), "nodes": safe[:500]})
            return

        if u.path == "/api/fetch":
            url = qs.get("url", ["http://208.95.112.1/json/"])[0]
            try:
                self._json(fetch_via_tunnel(url))
            except Exception as exc:
                self._json({"error": "%s: %s" % (type(exc).__name__, exc)}, 502)
            return

        self._json({"error": "not found", "paths": ["/", "/api/status", "/api/exit",
                                                    "/api/nodes?region=US", "/api/fetch?url="]}, 404)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8931)
    args = ap.parse_args()
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print("Psiphon research demo on http://127.0.0.1:%d" % args.port, flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
