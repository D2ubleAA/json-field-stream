// The first five cases reproduce the workloads used to decide whether to build this.
const lines = {
  plain: 'abcdef0123456789',
  escape: 'ab"cd\nxy\\dev\twx',
  markdown: '## Resumen 🌿\n\n| Sitio | Precio |\n| --- | ---: |\n| Alcalá | 50 € |\n\n**Atención** al "precio" final y al tren.\n\n',
  code: 'export const routes = ["/es", "/de", "/jp"]\n// Añadir la ruta de Tokio 東京\nconst path = "C:\\\\tmp"\n',
  unicode: '¡Hola! 你好 🌻 café e\u0301 한국어 日本語 العربية ',
}
const cases = [
  ['plain', 64, 16], ['escape', 32, 16], ['markdown', 32, 16], ['code', 32, 16],
  ['markdown', 32, 256], ['plain', 64, 1024], ['unicode', 8, 7],
  ['escape', 16, 512], ['code', 16, 128], ['plain', 4, 1],
  ['skip', 64, 64], ['small', 0, 12], ['records', 4, 47],
]
export function fixtures(raw = false) {
  return cases.map(([kind, kib, width]) => {
    const n = kib * 1024
    const unit = lines[kind] || lines.plain
    let answer = unit.repeat(Math.ceil(n / unit.length)).slice(0, n).toWellFormed()
    let json = '{"answer":' + JSON.stringify(answer) + ',"meta":[true,1.3e+2,null]}'
    if (kind === 'markdown' || kind === 'code')
      json = JSON.stringify({id:'m1',meta:{rating:0.91,answer:'oculto'},answer,sources:[{url:'https://example.org/1',pages:[1,2]}, {url:'https://example.org/2',pages:[3]}]})
    if (kind === 'skip') {
      json = JSON.stringify({unrelated:answer,answer:'selected',other:answer})
      answer = 'selected'
    }
    if (kind === 'small') {
      answer = 'Take bus 12 to Main Street, then walk north for two blocks.'
      json = JSON.stringify({id:42, answer, refs:[1,2,3]})
    }
    if (kind === 'records') {
      const records = Array.from({length:64},(_,i)=>({id:i,price:i*2.7,active:i%3===0,tags:['A','B']}))
      json = JSON.stringify({records,answer,more:records})
    }
    const chunks=[]
    for (let i=0; i<json.length; ) {
      let end = i + width
      // Transport decoders hand out complete characters. Keep the nominal split
      // for a separate, deliberately hostile UTF-16 boundary test.
      if (!raw && (json.charCodeAt(end-1) & 0xfc00) === 0xd800) end++
      chunks.push(json.slice(i,end))
      i = end
    }
    return {id:kind+'-'+width,json,answer,chunks}
  })
}
