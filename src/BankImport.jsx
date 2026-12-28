// Bank Statement: check a file before it is saved, and clear entries that were saved twice.
import React, { useMemo, useState } from "react";
import * as db from "./db.js";
import { matchImport, numberRepeats, findDoubles, closing, cleanText } from "./bankMatch.js";
import { fmt, fmtDate, notify, BadgeComponent as Badge } from "./ui.jsx";

const amt = t => (+t.debit > 0 ? <span style={{ color: "var(--red)" }}>−{fmt(t.debit)}</span> : <span style={{ color: "var(--green)" }}>+{fmt(t.credit)}</span>);
const Txn = ({ t }) => <div><span className="mono" style={{ fontSize: 11, color: "var(--text3)" }}>{fmtDate(t.date)}</span> <span className="mono" style={{ fontWeight: 700 }}>{amt(t)}</span><div style={{ fontSize: 12, overflowWrap: "anywhere" }}>{t.description}</div></div>;
const many = (n, one, more) => `${n} ${n === 1 ? one : more || one + "s"}`;

export function ImportPreview({ fileName, rows, leftOut, bankTxns, onDone, onCancel }) {
  const list = useMemo(() => numberRepeats(rows), [rows]);
  const found = useMemo(() => matchImport(bankTxns, list), [bankTxns, list]);
  const by = k => found.filter(x => x.kind === k), fresh = by("new"), saved = by("saved"), swap = by("swapped"), unsure = by("unsure");
  const [pick, setPick] = useState(new Set());
  const [fix, setFix] = useState(true);
  const [busy, setBusy] = useState(false);
  const adding = [...fresh, ...unsure.filter(x => pick.has(x.row))].map(x => x.row);
  const end = closing(rows);
  const inApp = end && bankTxns.filter(t => t.date <= end.date).reduce((s, t) => s + t.credit - t.debit, 0) + adding.reduce((s, t) => s + t.credit - t.debit, 0)
    + (fix ? swap.reduce((s, x) => s + (x.with.date > end.date ? x.row.credit - x.row.debit : 0), 0) : 0);
  const gap = end ? Math.round((inApp - end.balance) * 100) / 100 : 0;

  async function go() {
    setBusy(true);
    try {
      const fixed = {};
      if (fix) for (const x of swap) { try { await db.setBankTxnDate(x.with.id, x.row.date); fixed[x.with.id] = x.row.date; } catch { /* that date already holds the same entry: it shows under saved twice */ } }
      const res = await db.importBankBatch(fileName, adding);
      const n = Object.keys(fixed).length;
      notify([adding.length ? `${many(res.txns.length, "entry", "entries")} added.` : "Nothing new to add.", n ? `${many(n, "date")} corrected.` : "", saved.length ? `${saved.length} already saved, left as they are.` : ""].filter(Boolean).join(" "), "ok");
      onDone(res, fixed);
    } catch (e) { notify(e.message, "err"); } finally { setBusy(false); }
  }

  return (
    <div>
      <div style={{ fontWeight: 700, marginBottom: 10 }}>{fileName}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <Badge type="green">{fresh.length} new</Badge><Badge type="muted">{saved.length} already saved</Badge>
        {swap.length > 0 && <Badge type="amber">{swap.length} saved with a wrong date</Badge>}
        {unsure.length > 0 && <Badge type="amber">{unsure.length} to check</Badge>}
        {leftOut > 0 && <Badge type="red">{many(leftOut, "line")} without a readable date</Badge>}
      </div>
      {swap.length > 0 && <label className="check" style={{ marginBottom: 12 }}><input type="checkbox" checked={fix} onChange={e => setFix(e.target.checked)} /> Correct {many(swap.length, "entry", "entries")} saved earlier with day and month swapped, for example {fmtDate(swap[0].with.date)} to {fmtDate(swap[0].row.date)}</label>}
      {unsure.length > 0 && <div className="callout callout-amber" style={{ marginBottom: 12 }}>
        <b>Is this the same payment?</b> An entry with the same date and amount is already saved, but the wording differs. Tick a line only if it is another payment.
        {unsure.map((x, i) => <label key={i} style={{ display: "grid", gridTemplateColumns: "auto 1fr 1fr", gap: 12, marginTop: 10, alignItems: "start" }}>
          <input type="checkbox" checked={pick.has(x.row)} onChange={e => setPick(p => { const n = new Set(p); e.target.checked ? n.add(x.row) : n.delete(x.row); return n; })} />
          <div><small style={{ color: "var(--text3)" }}>In this file</small><Txn t={x.row} /></div><div><small style={{ color: "var(--text3)" }}>Already saved</small><Txn t={x.with} /></div></label>)}
      </div>}
      {fresh.length > 0 && <details style={{ marginBottom: 12 }}><summary style={{ cursor: "pointer", fontSize: 12.5 }}>See the new entries</summary><div style={{ maxHeight: 300, overflow: "auto", display: "grid", gap: 8, marginTop: 8 }}>{fresh.map((x, i) => <Txn key={i} t={x.row} />)}</div></details>}
      {end && <div className={`callout ${Math.abs(gap) < 1 ? "callout-blue" : "callout-amber"}`} style={{ marginBottom: 12 }}>
        Balance on {fmtDate(end.date)}: the statement says <b>{fmt(end.balance)}</b>, the app will show <b>{fmt(inApp)}</b>.{" "}
        {Math.abs(gap) < 1 ? "They match." : `The app is ${fmt(Math.abs(gap))} ${gap > 0 ? "higher" : "lower"}. Usual reasons: an earlier statement was never imported, the account had money before the first one, or an entry is saved twice.`}
      </div>}
      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn btn-ghost" disabled={busy} onClick={onCancel}>Back</button>
        <button className="btn btn-primary" disabled={busy || (!adding.length && !(fix && swap.length))} onClick={go}>{busy ? "Saving…" : adding.length ? `Add ${many(adding.length, "entry", "entries")}` : fix && swap.length ? "Correct the dates" : "Nothing new to add"}</button>
      </div>
    </div>
  );
}

const KEY = "ng-not-doubles";
const read = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { return new Set(); } };
const pairId = d => [d.a.id, d.b.id].join("-");
export function useDoubles(bankTxns) {
  const [ok, setOk] = useState(read);
  const list = useMemo(() => findDoubles(bankTxns).filter(d => !ok.has(pairId(d))), [bankTxns, ok]);
  const allow = d => setOk(s => { const n = new Set(s).add(pairId(d)); try { localStorage.setItem(KEY, JSON.stringify([...n])); } catch { /* shows again next time */ } return n; });
  return { list, allow };
}

export function DoublesPanel({ list, allow, books, bankLabels, canEdit, onRemoved, onLabel }) {
  const [busy, setBusy] = useState(false);
  const uses = t => books.uses[String(t.id)] || [];
  // Keep the one other tabs point to, then clean text, then the one with a name, then the one saved first
  const dirty = t => cleanText(t.description) !== t.description.replace(/\s+/g, " ").trim();
  const best = d => (dirty(d.a) && !dirty(d.b) && !uses(d.a).length) || (uses(d.b).length && !uses(d.a).length) || (!uses(d.a).length && bankLabels[d.b.key]?.label && !bankLabels[d.a.key]?.label) ? [d.b, d.a] : [d.a, d.b];
  const sure = list.filter(d => d.kind === "same" && !(uses(d.a).length && uses(d.b).length));
  async function drop(pairs) {
    setBusy(true);
    const gone = [];
    try {
      for (const [keep, out] of pairs) {
        const from = bankLabels[out.key], to = bankLabels[keep.key];
        if (from?.label && !to?.label && out.key !== keep.key) await onLabel([keep.key], { label: from.label, type: from.type });
        await db.deleteBankTxn(out.id); gone.push(out.id);
      }
      notify(`${many(gone.length, "double entry", "double entries")} removed`, "ok");
    } catch (e) { notify(e.message, "err"); } finally { if (gone.length) onRemoved(new Set(gone)); setBusy(false); }
  }
  if (!list.length) return null;
  const Side = ({ d, t, o }) => {
    const blocked = uses(o).length > 0;
    return <div style={{ background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--r)", padding: 10, display: "grid", gap: 8, alignContent: "start" }}>
      <Txn t={t} />
      <div style={{ fontSize: 11, color: "var(--text3)", overflowWrap: "anywhere" }}>From {t.source || "an earlier file"}{uses(t).length ? `. Used in: ${uses(t).map(u => u.text).join(", ")}` : ""}</div>
      {canEdit && <button className="btn btn-ghost btn-sm" disabled={busy || blocked} title={blocked ? "The other one is used in another tab. Unlink it there first." : ""} onClick={() => confirm(`Remove the other entry of ${fmt(o.debit || o.credit)} dated ${fmtDate(o.date)}?`) && drop([[t, o]])}>Keep this one</button>}
    </div>;
  };
  return (
    <div className="config-card" style={{ borderColor: "var(--amber)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <h3 style={{ margin: 0 }}>{many(list.length, "entry looks", "entries look")} saved twice</h3>
        {canEdit && sure.length > 0 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => confirm(`Remove ${many(sure.length, "double entry", "double entries")}? One of each stays, with its links to other tabs.`) && drop(sure.map(best))}>{busy ? "Removing…" : `Remove the ${sure.length} certain`}</button>}
      </div>
      <p style={{ fontSize: 12, color: "var(--text3)", margin: "6px 0 12px" }}>The same payment read from two files. Removing one also corrects the bank balance and every total that uses it.</p>
      <div style={{ display: "grid", gap: 14, maxHeight: 520, overflow: "auto" }}>
        {list.slice(0, 60).map(d => <div key={pairId(d)}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 6, alignItems: "center", flexWrap: "wrap" }}>
            <Badge type={d.kind === "same" ? "red" : "amber"}>{d.kind === "same" ? "Same payment" : d.kind === "swapped" ? "Day and month swapped. Keep the right date" : "Same date and amount, please check"}</Badge>
            {canEdit && d.kind !== "same" && <button className="btn btn-ghost btn-sm" onClick={() => allow(d)}>Both are real</button>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 8 }}><Side d={d} t={d.a} o={d.b} /><Side d={d} t={d.b} o={d.a} /></div>
        </div>)}
        {list.length > 60 && <div style={{ fontSize: 12, color: "var(--text3)" }}>Showing 60 of {list.length}.</div>}
      </div>
    </div>
  );
}
