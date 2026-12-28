import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { cleanText, tableLines, parseBankDate, toTable, matchImport, findDoubles, numberRepeats, closing, compareText } from '../src/bankMatch.js'
assert.equal(parseBankDate('03/12/26'), '2026-12-03'); assert.equal(parseBankDate('3-Dec-2026'), '2026-12-03'); assert.equal(parseBankDate('03 Dec 26'), '2026-12-03'); assert.equal(parseBankDate(46359), '2026-12-03')
assert.equal(parseBankDate('31/02/26'), ''); assert.equal(parseBankDate('Opening Balance'), ''); assert.equal(parseBankDate('********'), ''); assert.equal(parseBankDate('2026-12-03T00:00'), '2026-12-03')
// a CSV is read as text, so 3 December does not become 12 March
const csv = 'NOVA GEO RESOURCES LLP,,,,,\nHyderabad,,,,,\nDate,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance\n03/12/26,NEFT DR-ABC,0000612345678901,1000.00,,9000.00\n'
const wb = XLSX.read(new TextEncoder().encode(csv), { type: 'array', raw: true }), tb = toTable(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }))
assert.equal(tb.rows.length, 1); assert.equal(parseBankDate(tb.rows[0].Date), '2026-12-03'); assert.equal(tb.rows[0]['Chq./Ref.No.'], '0000612345678901')
let n = 0; const T = (date, description, debit, credit = 0, x = {}) => ({ id: ++n, batchId: 1, importedAt: '2026-12-01', date, description, debit, credit, ...x })
const kinds = (s, r) => matchImport(s, r).map(x => x.kind).join()
const pdf = T('2026-12-03', 'UPI-RAVI TRADERS-RAVI@OKHDFC-HDFC0001234-61234567 8901-QUARTZ', 50000)
assert.equal(kinds([pdf], [T('2026-12-03', 'UPI-RAVI TRADERS-RAVI@OKHDFC-HDFC0001234-612345678901-QUARTZ', 50000)]), 'saved')       // wrapped text in the PDF
assert.equal(kinds([pdf], [T('2026-12-03', 'UPI-RAVI TRADERS-RAVI@OKHDFC-HDFC0001234-6123456', 50000)]), 'saved')                    // cut-off text
assert.equal(kinds([pdf], [T('2026-12-03', 'UPI-RAVI TRADERS-RAVI@OKHDFC-HDFC0001234-699999999999-QUARTZ', 50000)]), 'new')          // same payee, day and amount, another payment
assert.equal(kinds([pdf], [T('2026-12-03', 'UPI-RAVI TRADERS-RAVI@OKHDFC-HDFC0001234-612345678901-QUARTZ', 50000.5)]), 'new')
assert.equal(kinds([pdf], [T('2026-12-03', 'UPI-RAVI TRADERS-RAVI@OKHDFC-HDFC0001234-612345678901-QUARTZ', 0, 50000)]), 'new')        // returned money is not the payment
assert.equal(kinds([T('2026-03-12', pdf.description, 50000)], [{ ...pdf, id: 99 }]), 'swapped')
assert.equal(kinds([T('2026-12-03', 'BY CASH', 0, 5000)], [T('2026-12-03', 'CASH DEPOSIT HYD', 0, 5000)]), 'unsure')
assert.equal(kinds([{ ...pdf, refNo: '0000612345678901' }], [T('2026-12-03', 'TOTALLY OTHER WORDS', 50000, 0, { refNo: '612345678901' })]), 'saved')
assert.equal(compareText({ refNo: '612345678901', description: 'X' }, { refNo: '612345678902', description: 'X' }), 'different')
assert.equal(compareText({ refNo: '6.12346E+11', description: 'AB' }, { refNo: '6.12346E+11', description: 'CD' }), 'unsure') // a number Excel has rounded proves nothing
assert.notEqual(compareText({ description: 'ACH D-LIC-20261203' }, { description: 'NEFT-XYZ-20261203-N337261234567890' }), 'same') // a shared date is not a reference
// a page heading of the PDF inside the text, exactly as it was saved from a real statement
const ins = 'NEFT DR-DEUT0784BBY-TATA AIG GENERAL INS URANCE CO LTD-NETBANK, MUM-HDFCH01337033 383-BB54N17921663380698446383', broken = ins.replace('7033 383', '7033 To : 03/11/2026 383')
assert.equal(cleanText(broken), ins); assert.equal(compareText({ description: ins }, { description: broken }), 'same')
assert.equal(compareText({ description: ins }, { description: ins.replace('7033 383', '7033 NOVA GEO, HYDERABAD 383') }), 'same') // any other heading
assert.notEqual(compareText({ description: ins }, { description: 'NEFT DR-DEUT0784BBY-TATA AIG GENERAL INS URANCE CO LTD-NETBANK, MUM-HDFCH01412463 653-BB54N17949295501639361322' }), 'same')
assert.equal(compareText({ description: 'UPI-RAVI-9876543210@YBL-612345678901' }, { description: 'UPI-RAVI-9876543210@YBL-699999999999' }), 'unsure') // same payee twice in a day: ask
assert.deepEqual(tableLines(['junk', 'Statementofaccount', 'From:01/10/2026To:03/11/2026', 'M/S NOVA', 'DateNarrationChq', '1a', 'b', 'HDFCBANKLIMITED', 'x', 'Statementofaccount', 'To:03/11/2026', 'c', '2d'], x => x, x => /^\d/.test(x) && !x.includes('/')), ['1a', 'b', 'c', '2d'])
// one saved entry covers one row only, and re-importing the same file adds nothing
assert.equal(kinds([T('2026-12-05', 'BANK CHARGES', 59)], [T('2026-12-05', 'BANK CHARGES', 59), T('2026-12-05', 'BANK CHARGES', 59)]), 'saved,new')
const two = numberRepeats([T('2026-12-05', 'BANK CHARGES', 59), T('2026-12-05', 'BANK CHARGES', 59)]); assert.equal(two[1].description, 'BANK CHARGES (2)')
assert.equal(kinds(two, numberRepeats([T('2026-12-05', 'BANK CHARGES', 59), T('2026-12-05', 'BANK CHARGES', 59)])), 'saved,saved')
// doubles already in the books
const b = (d, s, v, batchId) => T(d, s, v, 0, { batchId, importedAt: `2026-12-0${batchId}` })
const D = findDoubles([b('2026-12-03', 'NEFT DR-ABC-N337261234567890', 100, 1), b('2026-12-03', 'NEFT DR-ABC-N3372612345 67890', 100, 2), b('2026-05-04', 'IMPS-998877665544-X', 70, 1), b('2026-04-05', 'IMPS-998877665544-X', 70, 2), b('2026-12-09', 'CASH', 5, 1), b('2026-12-09', 'ATM', 5, 2), b('2026-12-10', 'RENT', 5, 1), b('2026-12-10', 'RENT (2)', 5, 1)])
assert.deepEqual(D.map(x => x.kind), ['same', 'swapped', 'unsure']); assert.ok(D[0].a.batchId < D[0].b.batchId)
assert.deepEqual(closing([{ date: '2026-12-01', balance: 5 }, { date: '2026-12-02', balance: 9 }]), { date: '2026-12-02', balance: 9 }); assert.deepEqual(closing([{ date: '2026-12-02', balance: 9 }, { date: '2026-12-01', balance: 5 }]), { date: '2026-12-02', balance: 9 })
console.log('bank matching: all tests passed')
