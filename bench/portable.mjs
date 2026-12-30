import { chromium, firefox, webkit } from 'playwright'
import { buildSync, version } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { createHash } from 'node:crypto'

const bundle = buildSync({
  entryPoints: ['bench/preview.mjs'], format: 'esm', bundle: true, minify: true,
  write: false, platform: 'browser', target: 'es2022'
}).outputFiles[0].contents
const url = 'data:text/javascript;base64,' + Buffer.from(bundle).toString('base64')
const lock = JSON.parse(readFileSync('package-lock.json'))
const versions = Object.fromEntries(['json-field-stream', '@sapientpro/json-stream', 'stream-json'].map(
  (name, i) => [name, lock.packages[i ? 'node_modules/' + name : ''].version]))
const result = {
  date: new Date().toISOString(), cpu: cpus()[0].model.trim(), os: process.platform,
  sourceSHA256: createHash('sha256').update(readFileSync('index.js')).digest('hex'),
  versions, esbuild: version, unit: 'microseconds per document', runs: []
}
const median = xs => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)]
mkdirSync('artifacts', { recursive: true })
for (const engine of [null, chromium, firefox, webkit]) {
  const browser = engine && await engine.launch()
  try {
    const name = engine?.name() ?? 'node'
    const runs = []
    for (let cycle = 0; cycle < 5; cycle++) {
      if (!browser) runs.push((await import(url + '#' + cycle)).preview(cycle % 4))
      else {
        const page = await browser.newPage()
        runs.push(await page.evaluate(async ({ url, cycle }) => (await import(url)).preview(cycle % 4), { url, cycle }))
        await page.close()
      }
    }
    const summary = runs[0].map(({ id, results }) => ({
      id, us: Object.fromEntries(results.map(({ name }) => [name, median(runs.map(rows =>
        median(rows.find(x => x.id === id).results.find(x => x.name === name).samples)))]))
    }))
    result.runs.push({ name, version: browser?.version() ?? process.version, summary, runs })
    writeFileSync('artifacts/portable.json', JSON.stringify(result, null, 2) + '\n')
    console.log(name, JSON.stringify(summary))
  } finally { await browser?.close() }
}
