# json-field-stream

[![version](https://img.shields.io/npm/v/json-field-stream.svg?style=flat&label=version&color=2563eb)](https://www.npmjs.com/package/json-field-stream)
[![downloads](https://img.shields.io/npm/dm/json-field-stream.svg?style=flat&label=downloads&color=0f766e)](https://www.npmjs.com/package/json-field-stream)
[![tests](https://img.shields.io/github/actions/workflow/status/D2ubleAA/json-field-stream/test.yml?branch=main&style=flat&label=tests)](https://github.com/D2ubleAA/json-field-stream/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-ISC-6554c0.svg?style=flat)](https://github.com/D2ubleAA/json-field-stream/blob/main/LICENSE)

**Show the answer while the model is still writing the sources.** Pick one string anywhere in a JSON response and get just the new text on each write. Escapes, nested keys and split Unicode characters work across chunks.

**Zero runtime dependencies** · **1.64 KiB minified + gzip** · TypeScript declarations included

[![Median time for a 64 KiB answer in 16-character chunks on Node 24. json-field-stream took 115.5 µs, SapientPro 182.7 µs and stream-json 267.3 µs. Bundle sizes and memory are measured separately.](https://raw.githubusercontent.com/D2ubleAA/json-field-stream/46ba8042dfce8d412da389832ce5d850aade42c0/docs/comparison.png)](https://github.com/D2ubleAA/json-field-stream/blob/main/PERFORMANCE.md)

In our [Node 24 comparison with 11 other readers](https://github.com/D2ubleAA/json-field-stream/blob/main/PERFORMANCE.md#all-twelve-readers), `json-field-stream` had the lowest median time in all 13 cases. [Results with variable chunks](https://github.com/D2ubleAA/json-field-stream/blob/main/PERFORMANCE.md#where-another-parser-wins) depend on the browser and the content.

## Try it

```sh
npm install json-field-stream
```

```js
import { createFieldStream } from 'json-field-stream'

const reply = createFieldStream('answer', part => console.log(part))

reply.write('{"meta":{"answer":"hidden"},"an')
reply.write('swer":"The train')      // The train
reply.write(' leaves at 9.\\nPla')  //  leaves at 9.↵Pla
reply.write('tform 2","sources":[') // tform 2
reply.write('"timetable"]}')
reply.end()
```

Each callback gets only the new text. A split `\uXXXX` escape or surrogate pair stays pending until it can be decoded. The reader keeps track of the current path and syntax as it goes. It never needs a copy of the complete answer.

## Choose a field

| Selector | What it reads |
| --- | --- |
| `'answer'` | A top-level property |
| `'a.b'` | A literal key containing a dot |
| `['items', 0, 'name']` | The first item's name |
| `['items', '0']` | The object key `"0"` under `items` |
| `[]` | A JSON string at the root |

`createFieldStream(path, onText)` takes a snapshot of the path and returns a single-use reader. Both methods are synchronous.

* `write(chunk)` accepts decoded JSON text. It calls `onText` at most once per write, with a nonempty string. An empty field is valid and produces no callbacks.
* `end()` checks that exactly one JSON document finished, the path was unambiguous and the selected value was a string. Keep feeding the reader after the field closes so it can check the rest of the document.

Treat the preview as provisional. A later chunk can contain a duplicate key or break the JSON. If the provider refuses, truncates or cancels the response, or either method throws, discard the preview. A failed or finished reader stays closed. To cancel, stop feeding it and drop the reference. Use a fresh reader for each response or tool call.

## Connect a stream

With an SDK, pass just the JSON text deltas from one choice or content block. The examples check how the provider ended the response, too.

* [Chat with sources using OpenAI Chat Completions](https://github.com/D2ubleAA/json-field-stream/blob/main/examples/chat.mjs)
* [Code preview using Anthropic text or tool input deltas](https://github.com/D2ubleAA/json-field-stream/blob/main/examples/editor.mjs)
* [What we verified with both SDKs](https://github.com/D2ubleAA/json-field-stream/blob/main/INTEGRATIONS.md)

For a UTF-8 response containing a single JSON document, let the decoder handle byte boundaries.

```js
async function preview(response, output) {
  if (!response.ok || !response.body) throw new Error('No JSON response')
  const field = createFieldStream(['result', 'text'], part => output.append(part))
  const decoder = new TextDecoder('utf-8', { fatal: true })
  try {
    for await (const bytes of response.body) {
      field.write(decoder.decode(bytes, { stream: true }))
    }
    field.write(decoder.decode())
    field.end()
  } catch (error) {
    output.replaceChildren()
    throw error
  }
}
```

Use a dedicated element for `output`. Appending a string displays it as text. Check the finished data against your application's schema before saving a file or acting on a tool call. If you also need the sources or other fields, keep the full response separately or use a parser that builds an object.

## Limits and errors

* `SyntaxError` for malformed or incomplete JSON, a missing or non-string field, duplicate keys along the selected path, or unpaired UTF-16 surrogates in the selected text. Duplicates elsewhere are allowed. A high surrogate can cross writes. A callback can split a grapheme cluster.
* `RangeError` for more than 64 nested objects or arrays, a path longer than 64 segments, or a number or literal over 128 characters. Quoted strings and keys have no library-imposed length cap.
* `TypeError` for invalid arguments. A write after closure or a reentrant call throws. A callback exception propagates to the caller. Return values and promises from the callback are ignored.

The reader keeps a bounded stack, the path and a small amount of unfinished input between writes. Temporary work and the emitted fragment can grow with the size of one chunk. Retaining fragments can keep the underlying input strings alive. Use modest chunks for very large documents.

## Runtime and measurements

ESM with TypeScript declarations. Node 20.19+ on the 20.x line, or Node 22.12+ and modern browsers with `String.prototype.isWellFormed()`. The same entry point works with `require()` on supported Node versions.

The chart compares the three fastest readers in the 64 KiB text case. Each timing includes delivering the text to a counter. The separate memory test measures the increase in process peak RSS while discarding a 32 MiB field.

[Reproduce the measurements](https://github.com/D2ubleAA/json-field-stream/blob/main/PERFORMANCE.md#reproduce) · [Node 22, 24, 26 and Bun](https://github.com/D2ubleAA/json-field-stream/blob/main/PERFORMANCE.md#repeating-the-test-on-other-runtimes) · [Raw samples](https://github.com/D2ubleAA/json-field-stream/tree/main/bench/results)

## License

[ISC](https://github.com/D2ubleAA/json-field-stream/blob/main/LICENSE)

---

If you got your first words on screen a little sooner, you can buy me a coffee. ☕

[![Sponsor Alex on GitHub](https://raw.githubusercontent.com/D2ubleAA/D2ubleAA/main/assets/sponsor.svg)](https://github.com/sponsors/D2ubleAA)
