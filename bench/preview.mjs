// An independent end-to-end text consumer for browser bundles. Materialize
// the answer at the end of every iteration, including timed iterations.
import { createFieldStream } from 'json-field-stream'
import { JsonParser } from '@sapientpro/json-stream'
import { jsonParser } from 'stream-json/core/parser.js'
import { none, getManyValues } from 'stream-chain/core'

export const readers = {
  'json-field-stream'(chunks, append, key = 'answer') {
    const field = createFieldStream(key, append)
    for (const chunk of chunks) field.write(chunk)
    field.end()
  },
  '@sapientpro/json-stream'(chunks, append, key = 'answer') {
    const parser = new JsonParser()
    parser.onString([key], append)
    for (const chunk of chunks) parser.write(chunk)
    parser.end()
  },
  'stream-json'(chunks, append, key = 'answer') {
    const parse = jsonParser({ streamKeys: false, packStrings: false, streamNumbers: false, packNumbers: false })
    let depth = 0, selected = false
    function accept(tokens) {
      if (tokens === none) return
      for (const token of getManyValues(tokens)) {
        switch (token.name) {
          case 'startObject': case 'startArray': depth++; break
          case 'endObject': case 'endArray': depth--; break
          case 'keyValue': selected = depth === 1 && token.value === key; break
          case 'stringChunk': if (selected && depth === 1) append(token.value)
        }
      }
    }
    for (const chunk of chunks) accept(parse(chunk))
    accept(parse(none))
  },
  'end only'(chunks, append, key = 'answer') {
    const parts = Array.isArray(chunks) ? chunks : Array.from(chunks)
    append(JSON.parse(parts.join(''))[key])
  }
}

function inputs() {
  let seed = 81427
  const next = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) >>> 8
  const chat = Array.from({ length: 60 }, (_, i) =>
    '### Platform ' + i + '\nThe next train leaves in ' + (next() % 45 + 1) + ' minutes. 🚆\n').join('\n')
  const code = Array.from({ length: 160 }, (_, i) =>
    'export const route' + i + ' = { name: "青空", path: "C:\\\\rail\\\\' + next() + '" }\n').join('')
  const records = Array.from({ length: 200 }, (_, id) => ({ id, cost: next() / 100, answer: 'ignored' }))
  return [
    ['chat', { answer: chat, sources: ['board', 'timetable'] }, 11],
    ['code', { language: 'js', answer: code, complete: true }, 31],
    ['metadata', { records, answer: chat.slice(0, 320), after: records }, 127]
  ].map(([id, object, max]) => {
    const raw = JSON.stringify(object)
    const chunks = []
    for (let i = 0; i < raw.length;) {
      let end = i + 1 + next() % max
      if ((raw.charCodeAt(end - 1) & 0xfc00) === 0xd800) end++
      chunks.push(raw.slice(i, end))
      i = end
    }
    return { id, max, bytes: new TextEncoder().encode(raw).length, answer: JSON.parse(raw).answer, chunks }
  })
}

function checkAndTime(name, { chunks, answer }) {
  const consume = readers[name]
  let seen = 0, first = 0, text = ''
  function* stream() {
    for (const chunk of chunks) {
      seen++
      yield chunk
    }
  }
  consume(stream(), part => {
    if (!first && part) first = seen
    text += part
  })
  if (text !== answer || (name !== 'end only' && first >= chunks.length)) throw Error('Wrong preview from ' + name)
  const samples = []
  let n = 1
  for (let batch = -4; batch < 9; batch++) {
    let count = 0
    const start = performance.now()
    for (let i = 0; i < n; i++) {
      const parts = []
      consume(chunks, x => parts.push(x))
      const value = parts.join('')
      count += value.length
    }
    const elapsed = performance.now() - start
    if (count !== n * answer.length) throw Error('Wrong length from ' + name)
    if (batch < 0) n = Math.min(16384, n * 16, Math.max(1, Math.ceil(n * 14 / Math.max(0.01, elapsed))))
    else samples.push(1000 * elapsed / n)
  }
  return { name, first, n, samples }
}

export function preview(cycle) {
  const names = Object.keys(readers)
  const sorted = names.slice(cycle).concat(names.slice(0, cycle))
  return inputs().map(t => ({
    id: t.id, max: t.max, bytes: t.bytes, chunks: t.chunks.length,
    results: sorted.map(name => checkAndTime(name, t))
  }))
}
