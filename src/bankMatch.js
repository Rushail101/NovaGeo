// Bank statement rows: reading them, and telling whether two rows are the same bank entry.
// The same payment reads differently in the bank's PDF, Excel and CSV files (spaces, cut-off narrations), so an exact
// comparison of the text lets it in twice. Here the amount must match, then the reference number or the narration decides.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y, m, d) => {
  y = +y < 100 ? 2000 + +y : +y; m = +m; d = +d;
  const x = new Date(Date.UTC(y, m - 1, d));
  return y > 1990 && y < 2100 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : "";
};
// Indian statements write day first. Returns "" for anything that is not a date, so header and total lines are left out.
export function parseBankDate(v) {
  if (v == null || v === "") return "";
  if (typeof v === "number") return v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10) : "";
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{4}|\d{2})(?!\d)/);
  if (m) return iso(m[3], m[2], m[1]);
  m = s.match(/^(\d{1,2})[\/\-. ]?([A-Za-z]{3})[a-z]*[\/\-., ]*(\d{4}|\d{2})(?!\d)/);
  return m ? iso(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]) : "";
}

// Lines of one PDF page set that belong to the table. Between "Statement of account" and the column headings the bank prints
// the period ("From : .. To : .."); those lines are held back, and dropped when the headings follow.
export function tableLines(lines, textOf, startsEntry) {
  const out = []; let on = false, held = null;
  for (const line of lines) {
    const x = textOf(line), up = x.toUpperCase();
    if (up.includes("STATEMENTOFACCOUNT")) { on = true; held = []; continue; }
    if (up.includes("HDFCBANKLIMITED") || up.startsWith("STATEMENTSUMMARY")) { on = false; held = null; continue; }
    if (up.startsWith("DATENARRATION")) { on = true; held = null; continue; }
    if (!on || /^(FROM|TO):?\d{2}\/\d{2}\/\d{2,4}|^PAGENO/.test(up)) continue;
    if (held && startsEntry(line)) { out.push(...held); held = null; }
    (held || out).push(line);
  }
  return out;
}

// Bank files often start with the account holder's address. The table starts at the row that names a date column and an amount column.
export function toTable(grid) {
  const has = (r, re) => r.some(c => re.test(String(c)));
  let h = grid.findIndex(r => r.filter(c => String(c).trim()).length >= 3 && has(r, /date/i) && has(r, /narration|description|particular|detail|remark/i));
  if (h < 0) h = grid.findIndex(r => r.some(c => String(c).trim()));
  if (h < 0) return { headers: [], rows: [] };
  const seen = {};
  const headers = grid[h].map((c, i) => { let n = String(c).trim() || `Column ${i + 1}`; if (seen[n]) n = `${n} (${++seen[n]})`; else seen[n] = 1; return n; });
  return { headers, rows: grid.slice(h + 1).filter(r => r.some(c => String(c).trim())).map(r => Object.fromEntries(headers.map((n, i) => [n, r[i] ?? ""]))) };
}

const REPEAT = / \((\d+)\)$/; // added when one statement really has the same line twice
// Page headings of the bank's PDF that slipped into an entry running over two pages: "To : 03/11/2026", "Page No .: 3"
const HEADING = /\s*(?:statement\s*)?\b(?:from|to)\s*:\s*\d{2}\/\d{2}\/\d{2,4}|\s*\bpage\s*no\s*\.?\s*:?\s*\d+/gi;
export const cleanText = s => String(s || "").replace(HEADING, " ").replace(/\s+/g, " ").trim();
const plain = s => cleanText(s).replace(REPEAT, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const cleanRef = r => { const s = String(r ?? "").trim(); return /e\+/i.test(s) ? "" : s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, ""); };
const longNos = s => [...new Set((cleanText(s).replace(REPEAT, "").toUpperCase().replace(/\s+/g, "").match(/[A-Z]*\d{8,}/g) || []).map(x => x.replace(/^[A-Z]*0*/, "")).filter(x => x.length >= 6 && !/^(20\d\d(0[1-9]|1[0-2])\d\d|\d\d?(0[1-9]|1[0-2])20\d\d)$/.test(x)))]; // not dates written without slashes
const sameNo = (a, b) => a === b || (Math.min(a.length, b.length) >= 8 && (a.startsWith(b) || b.startsWith(a)));
const inText = (ref, text) => ref.length >= 8 && plain(text).includes(ref);

// "same", "different" or "unsure". Date and amount are checked by the caller.
export function compareText(a, b) {
  const ra = cleanRef(a.refNo), rb = cleanRef(b.refNo);
  if (ra.length >= 6 && rb.length >= 6) return sameNo(ra, rb) ? "same" : "different";
  const pa = plain(a.description), pb = plain(b.description);
  if (pa === pb) return "same";
  const [s, l] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  if (s.length >= 12 && l.startsWith(s)) return "same";
  // One text is the other with something extra in the middle, as when a page break falls inside an entry
  if (s.length >= 20 && l.length > s.length && /\d{8}/.test(s)) {
    let i = 0, j = 0;
    while (i < s.length && s[i] === l[i]) i++;
    while (j < s.length - i && s[s.length - 1 - j] === l[l.length - 1 - j]) j++;
    if (i + j === s.length && l.length - s.length >= 4) return "same";
  }
  if ((ra && inText(ra, b.description)) || (rb && inText(rb, a.description))) return "same";
  const na = longNos(a.description), nb = longNos(b.description);
  if (na.length && nb.length) {
    const [few, many] = na.length <= nb.length ? [na, nb] : [nb, na];
    if (few.every(x => many.some(y => sameNo(x, y)))) return "same";
    // A long number in common but not all of them: the same payee twice, or one text is damaged. Ask.
    return few.some(x => x.length >= 10 && many.some(y => sameNo(x, y))) ? "unsure" : "different";
  }
  return "unsure";
}
const paise = t => `${Math.round((+t.debit || 0) * 100)}|${Math.round((+t.credit || 0) * 100)}`;
export const swapped = d => { const [y, m, x] = String(d).split("-"); return +x <= 12 && m !== x ? `${y}-${x}-${m}` : ""; };

// Sorts the rows of a file into: new, already saved, already saved but with day and month swapped, and not sure.
// Every saved entry can match only one row, so two real payments of the same amount on one day both stay.
export function matchImport(saved, rows) {
  const at = {};
  saved.forEach(t => (at[`${t.date}|${paise(t)}`] ||= []).push(t));
  const used = new Set(), state = rows.map(() => null);
  const pass = (dateOf, want, make) => rows.forEach((r, i) => {
    if (state[i]) return;
    const d = dateOf(r); if (!d) return;
    const c = (at[`${d}|${paise(r)}`] || []).find(t => !used.has(t.id) && want(r, t));
    if (c) { used.add(c.id); state[i] = make(c); }
  });
  pass(r => r.date, (r, t) => plain(r.description) === plain(t.description) && compareText(r, t) === "same", t => ({ kind: "saved", with: t }));
  pass(r => r.date, (r, t) => compareText(r, t) === "same", t => ({ kind: "saved", with: t }));
  // Swapped dates come from CSV files read by older versions of this app; a long number in the narration makes it certain
  pass(r => swapped(r.date), (r, t) => compareText(r, t) === "same" && (longNos(r.description).length > 0 || cleanRef(r.refNo).length >= 8), t => ({ kind: "swapped", with: t }));
  pass(r => r.date, (r, t) => compareText(r, t) === "unsure", t => ({ kind: "unsure", with: t }));
  return rows.map((r, i) => ({ row: r, ...(state[i] || { kind: "new" }) }));
}

// A statement never prints one line twice by mistake, so equal lines inside one file are separate payments. The database
// keeps only one row per date, text and amount, so the second gets " (2)" after its text.
export function numberRepeats(rows) {
  const n = {};
  return rows.map(r => { const k = `${r.date}|${r.description}|${paise(r)}`; n[k] = (n[k] || 0) + 1; return n[k] > 1 ? { ...r, description: `${r.description} (${n[k]})` } : r; });
}

// Entries already saved twice. Only entries from different files are compared.
export function findDoubles(txns) {
  const at = {}, out = [], taken = new Set();
  const list = [...txns].filter(t => t.date).sort((a, b) => String(a.importedAt || "").localeCompare(String(b.importedAt || "")) || (+a.id || 0) - (+b.id || 0));
  const rank = new Map(list.map((t, i) => [t.id, i]));
  list.forEach(t => (at[`${t.date}|${paise(t)}`] ||= []).push(t));
  const look = (kind, dateOf, ok) => list.forEach(b => {
    if (taken.has(b.id)) return;
    const d = dateOf(b); if (!d) return;
    const a = (at[`${d}|${paise(b)}`] || []).find(x => x.id !== b.id && x.batchId !== b.batchId && !taken.has(x.id) && rank.get(x.id) < rank.get(b.id) && ok(x, b));
    if (a) { taken.add(b.id); taken.add(a.id); out.push({ kind, a, b }); }
  });
  look("same", b => b.date, (a, b) => compareText(a, b) === "same");
  look("swapped", b => swapped(b.date), (a, b) => compareText(a, b) === "same" && longNos(b.description).length > 0);
  look("unsure", b => b.date, (a, b) => compareText(a, b) === "unsure");
  return out;
}

// Balance printed on the last line of the file, to compare with what the app adds up to on that date
export function closing(rows) {
  const w = rows.filter(r => r.date && r.balance != null && r.balance !== "" && !isNaN(+r.balance));
  if (w.length < 2) return null;
  const last = w[0].date <= w.at(-1).date ? w.at(-1) : w[0];
  return { date: last.date, balance: +last.balance };
}
