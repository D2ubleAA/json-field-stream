# Previewing model output

Both examples accept an async iterable of SDK events and a synchronous text callback. Keep the text in a draft view until the example resolves. Remove the draft on rejection. These functions never run model-generated code.

## Chat with sources

[previewChat](./examples/chat.mjs) reads `choices[0].delta.content` from a single OpenAI Chat Completions response. It selects the root `answer` even when an earlier object has a field with the same name. The provider must report `stop`. A refusal, length cutoff or broken document invalidates the draft.

```js
import { previewChat } from './examples/chat.mjs'

const events = await openai.chat.completions.create({
  model, stream: true,
  response_format: { type: 'json_object' },
  messages: [{ role: 'user', content: 'Return JSON with answer first, then sources.' }]
})
await previewChat(events, part => draft.append(part))
```

If the UI also needs the list of sources, collect the final object separately. The live test uses a strict JSON schema and checks the sources after generation.

## Citations and concurrent tools

[Two small adapters](./examples/drafts.mjs) show how to separate a preview from the final UI.

* `previewWithCitations` forwards only `answer` during a Chat Completions stream. After a normal stop it parses the saved document once and intersects `usedIds` with the IDs retrieved by the server. This checks membership. You still need to decide whether the sources support the answer.
* `previewTools` takes normalized `start`, `delta`, `cancel` and `ready` events for calls that have a string `content` argument. Feed the original argument text deltas once, keyed by call ID. The host supplies the final, validated input. The view replaces the draft with that input and removes unfinished drafts on disconnect. If your SDK only sends a completed object, display that directly.

These are application examples, outside the package. Run [the tests](./integration/drafts.test.mjs) with `node --test integration/drafts.test.mjs` to see escaped Unicode, interleaved calls and cancellation. The [tool input measurements](./PERFORMANCE.md#long-tool-inputs) include the cost of joining the output.

## Code preview

[previewSource and previewEditor](./examples/editor.mjs) cover two Anthropic Messages response shapes.

* `previewSource` reads a JSON object in `text_delta` events. It emits `content` and checks for `end_turn` and `message_stop`.
* `previewEditor` follows one `show_code` tool block by index. It reads `input_json_delta.partial_json` and requires the block to close, a `tool_use` stop reason and `message_stop`. Other tool names, calls and indices are rejected.

```js
import { previewEditor } from './examples/editor.mjs'

const events = await anthropic.messages.create({
  model, stream: true, max_tokens: 1024,
  messages: [{ role: 'user', content: 'Show a function that sorts train times.' }],
  tools: [{
    name: 'show_code',
    description: 'Display source text without running it.',
    input_schema: {
      type: 'object',
      properties: { content: { type: 'string' }, language: { type: 'string' } },
      required: ['content', 'language']
    }
  }],
  tool_choice: { type: 'tool', name: 'show_code' }
})
await previewEditor(events, part => draft.append(part))
```

Some endpoints send all tool arguments at once. In that case the first possible preview is the complete field. If early display matters, try a JSON text response with `previewSource`.

## What the packaged reader did

On 30 December 2026 we installed the 0.1.0 tarball in a clean consumer and ran the clients against a model in LM Studio on loopback. We used `openai` 7.82.1 and `@anthropic-ai/sdk` 1.25.0. All three decoded fields matched `JSON.parse` exactly.

| SDK path | Nonempty input deltas | First preview at delta | Appends | Time from first preview to last data delta |
| --- | ---: | ---: | ---: | ---: |
| OpenAI Chat Completions | 62 | 8 | 26 | 13.917 s |
| Anthropic Messages, JSON text | 46 | 7 | 30 | 10.060 s |
| Anthropic Messages, tool input | 1 | 1 | 1 | 0 s |

The chat returned two sources. The editor displayed five lines of source. The tool call arrived in one piece even with early input streaming requested. That row verifies the final value only. The HTTP test below covers progressive tool input.

The time column measures how long the model kept generating after text became visible. It depends on the prompt, hardware, provider and buffering. See the [parser benchmarks](./PERFORMANCE.md) for time spent reading JSON without a model.

## Reproduce the checks

Use a recent Node 24 release for development. The SDKs and benchmarks are development dependencies. The npm package itself needs neither SDK.

```sh
npm ci --ignore-scripts
npm run test:integrations
```

[The HTTP tests](./integration/sdk.test.mjs) use the official clients with a loopback SSE server. The server pauses in the middle of a string until the consumer shows the first fragment. It then sends the remaining chunks, including a split escape. This catches readers that wait for the full input. Additional cases cover refusal, truncation, invalid syntax, mismatched blocks and duplicate tool calls.

For [live generation](./integration/live.mjs), point `LOCAL_LLM_PORT` and `LOCAL_LLM_MODEL` at a running loopback server that supports both APIs and a loaded tool-capable model. The default port is 1234. The test uses a placeholder key, refuses redirects and verifies that model requests stay on loopback. It records counts and timing, without logging generated source text.

```sh
npm run test:live
npm run test:pack -- --live
```

The second command installs the npm tarball in a fresh project, checks its contents, then adds the two SDKs to that consumer for the integration tests. The harness independently buffers the JSON and compares the concatenated preview with `JSON.parse`. It checks the source list and the code's language and line count, too. The model tests are opt-in. CI uses the repeatable HTTP tests.
