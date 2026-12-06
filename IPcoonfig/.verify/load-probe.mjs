// Local static-asset load probe against `vite preview` (dist build).
// Scope per policy.md: concurrency <= 50, duration <= 30s, third-party APIs excluded.
const CONCURRENCY = 20
const DURATION_MS = 8000

// 从 preview 的 index.html 动态解析当前构建的 bundle 文件名，避免 hash 变更后 404
const html = await (await fetch('http://localhost:4173/')).text()
const bundlePath = html.match(/\/assets\/index-[^"']+\.js/)?.[0]
if (!bundlePath) {
  console.error('bundle not found in index.html')
  process.exit(1)
}
const targets = [
  ['index.html', 'http://localhost:4173/'],
  ['bundle.js', `http://localhost:4173${bundlePath}`],
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function probe(name, base) {
  const lat = []
  let errors = 0
  const start = Date.now()
  async function worker() {
    while (Date.now() - start < DURATION_MS) {
      const t0 = performance.now()
      try {
        const res = await fetch(`${base}?r=${Math.random().toString(36).slice(2)}`, { cache: 'no-store' })
        const body = await res.arrayBuffer()
        if (!res.ok || body.byteLength === 0) errors++
        lat.push(performance.now() - t0)
      } catch {
        errors++
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  const elapsed = (Date.now() - start) / 1000
  lat.sort((a, b) => a - b)
  const pct = (p) => lat[Math.min(lat.length - 1, Math.floor((p / 100) * lat.length))] ?? 0
  return {
    target: name,
    concurrency: CONCURRENCY,
    duration_s: Number(elapsed.toFixed(2)),
    requests: lat.length + errors,
    qps: Number(((lat.length + errors) / elapsed).toFixed(1)),
    error_rate: Number(((errors / Math.max(1, lat.length + errors)) * 100).toFixed(2)),
    p50_ms: Number(pct(50).toFixed(2)),
    p95_ms: Number(pct(95).toFixed(2)),
    p99_ms: Number(pct(99).toFixed(2)),
  }
}

const results = []
for (const [name, url] of targets) {
  results.push(await probe(name, url))
  await sleep(300)
}
console.log(JSON.stringify(results, null, 2))
