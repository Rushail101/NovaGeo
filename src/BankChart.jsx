import { useEffect, useMemo, useRef, useState } from "react";
import { fmt } from "./ui.jsx";
import { dailyBalances, since } from "./bankSeries.js";

const H = 210, TOP = 14, BOTTOM = 26;
const day = d => new Date(d + "T12:00:00").getTime();
const show = d => new Date(d + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monthsAgo = n => { const d = new Date(); d.setMonth(d.getMonth() - n); return iso(d); };

// Dashboard: bank balance over time, from the imported statements. Point at or touch the line to read a day.
export default function BankChart({ bankTxns }) {
  const box = useRef(null);
  const [w, setW] = useState(0);
  const [range, setRange] = useState(0);
  const [at, setAt] = useState(null);
  const all = useMemo(() => dailyBalances(bankTxns), [bankTxns]);
  const pts = useMemo(() => since(all, range ? monthsAgo(range) : null), [all, range]);

  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [all.length > 0]);

  if (!all.length) return null;
  const today = iso(new Date());
  const last = pts.at(-1), end = last.date > today ? last.date : today;
  const t0 = day(pts[0].date), span = Math.max(1, day(end) - t0);
  const max = Math.max(0, ...pts.map(p => p.balance)), min = Math.min(0, ...pts.map(p => p.balance));
  const x = d => 6 + ((day(d) - t0) / span) * (w - 12);
  const y = v => TOP + ((max - v) / Math.max(1, max - min)) * (H - TOP - BOTTOM);
  // A balance holds until the next transaction, so the line moves in steps
  let line = `M${x(pts[0].date)} ${y(pts[0].balance)}`;
  for (const p of pts.slice(1)) line += `H${x(p.date)}V${y(p.balance)}`;
  line += `H${x(end)}`;

  const pick = e => {
    const r = box.current.getBoundingClientRect();
    const t = t0 + ((e.clientX - r.left - 6) / Math.max(1, w - 12)) * span + 432e5;
    setAt(pts.findLast(p => day(p.date) <= t) || pts[0]);
  };
  const now = at || last;

  return (
    <div className="bank-chart">
      <div className="bank-chart-head">
        <div>
          <div className="bank-chart-label">{at ? `Bank balance after ${show(at.date)}` : "In the bank"}</div>
          <div className="bank-chart-value">{fmt(now.balance)}</div>
        </div>
        <div className="bank-chart-range">
          {[[3, "3 months"], [6, "6 months"], [0, "All"]].map(([n, l]) => (
            <button key={n} type="button" className={range === n ? "on" : ""} aria-pressed={range === n} onClick={() => { setRange(n); setAt(null); }}>{l}</button>
          ))}
        </div>
      </div>
      <div ref={box} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label={`Bank balance from ${show(pts[0].date)} to today, now ${fmt(last.balance)}`}>
            <path d={`${line}V${y(0)}H${x(pts[0].date)}Z`} fill="#0d0d0d" opacity=".13" />
            {min < 0 && <path d={`M6 ${y(0)}H${w - 6}`} stroke="#0d0d0d" strokeDasharray="4 4" opacity=".5" />}
            <path d={line} fill="none" stroke="#0d0d0d" strokeWidth="2.5" strokeLinejoin="round" />
            {at && <path d={`M${x(at.date)} ${TOP}V${H - BOTTOM}`} stroke="#0d0d0d" opacity=".45" />}
            <circle cx={at ? x(at.date) : x(end)} cy={y(now.balance)} r="5" fill="#0d0d0d" />
            <text x="6" y={H - 6}>{show(pts[0].date)}</text>
            <text x={w - 6} y={H - 6} textAnchor="end">Today</text>
          </svg>
        )}
      </div>
    </div>
  );
}
