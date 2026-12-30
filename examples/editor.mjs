// Read the content field of one Anthropic Messages tool call. Never run the code.
import { createFieldStream } from 'json-field-stream'

export async function previewEditor(events, append) {
  let index, reader, completed = false, reason, stopped = false
  for await (const event of events) {
    if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
      if (reader || event.content_block.name !== 'show_code') throw new Error('Unexpected tool call')
      index = event.index
      reader = createFieldStream('content', append)
    } else if (event.type === 'content_block_delta' && event.delta.type === 'input_json_delta') {
      if (!reader || index !== event.index) throw new Error('Mismatched tool input')
      reader.write(event.delta.partial_json)
    } else if (event.type === 'content_block_stop' && reader && event.index === index) {
      reader.end()
      completed = true
    } else if (event.type === 'message_delta') {
      reason = event.delta.stop_reason
    } else if (event.type === 'message_stop') {
      stopped = true
    }
  }
  if (!completed || !stopped || reason !== 'tool_use') throw new Error('Incomplete tool call')
}

// For servers that buffer tool calls, request a JSON reply as plain model text.
export async function previewSource(events, append) {
  const reader = createFieldStream('content', append)
  let reason, stopped = false
  for await (const event of events) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta')
      reader.write(event.delta.text)
    if (event.type === 'message_delta') reason = event.delta.stop_reason
    if (event.type === 'message_stop') stopped = true
  }
  if (!stopped || reason !== 'end_turn') throw new Error('Incomplete source response')
  reader.end()
}
