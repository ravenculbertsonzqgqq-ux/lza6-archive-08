// Online E2E check against the deployed GitHub Pages site.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = 'https://lza6.github.io/IPcoonfig/?ip=8.8.8.8'
const results = []
const userDir = mkdtempSync(join(tmpdir(), 'ipcoonfig-online-'))
let cdpPort = 0

const chrome = spawn(CHROME, [
  '--headless=new',
  '--remote-debugging-port=0',
  `--user-data-dir=${userDir}`,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'about:blank',
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const portFile = join(userDir, 'DevToolsActivePort')
  for (let i = 0; i < 100; i++) {
    try {
      const port = Number(readFileSync(portFile, 'utf8').split('\n')[0].trim())
      if (port > 0 && (await fetch(`http://127.0.0.1:${port}/json/version`)).ok) { cdpPort = port; break }
    } catch {}
    await sleep(200)
  }
  if (!cdpPort) throw new Error('CDP endpoint not ready (own instance)')
  const target = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' })).json()
  const ws = await new Promise((res, rej) => {
    const s = new WebSocket(target.webSocketDebuggerUrl)
    let id = 0
    const pending = new Map()
    s.onopen = () => res({
      send(method, params = {}) {
        return new Promise((r2, j2) => {
          const mid = ++id
          pending.set(mid, { r2, j2 })
          s.send(JSON.stringify({ id: mid, method, params }))
          setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); j2(new Error('timeout ' + method)) } }, 25000)
        })
      },
      close: () => s.close(),
    })
    s.onerror = (e) => rej(new Error('ws: ' + e.message))
    s.onmessage = (ev) => {
      const m = JSON.parse(ev.data)
      if (m.id && pending.has(m.id)) {
        const { r2, j2 } = pending.get(m.id)
        pending.delete(m.id)
        m.error ? j2(new Error(m.error.message)) : r2(m.result)
      }
    }
  })
  const send = ws.send
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text))
    return r.result.value
  }
  const assert = (name, ok, detail = '') => {
    results.push({ name, ok: !!ok, detail: String(detail) })
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`)
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: URL })

  let settled = false
  for (let i = 0; i < 70; i++) {
    if (await evalJs(`!!document.querySelector('.info-row') || !!document.querySelector('.alert-error')`)) { settled = true; break }
    await sleep(300)
  }
  assert('线上页面加载并完成查询流程', settled)
  const title = await evalJs(`document.title`)
  assert('线上标题正确', /IPcoonfig/.test(title), title)
  const hasResult = await evalJs(`!!document.querySelector('.info-row')`)
  const err = await evalJs(`document.querySelector('.alert-error')?.textContent?.trim() || ''`)
  assert('线上深链查询成功（HTTPS 下 antping/兜底源可用）', hasResult, hasResult ? 'result rendered' : err.slice(0, 80))
  if (hasResult) {
    const ip = await evalJs(`document.querySelector('.ip-address')?.textContent || ''`)
    assert('线上结果 IP = 8.8.8.8', ip.trim() === '8.8.8.8', ip)
    await evalJs(`document.fonts.ready.then(() => true)`)
    const fonts = await evalJs(`document.fonts.check('700 20px "Space Grotesk Variable"') && document.fonts.check('500 13px "JetBrains Mono Variable"')`)
    assert('线上字体加载', fonts)
    const accent = await evalJs(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`)
    assert('线上亮色主题生效', accent === '#c2410c', accent)
    const riskPanel = await evalJs(`!!document.querySelector('.risk-block [data-risk-label]')`)
    assert('线上风险画像分区渲染', riskPanel)
    const sourceHealth = await evalJs(`!!document.querySelector('[data-source-health] .source-row[data-source-id]')`)
    assert('线上源健康面板渲染（每源状态行）', sourceHealth)
    const historyMap = await evalJs(`!!document.querySelector('[data-history-map]')`)
    assert('线上查询足迹面板存在', historyMap)
  }
  await sleep(1200)
  const shot1 = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(process.cwd(), '.verify', 'online-desktop.png'), Buffer.from(shot1.data, 'base64'))
  console.log('shot → .verify/online-desktop.png')

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
  await sleep(600)
  const accentDark = await evalJs(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`)
  assert('线上暗色主题切换', accentDark === '#ff8a3d', accentDark)
  const leakPanel = await evalJs(`!!document.querySelector('.leak-panel .leak-run-btn')`)
  assert('线上泄漏检测面板可用', leakPanel)
  const shot2 = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(process.cwd(), '.verify', 'online-dark.png'), Buffer.from(shot2.data, 'base64'))
  console.log('shot → .verify/online-dark.png')

  ws.close()
}

main()
  .catch((e) => results.push({ name: '脚本执行', ok: false, detail: e.message }))
  .finally(async () => {
    chrome.kill()
    await new Promise((resolve) => {
      if (chrome.exitCode !== null) return resolve()
      chrome.once('exit', resolve)
      setTimeout(resolve, 3000)
    })
    try {
      rmSync(userDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    } catch {
      /* profile 目录最终由系统临时目录清理 */
    }
    const failed = results.filter((r) => !r.ok)
    console.log(`=== ${results.length - failed.length}/${results.length} passed ===`)
    writeFileSync(join(process.cwd(), '.verify', 'online-check-result.json'), JSON.stringify(results, null, 2))
    process.exit(failed.length ? 1 : 0)
  })
