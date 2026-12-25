// Compares one function in JavaScript, Rust and Blood. Median of 15 rounds, order rotated.
import { readFileSync } from 'node:fs'
import { cpus } from 'node:os'
const [rustFile, bloodFile] = process.argv.slice(2)
const load = (file) => {
  const bytes = readFileSync(file), t = performance.now()
  const module = new WebAssembly.Module(bytes), e = new WebAssembly.Instance(module, {}).exports
  e.__wasm_call_ctors?.()
  return { e, size: bytes.length, imports: WebAssembly.Module.imports(module).length, ready: performance.now() - t }
}
const rust = load(rustFile), blood = load(bloodFile), R = rust.e, B = blood.e
const enc = new TextEncoder(), dec = new TextDecoder()
const bi = B.blood_alloc(65536, 16) >>> 0, bo = B.blood_alloc(65536, 16) >>> 0
const js = {
  add: (a, b) => a + b,
  upper: (s) => s.toUpperCase(),
  collatz(limit) {
    let total = 0
    for (let start = 1; start < limit; start++)
      for (let n = start; n !== 1; total++) n = n % 2 === 0 ? n / 2 : 3 * n + 1
    return total
  },
}
const sides = {
  js,
  rust: { add: (a, b) => R.add(a, b) >>> 0, collatz: (n) => R.collatz(n) >>> 0,
    upper(s) { const { written } = enc.encodeInto(s, new Uint8Array(R.memory.buffer, R.input(), 65536)); R.upper(written); return dec.decode(new Uint8Array(R.memory.buffer, R.output(), written)) } },
  blood: { add: (a, b) => B.lab_add(a, b) >>> 0, collatz: (n) => B.lab_collatz(n) >>> 0,
    upper(s) { const { written } = enc.encodeInto(s, new Uint8Array(B.memory.buffer, bi, 65536)); B.lab_upper(bi, written, bo, 65536); return dec.decode(new Uint8Array(B.memory.buffer, bo, written)) } },
}
const line = 'the quick brown fox jumps over the lazy dog', page = (line + ' ').repeat(1400)
const jobs = {
  'one million additions, one trip each': (s) => { let t = 0; for (let i = 0; i < 1e6; i++) t = s.add(t, i & 1); return t },
  'upper-case a 43-letter line, 20,000 times': (s) => { let n = 0; for (let i = 0; i < 2e4; i++) n += s.upper(line).length; return n },
  'upper-case a 61,600-letter page, 200 times': (s) => { let n = 0; for (let i = 0; i < 200; i++) n += s.upper(page).length; return n },
  'collatz below 100,000, one trip': (s) => s.collatz(1e5),
}
const names = Object.keys(sides), out = {}
for (const [job, run] of Object.entries(jobs)) {
  const first = {}, times = { js: [], rust: [], blood: [] }, answers = new Set()
  for (const n of names) { const t = performance.now(); answers.add(run(sides[n])); first[n] = +(performance.now() - t).toFixed(2) }
  for (let r = 0; r < 15; r++) for (let k = 0; k < 3; k++) {
    const n = names[(k + r) % 3], t = performance.now(); answers.add(run(sides[n])); times[n].push(performance.now() - t)
  }
  if (answers.size !== 1) throw new Error(`${job}: the answers differ: ${[...answers]}`)
  out[job] = { answer: [...answers][0], firstMs: first, medianMs: Object.fromEntries(names.map((n) => [n, +times[n].sort((a, b) => a - b)[7].toFixed(2)])) }
}
console.log(JSON.stringify({ node: process.version, cpu: cpus()[0].model, modules: Object.fromEntries([['rust', rust], ['blood', blood]].map(([n, m]) => [n, { bytes: m.size, imports: m.imports, readyMs: +m.ready.toFixed(2) }])), out }, null, 1))
