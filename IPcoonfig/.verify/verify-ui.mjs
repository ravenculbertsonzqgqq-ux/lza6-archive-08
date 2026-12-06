// Headless Chrome CDP acceptance check for the IPcoonfig UI rework.
// Zero dependencies: node >= 22 global WebSocket + fetch.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.BASE_URL || 'http://localhost:5173'
const results = []
const shotsDir = process.env.SCREENSHOT_DIR || join(process.cwd(), '.verify', 'shots')
const verifyDir = join(process.cwd(), '.verify')
mkdirSync(shotsDir, { recursive: true })
mkdirSync(verifyDir, { recursive: true })

const userDir = mkdtempSync(join(tmpdir(), 'ipcoonfig-verify-'))
let cdpPort = 0

// --remote-debugging-port=0 → 由 Chrome 选随机端口并写入 profile 的 DevToolsActivePort，
// 保证连接的是本次 spawn 的实例，而不是本机任何其他项目遗留的调试端点。
const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--remote-debugging-port=0',
  `--user-data-dir=${userDir}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'about:blank',
], { stdio: 'ignore' })
chrome.on('error', (e) => {
  console.error('chrome spawn error:', e.message)
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForCDP() {
  const f = join(userDir, 'DevToolsActivePort')
  for (let i = 0; i < 100; i++) {
    try {
      const port = Number(readFileSync(f, 'utf8').split('\n')[0].trim())
      if (port > 0) {
        const res = await fetch(`http://127.0.0.1:${port}/json/version`)
        if (res.ok) {
          cdpPort = port
          return
        }
      }
    } catch {}
    await sleep(200)
  }
  throw new Error('CDP endpoint not ready (own instance)')
}

async function openTarget(url) {
  const res = await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
  return res.json()
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let id = 0
    const pending = new Map()
    ws.onopen = () => {
      resolve({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const mid = ++id
            pending.set(mid, { res, rej })
            ws.send(JSON.stringify({ id: mid, method, params }))
            setTimeout(() => {
              if (pending.has(mid)) {
                pending.delete(mid)
                rej(new Error('CDP timeout: ' + method))
              }
            }, 20000)
          })
        },
        close: () => ws.close(),
      })
    }
    ws.onerror = (e) => reject(new Error('WS error: ' + e.message))
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) rej(new Error(msg.error.message))
        else res(msg.result)
      }
    }
  })
}

function assert(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`)
}

async function main() {
  await waitForCDP()
  const target = await openTarget('about:blank')
  const cdp = await connect(target.webSocketDebuggerUrl)
  const send = cdp.send

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) {
      throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text))
    }
    return r.result.value
  }

  const shot = async (file) => {
    let lastErr
    for (let i = 0; i < 3; i++) {
      try {
        const { data } = await send('Page.captureScreenshot', { format: 'png' })
        writeFileSync(file, Buffer.from(data, 'base64'))
        console.log('shot →', file)
        return
      } catch (e) {
        lastErr = e
        await sleep(600)
      }
    }
    throw lastErr
  }

  const waitFor = async (expr, label, tries = 70) => {
    for (let i = 0; i < tries; i++) {
      if (await evalJs(expr)) return true
      await sleep(300)
    }
    throw new Error('timeout waiting: ' + label)
  }

  const waitTiles = async (min = 4, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      const n = await evalJs(`document.querySelectorAll('.leaflet-tile-loaded').length`)
      if (n >= min) return n
      await sleep(250)
    }
    return await evalJs(`document.querySelectorAll('.leaflet-tile-loaded').length`)
  }

  // 异步块（注册信息/参考地址）会推高面板；测量坐标前等布局连续两次采样稳定
  const settle = async (tries = 12) => {
    let prev = -1
    for (let i = 0; i < tries; i++) {
      const n = await evalJs(`document.querySelectorAll('.info-row').length`)
      if (n === prev && n > 0) return
      prev = n
      await sleep(250)
    }
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-color-scheme', value: 'light' },
    { name: 'prefers-reduced-motion', value: 'no-preference' },
  ] })

  // ---- 1. desktop light, deep link query ----
  await send('Page.navigate', { url: `${BASE}/?ip=8.8.8.8` })
  await waitFor(`!!document.querySelector('.info-row') || !!document.querySelector('.alert-error')`, 'query result')
  // 高德瓦片在 headless 下可能返回防盗链占位图（200 且带 loaded 类）或被 403：
  // 首屏只断言 Leaflet 初始化并挂载了瓦片元素，真实加载由 OSM 断言（第 303 行）验证
  let tileMount = 0
  try {
    await waitFor(`document.querySelectorAll('.leaflet-tile').length >= 4`, 'initial tiles mounted', 40)
    tileMount = await evalJs(`document.querySelectorAll('.leaflet-tile').length`)
  } catch { /* 下面断言报失败 */ }
  assert('地图初始化并挂载瓦片（不依赖高德 CDN 真图）', tileMount >= 4, `tiles=${tileMount}`)
  await sleep(800) // fonts settle

  const hasResult = await evalJs(`!!document.querySelector('.info-row')`)
  assert('深链查询出结果', hasResult)
  const rowCount = await evalJs(`document.querySelectorAll('.info-row').length`)
  assert('信息行数量 >= 3', rowCount >= 3, `rows=${rowCount}`)
  const secTags = await evalJs(`document.querySelectorAll('.sec-table tbody tr .tag').length`)
  assert('安全表有真实数据行(标签单元格)', secTags >= 3, `tags=${secTags}`)
  const markerCount = await evalJs(`document.querySelectorAll('.map-pin').length`)
  assert('地图 marker 已渲染', markerCount >= 1, `markers=${markerCount}`)

  await evalJs(`document.fonts.ready.then(() => true)`)
  const fontsOk = await evalJs(`(() => {
    const faces = [...document.fonts]
    const sg = faces.some((f) => /Space Grotesk Variable/.test(f.family) && f.status === 'loaded')
    const jb = faces.some((f) => /JetBrains Mono Variable/.test(f.family) && f.status === 'loaded')
    return sg && jb
  })()`)
  assert('字体已加载(检查 FontFace 状态而非 check 声明)', fontsOk)
  const h1Font = await evalJs(`getComputedStyle(document.querySelector('.search-title')).fontFamily`)
  assert('h1 使用 display 字体', /Space Grotesk/.test(h1Font), h1Font)
  const ipFont = await evalJs(`getComputedStyle(document.querySelector('.ip-address')).fontFamily`)
  assert('IP 读数使用 mono 字体', /JetBrains Mono/.test(ipFont), ipFont)

  const accentLight = await evalJs(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`)
  assert('亮色 accent = #c2410c', accentLight === '#c2410c', accentLight)
  const gridBg = await evalJs(`getComputedStyle(document.body).backgroundImage`)
  assert('背景含网格纹理', /repeating-linear-gradient/.test(gridBg), gridBg.slice(0, 80))
  const tick = await evalJs(`getComputedStyle(document.querySelector('.panel'), '::before').backgroundImage`)
  assert('面板角标已渲染', tick && tick !== 'none', String(tick).slice(0, 60))
  const eyebrowText = await evalJs(`document.querySelector('.eyebrow')?.textContent`)
  assert('eyebrow 设备标签存在', eyebrowText && eyebrowText.length > 0, eyebrowText)

  // 注册信息（RDAP + RIPEstat）：主查询成功后异步加载，失败静默不影响主结果
  let registryOk = true
  // 注册信息链最坏 bootstrap(10s 超时) + RDAP(10s 超时)，国际网络劣化时整体 >27s；
  // 45s 窗口把「慢」和「挂」分开，后者由第 10 节拦截降级契约锁定
  try { await waitFor(`!!document.querySelector('.registry-block')`, 'registry block', 150) } catch { registryOk = false }
  assert('注册信息块加载成功（RDAP 实时查询）', registryOk)
  const registryText = await evalJs(`document.querySelector('.registry-block')?.textContent || ''`)
  assert('注册信息含 RIR 与网段', /ARIN/.test(registryText) && /8\.8\.8\./.test(registryText), registryText.slice(0, 120))

  // 多源归属对照：antping「中国」与 ip.net.coffee「United States」并列展示。
  // 渲染必须与源健康状态一致（ok→并列两源；failed→不渲染该行），避免外部源 SLA 绑架门禁；
  // netcoffee 响应→risk/sources 映射的正确性由单测（ipQuery risk 映射 / traces ok）锁定
  const diversity = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('.info-row')]
    const row = rows.find((r) => r.textContent.includes('多源归属'))
    return row ? row.textContent.replace(/\\s+/g, ' ') : ''
  })()`)
  const ncStatus = await evalJs(`document.querySelector('[data-source-id="ip.net.coffee"]')?.getAttribute('data-source-status') || ''`)
  assert('多源归属对照行与 netcoffee 源状态一致', ncStatus === 'ok'
    ? /antping/.test(diversity) && /ip\.net\.coffee/.test(diversity)
    : diversity === '', `nc=${ncStatus} row=${diversity.slice(0, 90)}`)

  // 风险画像：分级/说明 + 10 项类型 flag 矩阵 + 信任分（8.8.8.8 为 netcoffee 公共基础服务路径）
  const riskState = await evalJs(`(() => {
    const block = document.querySelector('.risk-block')
    if (!block) return null
    return {
      grade: block.querySelector('[data-risk-grade]')?.textContent?.trim() || '',
      label: block.querySelector('[data-risk-label]')?.textContent?.trim() || '',
      score: block.querySelector('[data-risk-score]')?.textContent?.trim() || '',
      chips: block.querySelectorAll('.flag-chip').length,
    }
  })()`)
  assert('风险画像块渲染（分级或明确说明）', !!riskState && (!!riskState.grade || riskState.label.length > 0), JSON.stringify(riskState))
  if (ncStatus === 'ok') {
    assert('类型矩阵固定 10 项 flag（源正常）', riskState?.chips === 10, `chips=${riskState?.chips}`)
  } else {
    assert('类型矩阵 0 项且明示不可用（源降级）', riskState?.chips === 0 && /不可用/.test(riskState?.label || ''), `chips=${riskState?.chips} label=${riskState?.label}`)
  }
  assert('风险画像呈现信任分或明确不可用', /信任分 \d+/.test(riskState?.score || '') || /不可用|不评级|缺失/.test(riskState?.label || ''), `${riskState?.score} | ${riskState?.label}`)

  // 源健康面板（每源状态 + 耗时）与导出/足迹入口
  const sourceHealth = await evalJs(`(() => {
    const block = document.querySelector('[data-source-health]')
    if (!block) return null
    const rows = [...block.querySelectorAll('.source-row[data-source-id]')].map((r) => ({
      id: r.getAttribute('data-source-id') || '',
      status: r.getAttribute('data-source-status') || '',
      ms: r.querySelector('.source-ms')?.textContent?.trim() || '',
    }))
    return {
      rows,
      exportBtn: !!document.querySelector('[data-export-report]'),
      historyMap: !!document.querySelector('[data-history-map]'),
    }
  })()`)
  assert('源健康面板渲染（每源状态行 ≥ 2）', !!sourceHealth && sourceHealth.rows.length >= 2, JSON.stringify(sourceHealth?.rows))
  const antpingRow = sourceHealth?.rows.find((r) => r.id === 'antping')
  assert('antping 主源状态 ok 且带耗时', antpingRow?.status === 'ok' && /^\d+ ms$/.test(antpingRow?.ms || ''), JSON.stringify(antpingRow))
  assert('导出报告按钮存在', !!sourceHealth?.exportBtn)
  assert('查询足迹地图面板存在', !!sourceHealth?.historyMap)
  const visitsStored = await evalJs(`(() => { try { return JSON.parse(localStorage.getItem('ipcoonfig:visits') || '[]') } catch { return [] } })()`)
  assert('查询成功后足迹写入本机存储', Array.isArray(visitsStored) && visitsStored.some((v) => v.ip === '8.8.8.8'), `visits=${visitsStored?.length}`)

  // ---- 1b. v3 动效 / 3D / SEO ----
  const shellGone = await evalJs(`!document.querySelector('.seo-shell')`)
  assert('静态 SEO 壳在 Vue 挂载后消失（无重复渲染）', shellGone)
  const faqCount = await evalJs(`document.querySelectorAll('.faq-item').length`)
  assert('可见 FAQ 条目 ≥ 4', faqCount >= 4, `items=${faqCount}`)
  const jsonLd = await evalJs(`(() => {
    const nodes = [...document.querySelectorAll('script[type="application/ld+json"]')]
    return nodes.map((n) => { try { return JSON.parse(n.textContent) } catch { return null } }).filter(Boolean)
  })()`)
  const graphTypes = jsonLd.flatMap((d) => (d['@graph'] || [d]).map((x) => x['@type']))
  assert('JSON-LD 含 WebApplication', graphTypes.includes('WebApplication'), graphTypes.join(','))
  assert('JSON-LD 含 FAQPage', graphTypes.includes('FAQPage'), graphTypes.join(','))
  const seoMeta = await evalJs(`(() => ({
    canonical: document.querySelector('link[rel="canonical"]')?.href || '',
    ogImage: document.querySelector('meta[property="og:image"]')?.content || '',
    twitter: document.querySelector('meta[name="twitter:card"]')?.content || '',
    robots: document.querySelector('meta[name="robots"]')?.content || '',
  }))()`)
  assert('canonical 指向站点根', /^https:\/\/lza6\.github\.io\/IPcoonfig\/$/.test(seoMeta.canonical), seoMeta.canonical)
  assert('og:image 为绝对 URL', /^https:\/\/lza6\.github\.io\/IPcoonfig\/og\.png$/.test(seoMeta.ogImage), seoMeta.ogImage)
  assert('twitter card 已配置', seoMeta.twitter === 'summary_large_image', seoMeta.twitter)
  assert('robots meta 允许索引', seoMeta.robots === 'index, follow', seoMeta.robots)
  const orbital = await evalJs(`!!document.querySelector('.orbital-plate')`)
  assert('3D 轨道板已渲染', orbital)
  const globe = await evalJs(`(() => {
    const wrap = document.querySelector('.hero-globe')
    if (!wrap) return null
    const canvas = wrap.querySelector('canvas')
    const fallback = wrap.querySelector('.globe-fallback')
    return { canvas: !!canvas && getComputedStyle(canvas).display !== 'none', fallback: !!fallback }
  })()`)
  assert('点阵地球或静态回退已渲染', !!globe && (globe.canvas || globe.fallback), JSON.stringify(globe))
  await evalJs(`document.querySelector('.tilt-panel').scrollIntoView({ block: 'center' })`)
  await sleep(150)
  await settle()
  const tiltBefore = await evalJs(`getComputedStyle(document.querySelector('.tilt-panel')).transform`)
  const tiltRect = await evalJs(`(() => {
    const r = document.querySelector('.tilt-panel').getBoundingClientRect()
    return { x: r.left, y: r.top, w: r.width, h: r.height }
  })()`)
  // 真实鼠标轨迹：每轮在不同位置重发 mouseMoved，消除一次性事件丢失或布局微移导致 pointermove 落空
  let tiltAfter = tiltBefore
  for (let i = 0; i < 12 && tiltAfter === tiltBefore; i++) {
    const fx = 0.5 + (i % 3) * 0.16
    const fy = 0.5 - (i % 3) * 0.16
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: tiltRect.x + tiltRect.w * fx,
      y: tiltRect.y + tiltRect.h * fy,
    })
    await sleep(150)
    tiltAfter = await evalJs(`getComputedStyle(document.querySelector('.tilt-panel')).transform`)
  }
  assert('面板 3D 倾斜生效（真实鼠标移动）', /matrix3d/.test(tiltAfter) && tiltBefore !== tiltAfter, String(tiltAfter).slice(0, 70))
  const sitemapRes = await fetch(`${BASE}/sitemap.xml`)
  assert('sitemap.xml 可访问', sitemapRes.ok, `status=${sitemapRes.status}`)
  const ogRes = await fetch(`${BASE}/og.png`)
  assert('og.png 可访问', ogRes.ok, `status=${ogRes.status}`)

  // 切到 OSM 底图：真实鼠标路径（hover 展开图层控件 → 点击 OSM radio）。
  // 高德瓦片在 headless 下返回防盗链占位图，OSM 无限制，且顺带回归双底图切换。
  // 面板高度随查询数据变化，测坐标前先把图层控件滚入视口，否则坐标点击落在视口外
  await evalJs(`document.querySelector('.leaflet-control-layers-toggle')?.scrollIntoView({ block: 'center' })`)
  await sleep(150)
  await settle()
  const togglePos = await evalJs(`(() => {
    const t = document.querySelector('.leaflet-control-layers-toggle')
    if (!t) return null
    const r = t.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })()`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: togglePos.x, y: togglePos.y })
  await sleep(400)
  const osmPos = await evalJs(`(() => {
    const inputs = document.querySelectorAll('.leaflet-control-layers-base input')
    if (inputs.length < 2) return null
    const r = inputs[1].getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })()`)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: osmPos.x, y: osmPos.y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: osmPos.x, y: osmPos.y, button: 'left', clickCount: 1 })
  await sleep(500)
  const attribution = await evalJs(`document.querySelector('.leaflet-control-attribution')?.textContent || ''`)
  assert('底图已切换至 OSM', /OpenStreetMap/.test(attribution), String(attribution).slice(0, 60))
  const osmTiles = await waitTiles(4)
  assert('OSM 瓦片已加载', osmTiles >= 4, `tiles=${osmTiles}`)
  await sleep(600)
  const markerStill = await evalJs(`!!document.querySelector('.map-pin')`)
  assert('切换底图后 marker 仍在', markerStill)

  await shot(join(shotsDir, 'desktop.png'))

  // ---- 2. desktop dark ----
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await sleep(900)
  const accentDark = await evalJs(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`)
  assert('暗色 accent = #ff8a3d', accentDark === '#ff8a3d', accentDark)
  const bgDark = await evalJs(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`)
  assert('暗色背景令牌 = #0d1210', bgDark === '#0d1210', bgDark)
  const mapH = await evalJs(`document.querySelector('.map-wrap').getBoundingClientRect().height`)
  assert('地图容器高度正常(>=400px)', mapH >= 400, `h=${mapH}`)
  const tileFilter = await evalJs(
    `getComputedStyle(document.querySelector('.leaflet-tile-pane')).filter !== 'none'`
  )
  assert('暗色瓦片滤镜生效', tileFilter)
  await shot(join(shotsDir, 'desktop-dark.png'))

  // ---- 3. mobile light / dark ----
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await sleep(500)
  const overflow = await evalJs(`document.documentElement.scrollWidth <= window.innerWidth + 1`)
  assert('移动端无横向滚动', overflow, `scrollW=${await evalJs('document.documentElement.scrollWidth')}`)
  await shot(join(shotsDir, 'mobile.png'))
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await sleep(400)
  await shot(join(shotsDir, 'mobile-dark.png'))

  // ---- 4. error state (desktop light) ----
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await send('Page.navigate', { url: `${BASE}/?ip=%%%bad%%%` })
  await waitFor(`!!document.querySelector('.alert-error')`, 'error alert')
  await sleep(400)
  const errText = await evalJs(`document.querySelector('.alert-error')?.textContent?.trim()`)
  assert('错误态展示 alert', !!errText, String(errText).slice(0, 60))
  const retryVisible = await evalJs(`!!document.querySelector('.alert-retry')`)
  assert('错误态提供重试入口', retryVisible)
  await shot(join(verifyDir, 'error-state-v2.png'))

  // ---- 5. 真实交互路径（键盘输入 + 鼠标点击）----
  const clickAt = async (expr) => {
    // 先滚动到视口中央：面板高度随异步块（注册信息等）变化，不滚动时视口外元素点不中
    await evalJs(`(() => { const el = (${expr}); if (el) el.scrollIntoView({ block: 'center' }) })()`)
    await sleep(80)
    const pos = await evalJs(`(() => { const el = (${expr}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    if (!pos) throw new Error('element not found: ' + expr)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pos.x, y: pos.y })
    await sleep(70)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
    await sleep(70)
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
    await sleep(70)
  }

  const typeText = async (text) => {
    await send('Input.insertText', { text })
    await sleep(120)
    const v = await evalJs(`document.activeElement?.value ?? ''`)
    if (v.includes(text)) return
    for (const ch of text) {
      await send('Input.dispatchKeyEvent', { type: 'char', text: ch, key: ch })
      await sleep(30)
    }
  }

  await send('Page.navigate', { url: `${BASE}/` })
  await waitFor(`!!document.querySelector('.search-input')`, 'fresh page')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await sleep(400)

  // 键盘路径聚焦：顶部主题按钮先获得焦点，连续 Tab 直到输入框
  let firstTabFocus = false
  for (let i = 0; i < 4; i++) {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 })
    await sleep(150)
    firstTabFocus = await evalJs(`document.activeElement === document.querySelector('.search-input')`)
    if (firstTabFocus) break
  }
  assert('键盘路径可达输入框（含主题按钮）', firstTabFocus)
  const focusStyle = await evalJs(`(() => {
    const cs = getComputedStyle(document.querySelector('.search-input'))
    return { border: cs.borderColor, shadow: cs.boxShadow }
  })()`)
  assert('输入框焦点样式可见(accent 边框 + 光环)', /194, 65, 12/.test(focusStyle.border) && focusStyle.shadow !== 'none', JSON.stringify(focusStyle))
  await typeText('1.1.1.1')
  await sleep(200)
  const typedVal = await evalJs(`document.querySelector('.search-input').value`)
  assert('真实键盘输入生效', typedVal === '1.1.1.1', typedVal)

  // 快捷键：Esc 清空输入；/ 从非输入焦点聚焦输入框
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await sleep(120)
  const escCleared = await evalJs(`document.querySelector('.search-input').value === ''`)
  assert('Esc 快捷键清空输入', escCleared)
  await evalJs(`document.activeElement && document.activeElement.blur && document.activeElement.blur()`)
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: '/', code: 'Slash', windowsVirtualKeyCode: 191 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: '/', code: 'Slash', windowsVirtualKeyCode: 191 })
  await sleep(120)
  const slashFocused = await evalJs(`document.activeElement === document.querySelector('.search-input')`)
  assert('/ 快捷键聚焦输入框', slashFocused)
  await typeText('1.1.1.1')
  await sleep(150)

  await clickAt(`document.querySelector('.btn-primary')`)
  await waitFor(`document.querySelector('.ip-address')?.textContent?.includes('1.1.1.1')`, 'real query')
  assert('真实点击查询按钮出结果', true, 'ip=1.1.1.1')

  const beforeIp = await evalJs(`document.querySelector('.search-input').value`)
  await clickAt(`Array.from(document.querySelectorAll('.search-row .btn')).find((b) => b.textContent.includes('我的 IP'))`)
  await waitFor(
    `(() => { const v = document.querySelector('.search-input')?.value || ''; const ip = document.querySelector('.ip-address')?.textContent || ''; return v.length >= 7 && v !== ${JSON.stringify(beforeIp)} && ip === v })()`,
    'my ip changed',
  )
  const myIp = await evalJs(`document.querySelector('.search-input').value`)
  const shownIp = await evalJs(`document.querySelector('.ip-address')?.textContent || ''`)
  const myIpAlert = await evalJs(`document.querySelector('.alert-error')?.textContent || ''`)
  assert('「我的 IP」按钮出结果（输入框变为新 IP 且结果区一致、无报错）', myIp !== beforeIp && shownIp === myIp && !myIpAlert, `before=${beforeIp} my=${myIp}`)
  assert('「我的 IP」来源与共识状态行可见', await evalJs(`!!document.querySelector('[data-myip-trace]')`))

  const histCount = await evalJs(`document.querySelectorAll('.history .chip').length`)
  assert('历史记录 chips ≥ 1（本实例本次会话产生）', histCount >= 1, `chips=${histCount}`)

  // 复制反馈 aria-live（轮询等待 clipboard Promise 完成与重渲染）
  await clickAt(`document.querySelector('.info-row .copy-btn')`)
  let copyStatus = ''
  for (let i = 0; i < 20; i++) {
    copyStatus = await evalJs(`document.querySelector('.sr-only[role="status"]')?.textContent?.trim() || ''`)
    if (/复制/.test(copyStatus)) break
    await sleep(150)
  }
  assert('复制反馈通过 aria-live 播报', /复制/.test(copyStatus), copyStatus)

  // 非法输入拦截：不发请求，显示内联错误
  await clickAt(`document.querySelector('.clear-btn')`)
  await clickAt(`document.querySelector('.search-input')`)
  await typeText('hello world')
  await clickAt(`document.querySelector('.btn-primary')`)
  await sleep(200)
  const inputErr = await evalJs(`document.querySelector('.input-error')?.textContent?.trim() || ''`)
  assert('非法输入被前端拦截', /有效的 IP 或域名/.test(inputErr), inputErr)
  assert('非法输入未触发加载', !(await evalJs(`!!document.querySelector('.skeleton')`)))

  // URL 自动提取 hostname
  await clickAt(`document.querySelector('.clear-btn')`)
  await clickAt(`document.querySelector('.search-input')`)
  await typeText('https://8.8.8.8/path?q=1')
  await clickAt(`document.querySelector('.btn-primary')`)
  await waitFor(`document.querySelector('.ip-address')?.textContent?.includes('8.8.8.8')`, 'url normalized query')
  const normalizedInput = await evalJs(`document.querySelector('.search-input').value`)
  assert('URL 粘贴自动提取主机名', normalizedInput === '8.8.8.8', normalizedInput)

  // 历史清空
  const clearHistoryBtn = await evalJs(`!!document.querySelector('.history-clear')`)
  assert('历史区提供清空按钮', clearHistoryBtn)
  await clickAt(`document.querySelector('.history-clear')`)
  await sleep(150)
  const historyAfterClear = await evalJs(`document.querySelectorAll('.history .chip:not(.history-clear)').length`)
  const storedHistory = await evalJs(`localStorage.getItem('ipcoonfig:history')`)
  assert('清空历史会移除 chips 与 localStorage', historyAfterClear === 0 && storedHistory === null, `chips=${historyAfterClear} stored=${storedHistory}`)
  const storedVisitsAfterClear = await evalJs(`localStorage.getItem('ipcoonfig:visits')`)
  assert('清空历史同步清空足迹记录', storedVisitsAfterClear === null, String(storedVisitsAfterClear).slice(0, 60))

  // 手动主题三态：auto → light → dark → auto
  const bgOf = () => evalJs(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`)
  await clickAt(`document.querySelector('.theme-toggle')`)
  await sleep(120)
  const themeLight = await evalJs(`document.documentElement.dataset.theme`)
  const metaLight = await evalJs(`document.querySelector('meta[name="theme-color"]')?.content`)
  assert('手动主题切换到亮色', themeLight === 'light' && (await bgOf()) === '#f2eee3', themeLight)
  await clickAt(`document.querySelector('.theme-toggle')`)
  await sleep(120)
  const themeDark = await evalJs(`document.documentElement.dataset.theme`)
  const metaDarkContent = await evalJs(`document.querySelector('meta[name="theme-color"]')?.content`)
  assert('手动主题切换到暗色', themeDark === 'dark' && (await bgOf()) === '#0d1210', themeDark)
  assert('手动主题切换同步 theme-color meta', metaLight === '#f2eee3' && metaDarkContent === '#0d1210', `${metaLight}→${metaDarkContent}`)
  await clickAt(`document.querySelector('.theme-toggle')`)
  await sleep(120)
  const themeAuto = await evalJs(`({ theme: document.documentElement.dataset.theme, stored: localStorage.getItem('ipcoonfig:theme') })`)
  assert('主题回到自动并持久化', themeAuto.theme === 'light' && themeAuto.stored === 'auto', JSON.stringify(themeAuto))

  // Web Share 按能力渲染
  const share = await evalJs(`({ supported: typeof navigator.share === 'function', button: !!document.querySelector('.share-btn') })`)
  assert('分享按钮按 navigator.share 能力渲染', share.button === share.supported, JSON.stringify(share))

  // 批量查询：2 条真实查询，间隔 500ms
  await clickAt(`Array.from(document.querySelectorAll('.search-row .btn')).find((b) => b.textContent.trim() === '批量')`)
  await waitFor(`!!document.querySelector('.batch-panel')`, 'batch panel')
  await clickAt(`document.querySelector('.batch-input')`)
  await typeText('8.8.8.8\n1.1.1.1')
  await clickAt(`document.querySelector('.batch-actions .btn-primary')`)
  await waitFor(`document.querySelectorAll('.batch-table tbody tr').length >= 2`, 'batch results', 120)
  const batchRows = await evalJs(`document.querySelectorAll('.batch-table tbody tr').length`)
  assert('批量查询完成 2 条', batchRows >= 2, `rows=${batchRows}`)
  const csvDisabled = await evalJs(`document.querySelector('.batch-actions .copy-btn')?.disabled`)
  assert('批量完成后 CSV 导出可用', csvDisabled === false, String(csvDisabled))
  await clickAt(`document.querySelector('.batch-panel .panel-head .copy-btn')`)
  await sleep(200)

  // ---- 6. 双主题对比度审计（8 组主要文本）----
  const contrastAudit = async (label, threshold = 4.5) => {
    const rows = await evalJs(`(() => {
      const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const nums = (c) => (c.match(/[0-9.]+/g) || []).map(Number)
      const effBg = (el) => {
        let n = el
        while (n) {
          const c = getComputedStyle(n).backgroundColor
          const v = nums(c)
          if (v.length >= 3 && (v.length < 4 || v[3] > 0.5)) return c
          n = n.parentElement
        }
        return 'rgb(255, 255, 255)'
      }
      const ratio = (fg, bg) => { const L1 = lum(nums(fg).slice(0, 3)), L2 = lum(nums(bg).slice(0, 3)); const hi = Math.max(L1, L2), lo = Math.min(L1, L2); return (hi + 0.05) / (lo + 0.05) }
      const pairs = [
        ['正文', '.info-value'],
        ['次要文本', '.search-subtitle'],
        ['muted 标签', '.info-label'],
        ['eyebrow', '.eyebrow'],
        ['表头', '.sec-table th'],
        ['主按钮文字', '.btn-primary'],
        ['风险徽章', '.risk-badge'],
        ['页脚', '.footer span'],
      ]
      return pairs.map(([name, sel]) => {
        const el = document.querySelector(sel)
        if (!el) return { name, ratio: null }
        const fg = getComputedStyle(el).color
        const bg = effBg(el)
        return { name, ratio: Number(ratio(fg, bg).toFixed(2)), fg, bg }
      })
    })()`)
    for (const r of rows) {
      assert(`对比度[${label}] ${r.name} ≥ ${threshold}`, r.ratio !== null && r.ratio >= threshold, `ratio=${r.ratio} fg=${r.fg || ''}`)
    }
    return rows
  }
  // token 级对比审计：覆盖无法直读渲染的伪元素/悬停/降级态（placeholder、risk-none、chip hover）
  const tokenAudit = async (label, threshold = 4.5) => {
    const rows = await evalJs(`(() => {
      const cs = getComputedStyle(document.documentElement)
      const hex = (h) => { h = h.trim().replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
      const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const ratio = (a, b) => { const L1 = lum(a), L2 = lum(b); const hi = Math.max(L1, L2), lo = Math.min(L1, L2); return (hi + 0.05) / (lo + 0.05) }
      const v = (name) => cs.getPropertyValue(name).trim()
      const pairs = [
        ['placeholder 提示文字 vs 输入框底色 (muted on bg)', v('--text-muted'), v('--bg')],
        ['风险未知徽章 (muted on bg-subtle)', v('--text-muted'), v('--bg-subtle')],
        ['chip 悬停 (accent-hover on accent-soft)', v('--accent-hover'), v('--accent-soft')],
      ]
      return pairs.map(([name, fg, bg]) => ({ name, ratio: Number(ratio(hex(fg), hex(bg)).toFixed(2)), fg, bg }))
    })()`)
    for (const r of rows) assert(`Token对比度[${label}] ${r.name} ≥ ${threshold}`, r.ratio >= threshold, `ratio=${r.ratio} fg=${r.fg} bg=${r.bg}`)
  }
  await contrastAudit('亮色')
  await tokenAudit('亮色')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await sleep(500)
  const autoSync = await evalJs(`({ theme: document.documentElement.dataset.theme, meta: document.querySelector('meta[name="theme-color"]')?.content })`)
  assert('自动模式系统切换后 data-theme 与 theme-color 同步', autoSync.theme === 'dark' && autoSync.meta === '#0d1210', JSON.stringify(autoSync))
  await contrastAudit('暗色')
  await tokenAudit('暗色')

  // ---- 7. prefers-reduced-motion ----
  await send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-color-scheme', value: 'dark' },
    { name: 'prefers-reduced-motion', value: 'reduce' },
  ] })
  await sleep(400)
  const motion = await evalJs(`(() => {
    const chip = document.querySelector('.chip')
    const t = chip ? parseFloat(getComputedStyle(chip).transitionDuration) : 1
    const anims = document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.effect?.getTiming?.().duration ?? 1e9)
    return { hasChip: !!chip, transition: t, animCount: anims.length, maxAnim: Math.max(0, ...anims) }
  })()`)
  assert('reduced-motion 下过渡 ≤ 0.05s', motion.hasChip && motion.transition <= 0.05, `chip=${motion.hasChip} transition=${motion.transition}s`)
  assert('reduced-motion 下运行中动画 ≤ 50ms', motion.maxAnim <= 50, `anims=${motion.animCount} max=${motion.maxAnim}ms`)
  const globeOff = await evalJs(`(() => {
    const canvas = document.querySelector('.hero-globe canvas')
    const fallback = document.querySelector('.hero-globe .globe-fallback')
    return (!canvas || getComputedStyle(canvas).display === 'none') && !!fallback
  })()`)
  assert('reduced-motion 下不渲染 WebGL 地球', globeOff)
  await send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-color-scheme', value: 'light' },
    { name: 'prefers-reduced-motion', value: 'no-preference' },
  ] })

  // ---- 8. 移动端真实点击查询 ----
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(500)
  await clickAt(`document.querySelector('.clear-btn')`)
  await clickAt(`document.querySelector('.search-input')`)
  await typeText('223.5.5.5')
  await clickAt(`document.querySelector('.btn-primary')`)
  await waitFor(`document.querySelector('.ip-address')?.textContent?.includes('223.5.5.5')`, 'mobile query')
  const noOverflow2 = await evalJs(`document.documentElement.scrollWidth <= window.innerWidth + 1`)
  assert('移动端真实点击查询成功且无横向滚动', noOverflow2, 'ip=223.5.5.5')

  // ---- 9. 断网 → 错误态 → 恢复网络 → 点击重试成功（重试整链） ----
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Network.enable')
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  await clickAt(`document.querySelector('.clear-btn')`)
  await clickAt(`document.querySelector('.search-input')`)
  await typeText('223.5.5.5')
  await clickAt(`document.querySelector('.btn-primary')`)
  let offlineOk = true
  try {
    await waitFor(`!!document.querySelector('.alert-error')`, 'offline error alert')
  } catch {
    offlineOk = false
  }
  const offlineRetry = await evalJs(`!!document.querySelector('.alert-retry')`)
  assert('断网查询进入错误态且重试按钮可见', offlineOk && offlineRetry)
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  let retried = false
  if (offlineOk) {
    try {
      await clickAt(`document.querySelector('.alert-retry')`)
      await waitFor(
        `!document.querySelector('.alert-error') && document.querySelector('.ip-address')?.textContent?.includes('223.5.5.5')`,
        'retry recovered'
      )
      retried = true
    } catch {
      /* 下面断言报失败 */
    }
  }
  assert('恢复网络后点击重试成功出结果', retried, 'ip=223.5.5.5')

  // ---- 10. 注册信息源全部不可达时的降级路径（失败契约与成功契约同等锁定） ----
  // 正对照由第 1 节提供：8.8.8.8 在源可达时必然渲染注册信息块（ARIN）。本节改用同一 IP，
  // 排除「该 IP 本来就没有注册数据，所以块不出现」的假通过。
  await send('Network.setBlockedURLs', { urls: [
    '*data.iana.org*', '*rdap.arin.net*', '*rdap.apnic.net*', '*rdap.db.ripe.net*',
    '*rdap.afrinic.net*', '*rdap.lacnic.net*', '*stat.ripe.net*',
  ] })
  await clickAt(`document.querySelector('.clear-btn')`)
  await clickAt(`document.querySelector('.search-input')`)
  await typeText('8.8.8.8')
  await clickAt(`document.querySelector('.btn-primary')`)
  await waitFor(`document.querySelector('.ip-address')?.textContent?.includes('8.8.8.8')`, 'degraded query')
  // 有界负向轮询：被拦截的请求毫秒级失败；注册块一旦出现立即判负，超时未出现则静默契约成立
  let registryLeak = false
  for (let i = 0; i < 16; i++) {
    if (await evalJs(`!!document.querySelector('.registry-block')`)) {
      registryLeak = true
      break
    }
    await sleep(250)
  }
  const degradedRows = await evalJs(`document.querySelectorAll('.info-row').length`)
  const noError = await evalJs(`!document.querySelector('.alert-error')`)
  assert('注册源被拦截时主结果仍完整（增强查询失败静默）', degradedRows >= 3, `rows=${degradedRows}`)
  assert('注册源不可达时不渲染注册信息块', !registryLeak)
  assert('注册源不可达时不弹出错误提示', noError)
  await send('Network.setBlockedURLs', { urls: [] })

  // ---- 10b. netcoffee 不可达时的风险画像降级契约（与第 1 节成功路径互为对照） ----
  await send('Network.setBlockedURLs', { urls: ['*ip.net.coffee*'] })
  await clickAt(`document.querySelector('.clear-btn')`)
  await clickAt(`document.querySelector('.search-input')`)
  await typeText('1.1.1.1')
  await clickAt(`document.querySelector('.btn-primary')`)
  await waitFor(`document.querySelector('.ip-address')?.textContent?.includes('1.1.1.1')`, 'degraded risk query')
  await sleep(300)
  const degradeRisk = await evalJs(`(() => {
    const block = document.querySelector('.risk-block')
    const nc = document.querySelector('[data-source-id="ip.net.coffee"]')
    return {
      label: block?.querySelector('[data-risk-label]')?.textContent?.trim() || '',
      chips: block ? block.querySelectorAll('.flag-chip').length : -1,
      ncStatus: nc?.getAttribute('data-source-status') || '',
    }
  })()`)
  assert('netcoffee 被拦截时风险画像明示不可用且矩阵为 0 项', degradeRisk.chips === 0 && /不可用/.test(degradeRisk.label), JSON.stringify(degradeRisk))
  assert('netcoffee 失败在源健康面板可见', degradeRisk.ncStatus === 'failed', degradeRisk.ncStatus)
  assert('netcoffee 被拦截时不弹出错误提示', !(await evalJs(`!!document.querySelector('.alert-error')`)))
  await send('Network.setBlockedURLs', { urls: [] })

  // ---- 11. WebRTC 泄漏检测：真实点击 → 结算态（结果或明确不可用），不弹错误 ----
  await clickAt(`document.querySelector('.leak-run-btn')`)
  try {
    await waitFor(`document.querySelector('.leak-panel')?.dataset.settled === 'true'`, 'leak settle', 60)
  } catch {
    /* 下面断言报失败 */
  }
  const leakState = await evalJs(`(() => {
    const panel = document.querySelector('.leak-panel')
    return {
      settled: panel?.dataset.settled === 'true',
      verdict: panel?.querySelector('.leak-verdict')?.textContent?.trim() || '',
      dns: panel?.querySelector('.leak-dns .leak-miss')?.textContent?.trim() || '',
    }
  })()`)
  assert('泄漏检测结算并给出结论（结果或明确不可用态）', leakState.settled && leakState.verdict.length > 0, leakState.verdict.slice(0, 90))
  assert('DNS 泄漏明确标注不可用（无后端不凑数）', /不可用/.test(leakState.dns))
  assert('泄漏检测不弹出错误提示', !(await evalJs(`!!document.querySelector('.alert-error')`)))

  cdp.close()
}

main()
  .catch((e) => {
    assert('脚本执行', false, e.message)
  })
  .finally(async () => {
    chrome.kill()
    // 等子进程真正退出、profile 句柄释放后再清理，Windows 上 kill 是异步的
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
    console.log(`\n=== ${results.length - failed.length}/${results.length} passed ===`)
    writeFileSync(join(verifyDir, 'verify-ui-result.json'), JSON.stringify(results, null, 2))
    process.exit(failed.length ? 1 : 0)
  })
