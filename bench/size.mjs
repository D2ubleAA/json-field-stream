import { buildSync, version } from 'esbuild'
import { gzipSync } from 'node:zlib'

console.log('esbuild', version, 'browser ES2022, bytes')
for (const [moduleName, symbol] of [
  ['json-field-stream', 'createFieldStream'],
  ['@sapientpro/json-stream', 'JsonParser'],
  ['stream-json/core/parser.js', 'jsonParser']
]) {
  const [file] = buildSync({
    stdin: { contents: 'export { ' + symbol + ' } from "' + moduleName + '"', resolveDir: process.cwd() },
    format: 'esm', bundle: true, minify: true, target: 'es2022', platform: 'browser', write: false
  }).outputFiles
  console.log(moduleName, { minified: file.contents.length, gzip: gzipSync(file.contents, { level: 9 }).length })
}
