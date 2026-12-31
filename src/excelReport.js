// Turns a report from reports.js into an Excel file: a one-page Summary, then a sheet for each list.
const NAVY = "FF17365D", PALE = "FFEAF1F8", GREY = "FF6B7280", LINE = "FFD5DBE3";
const RS = '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"#,##0', RS2 = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"#,##0.00';
const FORMAT = { rs: RS, rs2: RS2, n: "#,##0", t: "#,##0.00", kg: "#,##0", pct: "0.0%", date: "dd mmm yyyy" };
// A format with conditions loses the minus sign, so amounts below zero get a plain one. Zeros show as a dash.
export const formatOf = (v, t, keepZero) => {
  if (typeof v !== "number" || (t !== "rs" && t !== "rs2")) return v === 0 && !keepZero && ["n", "t", "kg"].includes(t) ? '"–"' : FORMAT[t];
  if (v === 0 && !keepZero) return '"–"';
  if (v >= 0) return FORMAT[t];
  const dp = t === "rs2" ? ".00" : "";
  return (v <= -9999999.5 ? '"₹"##\\,##\\,##\\,##0' : v <= -99999.5 ? '"₹"##\\,##\\,##0' : '"₹"#,##0') + dp;
};
const font = x => ({ name: "Calibri", size: 11, ...x });
const num = t => t && !["text", "date"].includes(t);
const val = (v, t) => (v == null || v === "" ? null : t === "date" ? (/^\d{4}-\d\d-\d\d/.test(v) ? new Date(`${String(v).slice(0, 10)}T00:00:00Z`) : v) : num(t) && typeof v !== "string" ? (Number.isFinite(+v) ? +v : null) : String(v));
const colName = n => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const fill = c => ({ type: "pattern", pattern: "solid", fgColor: { argb: c } });
export const usedCols = t => t.cols.filter(c => !c.opt || t.rows.some(r => { const v = c.v(r); return v != null && v !== "" && v !== 0; }));
const shown = (v, t) => (v == null ? 0 : t === "date" ? 11 : num(t) && typeof v === "number" ? (t === "rs2" ? 5 : t === "rs" ? 2 : 1) + Math.round(Math.abs(v)).toString().length * 1.3 : String(v).length);

function table(ws, t, top, wide, isList) {
  const cols = usedCols(t), H = ws.getRow(top), first = top + 1, end = top + t.rows.length;
  cols.forEach((c, i) => {
    const h = H.getCell(i + 1); h.value = c.h; h.font = font({ bold: true, color: { argb: "FFFFFFFF" } }); h.fill = fill(NAVY); h.alignment = { horizontal: num(c.t) ? "right" : "left", indent: num(c.t) || !i ? 0 : 1, vertical: "middle", wrapText: true };
    let w = Math.max(...c.h.split(" ").map(x => x.length), Math.min(c.h.length, 14));
    t.rows.forEach((r, j) => { const x = ws.getRow(first + j).getCell(i + 1), v = val(c.v(r), c.t); x.value = v; x.font = font(); if (FORMAT[c.t]) x.numFmt = formatOf(v, c.t); x.alignment = { horizontal: num(c.t) ? "right" : "left", indent: num(c.t) || !i ? 0 : 1, vertical: "top", wrapText: !num(c.t) && c.t !== "date" }; x.border = { bottom: { style: "hair", color: { argb: LINE } } }; w = Math.max(w, shown(v, c.t)); });
    const sums = num(c.t) && c.sum !== false && c.tot === undefined;
    if (!t.noTotal && t.rows.length) {
      const x = ws.getRow(end + 1).getCell(i + 1), L = colName(i + 1), result = sums ? Math.round(t.rows.reduce((a, r) => a + (+c.v(r) || 0), 0) * 1000) / 1000 : 0;
      // On a list the total follows Excel's filter
      x.value = !i ? "Total" : sums ? { formula: isList ? `SUBTOTAL(109,${L}${first}:${L}${end})` : `SUM(${L}${first}:${L}${end})`, result } : c.tot != null && !isList ? c.tot : null;
      if (FORMAT[c.t] && i) x.numFmt = formatOf(sums ? result : c.tot, c.t); x.font = font({ bold: true }); x.fill = fill(PALE); x.alignment = { horizontal: num(c.t) ? "right" : "left" }; x.border = { top: { style: "thin", color: { argb: NAVY } } };
      if (sums) w = Math.max(w, shown(result, c.t) + 1);
    }
    wide[i] = Math.max(wide[i] || 0, w);
  });
  H.height = 32;
  if (!t.rows.length) { const x = ws.getRow(first).getCell(1); x.value = "Nothing to show"; x.font = font({ color: { argb: GREY } }); return first + 1; }
  return end + (t.noTotal ? 1 : 2);
}
const widths = (ws, wide, max) => wide.forEach((w, i) => { ws.getColumn(i + 1).width = Math.min(max, Math.max(12, Math.ceil(w) + 3)); });
const page = (ws, rows) => { ws.pageSetup = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }, ...(rows ? { printTitlesRow: rows } : {}) }; ws.headerFooter.oddFooter = "&L&A&RPage &P of &N"; };

export function buildWorkbook(ExcelJS, r, date) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] }), wide = [];
  wb.creator = "Nova Geo Finance"; wb.calcProperties.fullCalcOnLoad = true;
  ws.getCell("A1").value = r.title; ws.getCell("A1").font = font({ bold: true, size: 18, color: { argb: NAVY } }); ws.getRow(1).height = 28;
  ws.getCell("A2").value = `Nova Geo Resources LLP, ${date}`; ws.getCell("A2").font = font({ color: { argb: GREY } });
  if (r.note) { ws.getCell("A3").value = r.note; ws.getCell("A3").font = font({ color: { argb: GREY } }); }
  let row = 5;
  r.facts.forEach(([label, v, t]) => {
    const a = ws.getRow(row).getCell(1), b = ws.getRow(row).getCell(2); a.value = label; b.value = val(v, t) ?? "Not set"; if (FORMAT[t]) b.numFmt = t === "t" ? '#,##0.00" t"' : formatOf(b.value, t, true);
    a.fill = b.fill = fill(PALE); a.font = font({ size: 12 }); b.font = font({ bold: true, size: 13, color: { argb: NAVY } }); b.alignment = { horizontal: "right" }; ws.getRow(row).height = 20; wide[1] = Math.max(wide[1] || 0, shown(b.value, t) + 4); wide[0] = Math.max(wide[0] || 0, label.length + 2); row++;
  });
  r.sections.forEach(s => {
    row++; const h = ws.getRow(row).getCell(1); h.value = s.title; h.font = font({ bold: true, size: 13, color: { argb: NAVY } }); row++;
    if (s.note) { const x = ws.getRow(row).getCell(1); x.value = s.note; x.font = font({ italic: true, color: { argb: GREY } }); row++; }
    row = table(ws, s, row, wide, false);
  });
  widths(ws, wide, 38); page(ws);
  r.lists.forEach(l => {
    const s = wb.addWorksheet(l.name, { views: [{ state: "frozen", ySplit: 1, showGridLines: false }] }), w = [], n = usedCols(l).length;
    table(s, l, 1, w, true); widths(s, w, 44); page(s, "1:1");
    if (l.rows.length) s.autoFilter = { from: { row: 1, column: 1 }, to: { row: l.rows.length + 1, column: n } };
  });
  return wb;
}

// The library is only fetched when someone exports
export async function saveReport(r, date) {
  const m = await import("exceljs"), wb = buildWorkbook(m.default || m, r, date), buf = await wb.xlsx.writeBuffer(), a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `${r.file.replace(/[^\p{L}\p{N}. _-]+/gu, " ").trim()}.xlsx`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
