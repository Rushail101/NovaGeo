// Plant Link: trucks and production from the plant app, next to the purchases and invoices entered here.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as pdb from "./plantDb.js";
import * as db from "./db.js";
import { matchPlant, uninvoiced, readCode, LIMIT } from "./plantMatch.js";
import { fmt, fmtDate, notify, BadgeComponent as Badge, StatCard, FG, Modal, EmptyState, exportReport } from "./ui.jsx";
import { weightReport } from "./reports.js";
import { useAuth, canWrite } from "./auth.jsx";

const kg = v => `${Math.round(v).toLocaleString("en-IN")} kg`;
const plural = (n, a, b = a + "s") => `${n} ${n === 1 ? a : b}`;
const tons = v => `${(v / 1000).toLocaleString("en-IN", { maximumFractionDigits: 2 })} t`;
// One supplier's running weight account, in a sentence
export const balanceText = a => (Math.abs(a.diff) < 1 ? "Even" : a.diff < 0 ? `${kg(-a.diff)} still to receive` : `${kg(a.diff)} more received than invoiced`);
// The trucks that came on one purchase, one line each, with their total when there are several
export const TruckList = ({ r }) => <>{r.trucks.length > 1 && <div style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{kg(r.net)}, {r.trucks.length} trucks</div>}
  {[...r.trucks].sort((a, b) => a.date.localeCompare(b.date)).map(t => <div key={t.id} style={{ whiteSpace: "nowrap", marginTop: 2 }}><b>{t.vehicle}</b> {kg(t.net)}<div style={{ fontSize: 11, color: "var(--text3)" }}>{fmtDate(t.date)}</div></div>)}</>;
const STATUS = { claimed: "Claimed from supplier", settled: "Settled", accepted: "Accepted, no claim" };

// Loaded after the books, so a slow or missing connection never holds up the app
export function usePlant({ ready, purchases, suppliers, customers, invoices }) {
  const [st, setSt] = useState({ ready: true, link: null, links: [], data: null, error: "", busy: false, at: null });
  const names = useRef([]);
  names.current = [...suppliers.map(x => ({ kind: "supplier", name: x.name })), ...customers.map(x => ({ kind: "customer", name: x.name }))].filter(x => x.name);
  const refresh = useCallback(async link => {
    setSt(s => ({ ...s, busy: true, error: "" }));
    try { const data = await pdb.sync(link, names.current); setSt(s => ({ ...s, data, busy: false, at: new Date() })); return true; }
    catch (e) { setSt(s => ({ ...s, busy: false, error: e.message })); return false; }
  }, []);
  useEffect(() => {
    if (!ready) return;
    pdb.loadLink().then(l => { setSt(s => ({ ...s, ready: l.ready, link: l.link, links: l.trucks })); if (l.link) refresh(l.link); }).catch(e => setSt(s => ({ ...s, error: e.message })));
  }, [ready, refresh]);
  const m = useMemo(() => matchPlant({ trucks: st.data?.in || [], purchases, links: st.links, suppliers }), [st.data, st.links, purchases, suppliers]);
  const noInvoice = useMemo(() => uninvoiced(st.data?.out || [], invoices), [st.data, invoices]);
  async function connect(code) {
    const row = readCode(code);
    if (!row) throw new Error("This is not a connection code. Copy the whole code from the plant app: Plant setup, Finance app.");
    const data = await pdb.sync(row, names.current); // tried first, saved only if it works
    const link = await pdb.saveLink(row);
    setSt(s => ({ ...s, link, data, error: "", at: new Date() }));
  }
  async function disconnect() { await pdb.removeLink(); setSt(s => ({ ...s, link: null, data: null, error: "" })); }
  async function join(ids, purchaseId) { const rows = await pdb.linkTrucks(ids, purchaseId); setSt(s => ({ ...s, links: [...s.links.filter(l => !ids.includes(l.id)), ...rows] })); }
  async function part(ids) { await pdb.unlinkTrucks(ids); setSt(s => ({ ...s, links: s.links.filter(l => !ids.includes(l.id)) })); }
  return { ...st, m, noInvoice, refresh: () => refresh(st.link), connect, disconnect, join, part };
}

export function PlantLinkView({ plant, purchases, setPurchases, bankTxns, books, goTo, addFromTruck }) {
  const { role } = useAuth();
  const write = canWrite(role), admin = role === "admin";
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);
  const [pick, setPick] = useState(null);
  const [openAcc, setOpenAcc] = useState(null);
  const [close, setClose] = useState(null);
  const { m, data } = plant;
  const run = async (fn, msg) => { setBusy(true); try { await fn(); if (msg) notify(msg, "ok"); return true; } catch (e) { notify(e.message, "err"); return false; } finally { setBusy(false); } };

  if (!plant.ready) return <div className="config-card"><h3>One database step first</h3><p style={{ fontSize: 13, lineHeight: 1.6 }}>Run <b>004_plant_link.sql</b> in the SQL Editor of the <b>finance</b> Supabase project, then open this page again.</p></div>;
  if (!plant.link) return (
    <div className="config-card" style={{ maxWidth: 640 }}>
      <h3>Connect the plant app</h3>
      <ol style={{ fontSize: 13, lineHeight: 1.8, margin: "0 0 12px 18px" }}><li>In the plant app, sign in as admin and open <b>Plant setup</b>.</li><li>Under <b>Finance app</b>, press <b>Make a connection code</b> and copy it.</li><li>Paste it here.</li></ol>
      {admin ? <><FG label="Connection code"><textarea rows={4} value={code} onChange={e => setCode(e.target.value)} placeholder="NG1.…" /></FG>
        <button className="btn btn-primary" style={{ marginTop: 10 }} disabled={busy || !code.trim()} onClick={() => run(() => plant.connect(code), "Connected to the plant app").then(ok => ok && setCode(""))}>{busy ? "Connecting…" : "Connect"}</button></>
        : <p style={{ fontSize: 13 }}>Only an admin can connect the two apps.</p>}
      {plant.error && <div className="callout callout-amber" style={{ marginTop: 12 }}>{plant.error}</div>}
    </div>
  );

  const list = l => l.map(t => `${t.vehicle} (${fmtDate(t.date)}, ${kg(t.net)})`).join(", ");
  const paid = {}; bankTxns.forEach(t => { if (t.debit > 0 && books.classOf[t.id] === "cost") { const k = t.date.slice(0, 7); paid[k] = (paid[k] || 0) + t.debit; } });
  const came = {}; (data?.in || []).forEach(t => { const k = t.date.slice(0, 7); came[k] = (came[k] || 0) + t.net; });
  const sent = {}; (data?.out || []).forEach(t => { const k = t.date.slice(0, 7); sent[k] = (sent[k] || 0) + t.net; });
  const made = Object.fromEntries((data?.months || []).map(x => [x.month, x]));
  const months = [...new Set([...Object.keys(came), ...Object.keys(sent), ...Object.keys(made)])].sort().reverse().slice(0, 12);
  const t1 = v => (v ? (v / 1000).toFixed(1) : "0.0");

  async function saveClaim() {
    const credit = +edit.credit || 0;
    if (credit < 0) return notify("The credit cannot be below 0.", "err");
    await run(async () => { const p = await db.savePurchaseWeight(edit.r.p.id, { status: edit.status || null, credit, note: edit.note.trim() || null }); setPurchases(ps => ps.map(x => (x.id === p.id ? p : x))); setEdit(null); }, "Saved");
  }
  const message = a => `Dear ${a.name}, on the ${plural(a.invoices.length, "invoice")} ${a.invoices.map(r => r.p.invoiceNo).filter(Boolean).join(", ")} you billed ${kg(a.known.bill)}. Our weighbridge received ${kg(a.known.net)} against them. In total ${kg(a.short)} is short. Please issue a credit note of ${fmt(a.left)} including GST, or send the balance.`;
  async function saveClose() {
    const a = close.a, credit = +close.credit || 0, ps = [...a.invoices.map(r => r.p), ...(close.all ? a.waiting : [])].sort((x, y) => (x.date || "").localeCompare(y.date || "")), end = ps.at(-1);
    if (credit < 0) return notify("The credit cannot be below 0.", "err");
    await run(async () => {
      if (a.loose.length) await plant.join(a.loose.map(t => t.id), end.id); // so that these trucks are not counted again
      const done = await db.settleWeights(ps.map(p => p.id), end.id, { credit: (+end.weightCredit || 0) + credit, note: [end.weightNote, close.note.trim()].filter(Boolean).join(". ") || null });
      setPurchases(l => l.map(x => done.find(d => d.id === x.id) || x)); setClose(null);
    }, "Account closed. The next invoice and truck start from zero.");
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14, fontSize: 12.5, color: "var(--text3)" }}>
        <span>{plant.busy ? "Getting the latest trucks…" : plant.at ? `Plant data from ${plant.at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}. ${plural(data?.in.length || 0, "truck")} of quartz, ${data?.out.length || 0} sent out.` : "No plant data yet."}</span>
        <span style={{ display: "flex", gap: 8 }}><button className="btn btn-ghost btn-sm" disabled={plant.busy} onClick={plant.refresh}>Refresh</button>
          {admin && <button className="btn btn-ghost btn-sm" onClick={() => confirm("Disconnect the plant app? Purchases and claims stay as they are.") && run(plant.disconnect, "Disconnected")}>Disconnect</button>}</span>
      </div>
      {plant.error && <div className="callout callout-amber" style={{ marginBottom: 14 }}>{plant.error} {data ? "The figures below are from the last time it worked." : ""}</div>}

      {data && <>
        <div className="stats-grid">
          <StatCard label="Short, still open" value={fmt(m.left)} color="red" sub={m.open.length ? `${plural(m.open.length, "supplier")}, with GST` : "No supplier is short in total"} />
          <StatCard label="Credits received" value={fmt(m.credit)} color="green" sub="Taken off what you owe" />
          <StatCard label="Trucks without a purchase" value={m.unbilled.reduce((a, u) => a + u.trucks.length, 0)} color="amber" sub="Arrived, not entered here" />
          <StatCard label="Sent without an invoice" value={plant.noInvoice.length} color="blue" sub="Trucks to customers" />
        </div>

        {m.unbilled.length > 0 && <div className="config-card">
          <h3>Trucks without a purchase</h3>
          <p style={{ fontSize: 12, color: "var(--text3)", marginBottom: 6 }}>A truck joins its purchase by itself when supplier and invoice number are the same in both apps.</p>
          {m.unbilled.slice(0, 40).map(u => <div key={u.key} className="plant-row">
            <div style={{ minWidth: 0 }}><b>{u.supplier}</b>{u.invoice ? `, invoice ${u.invoice}` : ", no invoice number"}<div style={{ fontSize: 12, color: "var(--text3)", overflowWrap: "anywhere" }}>{list(u.trucks)}{u.bill ? `. Invoice says ${kg(u.bill)}` : ""}</div>
              {u.guess && <div style={{ fontSize: 12, marginTop: 2 }}>Looks like {u.guess.invoiceNo || u.guess.poNo || "the purchase"} of {fmtDate(u.guess.date)}, {kg(u.guess.quantityMT * 1000)}</div>}</div>
            {write && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {u.guess && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(() => plant.join(u.trucks.map(t => t.id), u.guess.id), "Joined")}>Yes, join</button>}
              <button className={`btn btn-sm ${u.guess ? "btn-ghost" : "btn-primary"}`} onClick={() => addFromTruck(u)}>Add purchase</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setPick({ u, id: "" })}>Choose purchase</button></div>}
          </div>)}
          {m.unbilled.length > 40 && <p style={{ fontSize: 12, color: "var(--text3)" }}>And {m.unbilled.length - 40} more.</p>}
        </div>}

        <div className="config-card">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}><h3 style={{ margin: 0 }}>Invoice weight against weighbridge</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => exportReport(weightReport(m))}>Export Excel</button></div>
          <p style={{ fontSize: 12, color: "var(--text3)", margin: "6px 0 10px" }}>Suppliers even out their invoices over several trucks, so only the total of each supplier counts. It is called short from {LIMIT}% below the invoices; smaller differences are normal between two weighbridges.</p>
          {m.accounts.map(a => { const show = openAcc === a.name; return <div key={a.name} className="wacc">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
              <div style={{ minWidth: 0 }}><b>{a.name}</b><div style={{ fontSize: 20, fontWeight: 700, margin: "2px 0", color: a.short ? "var(--red)" : "var(--text)" }}>{balanceText(a)}</div>
                <div style={{ fontSize: 12.5, color: "var(--text2)" }}>{plural(a.n, "invoice")}, {tons(a.bill)}. Received {tons(a.net)}.</div></div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><button className="btn btn-ghost btn-sm" aria-expanded={show} onClick={() => setOpenAcc(show ? null : a.name)}>{show ? "Hide" : "Show"} account</button>
                {a.left > 0 && <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(message(a)).then(() => notify("Message copied", "ok"), () => notify("Could not copy", "err"))}>Copy message to supplier</button>}
                {write && a.invoices.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setClose({ a, credit: "", note: "", all: false })}>Close account</button>}</div>
            </div>
            <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 4, lineHeight: 1.6 }}>
              {a.waiting.length > 0 && <div>{tons(a.wait)} is on {a.waiting.length === 1 ? `invoice ${a.waiting[0].invoiceNo || fmtDate(a.waiting[0].date)}, which has` : `${a.waiting.length} invoices that have`} no truck yet.{a.invoices.length > 0 ? ` Without ${a.waiting.length === 1 ? "it" : "them"}, ${Math.abs(a.near) < 1 ? "the rest is even" : `you received ${kg(Math.abs(a.near))} ${a.near < 0 ? "less" : "more"} than invoiced`}.` : ""}</div>}
              {a.loose.length > 0 && <div>{plural(a.loose.length, "truck")} ({tons(a.looseNet)}) {a.loose.length === 1 ? "is" : "are"} counted here but not joined to an invoice.</div>}
              {a.short > 0 && <div style={{ color: "var(--red)" }}>{kg(a.short)} short, worth {fmt(a.value)} with GST{a.credit > 0 ? `. Credit received ${fmt(a.credit)}, ${a.left > 0 ? `${fmt(a.left)} still open` : "nothing left open"}` : ""}.</div>}</div>
            {show && <div style={{ marginTop: 8 }}>{[...a.lines].reverse().map((x, i) => <div key={i} className="plant-row" style={{ flexWrap: "nowrap" }}><span>{x.what} {x.ref}<div style={{ fontSize: 11.5, color: "var(--text3)" }}>{fmtDate(x.date)}</div></span>
              <span className="mono" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{x.bill ? `−${kg(x.bill)}` : `+${kg(x.net)}`}<div style={{ fontSize: 11.5, color: "var(--text3)" }}>balance {x.balance > 0 ? "+" : x.balance < 0 ? "−" : ""}{kg(Math.abs(x.balance))}</div></span></div>)}
              <p style={{ fontSize: 11.5, color: "var(--text3)", margin: "6px 0 0" }}>Below zero: still to receive. Above zero: received more than invoiced.</p></div>}
          </div>; })}
          {m.rows.length > 0 && <h4 style={{ margin: "18px 0 8px", fontSize: 13 }}>Which trucks came on which invoice</h4>}
          {!m.rows.length ? <EmptyState icon="⚖" message="No truck is joined to a purchase yet" sub="Use the list above, or enter the same invoice number in both apps." /> :
            <div className="table-wrap"><table><thead><tr><th>Date</th><th>Supplier, invoice</th><th className="r">Invoice</th><th className="r">Received</th><th className="r">Credit</th><th>Status</th><th /></tr></thead>
              <tbody>{m.rows.map(r => <tr key={r.p.id}>
                <td className="mono" style={{ fontSize: 11 }}>{fmtDate(r.p.date)}</td>
                <td>{r.p.supplierName}<div style={{ fontSize: 11, color: "var(--text3)" }}>{[r.p.poNo, r.p.invoiceNo || "no invoice number"].filter(Boolean).join(", ")}<br />{r.trucks.map(t => t.vehicle).join(", ")}</div>{r.typo > 0 && <div style={{ fontSize: 11, color: "var(--amber)" }}>The plant typed {kg(r.typo)} from the invoice. Check which is right.</div>}</td>
                <td className="r mono">{kg(r.bill)}</td><td className="r mono">{kg(r.net)}</td>
                <td className="r mono">{r.credit > 0 ? fmt(r.credit) : ""}</td>
                <td>{r.p.weightStatus ? <Badge type={r.closed ? "green" : "amber"}>{STATUS[r.p.weightStatus]}</Badge> : <span style={{ fontSize: 12, color: "var(--text3)" }}>In the running account</span>}{r.p.weightNote && <div style={{ fontSize: 11, color: "var(--text3)" }}>{r.p.weightNote}</div>}</td>
                <td className="r">{write && <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ r, status: r.p.weightStatus || "", credit: r.credit ? String(r.credit) : "", note: r.p.weightNote || "" })}>Update</button>}</td>
              </tr>)}</tbody></table></div>}
        </div>

        {m.missing.length > 0 && <div className="config-card"><h3>Purchases with no truck at the plant</h3><p style={{ fontSize: 12, color: "var(--text3)", marginBottom: 6 }}>Billed, but no arrival is entered under that invoice number.</p>
          {m.missing.slice(0, 30).map(p => <div key={p.id} className="plant-row"><span>{fmtDate(p.date)} <b>{p.supplierName}</b>, {p.invoiceNo || "no invoice number"}</span><span className="mono">{kg(p.quantityMT * 1000)}, {fmt(p.totalAmount)}</span></div>)}</div>}

        {plant.noInvoice.length > 0 && <div className="config-card"><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><h3>Sent out, no sales invoice here</h3><button className="btn btn-ghost btn-sm" onClick={() => goTo("salesinvoices")}>Open Sales Invoices</button></div>
          {plant.noInvoice.slice(-30).reverse().map(t => <div key={t.id} className="plant-row"><span>{fmtDate(t.date)} <b>{t.customer}</b>, {t.vehicle}, order {t.order}</span><span>{kg(t.net)}, {t.invoice ? `invoice ${t.invoice} not found` : "no invoice number"}</span></div>)}</div>}

        {months.length > 0 && <div className="config-card"><h3>Month by month</h3><div className="table-wrap"><table><thead><tr><th>Month</th><th className="r">Quartz received (t)</th><th className="r">Powder made (t)</th><th className="r">Sent out (t)</th><th className="r">Running costs paid</th><th className="r">Cost per tonne made</th></tr></thead>
          <tbody>{months.map(k => <tr key={k}><td>{new Date(k + "-01T00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</td><td className="r mono">{t1(came[k])}</td><td className="r mono">{t1(made[k]?.made)}</td><td className="r mono">{t1(sent[k])}</td><td className="r mono">{fmt(paid[k] || 0)}</td><td className="r mono">{made[k]?.made > 0 && paid[k] ? fmt(paid[k] / (made[k].made / 1000)) : "—"}</td></tr>)}</tbody></table></div>
          <p style={{ fontSize: 11.5, color: "var(--text3)", marginTop: 8 }}>Running costs are what the bank paid that month, whenever the bill was from, so one month alone can look high or low.</p></div>}
      </>}

      {pick && <Modal title="Which purchase is this?" onClose={() => setPick(null)} foot={<><button className="btn btn-ghost" onClick={() => setPick(null)}>Cancel</button><button className="btn btn-primary" disabled={busy || !pick.id} onClick={() => run(() => plant.join(pick.u.trucks.map(t => t.id), pick.id), "Joined").then(ok => ok && setPick(null))}>Join</button></>}>
        <p style={{ fontSize: 13, marginBottom: 10 }}>{pick.u.supplier}: {list(pick.u.trucks)}</p>
        <FG label="Purchase"><select value={pick.id} onChange={e => setPick({ ...pick, id: e.target.value })}><option value="">Choose…</option>{[...purchases].sort((a, b) => Math.abs(new Date(a.date) - new Date(pick.u.date)) - Math.abs(new Date(b.date) - new Date(pick.u.date))).map(p => <option key={p.id} value={p.id}>{fmtDate(p.date)} · {p.supplierName} · {p.invoiceNo || "no number"} · {kg(p.quantityMT * 1000)}</option>)}</select></FG>
      </Modal>}

      {close && <Modal title={`Close the account of ${close.a.name}`} onClose={() => setClose(null)} foot={<><button className="btn btn-ghost" onClick={() => setClose(null)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={saveClose}>Close account</button></>}>
        <p style={{ fontSize: 13, marginBottom: 10, lineHeight: 1.6 }}>Use this when you and the supplier agree on the weights so far. {plural(close.a.invoices.length, "invoice")} ({tons(close.a.known.bill)}) and everything received ({tons(close.a.net)}) are marked settled, and the account starts again from zero.</p>
        {close.a.waiting.length > 0 && <label className="check" style={{ marginBottom: 10 }}><input type="checkbox" checked={close.all} onChange={e => setClose({ ...close, all: e.target.checked })} /> <span>Also close {close.a.waiting.map(p => p.invoiceNo || fmtDate(p.date)).join(", ")} ({tons(close.a.wait)}), which {close.a.waiting.length === 1 ? "has" : "have"} no truck</span></label>}
        <div className="form-row cols-2"><FG label="Credit from supplier (₹, with GST)" note="Leave empty if there is none. It is taken off what you owe them."><input type="number" min="0" value={close.credit} onChange={e => setClose({ ...close, credit: e.target.value })} /></FG>
          <FG label="Note"><input value={close.note} onChange={e => setClose({ ...close, note: e.target.value })} placeholder="Credit note number, who you spoke to" /></FG></div>
      </Modal>}

      {edit && <Modal title={`${edit.r.p.supplierName}, ${edit.r.p.invoiceNo || fmtDate(edit.r.p.date)}`} onClose={() => setEdit(null)} foot={<><button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={saveClaim}>Save</button></>}>
        <p style={{ fontSize: 13, marginBottom: 10 }}>Invoice {kg(edit.r.bill)}, received {kg(edit.r.net)}. Settled and accepted invoices leave the running account, together with their trucks.</p>
        <div className="form-row cols-2"><FG label="What happened"><select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value })}><option value="">Nothing yet</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></FG>
          <FG label="Credit from supplier (₹, with GST)" note="Taken off what you still owe them."><input type="number" min="0" value={edit.credit} onChange={e => setEdit({ ...edit, credit: e.target.value })} /></FG></div>
        <FG label="Note"><input value={edit.note} onChange={e => setEdit({ ...edit, note: e.target.value })} placeholder="Credit note number, who you spoke to" /></FG>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {edit.r.trucks.some(t => plant.links.some(l => l.id === t.id)) && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => plant.part(edit.r.trucks.map(t => t.id)), "Trucks separated").then(ok => ok && setEdit(null))}>Wrong truck, separate</button>}
        </div>
      </Modal>}
    </div>
  );
}
