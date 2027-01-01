// Quartz trucks of the plant app against the purchases entered here. Pure, so it can be tested on its own.
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const firm = s => String(s || "").toLowerCase().replace(/^m\/s\.?\s*/, "").replace(/\b(pvt|private|ltd|limited|llp|co|company|and|the)\b/g, " ").replace(/[^a-z0-9]/g, "");
export const LIMIT = 0.5; // percent: two weighbridges rarely agree closer than this
export const sameFirm = (a, b) => { const x = firm(a), y = firm(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)))); };
const days = (a, b) => Math.abs(new Date(a) - new Date(b)) / 86400000;
const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);

// The weight on one invoice may be typed on one of its trucks, shared between them, or repeated on each
export function billedKg(trucks) {
  const b = trucks.map(t => +t.billed || 0).filter(x => x > 0), net = sum(trucks, t => t.net), all = sum(b, x => x);
  return b.length > 1 && b.every(x => x === b[0]) && Math.abs(b[0] - net) < Math.abs(all - net) ? b[0] : all;
}

export function matchPlant({ trucks = [], purchases = [], links = [], suppliers = [] }) {
  const byId = Object.fromEntries(purchases.map(p => [String(p.id), p])), linkOf = Object.fromEntries(links.map(l => [l.id, String(l.purchase_id)]));
  const got = {}, rest = [];
  trucks.forEach(t => {
    let p = byId[linkOf[t.id]];
    if (!p && norm(t.invoice)) { const c = purchases.filter(x => norm(x.invoiceNo) === norm(t.invoice) && sameFirm(x.supplierName, t.supplier) && days(x.date, t.date) <= 200); if (c.length === 1) p = c[0]; }
    p ? (got[p.id] ||= []).push(t) : rest.push(t);
  });
  const since = trucks.reduce((a, t) => (!a || t.date < a ? t.date : a), "");
  const rows = purchases.filter(p => got[p.id]).map(p => {
    const l = got[p.id], net = sum(l, t => t.net), bill = Math.round(p.quantityMT * 1e6) / 1e3, diff = net - bill, paper = billedKg(l);
    return { p, trucks: l, net, bill, diff, credit: +p.weightCredit || 0, closed: closed(p), typo: paper > 0 && Math.abs(paper - bill) > 1 ? paper : 0 };
  }).sort((a, b) => (b.p.date || "").localeCompare(a.p.date || ""));

  // Trucks without a purchase, together when they came on one invoice
  const g = {};
  rest.forEach(t => (g[norm(t.invoice) ? `${firm(t.supplier)}|${norm(t.invoice)}` : t.id] ||= []).push(t));
  const free = purchases.filter(p => !got[p.id]);
  const unbilled = Object.values(g).map(l => {
    const net = sum(l, t => t.net), bill = billedKg(l), want = (bill || net) / 1000, t = l[0];
    const near = free.filter(p => sameFirm(p.supplierName, t.supplier) && days(p.date, t.date) <= 10 && Math.abs(p.quantityMT - want) <= want * 0.05).sort((a, b) => days(a.date, t.date) - days(b.date, t.date) || Math.abs(a.quantityMT - want) - Math.abs(b.quantityMT - want));
    return { key: t.id, trucks: l, supplier: t.supplier, supplierId: suppliers.find(x => sameFirm(x.name, t.supplier))?.id ?? "", invoice: t.invoice || "", date: t.date, net, bill, guess: near[0] || null };
  }).sort((a, b) => b.date.localeCompare(a.date));
  const missing = since ? free.filter(p => p.date >= since) : [];

  const accounts = weightAccounts({ rows, unbilled, purchases, missing });
  return { rows, unbilled, missing, accounts, byPurchase: Object.fromEntries(rows.map(r => [r.p.id, r])), open: accounts.filter(a => a.left > 0), left: sum(accounts, a => a.left), credit: sum(purchases, p => p.weightCredit) };
}

// Suppliers even out their invoices over two or three trucks, so one invoice says little. Each supplier has one running account:
// everything invoiced against everything received. Invoices marked settled or accepted are closed, together with their trucks.
const closed = p => ["settled", "accepted"].includes(p.weightStatus);
function weightAccounts({ rows, unbilled, purchases, missing }) {
  const list = [], of = name => list.find(a => sameFirm(a.name, name)) || (list.push({ name, invoices: [], waiting: [], loose: [], lines: [] }), list.at(-1));
  const first = [...rows.map(r => r.p), ...missing].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  first.forEach(p => { if (!closed(p)) of(p.supplierName); });
  rows.forEach(r => { if (closed(r.p)) return; const a = of(r.p.supplierName); a.invoices.push(r); });
  missing.forEach(p => { if (!closed(p)) of(p.supplierName).waiting.push(p); });
  unbilled.forEach(u => of(u.supplier).loose.push(...u.trucks));
  const pct = (d, b) => (b ? (d / b) * 100 : 0), w = p => Math.round(p.quantityMT * 1e6) / 1e3;
  return list.map(a => {
    const ps = [...a.invoices.map(r => r.p), ...a.waiting], wait = sum(a.waiting, w), looseNet = sum(a.loose, t => t.net), known = { bill: sum(a.invoices, r => r.bill), net: sum(a.invoices, r => r.net) };
    const bill = known.bill + wait, net = known.net + looseNet, diff = net - bill, near = known.net - known.bill, kgs = sum(ps, p => p.quantityMT), rate = kgs ? sum(ps, p => p.quantityMT * p.ratePerMT * (1 + p.gstPct / 100)) / kgs : 0;
    // Short only when the total is short, and still is after leaving out invoices whose truck has not come and trucks not invoiced yet
    const short = diff < 0 && near < 0 && -pct(diff, bill) > LIMIT && -pct(near, known.bill) > LIMIT ? Math.min(-diff, -near) : 0;
    const credit = sum(ps, p => p.weightCredit), value = Math.round((short / 1000) * rate * 100) / 100;
    let bal = 0;
    const lines = [...ps.map(p => ({ date: p.date || "", what: "Invoice", ref: p.invoiceNo || p.poNo || "no number", bill: w(p), net: 0 })), ...[...a.invoices.flatMap(r => r.trucks), ...a.loose].map(t => ({ date: t.date, what: "Truck", ref: t.vehicle, bill: 0, net: t.net }))]
      .sort((x, y) => x.date.localeCompare(y.date) || (x.what === "Invoice" ? -1 : 1) - (y.what === "Invoice" ? -1 : 1)).map(x => ({ ...x, balance: (bal += x.net - x.bill) }));
    return { ...a, n: ps.length, bill, net, diff, pct: pct(diff, bill), near, known, wait, looseNet, short, value, credit, left: Math.max(0, Math.round((value - credit) * 100) / 100), lines };
  }).sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));
}

// Trucks sent to customers whose invoice is not in Sales Invoices
export function uninvoiced(out = [], invoices = []) {
  const live = new Set(invoices.filter(i => i.status !== "cancelled").map(i => norm(i.invoice_no)));
  return out.filter(t => !norm(t.invoice) || !live.has(norm(t.invoice)));
}

export function readCode(text) {
  try {
    const x = JSON.parse(atob(String(text).trim().replace(/^NG1\./, "").replace(/\s+/g, ""))), u = new URL(x.u);
    if (!x.a || !x.k || !(u.protocol === "https:" || u.hostname === "localhost")) return null;
    return { url: u.origin, anon_key: x.a, link_key: x.k };
  } catch { return null; }
}
