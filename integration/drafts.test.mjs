import assert from 'node:assert/strict'
import test from 'node:test'
import { previewWithCitations, previewTools } from '../examples/drafts.mjs'

const event = (content, finish_reason = null) =>
  ({ choices: [{ index: 0, delta: { content }, finish_reason }] })

test('text arrives before the IDs and only retrieved IDs survive', async () => {
  let draft = ''
  function* stream() {
    yield event('{"meta":{"answer":"ignore"},"answer":"Go\\uD83D')
    assert.equal(draft, 'Go')
    yield event('\\uDE86",')
    assert.equal(draft, 'Go🚆')
    yield event('"usedIds":["s1","invented","s1"]}', 'stop')
  }
  const result = await previewWithCitations(stream(), ['s1', 's2'], {
    append(text) { draft += text },
    discard() { assert.fail() }
  })
  assert.deepEqual(result, { answer: draft, citations: ['s1'] })
})

test('a late error removes the provisional answer', async () => {
  for (const [tail, reason] of [
    [',"usedIds":["s1"]}', 'length'],
    [',"usedIds":', 'stop'],
    [',"usedIds":[1]}', 'stop'],
    [',"answer":"replacement","usedIds":[]}', 'stop']
  ]) {
    const calls = []
    await assert.rejects(previewWithCitations([event('{"answer":"go"'), event(tail, reason)], ['s1'], {
      append(text) { calls.push(text) },
      discard() { calls.push(null) }
    }))
    assert.deepEqual(calls, ['go', null])
  }
})

test('interleaved streams can cancel independently and final text replaces the draft', async () => {
  const calls = []
  await previewTools([
    { type: 'start', id: 'a' }, { type: 'start', id: 'b' },
    { type: 'delta', id: 'a', delta: '{"content":"a\\' },
    { type: 'delta', id: 'b', delta: '{"content":"b' },
    { type: 'cancel', id: 'b' },
    { type: 'delta', id: 'a', delta: 'n"}' },
    { type: 'ready', id: 'a', input: { content: 'A\n' } }
  ], {
    append(id, text) { calls.push([id, text]) },
    replace(id, text) { calls.push([id, 'replace', text]) },
    discard(id) { calls.push([id, 'discard']) }
  })
  assert.deepEqual(calls, [['a', 'a'], ['b', 'b'], ['b', 'discard'], ['a', '\n'], ['a', 'replace', 'A\n']])
})

test('dropping a connection clears all unfinished previews', async () => {
  const pending = new Set()
  await assert.rejects(previewTools(['a', 'b'].flatMap(id => [
    { type: 'start', id }, { type: 'delta', id, delta: '{"content":"unfinished' }
  ]), {
    append(id) { pending.add(id) },
    discard(id) { pending.delete(id) }
  }), /Unfinished/)
  assert.equal(pending.size, 0)
})
