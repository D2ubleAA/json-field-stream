// Time the preview a file editor needs from a single tool call.
// All readers deliver text to the same consumer, which joins the pieces.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { cpus, release } from 'node:os'
import { readers } from './preview.mjs'

const median = xs => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)]
const lock = JSON.parse(readFileSync('package-lock.json'))
const names = Object.keys(readers)
const versions = Object.fromEntries(names.slice(0, -1).map(name =>
  [name, lock.packages[name === 'json-field-stream' ? '' : 'node_modules/' + name].version]))
const output = {
  node: process.version, v8: process.versions.v8, cpu: cpus()[0].model.trim(),
  os: process.platform, osRelease: release(), date: new Date().toISOString(),
  sourceSHA256: createHash('sha256').update(readFileSync('index.js')).digest('hex'),
  versions, unit: 'microseconds per document', cases: []
}
function split(s, width) {
  const parts = []
  for (let i = 0; i < s.length; i += width) parts.push(s.slice(i, i + width))
  return parts
}
function run(name, { chunks, content }) {
  const consume = readers[name]
  let seen = 0, first = 0, text = ''
  function* stream() {
    for (const chunk of chunks) {
      seen++
      yield chunk
    }
  }
  consume(stream(), s => {
    if (!first && s.length) first = seen
    text += s
  }, 'content')
  assert.equal(text, content)
  if (name !== 'end only') assert.ok(first > 0 && first < chunks.length)
  const samples = []
  let n = 1
  for (let batch = -4; batch < 9; batch++) {
    let count = 0
    const start = performance.now()
    for (let i = 0; i < n; i++) {
      const parts = []
      consume(chunks, part => parts.push(part), 'content')
      count += parts.join('').length
    }
    const elapsed = performance.now() - start
    assert.equal(count, n * content.length)
    if (batch < 0) n = Math.min(n * 16, Math.max(1, Math.ceil(n * 15 / Math.max(elapsed, 0.01))))
    else samples.push(1000 * elapsed / n)
  }
  return { name, first, n, samples }
}

const cases = []
for (const width of [4, 16]) {
  for (const kib of [8, 16, 32, 64]) {
    const line = 'Status: "ready". Save the file.\n'
    const content = line.repeat(Math.ceil(kib * 1024 / line.length)).slice(0, kib * 1024)
    const json = JSON.stringify({ title: 'Release notes', content })
    const chunks = split(json, width)
    const item = { kib, width, bytes: Buffer.byteLength(json), chunks: chunks.length, rounds: [] }
    output.cases.push(item)
    cases.push({ chunks, content, item })
  }
}

// Rotate both test and implementation order to vary which reader runs first.
for (let cycle = 0; cycle < 5; cycle++) {
  for (let i = 0; i < cases.length; i++) {
    const test = cases[(i + 3 * cycle) % cases.length]
    const j = (cycle + i) % names.length
    const order = names.slice(j).concat(names.slice(0, j))
    test.item.rounds.push(order.map(name => run(name, test)))
  }
}
for (const item of output.cases) {
  item.us = Object.fromEntries(names.map(name =>
    [name, median(item.rounds.map(round => median(round.find(r => r.name === name).samples)))]))
  console.log(item.kib, item.width, JSON.stringify(item.us))
}

// Count application payload alone. Sending every prefix is a protocol choice.
// This is independent of parsing, compression, event names and transport headers.
const plain = JSON.stringify({ content: 'a'.repeat(20 * 1024) })
const deltas = split(plain, 10)
let prefix = '', prefixBytes = 0, deltaBytes = 0
for (const part of deltas) {
  prefix += part
  prefixBytes += Buffer.byteLength(prefix)
  deltaBytes += Buffer.byteLength(part)
}
assert.equal(prefix, plain)
output.payload = { frames: deltas.length, deltaBytes, prefixBytes }
console.log(output.payload)
mkdirSync('artifacts', { recursive: true })
writeFileSync('artifacts/tool-input.json', JSON.stringify(output, null, 2) + '\n')
