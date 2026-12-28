// Bank balance at the end of each day that had a transaction, oldest first: [{ date, balance }]
export function dailyBalances(txns) {
  const byDay = {};
  let undated = 0;
  for (const t of txns || []) {
    const v = (Number(t.credit) || 0) - (Number(t.debit) || 0);
    const d = String(t.date || t.txn_date || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) byDay[d] = (byDay[d] || 0) + v;
    else undated += v; // still counted, so the last point always equals the Bank Balance card
  }
  let b = undated;
  return Object.keys(byDay).sort().map(date => ({ date, balance: (b += byDay[date]) }));
}

// The same list cut to start at `from`, beginning with the balance carried into that day
export function since(series, from) {
  if (!from || !series.length || series[0].date >= from) return series;
  const before = series.filter(p => p.date < from).at(-1);
  return [{ date: from, balance: before.balance }, ...series.filter(p => p.date >= from)];
}
