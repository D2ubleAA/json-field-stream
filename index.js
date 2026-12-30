// A stack frame tracks the next token and whether its route still matches.
// We never build the object, including when a key is "__proto__".
const VALUE = 0, EMPTY = 1, KEY = 2, COLON = 3, AFTER = 4
const NAME = 1, TEXT = 2, SKIP = 3
const ordinary = /[^"\\\x00-\x1f]*/y
const control = /[\x00-\x1f]/
const special = /["\\\x00-\x1f]/
// Jump from the first colon to the last reachable colon in a compact object.
const members = /"[^"\\\x00-\x1f]*":(?:(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|"[^"\\\x00-\x1f]*"),"[^"\\\x00-\x1f]*":)*/y
const atom = /(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?=[,\]}\x20\t\r\n])|[a-zE0-9+.-]+$/y

function frame(end, key, match) {
  return { end, next: end ? EMPTY : VALUE, key, index: 0, match, seen: false }
}

export function createFieldStream(path, onText) {
  if (Array.isArray(path) && path.length > 64) throw new RangeError('Depth exceeds 64 levels')
  const keys = typeof path === 'string' ? [path] : Array.isArray(path) && [...path]
  if (!keys || !keys.every(k => typeof k === 'string' || (Number.isSafeInteger(k) && k >= 0)))
    throw new TypeError('Invalid path')
  if (typeof onText !== 'function') throw new TypeError('Expected a callback')

  const stack = []
  let active = frame(0, undefined, true)
  let mode = 0, escape = 0, hex = 0, token = '', keyPos = 0
  let pending = '', found = false, closed = false

  function fail() {
    throw new SyntaxError('Invalid JSON')
  }

  // A scalar is final only after a delimiter. A subsequent chunk might
  // turn 1 into 1.2e-3. Bound the unfinished token across writes.
  function scalar(s, start) {
    atom.lastIndex = start
    if (!atom.test(s)) fail()
    const end = atom.lastIndex
    if (end - start > 128) throw new RangeError('Scalar exceeds 128 characters')
    token = end === s.length ? s.slice(start) : ''
    return end
  }

  function write(s) {
    if (closed) throw new Error('Reader closed or busy')
    closed = true
    if (typeof s !== 'string') throw new TypeError('Expected a string chunk')
    // Forward whole pieces of plain text without slicing or building a rope.
    // Leave the reader closed if parsing or the consumer throws.
    if (mode === TEXT && !escape && !pending && s.length &&
        (s.length < 32 ? !special.test(s) : !s.includes('\\') && !s.includes('"') && !control.test(s)) &&
        s.isWellFormed()) {
      onText(s)
    } else scan(s)
    closed = false
  }

  function scan(s) {
    let ctx = active, i = 0, out = pending
    pending = ''

    if (token) {
      const prefix = token.length
      i = scalar(token + s.slice(0, 129), 0) - prefix
      if (token) return
    }

    // Let the native decoder handle dense runs of escapes inside a string.
    // An odd trailing backslash belongs to the next write.
    if (mode === TEXT && escape <= 1 && s.length >= 96 && s.length <= 65536 && s.slice(0, 20).includes('\\')) {
      const piece = escape ? '\\' + s : s
      let tail = piece.length
      while (piece.charCodeAt(tail - 1) === 92) tail--
      const next = (piece.length - tail) & 1
      try {
        out += JSON.parse('"' + (next ? piece.slice(0, -1) : piece) + '"')
        i = s.length
        escape = next
      } catch {
        // Could include a closing quote or a partial Unicode escape. Scan normally.
      }
    }

    while (i < s.length) {
      if (mode) {
        const start = i
        if (!escape) {
          while (i < s.length) {
            const ch = s.charCodeAt(i)
            if (ch === 34 || ch === 92 || ch < 32) break
            if (++i === start + 8 && s.length - i > 16) {
              ordinary.lastIndex = i
              ordinary.test(s)
              i = ordinary.lastIndex
              break
            }
          }
          if (i > start) {
            if (mode === TEXT) out += s.slice(start, i)
            else if (mode === NAME && keyPos >= 0) {
              const part = s.slice(start, i)
              keyPos = ctx.key.startsWith(part, keyPos) ? keyPos + part.length : -1
            }
          }
          if (i === s.length) break
          const c = s.charCodeAt(i++)
          if (c === 34) {
            if (mode === NAME) {
              ctx.match = keyPos === ctx.key.length
              if (ctx.match) {
                if (ctx.seen) throw new SyntaxError('Duplicate key on selected path')
                ctx.seen = true
              }
            } else if (mode === TEXT) found = true
            mode = 0
            continue
          }
          if (c !== 92) fail()
          escape = 1
          if (i === s.length) break
        }
        let c = s.charCodeAt(i++)
        if (escape === 1) {
          if (c === 117) {
            escape = 5
            hex = 0
            continue
          }
          if (c === 110) c = 10
          else if (c === 116) c = 9
          else if (c === 114) c = 13
          else if (c === 98) c = 8
          else if (c === 102) c = 12
          else if (c !== 34 && c !== 92 && c !== 47) fail()
        } else {
          let digit = c - 48
          if (digit < 0 || digit > 9) {
            digit = (c | 32) - 87
            if (digit < 10 || digit > 15) fail()
          }
          hex = hex * 16 + digit
          if (--escape !== 1) continue
          c = hex
        }
        escape = 0
        if (mode === TEXT) out += String.fromCharCode(c)
        else if (mode === NAME && keyPos >= 0) keyPos = ctx.key.charCodeAt(keyPos) === c ? keyPos + 1 : -1
        continue
      }

      const c = s.charCodeAt(i++)
      if (c === 32 || c === 10 || c === 13 || c === 9) continue
      if (c === 125 || c === 93) {
        if (ctx.end !== c || (ctx.next !== AFTER && ctx.next !== EMPTY)) fail()
        ctx = stack.pop()
      } else if (ctx.next === AFTER) {
        if (!ctx.end || c !== 44) fail()
        ctx.next = ctx.end === 125 ? KEY : VALUE
      } else if (ctx.next === COLON) {
        if (c !== 58) fail()
        ctx.next = VALUE
      } else if (ctx.next === KEY || (ctx.next === EMPTY && ctx.end === 125)) {
        if (c !== 34) fail()
        // All skipped scalars must fit the same limit as the regular scanner.
        if (ctx.key === undefined && s.length - i <= 128) {
          members.lastIndex = i - 1
          if (members.test(s)) {
            i = members.lastIndex
            ctx.next = VALUE
            continue
          }
        }
        ctx.next = COLON
        keyPos = 0
        mode = typeof ctx.key === 'string' ? NAME : SKIP
      } else {
        const match = ctx.end === 93 ? ctx.index++ === ctx.key : ctx.match
        ctx.next = AFTER
        const picked = match && stack.length === keys.length
        if (picked && c !== 34) throw new SyntaxError('Expected a string field')
        if (c === 123 || c === 91) {
          if (stack.length === 64) throw new RangeError('Depth exceeds 64 levels')
          const key = match ? keys[stack.length] : undefined
          stack.push(ctx)
          ctx = frame(c === 123 ? 125 : 93, key, false)
        } else if (c === 34) mode = picked ? TEXT : SKIP
        else i = scalar(s, i - 1)
      }
    }

    active = ctx
    if (out) {
      const last = out.charCodeAt(out.length - 1)
      if (last >= 0xd800 && last <= 0xdbff && !found) {
        pending = out[out.length - 1]
        out = out.slice(0, -1)
      }
      if (!out.isWellFormed()) throw new SyntaxError('Unpaired surrogate')
      if (out) onText(out)
    }
  }

  function end() {
    if (closed) throw new Error('Reader closed or busy')
    closed = true
    if (mode || stack.length || active.next !== AFTER || token) throw new SyntaxError('Incomplete JSON')
    if (!found) throw new SyntaxError('Missing field')
  }

  return { write, end }
}
