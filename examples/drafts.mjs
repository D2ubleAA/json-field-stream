import { createFieldStream } from 'json-field-stream'
import { previewChat } from './chat.mjs'

// One Chat Completions response. Keep the complete body because this UI
// also needs usedIds. Only the server's retrieved IDs can become citations.
export async function previewWithCitations(events, retrievedIds, view) {
  const body = []
  async function* capture() {
    for await (const event of events) {
      for (const choice of event.choices) {
        if (choice.index === 0 && choice.delta?.content) body.push(choice.delta.content)
      }
      yield event
    }
  }
  try {
    await previewChat(capture(), text => view.append(text))
    const { answer, usedIds } = JSON.parse(body.join(''))
    if (!Array.isArray(usedIds) || !usedIds.every(id => typeof id === 'string'))
      throw new TypeError('Expected an array of source IDs')
    const allowed = new Set(retrievedIds)
    return { answer, citations: [...new Set(usedIds)].filter(id => allowed.has(id)) }
  } catch (error) {
    view.discard()
    throw error
  }
}

// Normalized events for tools with a top-level content string. Each delta
// contains only the new JSON characters. "ready" carries validated final
// input from the host. This example replaces a draft and never runs a tool.
export async function previewTools(events, view) {
  const active = new Map()
  try {
    for await (const { type, id, delta, input } of events) {
      const field = active.get(id)
      if (type === 'start') {
        if (field) throw new Error('Duplicate tool call')
        active.set(id, createFieldStream('content', text => view.append(id, text)))
      } else if (!field) {
        throw new Error('Unknown tool call')
      } else if (type === 'delta') {
        field.write(delta)
      } else if (type === 'ready') {
        field.end()
        if (typeof input?.content !== 'string') throw new TypeError('Missing final content')
        view.replace(id, input.content)
        active.delete(id)
      } else if (type === 'cancel') {
        active.delete(id)
        view.discard(id)
      } else {
        throw new Error('Unknown tool event')
      }
    }
    if (active.size) throw new Error('Unfinished tool call')
  } finally {
    for (const id of active.keys()) view.discard(id)
  }
}
