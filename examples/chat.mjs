// Feed one OpenAI Chat Completions stream to a reversible preview.
import { createFieldStream } from 'json-field-stream'

export async function previewChat(events, append) {
  const reader = createFieldStream('answer', append)
  let reason
  for await (const event of events) {
    for (const choice of event.choices) {
      if (choice.index !== 0) continue
      if (choice.delta?.refusal) throw new Error('Model declined the request')
      if (choice.delta?.content) reader.write(choice.delta.content)
      if (choice.finish_reason) reason = choice.finish_reason
    }
  }
  if (reason !== 'stop') throw new Error('Chat did not finish normally')
  reader.end()
}
