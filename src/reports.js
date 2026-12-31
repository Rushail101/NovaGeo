// What goes into each Excel download. Pure, so it can be tested: node tools/test-reports.mjs
// A report is { file, title, note, facts: [[label, value, type]], sections, lists }. The first sheet has the facts and the sections
// (tables with totals), every list gets a sheet of its own. A table is { title, note, cols, rows }, a column { h, t, v: row => value }.
// Types: text, date, rs (rupees), rs2 (with paise), n, t (tonnes), kg, pct. `opt` leaves a column out when it is empty for every row.
// Amounts are totalled unless `sum` is false; `tot` gives a total that is not a sum, such as an average.
const add = (l, f) => Math.round(l.reduce((a, x) => a + (+f(x) || 0), 0) * 100) / 100;
const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const group = (l, f) => { const m = new Map(); l.forEach(x => { const n = String(f(x) || "Not entered").trim(), k = norm(n); if (!m.has(k)) m.set(k, { name: n, l: [] }); m.get(k).l.push(x); }); return [...m.values()]; };
export const monthName = d => (d ? new Date(`${d.slice(0, 7)}-01T00:00`).toLocaleString("en-IN", { month: "long", year: "numeric" }) : "No date");
const byMonth = (l, d) => group([...l].sort((a, b) => String(d(b) || "").localeCompare(String(d(a) || ""))), x => monthName(d(x)));
const clip = (s, n = 80) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t; };
const oldFirst = (l, d = x => x.date) => [...l].sort((a, b) => String(d(a) || "").localeCompare(String(d(b) || "")));
const last = (l, d = x => x.date) => l.reduce((a, x) => ((d(x) || "") > a ? d(x) : a), "") || null;
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// "Cash — Paid by Rushail" and "Loan — Paid by HDFC" read better as "Cash by Rushail"
const how = s => String(s || "").replace(/^Bank Statement$/i, "Bank").replace(/\s*[—-]\s*Paid by\s*/i, " by ").trim() || "Manual";

export function vendorReport({ vendors, filter, info }) {
  const jobs = vendors.flatMap(g => g.projects), pays = jobs.flatMap(p => p.payments.map(x => ({ ...x, p, i: info(x) }))), over = add(jobs, p => p.overpaid), open = jobs.filter(p => !p.hasValue).length;
  const note = [open ? `${many(open, "job")} without an agreed value ${open === 1 ? "shows" : "show"} no balance.` : "", over ? "Paid extra is what went out above the agreed value." : ""].filter(Boolean).join(" ");
  return { file: vendors.length === 1 ? `Vendor summary ${vendors[0].vendor}` : "Vendor summary", title: "Vendor summary", note: filter,
    facts: [["Vendors", vendors.length, "n"], ["Agreed value", add(jobs, p => p.contractValue), "rs"], ["Paid", add(jobs, p => p.paid), "rs"], ["Still to pay", add(jobs, p => p.due), "rs"]],
    sections: [
      { title: "By vendor", note, rows: [...vendors].sort((a, b) => b.due - a.due || b.paid - a.paid), cols: [{ h: "Vendor", v: g => g.vendor }, { h: "Jobs", t: "n", v: g => g.projects.length }, { h: "Agreed value", t: "rs", v: g => g.contracted || null }, { h: "Paid", t: "rs", v: g => g.paid }, { h: "Paid to others for them", t: "rs", opt: true, v: g => g.deducted }, { h: "Paid extra", t: "rs", opt: true, v: g => add(g.projects, p => p.overpaid) }, { h: "Still to pay", t: "rs", v: g => (g.projects.some(p => p.hasValue) ? g.due : null) }] },
      { title: "By job", rows: [...jobs].sort((a, b) => b.due - a.due || a.vendorName.localeCompare(b.vendorName)), cols: [{ h: "Job", v: p => clip(p.title, 60) }, { h: "Vendor", v: p => p.vendorName }, { h: "Agreed value", t: "rs", v: p => (p.hasValue ? p.contractValue : null) }, { h: "Paid", t: "rs", v: p => p.paid }, { h: "Paid to others for them", t: "rs", opt: true, v: p => p.deducted }, { h: "Paid extra", t: "rs", opt: true, v: p => p.overpaid }, { h: "Still to pay", t: "rs", v: p => (p.hasValue ? p.due : null) }, { h: "Last payment", t: "date", v: p => last(p.payments) }] }],
    lists: [{ name: "Payments", rows: oldFirst(pays), cols: [{ h: "Date", t: "date", v: x => x.date }, { h: "Vendor", v: x => x.p.vendorName }, { h: "Job", v: x => clip(x.p.title, 50) }, { h: "Paid by", v: x => (x.i.kind === "Deduction" ? "Paid to someone else" : how(x.i.kind)) }, { h: "Note", opt: true, v: x => clip(x.i.bank ? x.remarks : x.i.text === "—" ? "" : x.i.text) }, { h: "Amount", t: "rs", v: x => x.amount }] }] };
}

export function contractorsReport(list) {
  const known = list.filter(c => c.balance != null), part = list.length - known.length;
  return { file: "Contractor accounts", title: "Contractor accounts",
    facts: [["Contractors", list.length, "n"], ["Job value", add(list, c => c.work), "rs"], ["Paid in all", add(list, c => c.paid), "rs"], ["Still to pay", add(known, c => Math.max(0, c.balance)), "rs"]],
    sections: [{ title: "By contractor", note: part ? `${many(part, "contractor")} ${part === 1 ? "has" : "have"} a job without a value, so no balance is shown.` : "", rows: [...list].sort((a, b) => (b.balance ?? -1) - (a.balance ?? -1)),
      cols: [{ h: "Contractor", v: c => c.name }, { h: "Jobs", t: "n", v: c => c.projects.length }, { h: "Job value", t: "rs", v: c => c.work || null }, { h: "Paid to him", t: "rs", v: c => c.direct }, { h: "Paid on his behalf", t: "rs", opt: true, v: c => c.behalf }, { h: "By lenders and other", t: "rs", opt: true, v: c => c.lender + c.manual }, { h: "Paid in all", t: "rs", v: c => c.paid }, { h: "Still to pay", t: "rs", v: c => (c.balance == null ? null : Math.max(0, c.balance)) }, { h: "Paid extra", t: "rs", opt: true, v: c => (c.balance < 0 ? -c.balance : 0) }] }], lists: [] };
}
export function contractorReport(acc, lines, filter, label) {
  const all = !filter;
  return { file: `${acc.name} account`, title: `Account of ${acc.name}`, note: filter,
    facts: all ? [["Job value", acc.work || null, "rs"], ["Paid in all", acc.paid, "rs"], [acc.balance < 0 ? "Paid extra" : "Still to pay", acc.balance == null ? "Not all jobs have a value" : Math.abs(acc.balance), acc.balance == null ? "text" : "rs"]] : [["Payments shown", lines.length, "n"], ["Amount shown", add(lines, l => l.amount), "rs"]],
    sections: [
      { title: "By job", rows: group(lines, l => l.project || "Not on a job").map(g => ({ ...g, p: acc.projects.find(p => p.projectNo === g.name || p.title === g.name) })), cols: [{ h: "Job", v: g => (g.p ? clip(`${g.p.title} (${g.p.projectNo})`, 60) : g.name) }, { h: "Payments", t: "n", v: g => g.l.length }, { h: "Agreed value", t: "rs", opt: true, sum: false, v: g => +g.p?.contractValue || null }, { h: "Paid", t: "rs", v: g => add(g.l, l => l.amount) }] },
      { title: "How it was paid", rows: group(lines, l => label(l.type)), cols: [{ h: "Type", v: g => g.name }, { h: "Payments", t: "n", v: g => g.l.length }, { h: "Amount", t: "rs", v: g => add(g.l, l => l.amount) }] },
      { title: "By month", rows: byMonth(lines, l => l.date), cols: [{ h: "Month", v: g => g.name }, { h: "Payments", t: "n", v: g => g.l.length }, { h: "Amount", t: "rs", v: g => add(g.l, l => l.amount) }] }],
    lists: [{ name: "Payments", rows: lines, cols: [{ h: "Date", t: "date", v: l => l.date }, { h: "Type", v: l => label(l.type) }, { h: "Paid to or by", v: l => l.party }, { h: "Job", v: l => l.project || "Not on a job" }, { h: "Note", opt: true, v: l => (/^bank/i.test(l.via) ? "" : clip(l.particulars)) }, { h: "Amount", t: "rs", v: l => l.amount }, ...(all ? [{ h: "Running total", t: "rs", sum: false, v: l => l.running }] : [])] }] };
}

export function purchaseReport(purchases, books) {
  const q = l => add(l, p => p.quantityMT * 1000) / 1000, val = l => add(l, p => p.totalAmount), rate = l => (q(l) ? add(l, p => p.quantityMT * p.ratePerMT) / q(l) : null), bal = n => books.suppliers.find(s => norm(s.name) === norm(n));
  const sup = group(purchases, p => p.supplierName).map(g => ({ ...g, b: bal(g.name) })).sort((a, b) => val(b.l) - val(a.l)), blank = sup.filter(g => !g.b?.matched).length;
  return { file: "Purchases", title: "Quartz purchases",
    facts: [["Bought", q(purchases), "t"], ["Value with GST", val(purchases), "rs"], ["Average rate a tonne", rate(purchases), "rs"], ["Still to pay", books.payable, "rs"]],
    sections: [
      { title: "By supplier", note: blank ? `${many(blank, "supplier")} ${blank === 1 ? "has" : "have"} no payment matched yet, so paid and still to pay are blank.` : "", rows: sup, cols: [{ h: "Supplier", v: g => g.name }, { h: "Purchases", t: "n", v: g => g.l.length }, { h: "Tonnes", t: "t", v: g => q(g.l) }, { h: "Average rate", t: "rs", tot: rate(purchases), v: g => rate(g.l) }, { h: "Value with GST", t: "rs", v: g => val(g.l) }, { h: "Weight credit", t: "rs", opt: true, v: g => add(g.l, p => p.weightCredit) }, { h: "Paid", t: "rs", v: g => (g.b?.matched ? g.b.paid : null) }, { h: "Still to pay", t: "rs", v: g => (g.b?.matched ? g.b.due : null) }] },
      { title: "By month", rows: byMonth(purchases, p => p.date), cols: [{ h: "Month", v: g => g.name }, { h: "Purchases", t: "n", v: g => g.l.length }, { h: "Tonnes", t: "t", v: g => q(g.l) }, { h: "Average rate", t: "rs", tot: rate(purchases), v: g => rate(g.l) }, { h: "Value with GST", t: "rs", v: g => val(g.l) }] }],
    lists: [{ name: "Purchases", rows: oldFirst(purchases), cols: [{ h: "Date", t: "date", v: p => p.date }, { h: "Supplier", v: p => p.supplierName }, { h: "Invoice", v: p => p.invoiceNo || p.poNo }, { h: "Tonnes", t: "t", v: p => p.quantityMT }, { h: "Rate", t: "rs", sum: false, v: p => p.ratePerMT }, { h: "Before GST", t: "rs", v: p => p.taxableAmount }, { h: "With GST", t: "rs", v: p => p.totalAmount }] }] };
}

export function assetReport(rows, catLabel) {
  const cols = (h, extra = []) => [{ h, v: g => g.name }, ...extra, { h: "Payments", t: "n", v: g => g.l.length }, { h: "Cost", t: "rs", v: g => add(g.l, x => x.amount) }, { h: "Book value now", t: "rs", v: g => add(g.l, x => x.netBookValue) }], cost = (a, b) => add(b.l, x => x.amount) - add(a.l, x => x.amount);
  return { file: "Capital assets", title: "Capital assets",
    facts: [["Total cost", add(rows, x => x.amount), "rs"], ["Book value now", add(rows, x => x.netBookValue), "rs"], ["Depreciation so far", add(rows, x => x.amount - x.netBookValue), "rs"]],
    sections: [{ title: "By type of asset", rows: group(rows, x => catLabel(x.category)).sort(cost), cols: cols("Type") }, { title: "By vendor", rows: group(rows, x => x.vendorName).sort(cost), cols: cols("Vendor") }],
    lists: [{ name: "Payments", rows: oldFirst(rows), cols: [{ h: "Date", t: "date", v: x => x.date }, { h: "Type", v: x => catLabel(x.category) }, { h: "Vendor", v: x => x.vendorName }, { h: "Paid by", v: x => how(x.source) }, { h: "Note", opt: true, v: x => (x.source === "Bank Statement" ? "" : clip(x.description)) }, { h: "Cost", t: "rs", v: x => x.amount }, { h: "Book value now", t: "rs", v: x => Math.round(x.netBookValue) }] }] };
}
export function capitalProjectReport(projects, catLabel, filter) {
  const pays = projects.flatMap(p => p.payments.map(x => ({ ...x, p }))), extra = p => Math.max(0, p.paid - p.totalCost), cols = [{ h: "Total cost", t: "rs", v: p => p.totalCost }, { h: "Paid", t: "rs", v: p => p.paid }, { h: "Paid extra", t: "rs", opt: true, v: extra }, { h: "Still to pay", t: "rs", v: p => p.due }];
  return { file: "Capital projects", title: "Capital projects and dues", note: filter,
    facts: [["Projects", projects.length, "n"], ["Total cost", add(projects, p => p.totalCost), "rs"], ["Paid", add(projects, p => p.paid), "rs"], ["Still to pay", add(projects, p => p.due), "rs"]],
    sections: [{ title: "By type", rows: group(projects, p => catLabel(p.category)).map(g => ({ name: g.name, totalCost: add(g.l, p => p.totalCost), paid: add(g.l, p => p.paid), due: add(g.l, p => p.due), x: add(g.l, extra) })), cols: [{ h: "Type", v: g => g.name }, ...cols.map(c => (c.opt ? { ...c, v: g => g.x } : c))] },
      { title: "By project", rows: [...projects].sort((a, b) => b.due - a.due), cols: [{ h: "Project", v: p => clip(p.description, 60) || p.projectNo }, { h: "Vendor", v: p => p.vendorName }, ...cols, { h: "Last payment", t: "date", v: p => last(p.payments) }] }],
    lists: pays.length ? [{ name: "Payments", rows: oldFirst(pays), cols: [{ h: "Date", t: "date", v: x => x.date }, { h: "Vendor", v: x => x.p.vendorName }, { h: "Project", v: x => clip(x.p.description, 50) || x.p.projectNo }, { h: "Note", opt: true, v: x => clip(x.remarks) }, { h: "Amount", t: "rs", v: x => x.amount }] }] : [] };
}

export function loanReport(lenders, entries, kindLabel) {
  return { file: "Loans", title: "Loans",
    facts: [["Loan taken", add(lenders, l => l.received + l.direct), "rs"], ["Repaid", add(lenders, l => l.repaid), "rs"], ["Still owed", add(lenders, l => l.outstanding), "rs"]],
    sections: [{ title: "By lender", rows: lenders, cols: [{ h: "Lender", v: l => l.name }, { h: "Kind", v: l => (l.isPartner ? "Partner" : "Bank or other") }, { h: "Received", t: "rs", v: l => l.received }, { h: "Paid to vendors for us", t: "rs", opt: true, v: l => l.direct }, { h: "Repaid", t: "rs", v: l => l.repaid }, { h: "Still owed", t: "rs", v: l => l.outstanding }] }],
    lists: [{ name: "Entries", rows: oldFirst(entries), cols: [{ h: "Date", t: "date", v: e => e.date }, { h: "Lender", v: e => e.lender }, { h: "What", v: e => kindLabel(e.kind) }, { h: "Vendor", opt: true, v: e => e.vendorName }, { h: "Note", opt: true, v: e => clip(e.note) }, { h: "Amount", t: "rs", sum: false, v: e => e.amount }] }] };
}

export function weightReport(m, statusLabel) {
  const pct = (d, b) => (b ? d / b : null), B = add(m.rows, r => r.bill), N = add(m.rows, r => r.net);
  return { file: "Quartz weights", title: "Quartz weight: invoice against weighbridge", note: "A minus means less arrived than the invoice says",
    facts: [["On invoices", B / 1000, "t"], ["Received", N / 1000, "t"], ["Difference", (N - B) / 1000, "t"], ["Credits received", add(m.rows, r => r.credit), "rs"], ["Still to claim", m.left, "rs"]],
    sections: [{ title: "By supplier", rows: m.suppliers, cols: [{ h: "Supplier", v: s => s.name }, { h: "Invoices", t: "n", v: s => s.n }, { h: "On invoices (t)", t: "t", v: s => s.bill / 1000 }, { h: "Received (t)", t: "t", v: s => s.net / 1000 }, { h: "Difference (t)", t: "t", v: s => (s.net - s.bill) / 1000 }, { h: "Difference %", t: "pct", tot: pct(N - B, B), v: s => pct(s.net - s.bill, s.bill) }, { h: "Credit", t: "rs", v: s => s.credit }, { h: "Still to claim", t: "rs", v: s => s.left }] }],
    lists: [{ name: "Invoices", rows: oldFirst(m.rows, r => r.p.date), cols: [{ h: "Date", t: "date", v: r => r.p.date }, { h: "Supplier", v: r => r.p.supplierName }, { h: "Invoice", v: r => r.p.invoiceNo }, { h: "Invoice (kg)", t: "kg", v: r => r.bill }, { h: "Received (kg)", t: "kg", v: r => r.net }, { h: "Difference (kg)", t: "kg", v: r => r.diff }, { h: "Difference %", t: "pct", tot: pct(N - B, B), v: r => r.pct / 100 }, { h: "Status", v: r => statusLabel(r) }, { h: "Credit", t: "rs", opt: true, v: r => r.credit }] }] };
}

const contact = ["name", "contact", "phone"], person = { contact: { h: "Contact", v: x => x.contact }, phone: { h: "Phone", v: x => x.phone }, name: { h: "Name", v: x => x.name } };
const tax = [{ h: "GSTIN", v: x => x.gstin }, { h: "PAN", v: x => x.pan }];
export function supplierReport(list, sectionLabel) {
  return { file: "Suppliers", title: "Suppliers and vendors", facts: [["Suppliers", list.length, "n"], ["Without GSTIN", list.filter(s => !s.gstin).length, "n"], ["Without PAN", list.filter(s => !s.pan).length, "n"]],
    sections: [{ title: "Contacts", noTotal: true, rows: list, cols: [...contact.map(k => person[k]), ...tax] }],
    lists: [{ name: "Full details", noTotal: true, rows: list, cols: [person.name, ...tax, { h: "Type", opt: true, v: s => s.entity_type }, { h: "TDS", opt: true, v: s => sectionLabel(s.tds_section) }, { h: "MSME Udyam", opt: true, v: s => s.msme_udyam }, { h: "Email", opt: true, v: s => s.email }, { h: "Address", opt: true, v: s => s.address }] }] };
}
export function customerReport(list, invoices, bal, stateLabel) {
  const inv = c => invoices.filter(i => i.status === "issued" && i.customer_id === c.id), sale = c => add(inv(c), i => (i.doc_type === "credit_note" ? -1 : 1) * i.grand_total), due = c => bal.byCustomer[c.id] || 0;
  return { file: "Customers", title: "Customers", facts: [["Customers", list.length, "n"], ["Billed with GST", add(list, sale), "rs"], ["Still to receive", add(list, due), "rs"]],
    sections: [{ title: "By customer", rows: [...list].sort((a, b) => due(b) - due(a) || sale(b) - sale(a)), cols: [person.name, person.contact, person.phone, { h: "Invoices", t: "n", v: c => inv(c).filter(i => i.doc_type === "invoice").length }, { h: "Billed with GST", t: "rs", v: sale }, { h: "Still to receive", t: "rs", v: due }] }],
    lists: [{ name: "Full details", noTotal: true, rows: list, cols: [person.name, ...tax, { h: "State", v: c => stateLabel(c.state_code) }, { h: "Credit days", t: "n", sum: false, v: c => c.credit_days }, { h: "Email", opt: true, v: c => c.email }, { h: "Address", opt: true, v: c => c.address }] }] };
}

// Credit notes take away from sales; cancelled documents and drafts count for nothing
export function salesReport(rows, bal, { docLabel, stateLabel, filter }) {
  const live = rows.filter(i => i.status === "issued"), sg = i => (i.doc_type === "credit_note" ? -1 : 1), v = k => i => (i.status === "issued" ? sg(i) * (+i[k] || 0) : 0), gst = i => v("cgst")(i) + v("sgst")(i) + v("igst")(i), rec = i => (i.status === "issued" ? bal.byInvoice[i.id]?.paid || 0 : 0), due = i => (i.status === "issued" ? bal.byInvoice[i.id]?.balance || 0 : 0);
  const cols = h => [{ h, v: g => g.name }, { h: "Documents", t: "n", v: g => g.l.length }, { h: "Before GST", t: "rs", v: g => add(g.l, v("taxable_total")) }, { h: "GST", t: "rs", v: g => add(g.l, gst) }, { h: "Total", t: "rs", v: g => add(g.l, v("grand_total")) }, { h: "Received", t: "rs", v: g => add(g.l, rec) }, { h: "Still to receive", t: "rs", v: g => add(g.l, due) }];
  const id = [{ h: "Date", t: "date", v: i => i.invoice_date }, { h: "Number", v: i => i.invoice_no }, { h: "Customer", v: i => i.bill_name }];
  return { file: "Sales", title: "Sales", note: filter,
    facts: [["Sales before GST", add(live, v("taxable_total")), "rs"], ["GST", add(live, gst), "rs"], ["Received", add(live, rec), "rs"], ["Still to receive", add(live, due), "rs"]],
    sections: [{ title: "By customer", rows: group(live, i => i.bill_name).sort((a, b) => add(b.l, v("grand_total")) - add(a.l, v("grand_total"))), cols: cols("Customer") }, { title: "By month", rows: byMonth(live, i => i.invoice_date), cols: cols("Month") }],
    lists: [{ name: "Invoices", rows: oldFirst(rows, i => i.invoice_date), cols: [...id, { h: "Type", v: i => (i.status === "issued" ? docLabel(i.doc_type) : `${docLabel(i.doc_type)}, ${i.status}`) }, { h: "Before GST", t: "rs", v: v("taxable_total") }, { h: "GST", t: "rs", v: gst }, { h: "Total", t: "rs", v: v("grand_total") }, { h: "Received", t: "rs", v: rec }, { h: "Still to receive", t: "rs", v: due }] },
      { name: "GST and transport", rows: oldFirst(live, i => i.invoice_date), cols: [...id, { h: "GSTIN", v: i => i.bill_gstin }, { h: "Place of supply", v: i => stateLabel(i.place_of_supply) }, { h: "CGST", t: "rs2", v: v("cgst") }, { h: "SGST", t: "rs2", v: v("sgst") }, { h: "IGST", t: "rs2", v: v("igst") }, { h: "E-way bill", opt: true, v: i => i.eway_bill_no }, { h: "Vehicle", opt: true, v: i => i.vehicle_no }, { h: "IRN", opt: true, v: i => i.irn }] }] };
}
export function ageingReport(list, buckets) {
  const all = list.flatMap(r => r.list.map(i => ({ ...i, who: r.name }))), late = all.filter(i => i.days > 0);
  return { file: "Money to receive", title: "Money to receive", note: "Days are counted from the due date",
    facts: [["To receive", add(all, i => i.balance), "rs"], ["Overdue", add(late, i => i.balance), "rs"], ["Overdue invoices", late.length, "n"]],
    sections: [{ title: "By customer", rows: list, cols: [{ h: "Customer", v: r => r.name }, ...buckets.map((b, j) => ({ h: j ? `${b} days late` : b, t: "rs", v: r => r.b[j] })), { h: "Total", t: "rs", v: r => add(r.b, x => x) }] }],
    lists: [{ name: "Invoices", rows: [...all].sort((a, b) => b.days - a.days), cols: [{ h: "Customer", v: i => i.who }, { h: "Invoice", v: i => i.invoice_no }, { h: "Due", t: "date", v: i => i.due_date }, { h: "Days late", t: "n", sum: false, v: i => Math.max(0, i.days) }, { h: "Balance", t: "rs", v: i => i.balance }] }] };
}

export function itcReport(rows, month) {
  const g3 = r => +r.igst + +r.cgst + +r.sgst, ok = rows.filter(r => r.itc_eligible), t = f => l => add(l, f), k = x => ({ h: x.toUpperCase(), t: "rs2", v: r => +r[x] || 0 });
  return { file: `GST credit ${month}`, title: `GST credit on purchases, ${month}`,
    facts: [["Can be claimed", t(g3)(ok), "rs"], ["Cannot be claimed", t(g3)(rows.filter(r => !r.itc_eligible)), "rs"], ["Not found in GSTR-2B", t(g3)(ok.filter(r => r.in_2b === false)), "rs"], ["Not checked with 2B", t(g3)(ok.filter(r => r.in_2b == null)), "rs"]],
    sections: [{ title: "By supplier", rows: group(rows, r => r.supplier_name).sort((a, b) => t(g3)(b.l) - t(g3)(a.l)), cols: [{ h: "Supplier", v: g => g.name }, { h: "Bills", t: "n", v: g => g.l.length }, { h: "Before GST", t: "rs", v: g => add(g.l, r => r.taxable) }, { h: "GST", t: "rs", v: g => t(g3)(g.l) }, { h: "Can be claimed", t: "rs", v: g => t(g3)(g.l.filter(r => r.itc_eligible)) }] }],
    lists: [{ name: "Bills", rows: oldFirst(rows, r => r.bill_date), cols: [{ h: "Date", t: "date", v: r => r.bill_date }, { h: "Bill", v: r => r.bill_no }, { h: "Supplier", v: r => r.supplier_name }, { h: "GSTIN", v: r => r.supplier_gstin }, { h: "Before GST", t: "rs2", v: r => +r.taxable || 0 }, k("igst"), k("cgst"), k("sgst"), { h: "Can claim", v: r => (r.itc_eligible ? "Yes" : "No") }, { h: "In 2B", v: r => (r.in_2b == null ? "Not checked" : r.in_2b ? "Yes" : "No") }] }] };
}
export function gstr3bReport(month, out, itc, carry, so) {
  const s = x => (+x.igst || 0) + (+x.cgst || 0) + (+x.sgst || 0), rows = [["Tax on sales, 3.1(a)", out], ["Credit on purchases, 4(A)(5)", itc], ["Credit brought forward", carry], ["Paid using IGST credit", so.used.igst], ["Paid using CGST credit", so.used.cgst], ["Paid using SGST credit", so.used.sgst], ["To pay in cash", so.cash], ["Credit left over", so.carryForward]];
  return { file: `GSTR-3B working ${month}`, title: `GSTR-3B working, ${month}`,
    facts: [["Tax on sales", s(out), "rs2"], ["Credit available", s(itc) + s(carry), "rs2"], ["To pay in cash", s(so.cash), "rs2"], ["Credit left over", s(so.carryForward), "rs2"]],
    sections: [{ title: "How it is worked out", noTotal: true, rows, cols: [{ h: "Step", v: r => r[0] }, { h: "Before GST", t: "rs2", v: r => r[1].taxable ?? null }, ...["igst", "cgst", "sgst"].map(k => ({ h: k.toUpperCase(), t: "rs2", v: r => +r[1][k] || 0 })), { h: "Total tax", t: "rs2", v: r => s(r[1]) }] }], lists: [] };
}
