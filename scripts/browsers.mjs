import { buildSync } from 'esbuild'
import { chromium, firefox, webkit } from 'playwright'
import { fixtures } from '../bench/fixtures.mjs'

const [bundle] = buildSync({
  entryPoints: ['index.js'], format: 'esm', bundle: true, minify: true,
  platform: 'browser', target: 'es2022', write: false
}).outputFiles
const src = 'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64')

for (const engine of [chromium, firefox, webkit]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage()
    const result = await page.evaluate(async ({ src, cases }) => {
      const { createFieldStream } = await import(src)
      const answer = 'Texto 🧑‍💻 con acento á, x\u0301, \n一, una "cita" y \\'
      const bytes = new TextEncoder().encode(JSON.stringify({ v: [{ answer }], more: false }))
      function check(path, chunks, target) {
        const parts = []
        const p = createFieldStream(path, part => parts.push(part))
        for (const chunk of chunks) p.write(chunk)
        p.end()
        if (parts.join('') !== target || parts.some(v => !v.isWellFormed()))
          throw Error('Incorrect text at ' + path.join('/'))
      }
      for (let i = 0; i <= bytes.length; i++) {
        const d = new TextDecoder('utf-8', { fatal: true })
        check(['v', 0, 'answer'], [d.decode(bytes.slice(0, i), { stream: true }), d.decode(bytes.slice(i))], answer)
      }
      for (const c of cases) check(['answer'], c.chunks, c.answer)
      let rejected = 0
      for (const s of ['{"a":"x","a":"y"}', '{"a":"abc', '{"a":32}', '{"a":"\\ud800"}']) {
        const x = createFieldStream('a', () => {})
        try { x.write(s); x.end() } catch (e) { if (e instanceof SyntaxError) rejected++ }
      }
      if (rejected !== 4) throw Error('Missed invalid input')
      return { cuts: bytes.length + 1, cases: cases.length, rejected }
    }, { src, cases: fixtures(true).map(({ chunks, answer }) => ({ chunks, answer })) })
    console.log(engine.name(), browser.version(), result)
  } finally { await browser.close() }
}
