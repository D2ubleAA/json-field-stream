import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { buildSync } from 'esbuild'

const cli = process.env.npm_execpath
if (!cli) throw Error('Run this with npm run test:pack')
const npm = (cwd, ...args) => execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
mkdirSync('artifacts', { recursive: true })
const [packed] = JSON.parse(npm('.', 'pack', '--json', '--ignore-scripts', '--pack-destination=artifacts'))
assert.deepEqual(packed.files.map(f => f.path).sort(), ['LICENSE', 'README.md', 'index.d.ts', 'index.js', 'package.json'])
const tarball = resolve('artifacts', packed.filename)
const consumer = mkdtempSync(join(tmpdir(), 'json-field-stream-'))
try {
  writeFileSync(join(consumer, 'package.json'), '{"private":true,"type":"module"}')
  npm(consumer, 'install', '--offline', '--ignore-scripts', '--no-fund', '--no-audit', tarball)
  const root = join(consumer, 'node_modules', packed.name)
  const manifest = JSON.parse(readFileSync(join(root, 'package.json')))
  assert.equal(manifest.license, 'ISC')
  for (const key of ['dependencies', 'peerDependencies', 'optionalDependencies', 'bundledDependencies'])
    assert.equal(Object.keys(manifest[key] ?? {}).length, 0)
  assert.deepEqual(readdirSync(join(consumer, 'node_modules')).filter(f => !f.startsWith('.')), [packed.name])
  for (const file of ['index.js', 'index.d.ts', 'LICENSE', 'README.md'])
    assert.deepEqual(readFileSync(file), readFileSync(join(root, file)))
  copyFileSync('test/reader.test.mjs', join(consumer, 'reader.test.mjs'))
  copyFileSync('test/types.ts', join(consumer, 'types.ts'))
  execFileSync(process.execPath, ['--test', 'reader.test.mjs'], { cwd: consumer, stdio: 'inherit' })
  execFileSync(process.execPath, ['-e',
    'const { createFieldStream } = require("json-field-stream"); createFieldStream([], () => {}).write("\\"ok\\"")'
  ], { cwd: consumer, stdio: 'inherit' })
  const tsconfig = JSON.parse(readFileSync('tsconfig.json'))
  tsconfig.include = ['types.ts']
  writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify(tsconfig))
  execFileSync(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '-p', consumer], { stdio: 'inherit' })
  const [file] = buildSync({
    entryPoints: [join(root, 'index.js')], format: 'esm', bundle: true, minify: true,
    platform: 'browser', target: 'es2022', write: false
  }).outputFiles
  const size = { tarball: packed.size, unpacked: packed.unpackedSize,
    minified: file.contents.length, gzip: gzipSync(file.contents, { level: 9 }).length }
  console.log(packed.filename, size, packed.integrity)
  assert.ok(size.gzip <= 1800, 'Browser bundle exceeds the gzip budget')
  if (process.argv.includes('--live')) {
    const sdks = ['openai', '@anthropic-ai/sdk'].map(name => name + '@' + manifest.devDependencies[name])
    npm(consumer, 'install', '--ignore-scripts', '--no-fund', '--no-audit', '--save-dev', ...sdks)
    for (const dir of ['examples', 'integration']) mkdirSync(join(consumer, dir))
    for (const file of ['examples/chat.mjs', 'examples/editor.mjs', 'integration/live.mjs', 'integration/sdk.test.mjs'])
      copyFileSync(file, join(consumer, file))
    execFileSync(process.execPath, ['--test', 'integration/sdk.test.mjs'], { cwd: consumer, stdio: 'inherit' })
    execFileSync(process.execPath, ['integration/live.mjs'], { cwd: consumer, stdio: 'inherit' })
  }
} finally {
  if (dirname(consumer) !== resolve(tmpdir())) throw Error('Unexpected temporary directory')
  rmSync(consumer, { recursive: true, force: true })
}
