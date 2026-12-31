// Tax settings and supplier tax details.
import React, { useState } from "react";
import * as cdb from "./complianceDb.js";
import { useStore, upsertIn, removeIn, reload } from "./finStore.js";
import { useAuth, canWrite } from "./auth.jsx";
import { STATES, checkGSTIN, checkPAN, panFromGSTIN } from "./taxLogic.js";
import { notify, FG, Modal, EmptyState, SearchBar, SetupNotice, exportRowsToExcel } from "./ui.jsx";

const SETUP = "Run supabase/002_compliance.sql in the Supabase SQL editor (after 001_security.sql), then reload.";

// ── Tax settings (admin) ─────────────────────────────────────────────────────
export function TaxSettingsView() {
  const { role } = useAuth();
  const st = useStore(["settings"]);
  const [f, setF] = useState(null);
  const v = f || st.settings;
  if (st.missing) return <SetupNotice title="GST & compliance tables not set up">{SETUP}</SetupNotice>;
  const set = k => e => setF({ ...v, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const isAdmin = role === "admin";
  async function save() {
    const g = checkGSTIN(v.gstin); if (g) return notify(g, "err");
    try { await cdb.saveSettings({ ...v, default_gst_rate: +v.default_gst_rate }); await reload("settings"); setF(null); notify("Settings saved", "ok"); } catch (e) { notify(e.message, "err"); }
  }
  const Toggle = ({ k, label, note }) => <label className="check" style={{ marginBottom: 10, alignItems: "flex-start" }}><input type="checkbox" disabled={!isAdmin} checked={!!v[k]} onChange={set(k)} /><span><b style={{ color: "var(--text)" }}>{label}</b>{note && <div style={{ fontSize: 11, color: "var(--text3)" }}>{note}</div>}</span></label>;
  return (
    <fieldset disabled={!isAdmin} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      {!isAdmin && <div className="callout">Only an admin can change these settings.</div>}
      <div className="config-card"><h3>Business details (printed on invoices)</h3>
        <div className="form-row cols-3">
          <FG label="Legal name"><input value={v.legal_name} onChange={set("legal_name")} /></FG>
          <FG label="GSTIN" note={checkGSTIN(v.gstin)}><input value={v.gstin} onChange={e => setF({ ...v, gstin: e.target.value.toUpperCase(), pan: panFromGSTIN(e.target.value) || v.pan, state_code: e.target.value.slice(0, 2) })} /></FG>
          <FG label="State"><select value={v.state_code} onChange={e => setF({ ...v, state_code: e.target.value, state: STATES[e.target.value] })}>{Object.entries(STATES).map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}</select></FG>
        </div>
        <div className="form-row cols-3">
          <FG label="PAN" note={checkPAN(v.pan)}><input value={v.pan} onChange={set("pan")} /></FG>
          <FG label="TAN (for TDS)" note={!v.tan ? "Needed for TDS challans and returns" : ""}><input value={v.tan} maxLength={10} onChange={e => setF({ ...v, tan: e.target.value.toUpperCase() })} /></FG>
          <FG label="LLPIN"><input value={v.llpin} onChange={set("llpin")} /></FG>
        </div>
        <div className="form-row cols-2">
          <FG label="Plant / registered address (on invoices)"><textarea rows={2} value={v.address} onChange={set("address")} /></FG>
          <FG label="Office address"><textarea rows={2} value={v.office_address} onChange={set("office_address")} /></FG>
        </div>
        <div className="form-row cols-4">
          <FG label="Phone"><input value={v.phone} onChange={set("phone")} /></FG>
          <FG label="Email"><input value={v.email} onChange={set("email")} /></FG>
          <FG label="Signatory line"><input value={v.signatory} onChange={set("signatory")} /></FG>
          <FG label="Invoice prefix" note="NGR → NGR/26-27/0001"><input value={v.invoice_prefix} maxLength={5} onChange={e => setF({ ...v, invoice_prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></FG>
        </div>
        <div className="form-row cols-4">
          <FG label="Bank"><input value={v.bank_name} onChange={set("bank_name")} /></FG>
          <FG label="Account no."><input value={v.bank_account} onChange={set("bank_account")} /></FG>
          <FG label="IFSC"><input value={v.bank_ifsc} onChange={set("bank_ifsc")} /></FG>
          <FG label="Branch"><input value={v.bank_branch} onChange={set("bank_branch")} /></FG>
        </div>
        <div className="form-row cols-3">
          <FG label="Default HSN" note="Quartz powder: 25062020"><input value={v.default_hsn} onChange={set("default_hsn")} /></FG>
          <FG label="Default GST rate %"><select value={v.default_gst_rate} onChange={set("default_gst_rate")}>{[0, 5, 12, 18, 28].map(r => <option key={r}>{r}</option>)}</select></FG>
          <FG label="Default unit"><select value={v.default_unit} onChange={set("default_unit")}>{["MTS", "KGS", "BAG", "NOS"].map(u => <option key={u}>{u}</option>)}</select></FG>
        </div>
        <FG label="Terms printed on invoices"><textarea rows={3} value={v.invoice_terms} onChange={set("invoice_terms")} /></FG>
      </div>
      <div className="config-card"><h3>What applies to us</h3>
        <FG label="GST return filing"><select value={v.gst_frequency} onChange={set("gst_frequency")} style={{ maxWidth: 360 }}><option value="monthly">Monthly (GSTR-1 by 11th, GSTR-3B by 20th)</option><option value="qrmp">Quarterly QRMP (turnover up to ₹5 Cr)</option></select></FG>
        <div style={{ height: 12 }} />
        <Toggle k="einvoice" label="E-invoicing applies" note="Mandatory once turnover in any year since 2017-18 crossed ₹5 Cr. Invoices to GST-registered buyers then need an IRN." />
        <Toggle k="buyer_194q" label="Our turnover last year was over ₹10 Cr" note="We must deduct 0.1% TDS on purchases of goods above ₹50 lakh from one seller in the year." />
      </div>
      {isAdmin && <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>{f && <button className="btn btn-ghost" onClick={() => setF(null)}>Discard</button>}<button className="btn btn-primary" disabled={!f} onClick={save}>Save settings</button></div>}
    </fieldset>
  );
}

// ── Suppliers with tax details (replaces the simple master) ─────────────────
export function SuppliersFullView({ onChanged }) {
  const { role } = useAuth();
  const st = useStore(["suppliers", "tdsSections"]);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const rows = st.suppliers.filter(s => !q || `${s.name} ${s.gstin} ${s.pan}`.toLowerCase().includes(q.toLowerCase()));
  const missing = st.suppliers.filter(s => !s.pan).length;
  async function save() {
    if (!edit.name?.trim()) return notify("Name is required", "err");
    const g = checkGSTIN(edit.gstin); if (g) return notify(g, "err");
    const p = checkPAN(edit.pan); if (p) return notify(p, "err");
    try { const row = await cdb.saveSupplierFull(edit); upsertIn("suppliers", row); onChanged?.(edit.id ? st.suppliers.map(x => (x.id === row.id ? row : x)) : [...st.suppliers, row]); setEdit(null); notify("Supplier saved", "ok"); } catch (e) { notify(e.message, "err"); }
  }
  async function del(s) {
    try {
      const use = await cdb.supplierUse(s.id);
      if (use.length) return notify(`${s.name} has ${use.join(", ")}, so it cannot be deleted. Delete those or move them to another supplier first.`, "err");
      if (!confirm(`Delete ${s.name}? This cannot be undone.`)) return;
      await cdb.deleteSupplier(s.id);
      removeIn("suppliers", s.id); onChanged?.(st.suppliers.filter(x => x.id !== s.id)); notify("Supplier deleted", "ok");
    } catch (e) { notify(e.code === "23503" ? `${s.name} is used in other entries, so it cannot be deleted.` : e.message, "err"); }
  }
  const set = k => e => setEdit(x => ({ ...x, [k]: e.target.value }));
  return (
    <>
      {missing > 0 && !st.missing && <div className="callout callout-amber">{missing} supplier(s) have no PAN. TDS on them must be deducted at 20%, and the TDS return needs PANs.</div>}
      <div className="table-wrap">
        <div className="table-toolbar"><h3>Suppliers & vendors <span className="mono" style={{ color: "var(--text3)" }}>· {st.suppliers.length}</span></h3>
          <div style={{ display: "flex", gap: 8 }}><SearchBar value={q} onChange={setQ} placeholder="Name, GSTIN, PAN…" />
            <button className="btn btn-ghost btn-sm" onClick={() => exportRowsToExcel("Suppliers", st.suppliers.map(s => ({ Name: s.name, GSTIN: s.gstin, PAN: s.pan, Type: s.entity_type, "TDS nature": s.tds_section, "MSME Udyam": s.msme_udyam, Contact: s.contact, Phone: s.phone, Email: s.email, Address: s.address })))}>Export</button>
            {canWrite(role) && <button className="btn btn-primary btn-sm" onClick={() => setEdit({ entity_type: "company" })}>+ Supplier</button>}</div></div>
        {!rows.length ? <EmptyState icon="⛏" message={st.loading ? "Loading…" : "No suppliers"} /> : <div className="table-scroll"><table>
          <thead><tr><th>Name</th><th>GSTIN</th><th>PAN</th><th>Type</th><th>TDS</th><th>Contact</th><th></th></tr></thead>
          <tbody>{rows.map(s => <tr key={s.id}>
            <td><b>{s.name}</b>{s.msme_udyam && <span className="chip" style={{ marginLeft: 6 }}>MSME</span>}</td>
            <td className="mono">{s.gstin || "—"}</td><td className="mono" style={{ color: s.pan ? undefined : "var(--red)" }}>{s.pan || "missing"}</td>
            <td>{s.entity_type || "—"}</td><td>{st.tdsSections.find(x => x.key === s.tds_section)?.old_section || "—"}</td>
            <td>{[s.contact, s.phone].filter(Boolean).join(" · ")}</td>
            <td className="r">{canWrite(role) && <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ ...s })}>Edit</button>}{canWrite(role) && <button className="btn btn-danger btn-sm" style={{ marginLeft: 6 }} aria-label={`Delete ${s.name}`} onClick={() => del(s)}>Delete</button>}</td>
          </tr>)}</tbody></table></div>}
      </div>
      {edit && <Modal title={edit.id ? `Edit ${edit.name}` : "New supplier"} onClose={() => setEdit(null)} size="modal-lg" foot={<><button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
        <div className="form-row cols-3">
          <FG label="Name *"><input value={edit.name || ""} onChange={set("name")} autoFocus /></FG>
          <FG label="GSTIN" note={checkGSTIN(edit.gstin)}><input maxLength={15} value={edit.gstin || ""} onChange={e => { const g = e.target.value.toUpperCase(); setEdit(x => ({ ...x, gstin: g, ...(g.length === 15 && !checkGSTIN(g) ? { pan: panFromGSTIN(g), state_code: g.slice(0, 2) } : {}) })); }} /></FG>
          <FG label="PAN" note={checkPAN(edit.pan)}><input maxLength={10} value={edit.pan || ""} onChange={e => setEdit(x => ({ ...x, pan: e.target.value.toUpperCase() }))} /></FG>
        </div>
        <div className="form-row cols-3">
          <FG label="Payee type (for TDS rate)"><select value={edit.entity_type || "company"} onChange={set("entity_type")}><option value="individual">Individual / proprietor</option><option value="huf">HUF</option><option value="company">Company</option><option value="firm">Firm / LLP</option><option value="other">Other</option></select></FG>
          <FG label="Usual TDS nature"><select value={edit.tds_section || ""} onChange={set("tds_section")}><option value="">None (e.g. material supplier)</option>{st.tdsSections.map(x => <option key={x.key} value={x.key}>{x.label} ({x.old_section})</option>)}</select></FG>
          <FG label="MSME Udyam no."><input value={edit.msme_udyam || ""} onChange={set("msme_udyam")} placeholder="UDYAM-TS-…" /></FG>
        </div>
        <div className="form-row cols-3">
          <FG label="Contact"><input value={edit.contact || ""} onChange={set("contact")} /></FG>
          <FG label="Phone"><input value={edit.phone || ""} onChange={set("phone")} /></FG>
          <FG label="Email"><input value={edit.email || ""} onChange={set("email")} /></FG>
        </div>
        <div className="form-row cols-3">
          <FG label="Address" span={2}><textarea rows={2} value={edit.address || ""} onChange={set("address")} /></FG>
          <div><FG label="Lower TDS certificate no."><input value={edit.lower_tds_cert || ""} onChange={set("lower_tds_cert")} /></FG>
            <FG label="Certificate rate %"><input type="number" step="0.01" value={edit.lower_tds_rate ?? ""} onChange={set("lower_tds_rate")} /></FG></div>
        </div>
      </Modal>}
    </>
  );
}
