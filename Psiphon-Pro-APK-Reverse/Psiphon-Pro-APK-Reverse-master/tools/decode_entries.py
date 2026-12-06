"""Decode Psiphon remote server list payload: per-line base64 -> hex -> text -> JSON."""
import base64
import binascii
import json
import sys


def decode_line(line):
    line = line.strip()
    if not line:
        return None
    import re
    if not re.fullmatch(r"[0-9a-fA-F]+", line) or len(line) % 2:
        raise ValueError("not even-length hex: %r" % line[:32])
    return binascii.unhexlify(line).decode("utf-8", "replace")


def main(path):
    lines = open(path, encoding="utf-8").read().split("\n")
    print("lines:", len(lines), "first line len:", len(lines[0]))
    entries = []
    bad = 0
    for i, line in enumerate(lines):
        try:
            text = decode_line(line)
        except Exception as exc:
            bad += 1
            if bad <= 3:
                print("line %d decode fail: %s" % (i, exc))
            continue
        if text is None:
            continue
        entries.append(text)
    print("decoded:", len(entries), "bad:", bad)
    if entries:
        print("--- sample[0] ---")
        print(entries[0][:400])
        print("--- sample[1] ---")
        print(entries[1][:400])
    with open("recon/server_entries.txt", "w", encoding="utf-8") as f:
        for e in entries:
            f.write(e.replace("\n", " ") + "\n")
    print("wrote recon/server_entries.txt")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "recon/server_list.b64")
