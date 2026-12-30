// Each adapter emits just the newly available text from the same top-level field.
export const names = ['json-field-stream', '@sapientpro/json-stream', 'vectorjson',
  '@cacheplane/partial-json', 'jsonriver', 'jsiphon', 'llm-json-stream',
  '@ferrow/streaming-json-parser', '@streamparser/json', 'partial-json',
  'stream-json', '@cacheplane/json-stream']

async function* source(chunks) { yield* chunks }

function suffix(emit) {
  let n = 0
  return value => {
    if (typeof value === 'string' && value.length > n) {
      emit(value.slice(n))
      n = value.length
    }
  }
}

export async function reader(name) {
  if (!names.includes(name)) throw new Error('Unknown reader')
  const lib = await import(name === 'stream-json' ? 'stream-json/parser.js' : name)
  switch (name) {
    case 'json-field-stream': return (chunks, emit) => {
      const p = lib.createFieldStream('answer', emit)
      for (const chunk of chunks) p.write(chunk)
      p.end()
    }
    case '@sapientpro/json-stream': return (chunks, emit) => {
      const p = new lib.JsonParser()
      p.onString(['answer'], emit)
      for (const chunk of chunks) p.write(chunk)
      p.end()
    }
    case 'vectorjson': return (chunks, emit) => {
      const p = lib.createEventParser()
      p.onDelta('answer', e => emit(e.value))
      try {
        for (const chunk of chunks) if (p.feed(chunk) === 'error') throw Error('Parse error')
      } finally { p.destroy() }
    }
    case '@cacheplane/partial-json': return (chunks, emit) => {
      const p = lib.createPartialJsonParser()
      function flush(events) {
        for (const e of events) if (e.delta && e.node.key === 'answer' && e.node.parent === p.root) emit(e.delta)
      }
      for (const chunk of chunks) flush(p.push(chunk))
      flush(p.finish())
    }
    case 'jsonriver': return async (chunks, emit) => {
      const append = suffix(emit)
      for await (const obj of lib.parse(source(chunks))) append(obj?.answer)
    }
    case 'jsiphon': return async (chunks, emit) => {
      const p = new lib.Jsiphon({ stream: source(chunks) })
      for await (const obj of p) {
        const part = obj[lib.META].delta?.answer
        if (part) emit(part)
      }
    }
    case 'llm-json-stream': return async (chunks, emit) => {
      const p = lib.JsonStream.parse(source(chunks))
      for await (const part of p.get('answer')) emit(part)
    }
    case '@ferrow/streaming-json-parser': return (chunks, emit) => {
      const p = new lib.StreamingJsonParser({strict:true})
      p.onValue('answer', suffix(emit))
      for (const chunk of chunks) p.feed(chunk)
    }
    case '@streamparser/json': return (chunks, emit) => {
      const p = new lib.JSONParser({paths:['$.answer'],emitPartialTokens:true,emitPartialValues:true})
      const append = suffix(emit)
      p.onValue = e => append(e.value)
      for (const chunk of chunks) p.write(chunk)
      if (!p.isEnded) p.end()
    }
    case 'stream-json': {
      const { none, getManyValues } = await import('stream-chain/core')
      return (chunks, emit) => {
        const p = lib.jsonParser({ packStrings:false, streamKeys:false, packNumbers:false, streamNumbers:false })
        let depth = 0, selected = false
        function process(tokens) {
          if (tokens === none) return
          for (const t of getManyValues(tokens)) {
            switch (t.name) {
              case 'startObject': case 'startArray': depth++; break
              case 'endObject': case 'endArray': depth--; break
              case 'keyValue': selected = depth === 1 && t.value === 'answer'; break
              case 'stringChunk': if (selected && depth === 1) emit(t.value)
            }
          }
        }
        for (const chunk of chunks) process(p(chunk))
        process(p(none))
      }
    }
    case '@cacheplane/json-stream': return (chunks, emit) => {
      let state = lib.create()
      const append = suffix(emit)
      for (const chunk of chunks) {
        state = lib.push(state, chunk)
        append(state.nodes[state.rootId]?.value?.answer)
      }
      state = lib.finish(state)
      if (state.error) throw Error(state.error.message)
      append(state.nodes[state.rootId]?.value?.answer)
    }
    case 'partial-json': return (chunks, emit) => {
      let all = ''
      const append = suffix(emit)
      for (const chunk of chunks) {
        all += chunk
        append(lib.parse(all)?.answer)
      }
    }
  }
}
