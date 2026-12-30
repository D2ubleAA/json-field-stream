import { appendFileSync, readFileSync } from 'node:fs'

const { runs, ...metadata } = JSON.parse(readFileSync('artifacts/confirm.json'))
const names = Object.keys(metadata.versions)
const lines = [
  '### Time to preview one field, in µs per document',
  '',
  [metadata.os, metadata.cpu, metadata.node].join(' · '),
  '',
  '| Case | ' + names.join(' | ') + ' |',
  '| --- | ' + names.map(() => '---:').join(' | ') + ' |',
  ...metadata.summary.map(({ id, ms }) =>
    '| ' + id + ' | ' + names.map(n => (ms[n] * 1000).toFixed(3)).join(' | ') + ' |'),
  '',
  'Medians of five process medians. A shared runner can introduce noise.',
  ''
]
console.log(lines.join('\n'))
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'))
  // Keep the measurements readable without an authenticated artifact download.
  console.log('RUN_METADATA ' + JSON.stringify(metadata))
  for (const run of runs) console.log('RUN_SAMPLES ' + JSON.stringify(run))
}
