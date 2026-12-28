// A double tap on Save sends the same new record twice. While the first is on its way, and for a moment after, an identical
// one gets the first one's answer instead of being saved again. Covers every form in the app.
export function onceFetch(send, hold = 1500) {
  const recent = new Map();
  return async (url, init = {}) => {
    const u = String(url?.url || url), body = init.body;
    if ((init.method || "GET").toUpperCase() !== "POST" || typeof body !== "string" || !/\/rest\/v1\//.test(u) || /\/rpc\//.test(u)) return send(url, init);
    const key = u + "\n" + body;
    if (!recent.has(key)) {
      const p = send(url, init);
      recent.set(key, p);
      p.then(r => (r.ok ? setTimeout(() => recent.delete(key), hold) : recent.delete(key)), () => recent.delete(key));
    }
    return (await recent.get(key)).clone();
  };
}
