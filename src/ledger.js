// One set of books for every tab. Each bank entry belongs to exactly one place (owner, loan, asset, customer, or running
// cost), so Dashboard, Bank Statement, Capital & Infra, Partners, Loans, Purchases and Balance Sheet always agree.
const norm = s => String(s || "").trim().toLowerCase();
const add = (a, f) => (a || []).reduce((s, x) => s + (+f(x) || 0), 0);
const id = x => (x == null ? "" : String(x));

export function groupTxns(bankTxns, bankLabels) {
  const m = {};
  (bankTxns || []).forEach(t => {
    if (!t) return;
    const k = t.key || t.description || "UNKNOWN", meta = (bankLabels || {})[k] || {};
    const label = (meta.label || "").trim() || k, mk = label.toLowerCase();
    const g = (m[mk] ||= { mergeKey: mk, label, named: !!(meta.label || "").trim(), type: "unlabeled", rawKeys: [], txns: [], totalDebit: 0, totalCredit: 0 });
    if (!g.rawKeys.includes(k)) { g.rawKeys.push(k); if (g.type === "unlabeled" && meta.type) g.type = meta.type; }
    g.txns.push(t); g.totalDebit += +t.debit || 0; g.totalCredit += +t.credit || 0;
  });
  return Object.values(m);
}

const CAP_TYPE = { capital_land: "land", capital_electrical: "electrical", capital_vehicles: "vehicle", capital_machinery: "machinery" };
const CASH_SPENT = ["Direct Cash Expense", "Expense Reimbursement"];

export function buildLedger({ bankTxns = [], bankLabels = {}, expenses = [], capitalItems = [], capitalProjects = [], partnerCashbook = [], loanEntries = [], vendorProjects = [], projectPayments = [], purchases = [], invoices = [], receipts = [], capitalCats = [] }) {
  const groups = groupTxns(bankTxns, bankLabels), groupOf = {}, byId = {};
  groups.forEach(g => g.txns.forEach(t => { groupOf[id(t.id)] = g; byId[id(t.id)] = t; }));

  // ---- where each bank entry is used
  const uses = {}, use = (t, tab, text, amount) => { const k = id(t); if (k && byId[k]) (uses[k] ||= []).push({ tab, text, amount: +amount || 0 }); };
  const capProj = {}, vp = Object.fromEntries(vendorProjects.map(p => [id(p.id), p]));
  capitalProjects.forEach(p => (p.payments || []).forEach(x => { if (x.bankTxnId != null) { capProj[id(x.bankTxnId)] = p; use(x.bankTxnId, "capital", p.projectNo, x.amount); } }));
  projectPayments.forEach(x => x.bankTxnId != null && use(x.bankTxnId, "vendorprojects", vp[id(x.projectId)]?.projectNo || "Vendor project", x.amount));
  loanEntries.forEach(e => use(e.bankTxnId, "loans", `Loan: ${e.lender}`, e.amount));
  const inv = Object.fromEntries(invoices.map(i => [id(i.id), i])), paidByReceipt = new Set();
  receipts.forEach(r => { if (r.bank_txn_id) { paidByReceipt.add(id(r.bank_txn_id)); use(r.bank_txn_id, "salesinvoices", inv[id(r.invoice_id)]?.invoice_no || "Invoice", r.amount); } });
  purchases.forEach(p => use(p.bankTxnId, "purchases", p.invoiceNo || p.poNo || "Purchase", p.totalAmount));
  const promoted = {};
  capitalItems.forEach(c => { if (c.bankTxnId != null) { promoted[id(c.bankTxnId)] = c; use(c.bankTxnId, "capital", "Asset entry", c.amount); } });
  expenses.forEach(e => e.bankTxnId != null && use(e.bankTxnId, "opscosts", "Expense entry", e.amount));
  partnerCashbook.forEach(e => e.bankTxnId != null && use(e.bankTxnId, "partners", `Partner: ${e.partnerName}`, e.amount));

  // ---- each bank entry in one place
  const marked = new Set(loanEntries.filter(e => e.bankTxnId != null).map(e => id(e.bankTxnId)));
  const classOf = {};
  bankTxns.forEach(t => {
    const k = id(t.id), g = groupOf[k], out = +t.debit > 0;
    classOf[k] = marked.has(k) || g.type === "loan" ? "loan" : g.type === "owner" ? "owner"
      : out && (g.type.startsWith("capital_") || capProj[k] || promoted[k]) ? "asset"
      : g.type === "customer" || (!out && paidByReceipt.has(k)) ? "customer" : out ? "cost" : "receipt";
  });
  const of = c => bankTxns.filter(t => classOf[id(t.id)] === c), net = c => add(of(c), t => t.credit) - add(of(c), t => t.debit);
  const bank = add(bankTxns, t => (+t.credit || 0) - (+t.debit || 0));

  // ---- loans. An entry tied to a bank or cashbook line takes its amount from there, and is counted once
  const cash = Object.fromEntries(partnerCashbook.map(e => [`cb:${e.id}`, e]));
  const partnerNames = {};
  groups.forEach(g => { if (g.type === "owner") partnerNames[norm(g.label)] = g.label; });
  partnerCashbook.forEach(e => { const n = (e?.partnerName || "").trim(); if (n) partnerNames[norm(n)] ||= n; });
  const legacy = groups.filter(g => g.type === "loan"), legacyTxnIds = new Set(legacy.flatMap(g => g.txns.map(t => id(t.id))));
  const loanAmt = e => { const t = byId[id(e.bankTxnId)], c = cash[id(e.bankTxnId)]; return t ? (e.kind === "repayment" ? +t.debit : +t.credit) || +e.amount : c ? +c.amount : +e.amount; };
  const lend = {}, lender = n => { const x = (n || "").trim() || "Unnamed lender"; return (lend[x.toLowerCase()] ||= { name: x, received: 0, direct: 0, repaid: 0 }); };
  legacy.forEach(g => { const l = lender(g.label); l.received += g.totalCredit; l.repaid += g.totalDebit; });
  const ownLoans = loanEntries.filter(e => !legacyTxnIds.has(id(e.bankTxnId)));
  ownLoans.forEach(e => { const l = lender(e.lender); l[e.kind === "received" ? "received" : e.kind === "direct" ? "direct" : "repaid"] += loanAmt(e); });
  const lenders = Object.values(lend).map(l => ({ ...l, isPartner: !!partnerNames[norm(l.name)], outstanding: l.received + l.direct - l.repaid })).sort((a, b) => b.outstanding - a.outstanding);
  const loansOut = add(lenders, l => l.outstanding);

  // ---- partners
  const isLoan = e => marked.has(`cb:${e.id}`);
  const partners = Object.values(partnerNames).map(name => {
    const g = groups.find(x => x.type === "owner" && norm(x.label) === norm(name)), own = partnerCashbook.filter(e => norm(e?.partnerName) === norm(name) && !e.bankTxnId);
    const loanBank = add((g?.txns || []).filter(t => marked.has(id(t.id))), t => t.credit), backBank = add((g?.txns || []).filter(t => marked.has(id(t.id))), t => t.debit);
    const spent = add(own.filter(e => !isLoan(e) && CASH_SPENT.includes(e.type)), e => e.amount);
    const put = add(own.filter(e => !isLoan(e) && !CASH_SPENT.includes(e.type) && e.type !== "Drawings" && (e.accountType === "capital" || e.type === "Capital Infusion")), e => e.amount);
    const drawn = add(own.filter(e => e.type === "Drawings" && !isLoan(e)), e => e.amount);
    const capitalInjected = (g?.totalCredit || 0) - loanBank + put, drawingsTaken = (g?.totalDebit || 0) - backBank + drawn;
    const loansGiven = loanBank + add(own.filter(e => isLoan(e) && !/draw|withdraw|repay/i.test(e.type || "")), e => e.amount);
    return { name, capitalInjected, cashSpentOnSite: spent, loansGiven, drawingsTaken, equity: capitalInjected + spent - drawingsTaken, netStanding: capitalInjected + spent + loansGiven - drawingsTaken, cashIn: put + spent, cashOut: drawn };
  }).sort((a, b) => b.capitalInjected - a.capitalInjected);

  // ---- fixed assets: the rows of Capital & Infra
  const vendorCat = {};
  groups.forEach(g => { if (g.type.startsWith("capital_")) vendorCat[norm(g.label)] = CAP_TYPE[g.type] || "machinery"; });
  const assets = [];
  of("asset").forEach(t => { const k = id(t.id), g = groupOf[k], c = CAP_TYPE[g.type] || capProj[k]?.category || promoted[k]?.category || "other"; assets.push({ id: `bank-${t.id}`, category: c, vendorName: (g.named || g.type !== "unlabeled" ? g.label : capProj[k]?.vendorName || g.label), date: t.date, description: t.description, amount: +t.debit, source: "Bank Statement" }); });
  const cashCapex = capitalItems.filter(c => c && !c.bankTxnId && c.paidByPartner);
  cashCapex.forEach(c => { const v = (c.paidTo || c.description || "General Capital Expense").trim(); assets.push({ id: `cap-${c.id}`, category: vendorCat[norm(v)] || c.category || "other", vendorName: v, date: c.date, description: c.description, amount: +c.amount || 0, source: `Cash — Paid by ${c.paidByPartner}` }); });
  const direct = ownLoans.filter(e => e.kind === "direct"), directCat = e => vendorCat[norm(e.vendorName)] || (capitalCats.includes(vp[id(e.projectId)]?.category) ? vp[id(e.projectId)].category : "");
  direct.forEach(e => { const c = directCat(e); if (c) assets.push({ id: `loan-${e.id}`, category: c, vendorName: e.vendorName, date: e.date, description: e.note || `Paid by ${e.lender}`, amount: +e.amount || 0, source: `Loan — Paid by ${e.lender}` }); });
  const fixed = add(assets, a => a.amount), oldCapital = capitalItems.filter(c => c && !c.bankTxnId && !c.paidByPartner);

  // ---- running costs
  const costBy = {};
  const cost = (type, v) => { if (v) costBy[type] = (costBy[type] || 0) + v; };
  of("cost").forEach(t => cost(groupOf[id(t.id)].type, +t.debit));
  const cashCosts = expenses.filter(e => e.paidByPartner && !e.bankTxnId), directCosts = direct.filter(e => !directCat(e));
  cost("partner_cash", add(cashCosts, e => e.amount)); cost("lender_paid", add(directCosts, e => e.amount));

  // ---- quartz suppliers: bills against payments made under the same name
  const sup = {};
  purchases.forEach(p => { const n = p.supplierName || "Unknown Supplier", s = (sup[norm(n)] ||= { name: n, billed: 0, paid: 0, bank: [] }); s.billed += (+p.totalAmount || 0) - (+p.weightCredit || 0); if (p.bankTxnId && byId[id(p.bankTxnId)] && !s.bank.includes(id(p.bankTxnId))) s.bank.push(id(p.bankTxnId)); });
  of("cost").forEach(t => { const s = sup[norm(groupOf[id(t.id)].label)]; if (s && !s.bank.includes(id(t.id))) s.bank.push(id(t.id)); });
  const suppliers = Object.values(sup).map(s => { const paid = add(s.bank, k => byId[k].debit) + add(cashCosts.filter(e => norm(e.paidTo) === norm(s.name)), e => e.amount); return { ...s, paid, matched: paid > 0, due: Math.max(0, s.billed - paid) }; });
  const payable = add(suppliers.filter(s => s.matched), s => s.due), unmatchedSuppliers = suppliers.filter(s => !s.matched);
  cost("unpaid_purchases", payable);

  // ---- customers: invoices against receipts, or against bank credits under the same name if more came in that way
  const cust = {};
  invoices.filter(i => i.status === "issued").forEach(i => {
    const c = (cust[i.customer_id || norm(i.bill_name)] ||= { name: i.bill_name, billed: 0, got: 0, tds: 0, names: new Set() }), rs = receipts.filter(r => r.invoice_id === i.id);
    c.billed += (i.doc_type === "credit_note" ? -1 : 1) * +i.grand_total; c.names.add(norm(i.bill_name)); c.got += add(rs, r => r.amount); c.tds += add(rs, r => r.tds_by_buyer);
  });
  const customers = Object.values(cust).map(c => ({ ...c, due: Math.max(0, c.billed - c.tds - Math.max(c.got, add(groups.filter(g => g.type === "customer" && c.names.has(norm(g.label))), g => g.totalCredit - g.totalDebit))) }));
  const receivable = add(customers, c => c.due), tdsHeld = add(customers, c => c.tds);
  const cashSales = add(receipts.filter(r => r.mode === "cash" && !r.bank_txn_id), r => r.amount);

  // ---- money that never went through the bank
  const offBank = e => !byId[id(e.bankTxnId)];
  const loanCashIn = add(ownLoans.filter(e => e.kind !== "repayment" && offBank(e)), loanAmt), loanCashOut = add(ownLoans.filter(e => e.kind === "repayment" && offBank(e)), loanAmt);
  const cashOutside = add(partners, p => p.cashIn - p.cashOut) + loanCashIn + cashSales - loanCashOut - add(cashCosts, e => e.amount) - add(cashCapex, c => c.amount) - add(direct, e => e.amount);

  const costs = add(Object.values(costBy), v => v), sales = net("customer") + cashSales + receivable + tdsHeld, otherReceipts = net("receipt");
  const partnerEquity = add(partners, p => p.equity), result = sales + otherReceipts - costs;
  const totalAssets = fixed + bank + cashOutside + receivable + tdsHeld, totalOwed = loansOut + payable;
  const unnamed = groups.filter(g => g.type === "unlabeled");
  return {
    groups, groupOf, classOf, uses, bank, assets, fixed, oldCapital, partners, partnerNames: Object.values(partnerNames).sort((a, b) => a.localeCompare(b)), partnerEquity,
    capital: add(partners, p => p.capitalInjected), legacy, legacyTxnIds, markedIds: marked, lenders, loansOut, costBy, costs, suppliers, payable, unmatchedSuppliers,
    customers, receivable, tdsHeld, sales, otherReceipts, cashOutside, result, totalAssets, totalOwed, totalFinanced: totalOwed + partnerEquity + result,
    unnamed, unnamedOut: add(unnamed, g => g.totalDebit),
  };
}

// Records typed in more than once: same date, name, amount and number
export function repeats(rows, keyOf) {
  const m = {}; (rows || []).forEach(r => { const k = keyOf(r); if (k) (m[k] ||= []).push(r); });
  return Object.values(m).filter(x => x.length > 1);
}
export const purchaseKey = p => [p.date, id(p.supplierId || p.supplierName), +p.quantityMT, +p.totalAmount, norm(p.invoiceNo)].join("|");
