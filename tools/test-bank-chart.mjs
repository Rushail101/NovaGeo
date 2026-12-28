import assert from 'node:assert/strict'
import { dailyBalances, since } from '../src/bankSeries.js'
const tx = [{ date: '2026-10-05', debit: 300 }, { date: '2026-10-01', credit: 1000 }, { txn_date: '2026-10-05', credit: 50 }, { date: '2026-11-01', debit: 900 }, { date: null, credit: 10 }]
const s = dailyBalances(tx)
assert.deepEqual(s, [{ date: '2026-10-01', balance: 1010 }, { date: '2026-10-05', balance: 760 }, { date: '2026-11-01', balance: -140 }])
assert.equal(s.at(-1).balance, tx.reduce((a, t) => a + (t.credit || 0) - (t.debit || 0), 0)) // same as the Bank Balance card
assert.deepEqual(since(s, '2026-10-20'), [{ date: '2026-10-20', balance: 760 }, s[2]])
assert.deepEqual(since(s, '2026-12-01'), [{ date: '2026-12-01', balance: -140 }])
assert.equal(since(s, '2026-01-01'), s); assert.deepEqual(dailyBalances([]), [])
console.log('bank chart: all tests passed')
