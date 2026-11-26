// node tools/test-contractor.mjs
import assert from 'node:assert/strict'
import { contractorAccount, contractorList } from '../src/contractorAccount.js'

const projects = [
  { id: 1, projectNo: 'VP-001', title: 'Shed', vendorName: 'Ravi Constructions', contractValue: 500000 },
  { id: 2, projectNo: 'VP-002', title: 'Foundation', vendorName: 'ravi constructions ', contractValue: 0 },
  { id: 3, projectNo: 'VP-003', title: 'Belt', vendorName: 'Other Co', contractValue: 90000 },
]
const poolItems = [
  { key: 'bank-1', vendor: 'Ravi Constructions', date: '2026-10-01', amount: 100000, description: 'NEFT', sourceLabel: 'Bank' },
  { key: 'bank-2', vendor: 'Ravi Constructions', date: '2026-10-05', amount: 50000, description: 'NEFT advance', sourceLabel: 'Bank' },
  { key: 'bank-3', vendor: 'Steel Traders', date: '2026-10-07', amount: 80000, description: 'Channels', sourceLabel: 'Bank' },
  { key: 'expense-9', vendor: 'Cement Depot', date: '2026-10-09', amount: 30000, description: 'Cement', sourceLabel: 'Expense' },
  { key: 'bank-4', vendor: 'RAVI CONST', date: '2026-10-10', amount: 7000, description: 'UPI', sourceLabel: 'Bank' },
]
const payments = [
  { id: 11, projectId: 1, bankTxnId: 1, amount: 60000, date: '2026-10-01' },          // part of bank-1 on VP-001
  { id: 12, projectId: 2, bankTxnId: 1, amount: 40000, date: '2026-10-01' },          // rest of bank-1 on VP-002
  { id: 13, projectId: 1, paymentMode: 'deduction', amount: 80000, date: '2026-10-07', reference: 'Paid to Steel Traders | ref:bank-3', remarks: 'Channels' },
  { id: 14, projectId: 1, expenseId: 9, amount: 30000, date: '2026-10-09' },          // cement linked to his project
  { id: 15, projectId: 2, paymentMode: 'bank', amount: 25000, date: '2026-10-12', reference: 'Loan: Suresh', remarks: 'Paid directly by Suresh' },
  { id: 16, projectId: 3, bankTxnId: 3, amount: 80000, date: '2026-10-07' },          // Other Co's project — not his
]
const loanEntries = [
  { id: 1, kind: 'direct', lender: 'Suresh', vendorName: 'Ravi Constructions', amount: 25000, date: '2026-10-12', projectPaymentId: 15 }, // already via project
  { id: 2, kind: 'direct', lender: 'Mohan', vendorName: 'Ravi Constructions', amount: 15000, date: '2026-10-20', projectPaymentId: null },
  { id: 3, kind: 'received', lender: 'Mohan', amount: 999999, date: '2026-10-01' },
]
const a = contractorAccount('Ravi Constructions', { projects, payments, poolItems, loanEntries })
assert.equal(a.projects.length, 2, 'name match ignores case and spaces')
assert.equal(a.direct, 150000, 'bank-1 counted once in full, plus unlinked bank-2')
assert.equal(a.behalf, 110000, 'deduction 80k + cement 30k')
assert.equal(a.lender, 40000, 'Suresh via project + Mohan direct, no double count')
assert.equal(a.paid, 300000)
assert.equal(a.work, 500000); assert.equal(a.openEnded, 1)
assert.equal(a.balance, null, 'no balance while a job has no value')
const full = contractorAccount('Ravi Constructions', { projects: projects.map(p => ({ ...p, contractValue: p.contractValue || 100000 })), payments, poolItems, loanEntries })
assert.equal(full.balance, 300000)
assert.equal(a.notOnProject, 50000, 'bank-2 not on any project')
assert.equal(a.lines.at(-1).running, 300000)
assert.equal(a.lines.find(l => l.id === 'bank-1').project, 'VP-001, VP-002')

const b = contractorAccount('Ravi Constructions', { projects, payments, poolItems, loanEntries, aliases: ['Ravi Const'] })
assert.equal(b.direct, 157000, 'alias picks up the UPI payment')

const list = contractorList({ projects, payments, poolItems, loanEntries })
assert.deepEqual(list.map(x => x.name), ['Other Co', 'Ravi Constructions'])
assert.equal(list[0].paid, 80000)
console.log('contractor account: all tests passed')
