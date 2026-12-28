import assert from 'node:assert/strict'
import { buildLedger, repeats, purchaseKey } from '../src/ledger.js'
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, `${m}: ${a} vs ${b}`)
const t = (id, key, debit, credit = 0) => ({ id, key, description: key, date: '2026-12-01', debit, credit })
const base = {
  bankTxns: [t(1, 'RUSHAIL', 0, 500000), t(2, 'RUSHAIL', 20000), t(3, 'HDFC LOAN', 0, 300000), t(4, 'HDFC LOAN', 10000), t(5, 'MILL MAKER', 200000), t(6, 'FAB SHOP', 40000), t(7, 'QUARTZ CO', 60000), t(8, 'POWER BOARD', 15000), t(9, 'ACME', 0, 90000), t(10, 'WALKIN', 0, 11000), t(11, 'UNCLE', 0, 70000), t(12, 'UNCLE', 5000), t(13, 'INTEREST', 0, 300)],
  bankLabels: { RUSHAIL: { label: 'Rushail', type: 'owner' }, 'HDFC LOAN': { label: 'HDFC', type: 'loan' }, 'MILL MAKER': { label: 'Mill Maker', type: 'capital_machinery' }, 'QUARTZ CO': { label: 'Quartz Co', type: 'vendor' }, 'POWER BOARD': { type: 'utility' }, ACME: { label: 'Acme', type: 'customer' } },
  capitalProjects: [{ id: 1, projectNo: 'CP-1', category: 'civil', vendorName: 'Fab Shop', payments: [{ amount: 40000, bankTxnId: '6' }] }],
  capitalItems: [{ id: 1, category: 'machinery', amount: 25000, paidByPartner: 'Rushail', paidTo: 'Mill Maker' }, { id: 2, category: 'land', amount: 999999 }],
  expenses: [{ id: 1, amount: 3000, paidByPartner: 'Rushail', paidTo: 'Tea' }, { id: 2, amount: 15000, category: 'electric', opsAuto: true }],
  partnerCashbook: [{ id: 1, partnerName: 'Rushail', type: 'Direct Cash Expense', amount: 25000, accountType: 'current' }, { id: 2, partnerName: 'rushail ', type: 'Direct Cash Expense', amount: 3000, accountType: 'capital' }, { id: 3, partnerName: 'Rushail', type: 'Capital Infusion', amount: 500000, bankTxnId: 1 }, { id: 4, partnerName: 'Asha', type: 'Capital Infusion', amount: 8000, accountType: 'capital' }, { id: 5, partnerName: 'Asha', type: 'Capital Infusion', amount: 7000, accountType: 'capital' }],
  loanEntries: [{ id: 1, kind: 'received', lender: 'Uncle', amount: 70000, bankTxnId: '11' }, { id: 2, kind: 'repayment', lender: 'Uncle', amount: 5000, bankTxnId: '12' }, { id: 3, kind: 'received', lender: 'HDFC', amount: 300000, bankTxnId: '3' }, { id: 4, kind: 'direct', lender: 'HDFC', amount: 30000, vendorName: 'Mill Maker' }, { id: 5, kind: 'received', lender: 'Asha', amount: 7000, bankTxnId: 'cb:5' }],
  purchases: [{ id: 1, supplierId: 1, supplierName: 'quartz co', totalAmount: 100000 }, { id: 2, supplierId: 2, supplierName: 'Nobody Yet', totalAmount: 5000 }],
  invoices: [{ id: 1, status: 'issued', doc_type: 'invoice', customer_id: 1, bill_name: 'ACME', grand_total: 150000 }, { id: 2, status: 'cancelled', doc_type: 'invoice', customer_id: 1, bill_name: 'ACME', grand_total: 999 }, { id: 3, status: 'issued', doc_type: 'invoice', customer_id: 2, bill_name: 'Walk In', grand_total: 11000 }],
  receipts: [{ id: 1, invoice_id: 1, amount: 50000, tds_by_buyer: 100, mode: 'bank' }, { id: 2, invoice_id: 3, amount: 11000, mode: 'bank', bank_txn_id: '10' }],
}
const L = buildLedger(base)
near(L.totalAssets, L.totalFinanced, 'both sides of the balance sheet')
near(L.fixed, 200000 + 40000 + 25000 + 30000, 'assets: tagged, linked to a project, partner cash, paid by lender')
near(L.capital, 500000 + 8000, 'capital counts the logged bank entry once'); near(L.partners.find(p => p.name === 'Rushail').equity, 500000 + 28000 - 20000, 'partner equity')
near(L.lenders.find(l => l.name === 'HDFC').outstanding, 300000 + 30000 - 10000, 'a tagged and marked loan counts once'); near(L.lenders.find(l => l.name === 'Uncle').outstanding, 65000, 'repayment tied to the bank')
near(L.costs, 60000 + 15000 + 3000 + 40000, 'typed overheads are not added on top of the bank'); near(L.payable, 40000, 'owed to supplier')
near(L.receivable, 150000 - 100 - 90000, 'customer owes'); assert.equal(L.classOf[10], 'customer'); assert.equal(L.unmatchedSuppliers.length, 1); assert.equal(L.oldCapital.length, 1)
assert.deepEqual(L.uses[6].map(u => u.tab), ['capital'])
// books always tie, whatever is entered
let seed = 7; const R = n => (seed = (seed * 16807) % 2147483647) % n, types = ['owner', 'loan', 'capital_land', 'customer', 'vendor', 'unlabeled', 'staff']
for (let k = 0; k < 400; k++) {
  const names = ['A', 'B', 'C', 'D', 'E'], tx = Array.from({ length: 12 }, (_, i) => { const v = 1 + R(9000); return R(2) ? t(i + 1, names[R(5)], v) : t(i + 1, names[R(5)], 0, v) })
  const some = f => Array.from({ length: R(4) }, (_, i) => f(i + 1)), any = () => (R(2) ? String(1 + R(12)) : null)
  const x = buildLedger({ bankTxns: tx, bankLabels: Object.fromEntries(names.map(n => [n, { label: names[R(5)], type: types[R(7)] }])), capitalCats: ['land'],
    expenses: some(i => ({ id: i, amount: R(500), paidByPartner: R(2) ? 'A' : '', paidTo: 'B', bankTxnId: R(4) ? null : 1 + R(12) })), capitalItems: some(i => ({ id: i, amount: R(500), paidByPartner: R(2) ? 'A' : '', paidTo: 'C', bankTxnId: any() })),
    partnerCashbook: some(i => ({ id: i, partnerName: names[R(5)], amount: R(900), type: ['Capital Infusion', 'Drawings', 'Direct Cash Expense'][R(3)], accountType: R(2) ? 'capital' : 'current', bankTxnId: R(3) ? null : 1 + R(12) })),
    purchases: some(i => ({ id: i, supplierName: names[R(5)], totalAmount: R(5000), bankTxnId: any() })), invoices: some(i => ({ id: i, status: 'issued', doc_type: 'invoice', bill_name: names[R(5)], grand_total: R(9000) })), receipts: some(i => ({ id: i, invoice_id: i, amount: R(400), mode: R(2) ? 'cash' : 'bank', bank_txn_id: any() })),
    vendorProjects: [{ id: 1, category: 'land' }], loanEntries: some(i => ({ id: i, kind: ['direct', 'received', 'repayment'][R(3)], lender: names[R(5)], amount: R(700), projectId: 1, vendorName: 'Z' })) })
  near(x.totalAssets, x.totalFinanced, 'random books ' + k)
}
const p = { date: '2026-12-01', supplierId: 1, quantityMT: 30, totalAmount: 90, invoiceNo: 'A1' }
assert.equal(repeats([p, { ...p, id: 2 }, { ...p, invoiceNo: 'A2' }], purchaseKey).length, 1)
console.log('books: all tests passed')
