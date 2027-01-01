import assert from 'node:assert/strict'
import { matchPlant, uninvoiced, readCode, sameFirm, billedKg } from '../src/plantMatch.js'
const P = (id, invoiceNo, quantityMT, x = {}) => ({ id, supplierId: 1, supplierName: 'SSR Minerals Pvt Ltd', date: '2026-11-01', invoiceNo, quantityMT, ratePerMT: 1000, gstPct: 5, weightCredit: 0, ...x })
const T = (id, invoice, net, x = {}) => ({ id, supplier: 'SSR', date: '2026-11-02', vehicle: 'TS08UJ1113', invoice, net, billed: null, ...x })
assert.ok(sameFirm('SSR', 'M/s. SSR Minerals')); assert.ok(sameFirm('Sharma Quartz Co', 'sharma quartz')); assert.ok(!sameFirm('SSR', 'SR')); assert.ok(!sameFirm('', ''))
const purchases = [P(1, 'A-1', 27), P(2, 'a 2', 52), P(3, 'A3', 26.05), P(4, "A4", 25), P(5, '', 25.9, { date: '2026-11-10' }), P(6, 'A6', 30, { weightStatus: 'settled', weightCredit: 1050 }), P(7, 'OLD', 20, { date: '2026-01-01' })]
const trucks = [T('t1', 'A1', 26000), T('t2', 'A2', 26000, { billed: 52000 }), T('t3', 'A2', 25500, { billed: 52000 }), T('t4', 'A3', 26000), T('t5', '', 26400), T('t6', 'A6', 29000), T('t7', '', 25900, { date: '2026-11-11' }), T('t8', 'N9', 26000, { billed: 26500 }), T('t9', 'N9', 26000), T('t10', 'A1', 9000, { supplier: 'Other Firm' })]
const m = matchPlant({ trucks, purchases, links: [{ id: 't5', purchase_id: '4' }, { id: 't4x', purchase_id: '99' }], suppliers: [{ id: 1, name: 'SSR Minerals Pvt Ltd' }] }), r = id => m.byPurchase[id]
assert.equal(r(1).diff, -1000); assert.equal(r(2).diff, -500); assert.equal(r(2).typo, 0); assert.equal(r(4).diff, 1400); assert.ok(r(6).closed); assert.equal(m.credit, 1050)
// One account for the supplier. Left out: A6 is settled, OLD is from before the plant app. The truck of the other firm has its own.
const a = m.accounts.find(x => x.name.startsWith('SSR')); assert.equal(a.n, 5); assert.equal(a.bill, 27000 + 52000 + 26050 + 25000 + 25900); assert.equal(a.net, 26000 + 51500 + 26000 + 26400 + 25900 + 52000)
assert.equal(a.wait, 25900); assert.equal(a.loose.length, 3); assert.equal(a.near, -1000 - 500 - 50 + 1400); assert.equal(a.lines.at(-1).balance, a.diff); assert.equal(a.short, 0); assert.equal(m.left, 0); assert.ok(m.accounts.some(x => x.name === 'Other Firm'))
// Weight moved between invoices, as suppliers do: 13 looks far too heavy and 14 far too light, 15 has no truck yet
{ const ps = [P(13, '13/26-27', 20, { date: '2026-12-31' }), P(14, '14/26-27', 30, { date: '2026-12-31' }), P(15, '15/26-27', 15, { date: '2027-01-01' })], t2 = [T('a', '13/26-27', 34050, { date: '2026-12-31' }), T('b', '14/26-27', 17580, { date: '2026-12-31' })]
  const x = matchPlant({ trucks: t2, purchases: ps }).accounts[0]; assert.deepEqual([x.bill, x.net, x.diff, x.wait, x.near, x.short, x.left], [65000, 51630, -13370, 15000, 1630, 0, 0])
  // its truck comes in, 370 kg less than the balance: a real shortage of the total
  const y = matchPlant({ trucks: [...t2, T('c', '15/26-27', 12370, { date: '2027-01-02' })], purchases: ps }); assert.equal(y.accounts[0].short, 1000); assert.equal(y.left, 1050); assert.equal(y.open.length, 1)
  // a truck without an invoice number still counts in the total
  const z = matchPlant({ trucks: [...t2, T('c', '', 13370, { date: '2027-01-02' })], purchases: ps }).accounts[0]; assert.equal(z.diff, 0); assert.equal(z.short, 0)
  // a credit note covers it, and a closed account starts again from zero
  const c = ps.map(p => ({ ...p, weightCredit: p.id === 15 ? 1050 : 0 })); assert.equal(matchPlant({ trucks: [...t2, T('c', '15/26-27', 12370)], purchases: c }).left, 0)
  const e = matchPlant({ trucks: [...t2, T('c', '15/26-27', 12370), T('d', '16', 20000, { date: '2027-01-05' })], purchases: [...c.map(p => ({ ...p, weightStatus: 'settled' })), P(16, '16', 21, { date: '2027-01-05' })] }); assert.deepEqual([e.accounts.length, e.accounts[0].bill, e.accounts[0].net, e.accounts[0].short], [1, 21000, 20000, 1000]) }
assert.deepEqual(m.missing.map(p => p.id), [5]); assert.equal(m.unbilled.length, 3)
const u = k => m.unbilled.find(x => x.key === k); assert.equal(u('t7').guess.id, 5); assert.equal(u('t8').trucks.length, 2); assert.equal(u('t8').bill, 26500); assert.equal(u('t8').supplierId, 1); assert.equal(u('t10').supplierId, '')
// two purchases with one number: never guessed
assert.equal(matchPlant({ trucks: [T('x', 'A1', 1)], purchases: [P(1, 'A1', 1), P(2, 'A1', 1)] }).unbilled.length, 1)
assert.equal(billedKg([{ net: 26000, billed: 26000 }, { net: 26000, billed: 26000 }]), 52000)
assert.deepEqual(uninvoiced([{ id: 1, invoice: 'NGR/26-27/0001' }, { id: 2, invoice: '' }, { id: 3, invoice: 'NGR/2' }], [{ invoice_no: 'NGR/26-27/0001', status: 'issued' }, { invoice_no: 'NGR/2', status: 'cancelled' }]).map(x => x.id), [2, 3])
const code = x => 'NG1.' + btoa(JSON.stringify(x)); assert.deepEqual(readCode(` ${code({ u: 'https://a.supabase.co/', a: 'k', k: 's' })}\n`), { url: 'https://a.supabase.co', anon_key: 'k', link_key: 's' })
for (const bad of ['', 'hello', code({ u: 'http://evil.x', a: 'k', k: 's' }), code({ u: 'https://a.co', a: 'k' })]) assert.equal(readCode(bad), null)
console.log('plant link: all tests passed')
