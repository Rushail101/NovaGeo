// Reads the plant app's trucks through the connection code. Only names go the other way.
import { supabase } from "./supabase.js";
const gone = e => /schema cache|does not exist|PGRST205|42P01/i.test(`${e?.code} ${e?.message}`);
const ok = ({ data, error }) => { if (error) throw error; return data; };

export async function loadLink() {
  try {
    const [link, trucks] = await Promise.all([supabase.from("plant_link").select("*").then(ok), supabase.from("purchase_trucks").select("*").then(ok)]);
    return { ready: true, link: link[0] || null, trucks };
  } catch (e) { if (gone(e)) return { ready: false, link: null, trucks: [] }; throw e; }
}
export async function saveLink(row) { return ok(await supabase.from("plant_link").upsert({ id: 1, ...row, updated_at: new Date().toISOString() }, { onConflict: "id" }).select("*").single()); }
export async function removeLink() { ok(await supabase.from("plant_link").delete().eq("id", 1)); }
export async function linkTrucks(ids, purchaseId) { return ok(await supabase.from("purchase_trucks").upsert(ids.map(id => ({ id, purchase_id: String(purchaseId) })), { onConflict: "id" }).select("*")); }
export async function unlinkTrucks(ids) { ok(await supabase.from("purchase_trucks").delete().in("id", ids)); }

export async function sync(link, names) {
  let res;
  try {
    res = await fetch(`${link.url}/rest/v1/rpc/ng_link_sync`, { method: "POST", headers: { "content-type": "application/json", apikey: link.anon_key }, body: JSON.stringify({ p_key: link.link_key, p_names: names }) });
  } catch { throw new Error("The plant app could not be reached. Check the internet connection and try again."); }
  const x = await res.json().catch(() => null);
  if (!res.ok) throw new Error(/schema cache|could not find/i.test(x?.message || "") ? "The plant app's database needs the latest setup.sql first." : x?.message || `The plant app answered with an error (${res.status}).`);
  return x;
}
