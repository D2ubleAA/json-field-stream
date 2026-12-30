import { createFieldStream, type FieldStream } from 'json-field-stream'

const path = ['items', 0, 'name'] as const
const parts: string[] = []
const stream: FieldStream = createFieldStream(path, part => parts.push(part))
stream.write('{"items":[{"name":"Sky"}]}')
stream.end()
createFieldStream([], () => {})
createFieldStream('answer', (text: string) => text.toUpperCase())
// @ts-expect-error Raw bytes need decoding.
stream.write(new Uint8Array())
// @ts-expect-error Only strings and numeric indices can select values.
createFieldStream(['a', false], () => {})
// @ts-expect-error The consumer always receives text.
createFieldStream('n', (n: number) => n)
