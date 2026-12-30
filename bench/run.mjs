import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { cpus, release } from 'node:os'
import { fixtures } from './fixtures.mjs'
import { names } from './readers.mjs'

// A shared CI runner reports rankings. Invalid or missing results still fail the run.
const report = process.argv.includes('--report')
const fast = process.argv.includes('--fast')
const confirm = process.argv.includes('--confirm')
const readers = fast ? names.slice(0, 3) : confirm ? [names[0], '@sapientpro/json-stream', 'stream-json'] : names
const cycles = fast ? 1 : confirm ? 5 : 3
const lock = JSON.parse(readFileSync('package-lock.json'))
const versions = Object.fromEntries(readers.map((name,i) => [name,lock.packages[i ? 'node_modules/'+name : ''].version]))
const cases = fixtures().map(({id, json, chunks}) => ({id, bytes:Buffer.byteLength(json), chunks:chunks.length}))
const result = {
  ...(process.versions.bun ? {bun:process.versions.bun} : {}),
  node:process.version, v8:process.versions.v8, cpu:cpus()[0].model.trim(), os:process.platform,
  osRelease:release(), sourceSHA256:createHash('sha256').update(readFileSync('index.js')).digest('hex'),
  date:new Date().toISOString(), versions, cases, runs:[]
}
const median = xs => xs.toSorted((a,b) => a-b)[Math.floor(xs.length / 2)]
mkdirSync('artifacts',{recursive:true})
const file = fast ? 'artifacts/quick.json' : confirm ? 'artifacts/confirm.json' : 'artifacts/timings.json'
for (let cycle=0; cycle<cycles; cycle++) {
  for (let i=0; i<readers.length; i++) {
    const name=readers[(cycle*(confirm ? 2 : 5) + i) % readers.length]
    const rows = JSON.parse(execFileSync(process.execPath, ['bench/time.mjs', name, fast ? 'fast' : confirm ? 'confirm' : 'full', cycle],
      {encoding:'utf8',timeout:240000}).trim().split('\n').at(-1))
    result.runs.push({name,cycle,rows})
    writeFileSync(file, JSON.stringify(result,null,2)+'\n')
    console.log(cycle+1, name, rows.filter(x=>x.samples).length, 'verified cases')
  }
}
let pass=true
result.summary=cases.map(({id}) => {
  const ms={}
  for (const name of readers) {
    const rows=result.runs.filter(r=>r.name===name).map(r=>r.rows.find(x=>x.id===id))
    for (const r of rows) if (!r.samples) {
      console.error(name,id,r.error)
      pass=false
    }
    ms[name]=rows.every(x=>x.samples) ? median(rows.map(r=>median(r.samples))) : null
  }
  const nearest=readers.slice(1).filter(n=>ms[n]!=null).sort((a,b)=>ms[a]-ms[b])[0]
  const ratio=ms[nearest]/ms[readers[0]]
  if (!report && !(ratio>1)) pass=false
  console.log(id.padEnd(14),ms[readers[0]]?.toFixed(6),nearest,ms[nearest]?.toFixed(6),ratio.toFixed(2)+'x')
  return {id, ms, nearest, ratio}
})
writeFileSync(file,JSON.stringify(result,null,2)+'\n')
if (!pass)process.exitCode=1
