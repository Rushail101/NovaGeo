// Supabase returns at most 1,000 rows per request and gives no warning when it cuts a list short.
// fetchAll asks page by page until it has every row, so totals are always worked out on the full books.
// `make` must build a fresh query each time, with an order that ends in a unique column.
export const PAGE = 1000;

export async function fetchAll(make) {
  const rows = [];
  for (;;) {
    const { data, error } = await make().range(rows.length, rows.length + PAGE - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return { data: rows, error: null };
  }
}
