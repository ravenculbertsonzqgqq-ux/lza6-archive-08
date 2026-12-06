"""Fetch Psiphon's public remote server list bootstrap package.

Uses an explicit empty ProxyHandler: never inherit HTTP_PROXY/HTTPS_PROXY, which on
this box may point at a resident v2rayN that would distort reachability results.
"""
import json
import sys
import urllib.request
import zlib
import base64

URLS = [
    "https://s3.amazonaws.com/psiphon/web/iohq-waa4-q4dt/server_list_compressed",
    "https://www.partychildesmulti.com/web/iohq-waa4-q4dt/server_list_compressed",
    "https://www.expertfmghostivy.com/web/iohq-waa4-q4dt/server_list_compressed",
    "https://www.blogsfmcancercitizen.com/web/iohq-waa4-q4dt/server_list_compressed",
]


def opener():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def fetch(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with opener().open(req, timeout=timeout) as r:
        return r.read(), dict(r.headers)


def main():
    for url in URLS:
        try:
            raw, hdrs = fetch(url)
        except Exception as exc:
            print("FAIL %s -> %s: %s" % (url, type(exc).__name__, exc))
            continue
        print("OK   %s  bytes=%d  etag=%s" % (url, len(raw), hdrs.get("ETag")))
        try:
            plain = zlib.decompress(raw)
        except Exception as exc:
            print("  zlib failed: %s" % exc)
            continue
        print("  zlib ok, plain bytes=%d" % len(plain))
        try:
            doc = json.loads(plain)
        except Exception as exc:
            print("  json failed: %s  head=%r" % (exc, plain[:200]))
            continue
        print("  json keys:", list(doc.keys()))
        data = doc.get("data", "")
        print("  signature len:", len(doc.get("signature", "")))
        print("  payload b64 len:", len(data))
        out = sys.argv[1] if len(sys.argv) > 1 else "recon/server_list.raw"
        with open(out, "w", encoding="utf-8") as f:
            f.write(data)
        print("  wrote payload ->", out)
        return


if __name__ == "__main__":
    main()
