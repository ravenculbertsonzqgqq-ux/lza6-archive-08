"""本地压测：对网关 /v1/chat/completions 打流式请求，统计成功率与延迟分布。

用法：
  python bench/loadtest.py                 # 默认 20 请求 / 并发 5
  python bench/loadtest.py -n 40 -c 10
  python bench/loadtest.py -n 20 -c 5 --non-stream
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import sys
import time

import httpx

PROMPTS = [
    "Reply with exactly one word: PONG",
    "Count from 1 to 5.",
    "What is 2+2? Answer with the number only.",
    "用一句中文回答：你好，请自我介绍。",
    "Name three colors.",
]


class Result:
    __slots__ = ("ok", "status", "ttfb", "total", "chars", "error")

    def __init__(self, ok, status, ttfb, total, chars, error=""):
        self.ok = ok
        self.status = status
        self.ttfb = ttfb
        self.total = total
        self.chars = chars
        self.error = error


async def one(client: httpx.AsyncClient, url: str, headers: dict, idx: int, stream: bool) -> Result:
    prompt = PROMPTS[idx % len(PROMPTS)]
    body = {
        "model": "gtchat-standard",
        "stream": stream,
        "messages": [{"role": "user", "content": prompt}],
    }
    t0 = time.perf_counter()
    ttfb = None
    chars = 0
    try:
        if not stream:
            r = await client.post(url, json=body, headers=headers)
            dt = time.perf_counter() - t0
            if r.status_code != 200:
                return Result(False, r.status_code, None, dt, 0, r.text[:120])
            data = r.json()
            text = data["choices"][0]["message"]["content"]
            return Result(True, 200, dt, dt, len(text))

        async with client.stream("POST", url, json=body, headers=headers) as r:
            if r.status_code != 200:
                await r.aread()
                return Result(False, r.status_code, None, time.perf_counter() - t0, 0, r.text[:120])
            async for line in r.aiter_lines():
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if payload == "[DONE]":
                    break
                try:
                    obj = json.loads(payload)
                except ValueError:
                    continue
                if obj.get("error"):
                    return Result(False, 200, ttfb, time.perf_counter() - t0, chars,
                                  str(obj["error"])[:120])
                delta = (obj.get("choices") or [{}])[0].get("delta", {}).get("content")
                if delta:
                    if ttfb is None:
                        ttfb = time.perf_counter() - t0
                    chars += len(delta)
            return Result(chars > 0, 200, ttfb, time.perf_counter() - t0, chars,
                          "" if chars else "empty response")
    except Exception as exc:  # noqa: BLE001
        return Result(False, 0, ttfb, time.perf_counter() - t0, chars, f"{type(exc).__name__}: {exc}")


def pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = max(0, min(len(s) - 1, int(round((p / 100) * (len(s) - 1)))))
    return s[k]


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("-n", "--requests", type=int, default=20)
    ap.add_argument("-c", "--concurrency", type=int, default=5)
    ap.add_argument("--url", default=os.environ.get("GATEWAY_URL", "http://127.0.0.1:8907"))
    ap.add_argument("--key", default=os.environ.get("GATEWAY_KEY", ""))
    ap.add_argument("--non-stream", action="store_true")
    ap.add_argument("--timeout", type=float, default=180.0)
    args = ap.parse_args()

    headers = {"Authorization": f"Bearer {args.key}"} if args.key else {}
    url = args.url.rstrip("/") + "/v1/chat/completions"
    sem = asyncio.Semaphore(args.concurrency)

    print(f"target={url} requests={args.requests} concurrency={args.concurrency} "
          f"mode={'non-stream' if args.non_stream else 'stream'}")

    async with httpx.AsyncClient(timeout=args.timeout) as client:
        async def guarded(i: int) -> Result:
            async with sem:
                return await one(client, url, headers, i, not args.non_stream)

        t0 = time.perf_counter()
        results = await asyncio.gather(*(guarded(i) for i in range(args.requests)))
        wall = time.perf_counter() - t0

    ok = [r for r in results if r.ok]
    fail = [r for r in results if not r.ok]
    ttfb = [r.ttfb for r in ok if r.ttfb]
    total = [r.total for r in ok]
    chars = [r.chars for r in ok]

    print("\n--- summary ---")
    print(f"wall           : {wall:.2f}s")
    print(f"success        : {len(ok)}/{len(results)} ({len(ok)/len(results)*100:.1f}%)")
    print(f"throughput     : {len(ok)/wall:.2f} req/s")
    if ttfb:
        print(f"ttfb  p50/p95  : {pct(ttfb,50)*1000:.0f} / {pct(ttfb,95)*1000:.0f} ms")
    if total:
        print(f"total p50/p95  : {pct(total,50)*1000:.0f} / {pct(total,95)*1000:.0f} ms")
        print(f"total mean     : {statistics.mean(total)*1000:.0f} ms")
    if chars:
        print(f"chars mean     : {statistics.mean(chars):.0f} (min {min(chars)}, max {max(chars)})")

    if fail:
        print("\n--- failures ---")
        buckets: dict[str, int] = {}
        for r in fail:
            key = f"http {r.status}: {r.error[:70]}" if r.status else r.error[:70]
            buckets[key] = buckets.get(key, 0) + 1
        for k, v in sorted(buckets.items(), key=lambda kv: -kv[1]):
            print(f"  {v:3d} x {k}")

    out = {
        "wall_s": round(wall, 3),
        "requests": len(results),
        "success": len(ok),
        "concurrency": args.concurrency,
        "stream": not args.non_stream,
        "ttfb_p50_ms": round(pct(ttfb, 50) * 1000) if ttfb else None,
        "ttfb_p95_ms": round(pct(ttfb, 95) * 1000) if ttfb else None,
        "total_p50_ms": round(pct(total, 50) * 1000) if total else None,
        "total_p95_ms": round(pct(total, 95) * 1000) if total else None,
    }
    os.makedirs("benches", exist_ok=True)
    path = os.path.join("benches", time.strftime("loadtest-%Y%m%d-%H%M%S.json"))
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2)
    print(f"\nraw -> {path}")
    return 0 if not fail else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
