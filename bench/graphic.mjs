// Regenerate the README comparison from the checked-in measurements.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { buildSync } from 'esbuild'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'

const read = name => JSON.parse(readFileSync('bench/results/' + name + '.json'))
const time = read('timings')
const memory = read('memory')
const sample = time.summary.find(s => s.id === 'plain-16')
const names = ['json-field-stream', '@sapientpro/json-stream', 'stream-json']
assert.equal(time.sourceSHA256, createHash('sha256').update(readFileSync('index.js')).digest('hex'))
assert.deepEqual(Object.keys(sample.ms).sort((a, b) => sample.ms[a] - sample.ms[b]).slice(0, 3), names)
const imports = [
  ['json-field-stream', 'createFieldStream'],
  ['@sapientpro/json-stream', 'JsonParser'],
  ['stream-json/core/parser.js', 'jsonParser']
]
const sizes = imports.map(([source, member]) => {
  const bundle = buildSync({
    stdin: { contents: 'export { ' + member + ' } from "' + source + '"', resolveDir: process.cwd() },
    format: 'esm', bundle: true, minify: true, target: 'es2022', platform: 'browser', write: false
  }).outputFiles[0]
  return gzipSync(bundle.contents, { level: 9 }).length
})
const cols = [
  ['Time', '64 KiB · 16-char chunks', names.map(n => sample.ms[n] * 1000), v => v.toFixed(1) + ' µs'],
  ['Bundle', 'Minified + gzip', sizes, v => v.toLocaleString('en-US') + ' B'],
  ['Peak RSS increase', '32 MiB · discard text', names.map(n =>
    memory.rows.find(r => r.name === n && r.size === 32).medianKiB / 1024), v => v.toFixed(2) + ' MiB']
]

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 776, height: 368 }, deviceScaleFactor: 2 })
  const head = cols.map(([name, desc]) => '<div class="col">' + name + '<small>' + desc + '</small></div>').join('')
  const rows = names.map((name, i) => {
    const cells = cols.map(([, , nums, fmt]) =>
      '<div class="value">' + fmt(nums[i]) +
      '<div class="track"><div style="width:' + 100 * nums[i] / Math.max(...nums) + '%"></div></div></div>')
    return '<div class="row"><strong>' + name + '</strong>' + cells.join('') + '</div>'
  }).join('')
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;background:#101b2c;color:#f5f9ff;font:15px Arial,sans-serif}
    main{padding:22px 26px}
    header{display:flex;align-items:center;gap:12px}
    h1{font-size:23px;margin:0;letter-spacing:-.7px;font-weight:650}
    aside{margin-left:auto;font-size:13px;font-weight:bold;color:#82e4d7}
    .row,.head{display:grid;grid-template-columns:202px 174px 136px 152px;column-gap:20px;align-items:center}
    .head{margin-top:22px;padding-bottom:13px;border-bottom:1px solid #405068}
    .col{font-size:16px;font-weight:bold}
    small{display:block;color:#b8c8dd;font-size:13px;margin-top:5px;font-weight:400}
    .row{height:60px;border-bottom:1px solid #29394e}
    strong{font:500 15px Arial,sans-serif}
    .value{font-size:17px;font-weight:bold;font-variant-numeric:tabular-nums}
    .track{height:6px;border-radius:2px;background:#2c3a50;overflow:hidden;margin-top:7px}
    .track>div{height:100%;background:#a2b7d3}
    .row:first-child .track>div{background:#5eead4}
    .row:first-child,.row:first-child strong{color:#7ef4db;font-weight:bold}
    footer{margin-top:16px;font-size:13px;color:#bccce0;display:flex;justify-content:space-between}
  </style><main><header>
    <svg width="35" height="32" viewBox="0 0 35 32" fill="none" stroke="#5eead4" stroke-width="2.4" stroke-linecap="round">
      <path d="M11 3C3 3 12 16 3 16C12 16 3 29 11 29M24 3C32 3 23 16 32 16C23 16 32 29 24 29"/>
      <path d="M14 12h5m-5 4h8m-8 4h3" stroke="#edf9ff"/>
    </svg>
    <h1>Streaming one JSON string</h1><aside>Node 24.24 &nbsp; / &nbsp; Windows</aside>
  </header>
  <div class="head"><div class="col">Reader<small>Top three by time</small></div>${head}</div>
  <section>${rows}</section>
  <footer><span>Median time and memory · lower is better in each column</span>
    <span>Ryzen 9 9900X &nbsp; / &nbsp; esbuild 0.28.2</span></footer>
  </main>`)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.documentElement.scrollHeight <= innerHeight))
  mkdirSync('docs', { recursive: true })
  await page.screenshot({ path: 'docs/comparison.png' })
} finally { await browser.close() }
