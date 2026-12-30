import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import OpenAI from 'openai'
import Anthropic from '@anthropic-ai/sdk'
import { previewChat } from '../examples/chat.mjs'
import { previewEditor, previewSource } from '../examples/editor.mjs'

// Real HTTP and SDK decoders, with a producer that waits for the preview
// before sending the rest. A reader that waits for EOF cannot pass.
async function exchange(api, preview, frames, expected) {
  let release
  const started = new Promise(resolve => { release = resolve })
  let text = '', beforeEnd, request
  const server = createServer(async (req, res) => {
    request = req.method + ' ' + req.url
    req.resume()
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (const frame of frames) {
      if (frame === null) {
        const cancel = new AbortController()
        await Promise.race([started, sleep(3000, false, { signal: cancel.signal })])
        cancel.abort()
        beforeEnd = text
        continue
      }
      const event = api === 'chat' ? '' : 'event: ' + frame.type + '\n'
      const payload = typeof frame === 'string' ? frame : JSON.stringify(frame)
      res.write(event + 'data: ' + payload + '\n\n')
    }
    res.end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseURL = 'http://127.0.0.1:' + server.address().port
  const options = { apiKey: 'fixture', maxRetries: 0, timeout: 8000, baseURL }
  const params = { model: 'test', messages: [{ role: 'user', content: 'Example' }], stream: true }
  try {
    const stream = api === 'chat'
      ? await new OpenAI({ ...options, baseURL: baseURL + '/v1' }).chat.completions.create(params)
      : await new Anthropic({ ...options, authToken: null }).messages.create({ ...params, max_tokens: 512 })
    assert.equal(request, api === 'chat' ? 'POST /v1/chat/completions' : 'POST /v1/messages')
    await preview(stream, part => {
      assert.ok(part && part.isWellFormed())
      text += part
      release()
    })
    assert.equal(text, expected)
    assert.ok(beforeEnd && expected.startsWith(beforeEnd) && beforeEnd.length < expected.length)
  } finally {
    release()
    server.closeAllConnections()
    server.close()
  }
}

const choice = (content, finish_reason = null) => ({
  id: 'chatcmpl-demo', object: 'chat.completion.chunk',
  choices: [{ index: 0, delta: { content }, finish_reason }]
})
const start = tool => ({
  type: 'content_block_start', index: 0,
  content_block: tool ? { type: 'tool_use', name: 'show_code', id: 'abc', input: {} } : { type: 'text', text: '' }
})
const delta = (part, tool = false, index = 0) => ({
  type: 'content_block_delta', index,
  delta: tool ? { type: 'input_json_delta', partial_json: part } : { type: 'text_delta', text: part }
})
const stop = reason => [
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: reason } },
  { type: 'message_stop' }
]

test('OpenAI chat displays the answer before the sources arrive', async () => {
  await exchange('chat', previewChat, [
    choice('{"metadata":{"answer":"hidden"},"an'), choice('swer":"Train \\uD83D'), null,
    choice('\\uDE82\\n'), choice('at 9","sources":["timetable"]}'), choice(null, 'stop'),
    { choices: [], usage: { completion_tokens: 10 } }, '[DONE]'
  ], 'Train 🚂\nat 9')
})

test('Anthropic text deltas drive a multiline source preview', async () => {
  await exchange('messages', previewSource, [
    start(false), delta('{"content":"// café\\'), null, delta('nlet n = 3'), delta('","language":"js"}'), ...stop('end_turn')
  ], '// café\nlet n = 3')
})

test('Anthropic tool input arrives in pieces, including a split escape', async () => {
  await exchange('messages', previewEditor, [
    start(true), delta('{"content":"const name = \\', true), null,
    delta('"🚂\\', true), delta('"\\n","language":"js"}', true), ...stop('tool_use')
  ], 'const name = "🚂"\n')
})

test('discard previews on cancellation, provider rejection or malformed output', async () => {
  const sink = () => {}
  await assert.rejects(previewChat([choice('{"answer":"ok"}', 'length')], sink), /finish/)
  await assert.rejects(previewChat([{ choices: [{ index: 0, delta: { refusal: 'declined' } }] }], sink), /declined/)
  await assert.rejects(previewChat([choice('{"answer":"ok","m":', 'stop')], sink), SyntaxError)
  await assert.rejects(previewSource([delta('{"content":"ok"}'), ...stop('max_tokens')], sink), /Incomplete/)
  await assert.rejects(previewEditor([start(true), delta('{"content":"ok"}', true)], sink), /Incomplete/)
  await assert.rejects(previewEditor([start(true), delta('{"content":"ok"}', true, 1)], sink), /Mismatched/)
  await assert.rejects(previewEditor([start(true), start(true)], sink), /Unexpected/)
})
