// Contractor account: everything that counts as paid into one contractor's account, from every source,
// without counting the same rupee twice. Pure logic so it can be tested: node tools/test-contractor.mjs
//
// A line is one of:
//   direct     money paid to the contractor himself (bank, expense, partner cash, capex cash)
//   behalf     money paid to someone else on his behalf (a "deduction" on one of his projects,
//              or a payment to another party linked to one of his projects)
//   lender     a lender paid him directly (loan "paid to vendor" entry)
//   manual     any other amount typed straight onto one of his projects
// "work" is the value of his jobs (contract values of his projects). Balance = work − paid.

export const normName = s => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
const isDed = x => x.paymentMode === "deduction";
const SEP = " | ref:";
const dedTo = x => { const r = x.reference || ""; const i = r.indexOf(SEP); return (i >= 0 ? r.slice(0, i) : r).replace(/^Paid to\s+/i, ""); };
const sourceKey = p => p.bankTxnId != null ? `bank-${p.bankTxnId}` : p.expenseId != null ? `expense-${p.expenseId}` : p.capitalItemId != null ? `capital-${p.capitalItemId}` : null;

/**
 * @param name        contractor name as used on his projects
 * @param projects    vendor projects (all)
 * @param payments    vendor project payments (all)
 * @param poolItems   ledger payments from usePaymentPool: { key, vendor, date, amount, description, sourceLabel }
 * @param loanEntries loan entries: { id, kind, lender, vendorName, amount, date, note, projectPaymentId }
 * @param aliases     other spellings of his name in the bank statement / expenses
 */
export function contractorAccount(name, { projects = [], payments = [], poolItems = [], loanEntries = [], aliases = [] }) {
  const names = new Set([name, ...aliases].map(normName).filter(Boolean));
  const isHim = v => names.has(normName(v));
  const mine = projects.filter(p => isHim(p.vendorName));
  const projById = Object.fromEntries(mine.map(p => [p.id, p]));
  const poolByKey = Object.fromEntries(poolItems.map(x => [x.key, x]));
  const lines = [];
  const counted = new Set(); // ledger keys already on the statement

  // 1. Everything in the ledgers paid to him, whether or not it was linked to a project
  const onProject = {};
  payments.forEach(p => { const k = sourceKey(p); if (k && projById[p.projectId]) (onProject[k] = onProject[k] || []).push(projById[p.projectId].projectNo || projById[p.projectId].title); });
  poolItems.filter(x => isHim(x.vendor)).forEach(x => {
    counted.add(x.key);
    lines.push({ id: x.key, date: x.date, type: "direct", via: x.sourceLabel, party: x.vendor, particulars: x.description, amount: +x.amount || 0, project: (onProject[x.key] || []).join(", ") });
  });

  // 2. Amounts recorded on his projects that are not already counted above
  payments.filter(p => projById[p.projectId]).forEach(p => {
    const proj = projById[p.projectId];
    const k = sourceKey(p);
    if (k) {
      if (counted.has(k)) return;              // a payment to him: already on the statement in full
      const src = poolByKey[k];
      lines.push({ id: `pp-${p.id}`, date: p.date || src?.date, type: "behalf", via: src?.sourceLabel || "Linked", party: src?.vendor || "another party", particulars: src?.description || p.remarks || "", amount: +p.amount || 0, project: proj.projectNo || proj.title });
      return;
    }
    if (isDed(p)) {
      lines.push({ id: `pp-${p.id}`, date: p.date, type: "behalf", via: "On his behalf", party: dedTo(p) || "another party", particulars: p.remarks || "", amount: +p.amount || 0, project: proj.projectNo || proj.title });
      return;
    }
    const lender = /^Loan:\s*(.+)$/i.exec(p.reference || "");
    lines.push({ id: `pp-${p.id}`, date: p.date, type: lender ? "lender" : "manual", via: lender ? `Loan · ${lender[1]}` : (p.paymentMode || "Manual"), party: lender ? lender[1] : "", particulars: p.remarks || p.reference || "", amount: +p.amount || 0, project: proj.projectNo || proj.title });
  });

  // 3. Lenders who paid him directly but were not tied to a project
  loanEntries.filter(e => e.kind === "direct" && isHim(e.vendorName) && e.projectPaymentId == null).forEach(e => {
    lines.push({ id: `loan-${e.id}`, date: e.date, type: "lender", via: `Loan · ${e.lender}`, party: e.lender, particulars: e.note || "Paid directly by lender", amount: +e.amount || 0, project: "" });
  });

  lines.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || a.id.localeCompare(b.id));
  let run = 0;
  lines.forEach(l => { run += l.amount; l.running = Math.round(run * 100) / 100; });

  const sum = t => lines.filter(l => !t || t.includes(l.type)).reduce((s, l) => s + l.amount, 0);
  const work = mine.reduce((s, p) => s + (+p.contractValue || 0), 0);
  const openEnded = mine.filter(p => !(+p.contractValue > 0)).length;
  const paid = sum();
  return {
    name, projects: mine, lines,
    direct: sum(["direct"]), behalf: sum(["behalf"]), lender: sum(["lender"]), manual: sum(["manual"]),
    paid, work, openEnded,
    // > 0: still owed to him; < 0: paid more than his job value. Only meaningful when every job has a value,
    // otherwise payments for an open-ended job would be taken off another job's value.
    balance: openEnded || !work ? null : work - paid,
    notOnProject: lines.filter(l => l.type === "direct" && !l.project).reduce((s, l) => s + l.amount, 0),
  };
}

// Everyone who has at least one project, with their totals
export function contractorList(data) {
  const seen = new Map();
  (data.projects || []).forEach(p => { const k = normName(p.vendorName); if (k && !seen.has(k)) seen.set(k, p.vendorName.trim()); });
  return [...seen.entries()].map(([k, name]) => contractorAccount(name, { ...data, aliases: (data.aliasesFor || {})[k] || [] }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
