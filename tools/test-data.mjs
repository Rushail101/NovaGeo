import assert from 'node:assert/strict'
import { fetchAll } from '../src/fetchAll.js'
import { nextMonthStart } from '../src/dates.js'

// A stand-in for Supabase that never returns more than 1,000 rows
const server = n => () => ({ range: async (a, b) => ({ data: Array.from({ length: n }, (_, i) => i).slice(a, Math.min(b + 1, a + 1000)), error: null }) })
for (const n of [0, 1, 999, 1000, 1001, 2500]) assert.equal(new Set((await fetchAll(server(n))).data).size, n)
const bad = await fetchAll(() => ({ range: async () => ({ data: null, error: { message: 'denied' } }) }))
assert.equal(bad.error.message, 'denied')

assert.equal(nextMonthStart('2026-02'), '2026-03-01')
assert.equal(nextMonthStart('2026-06'), '2026-07-01')
assert.equal(nextMonthStart('2026-09'), '2026-10-01')
assert.equal(nextMonthStart('2026-12'), '2027-01-01')
console.log('data loading: all tests passed')
