import test from 'node:test'
import assert from 'node:assert/strict'
import {createFieldStream} from 'json-field-stream'

function read(path, parts) {
  let total = '', writes = 0
  const p = createFieldStream(path, x => {
    assert.ok(x && x.isWellFormed())
    assert.equal(++writes,1)
    total += x
  })
  for (const piece of parts) {
    writes = 0
    p.write(piece)
  }
  p.end()
  return total
}

const corpus = [
  [['answer'], '{"answer":"hello"}'],
  [['answer'], '{"answer":""}'],
  [[], ' "hello" '],
  [['a.b'], '{"a.b":"literal","a":{"b":"other"}}'],
  [['answer'], '{"x":"\\"answer\\":\\"xx", "ans\\u0077er":"a\\\\b\\/\\n\\r\\t\\f\\b\\"\\uD83C\\uDF1F"}'],
  [['result',1,'message'], JSON.stringify({result:[{message:'no'}, {message:'é 🌿👨‍👩‍👦 عربى 中文 " \\ \n'}, {message:'other'}]})],
  [['__proto__','constructor'], '{"__proto__":{"constructor":"ok"}}'],
  [[0,'',2], ' [ {"":[0, false, "x", null, -1.32e-3, true, [], {}]} ]\r\n'],
  [['a\nb','🔵'], '{"a\\nb":{"\\uD83D\\uDD35":"hi"}}'],
  [['answer'], '{"a":1,"a":2,"o":{"answer":"elsewhere"},"answer":"\\u0065\\u0301😀 \\u00c1"}'],
  [['0'], '{"0":"zero"}'],
  [['a'], JSON.stringify({a:('"\n\\á👩‍⚕️x\t'+'\\'.repeat(7)).repeat(29),tail:42})],
  [['v'], '{"v":"\\uD834' + '\uDD1E' + '\uD834' + '\\uDD1E"}'],
  [['answer'], '{"before":[true,null,false,-1,1e3],"answer":"\\u0041'+'\\\\\\n'.repeat(100)+'\\u0061","tail":true}']
]
test('all two-part cuts, including escapes, UTF-16 pairs and keys', () => {
  for (const [path,src] of corpus) {
    const expected = path.reduce((v,k)=>v[k],JSON.parse(src))
    for (let i=0;i<=src.length;i++) assert.equal(read(path,[src.slice(0,i),'',src.slice(i)]),expected)
    assert.equal(read(path,src.split('')),expected)
  }
})
test('streaming UTF-8 decode at every byte boundary',()=>{
  for (const [path,src] of corpus.filter(([,s])=>s.isWellFormed())) {
    const expected = path.reduce((v,k)=>v[k],JSON.parse(src))
    const b = new TextEncoder().encode(src)
    for (let i=0;i<=b.length;i++){
      const d=new TextDecoder('utf-8',{fatal:true})
      assert.equal(read(path,[d.decode(b.subarray(0,i),{stream:true}),d.decode(b.subarray(i))]),expected)
    }
  }
})
test('first text precedes the closing quote and the rest of the response',()=>{
  const parts=[]
  const p=createFieldStream('answer',x=>parts.push(x))
  p.write('{"answer":"ho')
  assert.deepEqual(parts,['ho'])
  p.write('la\\n!","metadata":[')
  assert.deepEqual(parts,['ho','la\n!'])
  p.write('1,2]}')
  p.end()
  assert.throws(()=>p.write(' '))
  assert.throws(()=>p.end())
})
test('a later failure invalidates a preview and seals the reader',()=>{
  let t=''
  const p=createFieldStream('answer',s=>{t+=s})
  p.write('{"answer":"uno"')
  assert.equal(t,'uno')
  assert.throws(()=>p.write(',"ans\\u0077er":"dos"}'),/Duplicate/)
  assert.throws(()=>p.write('}'),/closed/)
  assert.throws(()=>p.end(),/closed/)
  assert.equal(t,'uno')
})
test('checks every prefix, the selected type and the entire document',()=>{
  const src='{"answer":"ok","m":[1,true]}'
  for(let n=0;n<src.length;n++)assert.throws(()=>read('answer',[src.slice(0,n)]),SyntaxError)
  for(const s of ['{}','{"answer":42}','{"answer":"a","answer":"b"}','{"answer":"\\uD800"}','{"answer":"\\uDFFF"}',
    '{"answer":"a","b":[1,]}','{"answer":"a",}',src+'x','{"answer":"\\z"}','{"answer":"\\u0xx0"}',
    '{"answer":"\r"}','{"answer":"x","n":01}','{"answer":"x","n":truee}','{"answer":"x" "b":1}',
    '{"answer":"x","b":[}','[{"answer":"x"}]','{"answer":null}','{"answer":{}}',src+src]){
    for (const parts of [[s],s.split('')]) assert.throws(()=>read('answer',parts),SyntaxError)
  }
  assert.throws(()=>read(['a','b'],['{"a":{"b":"hi"},"a":{}}']),/Duplicate/)
  assert.throws(()=>read([0],['{"0":"no"}']),/Missing/)
  assert.throws(()=>read(['0'],['["no"]']),/Missing/)
  assert.throws(()=>read(['a','b'],['{"a":1,"a":{"b":"ok"}}']),/Duplicate/)
})
test('validates skipped scalar tokens and escapes regardless of the split',()=>{
  for(const raw of ['+1','-01','0.','1e','1e+','1e1e1','NaN','nul','a','nullz','True','false0','[}', '1 2',
    '{"bad":null,}','"\\u~fff"','"\\u00G0"','"\\u^fff"','"\\x00"','"\0"','null\u00a0','1:2','[]0','[1,,2]']){
    const s='{"a":"ok","v":'+raw+'}'
    for(let i=0;i<=s.length;i++)assert.throws(()=>read('a',[s.slice(0,i),s.slice(i)]),SyntaxError)
  }
})
test('bounds depth and scalar length without retaining long object keys',()=>{
  const doc = x=>'{"a":"ok","t":'+x+'}'
  assert.equal(read('a',[doc('2'.repeat(128))]),'ok')
  assert.equal(read('a',[doc('['.repeat(63)+'0'+']'.repeat(63))]),'ok')
  assert.equal(read('a',[doc('{"'+'z'.repeat(65536)+'":0}')]),'ok')
  for(const raw of ['['.repeat(64)+'0'+']'.repeat(64),'2'.repeat(129)]){
    for(const parts of [[doc(raw)],doc(raw).split('')])assert.throws(()=>read('a',parts),RangeError)
  }
  assert.throws(()=>createFieldStream(Array(65).fill(0),()=>{}),RangeError)
})
test('snapshots the path and rejects misuse, including reentrant callbacks',()=>{
  const route=['a']
  const p=createFieldStream(route,part=>{
    assert.equal(part,'x')
    assert.throws(()=>p.write('x'),/busy/)
    assert.throws(()=>p.end(),/busy/)
  })
  route[0]='b'
  p.write('{"a":"x"}')
  p.end()
  for (const arg of [0,null,['a',-1],[1.2],[Infinity],[{}],new Array(1)])assert.throws(()=>createFieldStream(arg,()=>{}),TypeError)
  assert.throws(()=>createFieldStream('foo'),TypeError)
  assert.throws(()=>createFieldStream('foo',()=>{}).write(Buffer.from('a')),TypeError)
  const failed=createFieldStream([],()=>{throw Error('sink failed')})
  assert.throws(()=>failed.write('"x"'),/sink failed/)
  assert.throws(()=>failed.end(),/closed/)
})
test('10,000 seeded inputs agree with JSON.parse at varied split sizes',()=>{
  let state=10945693
  const rnd = n => ((state = (Math.imul(state,1664525)+1013904223)>>>0) % n)
  for(let i=0;i<10000;i++){
    const answer=Array.from({length:1+rnd(256)},()=>['a','🐈','\n','\0','"','\\','中','{','ü','🚂','\t'][rnd(11)]).join('')
    const data={other:{answer},tags:[false,null,{},[],rnd(500)/100],o:[0,{answer}],answer:'wrong'}
    const s=JSON.stringify(data,null,rnd(4)), parts=[]
    for(let j=0;j<s.length;){const k=j+1+rnd(240);parts.push(s.slice(j,k));j=k}
    assert.equal(read(['o',1,'answer'],parts),answer)
  }
})

test('validate plain chunks, dense escapes and split scalars on both sides of the fast paths', () => {
  for (const n of [1, 8, 31, 32, 95, 96, 512, 65536, 65537]) {
    const data = '\\n'.repeat(Math.ceil(n / 2)).slice(0, n)
    const tail = n % 2 ? 't' : ''
    const parts = ['{"a":"', data, tail + '","n":3.5e', '-3}']
    assert.equal(read('a', parts), JSON.parse(parts.join('')).a)
    assert.throws(() => read('a', ['{"a":"', 'x'.repeat(n) + '\x01', '"}']), SyntaxError)
    assert.throws(() => read('a', ['{"a":"', data + tail + '\\x', '"}']), SyntaxError)
    assert.throws(() => read('a', ['{"a":"', data + tail + '","a":"x"}']), /Duplicate/)
  }
  for (const len of [127,128,129]) {
    const parts = ['{"a":"ok","m":{"a":1,"n":', '2'.repeat(len), ',"t":null}}']
    for (const input of [parts, [parts.join('')], parts.join('').split('')]) {
      if (len <= 128) assert.equal(read('a', input), 'ok')
      else assert.throws(()=>read('a',input), RangeError)
    }
  }
})

test('10,000 mutations of ignored data agree with JSON.parse', () => {
  let state = 0x32054b
  function random(n) {
    state = Math.imul(state, 1103515245) + 12345 >>> 0
    return (state >>> 5) % n
  }
  const sources = ['{"k":true,"a":-6.02e+23,"b":false,"list":["x","y"]}',
    '[1,null,{"key":"\\\\\\t\\u00ff","q":[2.3,1e2]}]', '{"k":9.5,"l":true,"t":"u","m":null}']
  const changes = 'u041eE\\"+-[]{}:n.,ftr \t\n\0@\r'
  for (let i=0; i<10000; i++) {
    const value = sources[random(sources.length)]
    const at = random(value.length + 1)
    const inserted = random(3) ? changes[random(changes.length)] : ''
    const mutated = value.slice(0,at) + inserted + value.slice(at + random(3))
    const json = '{"a":"ok","ignored":' + mutated + '}'
    const cut = random(json.length + 1)
    const parts = [json.slice(0,cut), json.slice(cut)]
    let valid = true
    try { JSON.parse(json) } catch { valid = false }
    if (valid) assert.equal(read('a',parts),'ok',json)
    else assert.throws(() => read('a',parts),SyntaxError,json)
  }
})
