"""Extract the APK-embedded server entry array (com/psiphon3/psiphonlibrary/e -> static field a)."""
import binascii
import json
import re
import sys

CONST_RE = re.compile(r'const-string v1, "(30[0-9a-fA-F]{20,})"')


def main(smali_path, out_txt, out_json):
    src = open(smali_path, encoding="utf-8", errors="replace").read()
    hexes = CONST_RE.findall(src)
    print("hex entries found:", len(hexes))
    texts = []
    bad = 0
    for h in hexes:
        if len(h) % 2:
            bad += 1
            continue
        try:
            texts.append(binascii.unhexlify(h).decode("utf-8", "replace"))
        except Exception:
            bad += 1
    print("decoded:", len(texts), "bad:", bad)

    with open(out_txt, "w", encoding="utf-8") as f:
        for t in texts:
            f.write(t.replace("\n", " ") + "\n")

    rows = []
    for t in texts:
        i = t.find("{")
        if i < 0:
            continue
        try:
            rows.append(json.loads(t[i:]))
        except Exception:
            pass
    json.dump(rows, open(out_json, "w"), indent=1)
    print("json rows:", len(rows))
    ips = {r.get("ipAddress") for r in rows}
    print("unique ip:", len(ips))
    if rows:
        print("regions:", sorted({r.get("region") for r in rows})[:30])


if __name__ == "__main__":
    main(*sys.argv[1:4])
