"""Pull candidate URLs and JSON-ish blobs out of the packed Go string table."""
import re
import sys
import json

URL_RE = re.compile(rb"https?://[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]{4,200}")


def main(path):
    data = open(path, "rb").read()
    urls = {}
    for m in URL_RE.finditer(data):
        u = m.group().decode("ascii", "replace").rstrip(".,;)'\"")
        urls.setdefault(u, 0)
        urls[u] += 1
    for u, n in sorted(urls.items(), key=lambda kv: -kv[1]):
        print("%4d  %s" % (n, u))


if __name__ == "__main__":
    main(sys.argv[1])
