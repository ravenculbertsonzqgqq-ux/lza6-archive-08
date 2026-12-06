"""TCP liveness probe for Psiphon server entries.

Counts connectivity per port axis (SSH / OSSH / QUIC / meek-443). A TCP connect is
only a reachability signal, NOT proof the tunnel works; tunnel-level validation is
done separately with ConsoleClient.
"""
import json
import socket
import sys
import concurrent.futures as cf
from collections import Counter

TIMEOUT = 5.0


def try_tcp(host, port, timeout=TIMEOUT):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        s.connect((host, port))
        return True, None
    except Exception as exc:
        return False, type(exc).__name__
    finally:
        try:
            s.close()
        except OSError:
            pass


def probe(entry):
    ip = entry["ipAddress"]
    out = {"ip": ip, "region": entry.get("region"), "ports": {}}
    checks = [
        ("sshPort", entry.get("sshPort")),
        ("sshObfuscatedPort", entry.get("sshObfuscatedPort")),
        ("sshObfuscatedQUICPort", entry.get("sshObfuscatedQUICPort")),
        ("meekServerPort", entry.get("meekServerPort")),
        ("TlsOSSHPort", entry.get("TlsOSSHPort")),
    ]
    for name, port in checks:
        if not port:
            continue
        ok, err = try_tcp(ip, port)
        out["ports"][name] = {"port": port, "ok": ok, "err": err}
    return out


def main():
    entries = json.load(open("recon/server_entries.json", encoding="utf-8"))
    print("probing %d entries, timeout=%ss" % (len(entries), TIMEOUT))
    results = []
    with cf.ThreadPoolExecutor(max_workers=100) as pool:
        for i, r in enumerate(pool.map(probe, entries)):
            results.append(r)
            if (i + 1) % 50 == 0:
                print("  %d/%d" % (i + 1, len(entries)), flush=True)
    json.dump(results, open("recon/probe_results.json", "w"), indent=1)

    print("\n=== per-axis reachability ===")
    axes = Counter()
    for r in results:
        for name, info in r["ports"].items():
            axes[(name, info["ok"])] += 1
    for name in ["sshPort", "sshObfuscatedPort", "meekServerPort", "sshObfuscatedQUICPort", "TlsOSSHPort"]:
        ok = axes[(name, True)]
        no = axes[(name, False)]
        if ok or no:
            print("%-24s ok=%3d  fail=%3d" % (name, ok, no))

    alive = [r for r in results if any(p["ok"] for p in r["ports"].values())]
    print("\ntotal entries: %d  any-port-reachable: %d" % (len(results), len(alive)))
    by_region = Counter(r["region"] for r in alive)
    print("alive by region:", by_region.most_common(15))
    print("\nexample alive:", [(r["ip"], r["region"], [k for k, v in r["ports"].items() if v["ok"]]) for r in alive[:10]])


if __name__ == "__main__":
    main()
