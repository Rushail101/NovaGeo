import assert from 'node:assert/strict'
import { onceFetch } from '../src/once.js'
let n = 0; const f = onceFetch(async () => { n++; await new Promise(r => setTimeout(r, 20)); return new Response(JSON.stringify({ n }), { status: n === 3 ? 500 : 201 }) }, 60)
const U = 'https://x/rest/v1/purchases', post = (b, u = U) => f(u, { method: 'POST', body: b })
const [a, b] = await Promise.all([post('1'), post('1')]); assert.equal(n, 1); assert.deepEqual(await a.json(), await b.json()) // double tap saves once
await post('2'); assert.equal(n, 2)
await post('3'); await post('3'); assert.equal(n, 4) // a failed save can be tried again
await new Promise(r => setTimeout(r, 120)); await post('1'); assert.equal(n, 5) // the same entry again later is allowed
await Promise.all([post('9', 'https://x/rest/v1/rpc/next'), post('9', 'https://x/rest/v1/rpc/next')]); assert.equal(n, 7) // number series are never shared
console.log('double tap: all tests passed')
