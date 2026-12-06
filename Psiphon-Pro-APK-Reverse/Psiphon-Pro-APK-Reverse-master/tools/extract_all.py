#!/usr/bin/env python3
"""Psiphon Pro — one-command node extraction from an APK.

Reads the APK directly (no apktool / jadx needed):

  1. Embedded server entries live in the dex string table as
     hex("0 0 0 0 " + entry_json).  We walk every classes*.dex and pull them.
  2. The APK's own remote server list URLs are baked in below (they are base64
     in the client config).  We fetch the newest list and merge.

Output:
  entries.json         full entries (CONTAINS sshUser/sshPass — never commit)
  entries.hex.txt      hex line list for `ConsoleClient -serverList`
  entries.public.json  redacted copy (IP/region/ports only)

Usage:
  python extract_all.py /path/to/Psiphon.apk [-o outdir] [--no-remote]
"""
import argparse
import binascii
import json
import os
import re
import struct
import sys
import urllib.request
import zlib

# Remote server list sources, verbatim from the client config (base64).
REMOTE_LIST_URLS_B64 = [
    "aHR0cHM6Ly9zMy5hbWF6b25hd3MuY29tL3BzaXBob24vd2ViL2lvaHEtd2FhNC1xNGR0L3NlcnZlcl9saXN0X2NvbXByZXNzZWQ=",
    "aHR0cHM6Ly93d3cucGFydHljaGlsZGVzbXVsdGkuY29tL3dlYi9pb2hxLXdhYTQtcTRkdC9zZXJ2ZXJfbGlzdF9jb21wcmVzc2Vk",
    "aHR0cHM6Ly93d3cuZXhwZXJ0Zm1naG9zdGl2eS5jb20vd2ViL2lvaHEtd2FhNC1xNGR0L3NlcnZlcl9saXN0X2NvbXByZXNzZWQ=",
    "aHR0cHM6Ly93d3cuYmxvZ3NmbWNhbmNlcmNpdGl6ZW4uY29tL3dlYi9pb2hxLXdhYTQtcTRkdC9zZXJ2ZXJfbGlzdF9jb21wcmVzc2Vk",
]

# Embedded entry prefix: "0 0 0 0 " followed by '{' — hex of entry text.
ENTRY_HEX_PREFIX = b"30203020302030207b22"


def uleb128(buf, off):
    result = 0
    shift = 0
    while True:
        b = buf[off]
        off += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, off
        shift += 7


def dex_strings(buf):
    """Yield every string in a .dex string_ids table."""
    if buf[:4] != b"dex\n":
        return
    size, off = struct.unpack_from("<II", buf, 0x38)
    for i in range(size):
        data_off = struct.unpack_from("<I", buf, off + 4 * i)[0]
        ln, p = uleb128(buf, data_off)
        yield buf[p:p + ln]


def entries_from_dex(raw):
    """Pull hex-encoded server entries out of one dex blob."""
    out = []
    for s in dex_strings(raw):
        if len(s) > 200 and s.startswith(ENTRY_HEX_PREFIX):
            try:
                out.append(binascii.unhexlify(s).decode("utf-8", "replace"))
            except (binascii.Error, UnicodeDecodeError):
                continue
    return out


def entries_from_apk(path):
    """Read every classes*.dex inside the APK and collect embedded entries."""
    import zipfile

    found = []
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if re.fullmatch(r"classes\d*\.dex", n)]
        names.sort()
        for name in names:
            found.extend(entries_from_dex(z.read(name)))
    return found


def to_json_entries(texts):
    rows = []
    for t in texts:
        i = t.find("{")
        if i < 0:
            continue
        try:
            rows.append(json.loads(t[i:]))
        except json.JSONDecodeError:
            continue
    return rows


def fetch_remote_entries(timeout=25):
    """Download + decode the public remote server list. Empty list on failure."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for b64 in REMOTE_LIST_URLS_B64:
        url = binascii.a2b_base64(b64).decode()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with opener.open(req, timeout=timeout) as r:
                raw = r.read()
        except Exception as exc:
            print("  remote %s -> %s" % (url.split("/")[2], type(exc).__name__), flush=True)
            continue
        try:
            plain = zlib.decompress(raw)
            doc = json.loads(plain)
            data = doc["data"]
        except Exception as exc:
            print("  decode failed on %s: %s" % (url, exc), flush=True)
            continue
        texts = []
        bad = 0
        for line in data.split("\n"):
            line = line.strip()
            if not line:
                continue
            if len(line) % 2 or not re.fullmatch(r"[0-9a-fA-F]+", line):
                bad += 1
                continue
            try:
                texts.append(binascii.unhexlify(line).decode("utf-8", "replace"))
            except (binascii.Error, UnicodeDecodeError):
                bad += 1
        print("  remote ok: %s -> %d entries (bad %d)" % (url.split("/")[2], len(texts), bad),
              flush=True)
        return to_json_entries(texts)
    return []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("apk")
    ap.add_argument("-o", "--outdir", default="out")
    ap.add_argument("--no-remote", action="store_true")
    args = ap.parse_args()

    if not os.path.exists(args.apk):
        sys.exit("APK not found: %s" % args.apk)

    print("[1/4] embedded entries from dex string tables")
    emb_rows = to_json_entries(entries_from_apk(args.apk))
    print("      %d entries" % len(emb_rows))

    print("[2/4] remote server list")
    rem_rows = [] if args.no_remote else fetch_remote_entries()
    print("      %d entries" % len(rem_rows))

    print("[3/4] merge + dedupe by ipAddress")
    merged = {}
    for r in emb_rows + rem_rows:
        ip = r.get("ipAddress")
        if ip and ip not in merged:
            merged[ip] = r
    rows = list(merged.values())
    print("      %d unique IPs" % len(rows))

    os.makedirs(args.outdir, exist_ok=True)
    with open(os.path.join(args.outdir, "entries.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)

    with open(os.path.join(args.outdir, "entries.hex.txt"), "w", encoding="utf-8") as f:
        for r in rows:
            line = json.dumps(r, separators=(",", ":"), sort_keys=True)
            f.write(binascii.hexlify(("0 0 0 0 " + line).encode()).decode() + "\n")

    public = [{
        "ip": r.get("ipAddress"), "region": r.get("region"),
        "sshPort": r.get("sshPort"), "osshPort": r.get("sshObfuscatedPort"),
        "meekPort": r.get("meekServerPort"), "tlsOsshPort": r.get("TlsOSSHPort"),
        "providerID": r.get("providerID"), "capabilities": r.get("capabilities"),
    } for r in rows]
    with open(os.path.join(args.outdir, "entries.public.json"), "w", encoding="utf-8") as f:
        json.dump(public, f, indent=1)

    regions = {}
    for r in rows:
        regions[r.get("region")] = regions.get(r.get("region"), 0) + 1
    print("[4/4] done -> %s" % os.path.abspath(args.outdir))
    print("      regions: %s" % dict(sorted(regions.items(), key=lambda kv: -kv[1])))
    print("      NOTE: entries.json / entries.hex.txt contain ssh credentials. Do not commit.")


if __name__ == "__main__":
    main()
