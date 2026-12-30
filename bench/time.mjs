import { fixtures } from './fixtures.mjs'
import { reader } from './readers.mjs'
import { performance } from 'node:perf_hooks'

const [, , name, mode, cycle] = process.argv
const run = await reader(name)
const cases = fixtures()
const rows = []
let consumed = 0
const consume = part => { consumed += part.length }
const rounds = mode === 'verify' ? 0 : mode === 'fast' ? 7 : 11
const offset = (Number(cycle) * 5) % cases.length
for (const t of cases.slice(offset).concat(cases.slice(0, offset))) {
  const values = []
  let calls = 0, first = null, seen = 0, mismatch = 0
  const verify = function* () {
    for (const chunk of t.chunks) {
      seen++
      yield chunk
    }
  }
  const row = { id:t.id }
  try {
    await run(verify(), part => {
      if (part) {
        first ??= seen
        values.push(part)
        calls++
      }
    })
    const joined = values.join('')
    if (joined !== t.answer) {
      while (mismatch < joined.length && joined[mismatch] === t.answer[mismatch]) mismatch++
      throw Error('Different output at position ' + mismatch)
    }
    if (!first || first === t.chunks.length) throw Error('No preview before the final chunk')
    Object.assign(row, {calls, first})
    if (rounds) {
      const sync = run.constructor.name !== 'AsyncFunction'
      let n = 1
      const samples = []
      for (let r = -3; r < rounds; r++) {
        consumed = 0
        const start = performance.now()
        if (sync) {
          for (let i=0; i<n; i++) run(t.chunks, consume)
        } else {
          for (let i=0; i<n; i++) await run(t.chunks, consume)
        }
        const ms = (performance.now() - start) / n
        if (consumed !== n * t.answer.length) throw Error('Length changed during timing')
        if (r >= 0) samples.push(ms)
        else n = Math.min(30000,Math.max(1,Math.ceil((mode === 'fast' ? 2 : mode === 'confirm' ? 15 : 8) / ms)))
      }
      Object.assign(row, {n, samples})
    }
  } catch (e) { row.error = e.message.slice(0,140) }
  rows.push(row)
}
console.log(JSON.stringify(rows))
