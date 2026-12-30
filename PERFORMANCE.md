# Time to stream one JSON field

The benchmark answers a narrow question. Given chunks of decoded JSON, how long does it take to deliver the new text of `answer` as it arrives? Use a full-document parser if you need the object or can wait until the end. Calling `JSON.parse` once at EOF cannot produce a preview, so we keep it separate as an end-only control.

Measured on 30 December 2026 on an AMD Ryzen 9 9900X, Windows build 26200, Node 24.24.0, V8 13.6.233.17-node.66. The raw files include the runtime versions, fixture sizes, source digest, first emitting chunk, callback counts and every batch time. Different CPUs, runtimes and workloads can change the ranking.

![Three fastest readers for a 64 KiB ASCII field, with bundle sizes and peak memory in a separate test.](./docs/comparison.png)

[Full comparison](#all-twelve-readers) · [Other runtimes](#repeating-the-test-on-other-runtimes) · [Browser exceptions](#where-another-parser-wins) · [Long tool inputs](#long-tool-inputs) · [Reproduce](#reproduce)

## All twelve readers

`json-field-stream` had the lowest median in all 13 cases on this machine. The nearest alternative took 1.04× to 2.76× as long. The smallest difference is about 1.5 µs for a document with 128 records. On a networked application that gap may make little practical difference. These results cover the named versions and inputs only.

| Case | Our time (µs) | Next fastest | Its time (µs) | Ratio |
| --- | ---: | --- | ---: | ---: |
| plain-16 | 115.463 | `@sapientpro/json-stream` | 182.702 | 1.58× |
| escape-16 | 380.800 | `@sapientpro/json-stream` | 432.224 | 1.14× |
| markdown-16 | 335.605 | `@sapientpro/json-stream` | 405.184 | 1.21× |
| code-16 | 303.358 | `@sapientpro/json-stream` | 401.090 | 1.32× |
| markdown-256 | 68.405 | `@sapientpro/json-stream` | 164.373 | 2.40× |
| plain-1024 | 17.774 | `@sapientpro/json-stream` | 24.064 | 1.35× |
| unicode-7 | 29.849 | `@sapientpro/json-stream` | 56.617 | 1.90× |
| escape-512 | 26.717 | `@sapientpro/json-stream` | 60.093 | 2.25× |
| code-128 | 56.290 | `@sapientpro/json-stream` | 115.079 | 2.04× |
| plain-1 | 79.220 | `@sapientpro/json-stream` | 165.453 | 2.09× |
| skip-64 | 99.820 | `@sapientpro/json-stream` | 209.905 | 2.10× |
| small-12 | 0.441 | `stream-json` | 1.217 | 2.76× |
| records-47 | 35.159 | `@sapientpro/json-stream` | 36.646 | 1.04× |

[Full results, including the individual batches](./bench/results/timings.json)

## Reader breakdown

Here are four of those cases in **milliseconds per document** so the rows remain readable across a wide range of speeds. Each column uses the same inputs and chunk boundaries across readers. Some of these libraries also build objects, track other fields or recover incomplete JSON. Those features can be worth the time if the application needs them.

| Reader | Version | Plain, 16 | Markdown, 16 | Code, 16 | Records, 47 |
| --- | --- | ---: | ---: | ---: | ---: |
| [`json-field-stream`](https://www.npmjs.com/package/json-field-stream/v/0.1.0) | 0.1.0 | 0.1155 | 0.3356 | 0.3034 | 0.0352 |
| [`@sapientpro/json-stream`](https://www.npmjs.com/package/@sapientpro/json-stream/v/3.0.0) | 3.0.0 | 0.1827 | 0.4052 | 0.4011 | 0.0366 |
| [`vectorjson`](https://www.npmjs.com/package/vectorjson/v/0.5.1) | 0.5.1 | 1.2118 | 0.9427 | 0.9658 | 0.2762 |
| [`@cacheplane/partial-json`](https://www.npmjs.com/package/@cacheplane/partial-json/v/0.3.2) | 0.3.2 | 19.6845 | 11.6331 | 12.1579 | 5.0002 |
| [`jsonriver`](https://www.npmjs.com/package/jsonriver/v/1.1.1) | 1.1.1 | 8.3435 | 4.4706 | 4.7006 | 0.2651 |
| [`jsiphon`](https://www.npmjs.com/package/jsiphon/v/0.3.4) | 0.3.4 | 317.0261 | 174.3987 | 204.2089 | 17.9097 |
| [`llm-json-stream`](https://www.npmjs.com/package/llm-json-stream/v/1.2.0) | 1.2.0 | 8.7608 | 3.5955 | 3.8756 | 1.2742 |
| [`@ferrow/streaming-json-parser`](https://www.npmjs.com/package/@ferrow/streaming-json-parser/v/1.0.0) | 1.0.0 | 106.0105 | 53.3438 | 53.2737 | 1.2055 |
| [`@streamparser/json`](https://www.npmjs.com/package/@streamparser/json/v/0.0.26) | 0.0.26 | 7.8269 | 4.3663 | 4.3649 | 0.3323 |
| [`partial-json`](https://www.npmjs.com/package/partial-json/v/0.1.7) | 0.1.7 | 261.7824 | 111.2044 | 115.7075 | 18.3374 |
| [`stream-json`](https://www.npmjs.com/package/stream-json/v/3.9.1) | 3.9.1 | 0.2673 | 0.4542 | 0.5846 | 0.1554 |
| [`@cacheplane/json-stream`](https://www.npmjs.com/package/@cacheplane/json-stream/v/0.1.2) | 0.1.2 | 18.2509 | 10.7521 | 11.3110 | 1.8908 |

## Five rounds with the closest alternatives

Each time below is in **microseconds per document**. The last column divides the faster alternative's time by this reader's time, using unrounded medians. A ratio of 2× means the other reader took twice as long.

| Case | JSON bytes | Writes | json-field-stream | @sapientpro/json-stream | stream-json | Ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| plain-16 | 65,575 | 4,099 | 116.32 | 222.47 | 301.95 | 1.91× |
| escape-16 | 41,545 | 2,597 | 386.13 | 495.34 | 889.28 | 1.28× |
| markdown-16 | 37,658 | 2,241 | 342.09 | 400.85 | 454.45 | 1.17× |
| code-16 | 39,013 | 2,333 | 321.62 | 398.25 | 588.69 | 1.24× |
| markdown-256 | 37,658 | 141 | 69.08 | 160.00 | 242.64 | 2.32× |
| plain-1024 | 65,575 | 65 | 17.80 | 48.75 | 69.63 | 2.74× |
| unicode-7 | 14,426 | 1,168 | 30.14 | 56.07 | 84.55 | 1.86× |
| escape-512 | 20,792 | 41 | 26.44 | 57.10 | 354.10 | 2.16× |
| code-128 | 19,588 | 147 | 56.39 | 116.32 | 191.19 | 2.06× |
| plain-1 | 4,135 | 4,135 | 80.14 | 164.72 | 263.74 | 2.06× |
| skip-64 | 131,119 | 2,049 | 101.43 | 219.41 | 238.14 | 2.16× |
| small-12 | 95 | 8 | 0.44 | 2.07 | 1.34 | 3.02× |
| records-47 | 11,816 | 252 | 34.39 | 37.57 | 152.12 | 1.09× |

[All five rounds](./bench/results/confirm.json) · [Input generator](./bench/fixtures.mjs) · [Adapters](./bench/readers.mjs)

The suffix in a case name is the nominal chunk width in UTF-16 code units. A boundary moves by one unit if it would split a surrogate pair. Separate correctness tests split pairs deliberately. Byte counts include JSON syntax and escapes.

The cases cover ASCII, dense backslashes and quotes, multilingual text, Markdown, code, and a short chat answer. `skip-64` selects eight characters between two 64 KiB strings. `records-47` surrounds a 4 KiB field with arrays of objects, numbers, booleans and tags. That last case has the smallest margin in the five-round run. Small differences deserve a rerun on your hardware.

## Repeating the test on other runtimes

We kept the 13 documents, the three streaming readers and the output check fixed. Each cell in the last column counts individual case wins over five rounds. A single case can change order from one process to the next even if the median stays ahead.

| Runtime | System | Lowest median | Wins by round |
| --- | --- | ---: | ---: |
| [Node 22.24.0](./bench/results/node22.json) | Windows · Ryzen 9 9900X | 13/13 | 65/65 |
| [Node 24.24.0](./bench/results/confirm.json) | Windows · Ryzen 9 9900X | 13/13 | 65/65 |
| [Node 26.15.1](./bench/results/node26.json) | Windows · Ryzen 9 9900X | 13/13 | 64/65 |
| [Node 24.24.0](./bench/results/linux.json) | Linux · AMD EPYC 9V45 | 13/13 | 64/65 |
| [Bun 1.3.14](./bench/results/bun.json) | Windows · Ryzen 9 9900X | 13/13 | 56/65 |

The Linux data came from a [GitHub-hosted runner](https://github.com/D2ubleAA/json-field-stream/actions/runs/52842532416). On Bun, the records case came out at 24.51 versus 24.66 µs. Treat that gap as a tie for practical purposes. The original 12-reader comparison was on Windows with Node 24 only. All runs used the same parser source, unchanged between 0.1.0 and 0.1.1.

## Where another parser wins

For a separate test, we built one minified browser bundle with esbuild and changed two things. Chunk sizes now vary with a fixed seed, and the consumer stores the decoded fragments and joins them once per document. The test verifies the complete field against `JSON.parse` and requires output before the last chunk from all three streaming readers. It excludes DOM updates and SDK activity.

All values below are **microseconds per document**. Bold marks the lowest median among readers that can show text early. The final column is a control for applications that can wait for the full input.

| Engine | Input | json-field-stream | @sapientpro/json-stream | stream-json | Join + JSON.parse at EOF |
| --- | --- | ---: | ---: | ---: | ---: |
| Node 24.24 | Chat | **28.30** | 35.00 | 56.75 | 8.50 |
| Node 24.24 | Code | **126.31** | 136.39 | 230.35 | 15.88 |
| Node 24.24 | Metadata | **61.55** | 61.60 | 209.24 | 36.16 |
| Chromium 161 | Chat | **24.52** | 28.02 | 49.19 | 4.45 |
| Chromium 161 | Code | 89.19 | **81.88** | 180.26 | 15.74 |
| Chromium 161 | Metadata | **50.91** | 54.65 | 176.67 | 24.60 |
| Firefox 162 | Chat | **28.99** | 48.95 | 56.77 | 9.49 |
| Firefox 162 | Code | **75.58** | 97.01 | 180.56 | 17.92 |
| Firefox 162 | Metadata | 245.61 | **66.33** | 202.90 | 40.11 |
| WebKit 27.2 | Chat | **22.94** | 68.57 | 74.83 | 5.42 |
| WebKit 27.2 | Code | **130.00** | 148.65 | 236.36 | 15.30 |
| WebKit 27.2 | Metadata | 61.90 | **57.14** | 214.29 | 20.19 |

The best fit was the chat case, with short, irregular fragments. For a Firefox app that reads a small field between two large arrays, we would try SapientPro first. If you only need the final object, joining the input and calling `JSON.parse` once won every control.

The three synthetic documents are a 3,745-byte train schedule, 12,635 bytes of escaped code and 18,645 bytes with 400 surrounding records. The nominal chunk widths vary from 1 to 11, 31 and 127 UTF-16 units respectively. A split can move by one unit to keep a surrogate pair intact. There are five rounds per engine with rotating reader order, four calibration batches and nine measured batches per round. Each browser round runs in a fresh page. The Node rounds use separate module imports in one process. The series uses the same Windows CPU as above.

[Inputs and consumer](./bench/preview.mjs) · [Runner](./bench/portable.mjs) · [All timings and first deltas](./bench/results/portable.json)

## Long tool inputs

An editor can often preview just `content` while a tool call is in flight. Here we retain the pieces and join the full text at the end, including in timed iterations. This is a different workload from the counter above. The test uses an ASCII line with quotes and a newline, repeated to fill the field. The JSON for a 64 KiB field is 71,718 bytes. Splitting every four characters gives 17,930 writes.

The table reports median elapsed microseconds per document on the same Ryzen 9, using the three streaming readers from the cross-runtime test. The last column waits for the entire input, joins it and calls `JSON.parse` once. It cannot show any text early.

| Node | Characters per write | Field (KiB) | json-field-stream | SapientPro | stream-json | End only |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 24 | 4 | 8 | **108.78** | 118.04 | 224.57 | 20.49 |
| 24 | 4 | 16 | **218.66** | 237.10 | 474.09 | 40.49 |
| 24 | 4 | 32 | **430.65** | 471.11 | 915.16 | 82.01 |
| 24 | 4 | 64 | **973.90** | 1060.95 | 2214.87 | 226.22 |
| 24 | 16 | 8 | **92.20** | 92.94 | 130.89 | 9.67 |
| 24 | 16 | 16 | 186.05 | **181.89** | 269.01 | 19.19 |
| 24 | 16 | 32 | 375.62 | **369.66** | 539.25 | 37.91 |
| 24 | 16 | 64 | 752.73 | **745.19** | 1195.42 | 75.34 |
| 26 | 4 | 8 | **103.47** | 111.30 | 217.33 | 21.26 |
| 26 | 4 | 16 | **206.30** | 224.34 | 453.66 | 42.45 |
| 26 | 4 | 32 | **412.68** | 446.02 | 953.22 | 84.73 |
| 26 | 4 | 64 | **840.72** | 917.32 | 1885.38 | 170.70 |
| 26 | 16 | 8 | **89.57** | 91.97 | 128.23 | 11.26 |
| 26 | 16 | 16 | **177.42** | 185.28 | 271.21 | 22.30 |
| 26 | 16 | 32 | **365.37** | 372.58 | 536.92 | 46.57 |
| 26 | 16 | 64 | **741.94** | 773.84 | 1090.56 | 91.70 |

With four characters per write, going from 8 to 64 KiB took 8.95× as long on Node 24 and 8.13× on Node 26 for `json-field-stream`. All three readers had similar growth. With 16 characters, SapientPro edged ahead in three of the Node 24 runs. At 64 KiB they were within 1% of each other.

The [script](./bench/tool-input.mjs) checks exact output and early delivery before timing each reader. Each of five rounds has four calibration batches and nine measured batches. We report the median of the five round medians. These times exclude the SDK, UI and transport. A reader that exposes one string cannot replace a general partial-object parser.

A separate byte count illustrates a protocol choice. For a 20 KiB ASCII field, sending the raw JSON in ten-character deltas takes 20,494 payload bytes over 2,050 updates. Sending the entire accumulated JSON text at each update takes 21,022,744 bytes. This counts only the text before framing or compression. Any client that accepts deltas can get that saving.

[Node 24.24.0 samples](./bench/results/tool-input.json) · [Node 26.15.1 samples](./bench/results/tool-input-node26.json)

## How to read the measurements

1. Each process imports one implementation and constructs the same fixtures before timing. A check joins the emitted fragments, compares every character with the expected answer and requires a preview before the final chunk. A failed output check always fails the run. The default command also fails if another reader has a lower case median. Use `--report` on shared machines to report timings regardless of rank.
2. Each timed iteration creates a reader, feeds all chunks, delivers text to a length counter and finishes the stream where the API supports it. Every batch checks the total length. The measurements exclude network calls, model generation, input creation, UI rendering and storing the preview.
3. Three warm-up batches calibrate iteration counts. Each process then records eleven batch means per case. The result is the median of the process medians. The full run uses three processes per reader, targeting 8 ms per batch. The follow-up uses five and targets 15 ms. The case and reader order rotate. Each run uses one machine and reports observed medians without a statistical significance claim.
4. The APIs do different amounts of work. Native delta callbacks go straight to the counter. For parsers returning a growing string, the adapter slices the new suffix. Async APIs include iteration overhead. `stream-json` uses its synchronous tokenizer with string packing disabled. `partial-json` receives the accumulated prefix on every write. Changing the batching policy would change preview latency too.

## Memory with a discard-only consumer

[The memory check](./bench/memory.mjs) generates a fresh 4 KiB ASCII string for each write and discards the output after counting its length. Each cell reports the median increase in process peak resident memory over the pre-stream high-water mark, in KiB, across five fresh Node processes. This includes the generator, allocator, JIT and garbage collector. It cannot isolate the reader's heap usage.

| Reader | 2 MiB field | 32 MiB field |
| --- | ---: | ---: |
| `json-field-stream` | 2,816 | 4,968 |
| `@sapientpro/json-stream` | 3,464 | 6,584 |
| `stream-json` | 3,768 | 7,220 |
| Buffer everything and call `JSON.parse` | 8,672 | 107,148 |

[Raw process measurements](./bench/results/memory.json)

A UI that saves every fragment pays for the answer itself. The test only measures the case where the consumer can release each fragment.

## Browser footprint

`node bench/size.mjs` bundles just the named export as browser ESM with esbuild 0.28.2, target ES2022, minification enabled and gzip level 9. These are bundle sizes. The npm tarball also includes documentation, declarations, metadata and the license.

| Export | Minified bytes | Gzip bytes |
| --- | ---: | ---: |
| `createFieldStream` from `json-field-stream` | 3,608 | 1,678 |
| `JsonParser` from `@sapientpro/json-stream` | 37,054 | 11,086 |
| `jsonParser` from `stream-json/core/parser.js` | 16,734 | 5,368 |

The other libraries support more general parsing tasks. The size comparison excludes the adapters, application code and SDKs.

## Reproduce

Use Node 24 with the committed lockfile. Stop other CPU-intensive tasks first.

```sh
npm ci --ignore-scripts
npm run check
npm run benchmark
npm run benchmark -- --confirm
npm run benchmark:memory
node bench/size.mjs
node bench/tool-input.mjs
npm exec -- playwright install chromium firefox webkit
node bench/portable.mjs
node bench/graphic.mjs
```

For cross-runtime runs use `node bench/run.mjs --confirm --report` with each Node version, or `bun bench/run.mjs --confirm --report` with Bun. Copy `artifacts/confirm.json` before the next run. The tool input test writes `artifacts/tool-input.json` and uses the same Node command on each version. The graphic is generated from the stored results and bundle measurements. It is hosted on GitHub and excluded from the npm tarball.

Benchmark output goes to `artifacts/`. To inspect the correctness checks for any adapter on their own, run `node bench/time.mjs stream-json verify 0` with its package name.
