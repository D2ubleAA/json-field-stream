import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { reader } from './readers.mjs'

const [, , name, size] = process.argv
if (name) {
  const count = Number(size) * 256
  function* chunks() {
    yield '{"answer":"'
    for (let i = 0; i < count; i++) {
      // A fresh string per chunk. Keep neither the input nor the preview.
      yield Buffer.alloc(4096, 65 + i % 26).toString('ascii')
    }
    yield '","sources":[]}'
  }
  const parse = name === 'buffer + JSON.parse'
    ? (input, emit) => {
        let doc = ''
        for (const part of input) doc += part
        emit(JSON.parse(doc).answer)
      }
    : await reader(name)
  let length = 0
  global.gc()
  const before = process.resourceUsage().maxRSS
  const heap = process.memoryUsage().heapUsed
  await parse(chunks(), part => { length += part.length })
  assert.equal(length, count * 4096)
  const peak = process.resourceUsage().maxRSS
  global.gc()
  console.log(JSON.stringify({ before, peak, increaseKiB: peak - before,
    heapChange: process.memoryUsage().heapUsed - heap }))
} else {
  const result = { date: new Date().toISOString(), node: process.version,
    cpu: cpus()[0].model.trim(), os: process.platform, rows: [] }
  for (const name of ['json-field-stream', '@sapientpro/json-stream', 'stream-json', 'buffer + JSON.parse']) {
    for (const size of [2, 32]) {
      const trials = Array.from({ length: 5 }, () =>
        JSON.parse(execFileSync(process.execPath, ['--expose-gc', 'bench/memory.mjs', name, size])))
      const medianKiB = trials.map(x => x.increaseKiB).sort((a, b) => a - b)[2]
      result.rows.push({ name, size, trials, medianKiB })
      console.log(name, size + ' MiB', medianKiB + ' KiB')
    }
  }
  mkdirSync('artifacts', { recursive: true })
  writeFileSync('artifacts/memory.json', JSON.stringify(result, null, 2) + '\n')
}
