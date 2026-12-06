"""Dump the string_ids table of a .dex file (fast; no full decompile needed)."""
import struct
import sys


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


def dex_strings(path):
    buf = open(path, "rb").read()
    if buf[:4] != b"dex\n":
        raise SystemExit("not a dex: %s" % path)
    string_ids_size, string_ids_off = struct.unpack_from("<II", buf, 0x38)
    out = []
    for i in range(string_ids_size):
        data_off = struct.unpack_from("<I", buf, string_ids_off + 4 * i)[0]
        ln, p = uleb128(buf, data_off)
        raw = buf[p:p + ln]
        out.append(raw.decode("utf-8", "replace"))
    return out


if __name__ == "__main__":
    out_path = sys.argv[1]
    with open(out_path, "w", encoding="utf-8", errors="replace") as f:
        for path in sys.argv[2:]:
            for s in dex_strings(path):
                f.write(s.replace("\n", "\\n") + "\n")
    print("wrote", out_path)
