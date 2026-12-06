"""Extract printable ASCII strings from a binary (strings(1) unavailable on this box)."""
import re
import sys
import json
import os

MIN_LEN = int(os.environ.get("MIN_LEN", "6"))
PRINTABLE = re.compile(rb"[ -~]{%d,}" % MIN_LEN)


def extract(path):
    with open(path, "rb") as f:
        data = f.read()
    out = []
    for m in PRINTABLE.finditer(data):
        out.append((m.start(), m.group().decode("ascii", "replace")))
    return out


if __name__ == "__main__":
    src = sys.argv[1]
    dst = sys.argv[2] if len(sys.argv) > 2 else None
    items = extract(src)
    if dst:
        with open(dst, "w", encoding="utf-8") as f:
            for off, s in items:
                f.write("%#x\t%s\n" % (off, s))
        print("wrote %d strings -> %s" % (len(items), dst))
    else:
        for off, s in items:
            print("%#x\t%s" % (off, s))
