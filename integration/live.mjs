// Opt in to a loopback server that implements both APIs. No cloud requests or real keys.
import assert from 'node:assert/strict'
import OpenAI from 'openai'
import Anthropic from '@anthropic-ai/sdk'
import { previewChat } from '../examples/chat.mjs'
import { previewEditor, previewSource } from '../examples/editor.mjs'

const port = Number(process.env.LOCAL_LLM_PORT || 1234)
assert.ok(Number.isInteger(port) && port > 0 && port < 65536)
const baseURL = 'http://127.0.0.1:' + port
const local = { apiKey:'local', maxRetries:0, timeout:120000,
  fetch(input, options) {
    assert.equal(new URL(input.url ?? input).origin, baseURL)
    return fetch(input, {...options,redirect:'error'})
  }
}
const openai = new OpenAI({...local,baseURL:baseURL+'/v1'})
const anthropic = new Anthropic({...local,baseURL, authToken:null})
const model = process.env.LOCAL_LLM_MODEL
if (!model) throw Error('Set LOCAL_LLM_MODEL to a loaded local model')
const params = {model,stream:true,temperature:0,max_tokens:1536}
const chat = async () => openai.chat.completions.create({
  ...params,
  response_format:{type:'json_schema',json_schema:{name:'reply',strict:true,schema:{
    type:'object',properties:{answer:{type:'string'},sources:{type:'array',items:{type:'string'}}},
    required:['answer','sources'],additionalProperties:false
  }}},
  messages:[{role:'user',content:'Write a JSON object with answer first, then sources. In answer explain how to sort train departure times in two short sentences, in Spanish. In sources put two example labels, no URLs. /no_think'}]
})
const editor = async () => anthropic.messages.create({
  ...params,tool_choice:{type:'any'},
  tools:[{name:'show_code',eager_input_streaming:true,description:'Display source text without running it.',
    input_schema:{type:'object',properties:{content:{type:'string'},language:{type:'string'}},
      required:['content','language'],additionalProperties:false}}],
  messages:[{role:'user',content:'Call show_code once. Supply content first, then language. Write a short JavaScript function that formats a train timetable, with a comment, two lines of code and a string in quotes. /no_think'}]
})
const source = async () => anthropic.messages.create({
  ...params,
  system:'Return only a raw JSON object beginning with { and ending with }. Never use Markdown fences. /no_think',
  messages:[{role:'user',content:'Write a JSON object with two string properties. The first is content, a JavaScript function named timetable that formats train departure times. Include a short comment, at least three lines of code, and a quoted string. Then add language, set to JavaScript. Only JSON. /no_think'}]
})
async function trial(name, start, preview, pick, key) {
  const begin=performance.now()
  const events=await start()
  let raw='', text='', chunks=0, callbacks=0, first=0, firstAt, lastAt, done=false
  async function* observe() {
    for await(const e of events) {
      const chunk=pick(e)
      if(chunk) {
        chunks++
        raw+=chunk
        lastAt=performance.now()
      }
      yield e
    }
    done=true
  }
  await preview(observe(), part=>{
    assert.equal(done,false)
    assert.ok(part.isWellFormed())
    if(!first){first=chunks;firstAt=performance.now()}
    text+=part
    callbacks++
  })
  // Buffering here gives the test an independent oracle. The preview readers
  // can run without this copy when a product only displays the selected field.
  const final = JSON.parse(raw)
  assert.ok(text && text === final[key], 'Different field output')
  if (name === 'chat') {
    assert.ok(Array.isArray(final.sources) && final.sources.length > 0)
    assert.ok(final.sources.every(source => typeof source === 'string'))
  } else {
    assert.ok(typeof final.language === 'string' && final.language.length > 0)
    assert.ok(text.includes('\n'), 'Expected multiline code')
  }
  const result={name,chunks,callbacks,characters:text.length,first,firstMs:Math.round(firstAt-begin),
    leadMs:Math.max(0, Math.round(lastAt-firstAt)),exact:true,
    ...(name === 'chat' ? {sources:final.sources.length} : {lines:text.split('\n').length})}
  console.log(JSON.stringify(result))
  if (name === 'tool' && chunks === 1) console.log('Tool arguments arrived in one piece. Only final value verified.')
  else assert.ok(first < chunks, 'The endpoint buffered all field text until the last delta')
}
const failures=[]
for(const check of [
  ['chat',chat,previewChat,e=>e.choices[0]?.delta?.content,'answer'],
  ['editor',source,previewSource,e=>e.delta?.text,'content'],
  ['tool',editor,previewEditor,e=>e.delta?.partial_json,'content']
]) {
  if (process.argv.length>2 && !process.argv.includes(check[0])) continue
  try {await trial(...check)} catch(e) {failures.push(check[0]); console.error(check[0], e.message.slice(0,350))}
}
if(failures.length)process.exitCode=1
