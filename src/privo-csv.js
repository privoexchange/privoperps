// Trade history as CSV, for a spreadsheet or tax software. One row per trade: spot buys and sells from the trade journal
// in this browser (privo-journal.js, baskets and filled limit / DCA orders included) and perps fills from Orderly.
// Spot sells carry their cost basis and realized PnL at average cost (same as the Wallet page); perps fills carry
// Orderly's fee and realized PnL. Times are UTC. Wallet-free and testable in Node; the download runs in the browser.
import { realizedEvents } from "./privo-journal.js";

export const HEADER = ["Date (UTC)", "Market", "Product", "Side", "Quantity", "Price (USDG)", "Value (USDG)", "Fee (USDG)", "Cost basis (USDG)", "Realized PnL (USDG)", "Transaction"];

const num = (x, d = 6) => x == null || !isFinite(x) ? "" : String(+(+x).toFixed(d));
const iso = ts => new Date(ts).toISOString().replace("T", " ").slice(0, 19);

// One cell: quoted when it holds a comma, quote or line break. Text that a spreadsheet would run as a formula
// (=, +, -, @, tab, CR at the start) gets a leading ' so it stays text; plain numbers are left alone.
export function cell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
// The file: UTF-8 with a byte-order mark (so Excel reads it as UTF-8), CRLF line ends.
export const toCsv = (rows, header = HEADER) => "﻿" + [header, ...rows].map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";

// spot: journal trades { ts, sym, side: "buy"|"sell", qty, usdg, hash }. perps: Orderly /v1/trades rows.
// from: only trades at or after this time (ms); 0 for all. Newest first.
export function tradeRows(spot = [], perps = [], { from = 0 } = {}) {
  const ev = new Map(realizedEvents(spot).map(e => [e.hash.toLowerCase() + ":" + e.sym, e])); // realized over the whole history
  const out = [];
  for (const t of spot) {
    if (t.ts < from || !(t.qty > 0)) continue;
    const e = t.side === "sell" ? ev.get(String(t.hash).toLowerCase() + ":" + t.sym) : null;
    out.push({ ts: t.ts, row: [iso(t.ts), t.sym, "Spot", t.side === "buy" ? "Buy" : "Sell", num(t.qty, 8), num(t.usdg / t.qty), num(t.usdg, 2), "",
      e ? num(e.cost, 2) : "", e ? num(e.pnl, 2) : "", t.hash || ""] });
  }
  for (const r of perps) {
    const ts = +r.executed_timestamp, qty = +r.executed_quantity, px = +r.executed_price;
    if (!(ts >= from) || !(qty > 0)) continue;
    const pnl = +r.realized_pnl || 0;
    out.push({ ts, row: [iso(ts), String(r.symbol).replace("PERP_", "").replace("_USDC", "") + "-PERP", "Perp", r.side === "BUY" ? "Buy" : "Sell", num(qty, 8), num(px), num(qty * px, 2),
      num(+r.fee || 0, 4), "", pnl ? num(pnl, 2) : "", "Orderly trade " + (r.id ?? r.order_id ?? "")] });
  }
  return out.sort((a, b) => b.ts - a.ts).map(x => x.row);
}

// privo-trades-0x1234ab-all-2026-12-01.csv
export function fileName(addr, days, now = Date.now()) {
  return "privo-trades-" + String(addr || "wallet").slice(0, 8).toLowerCase() + "-" + (days ? days + "d" : "all") + "-" + new Date(now).toISOString().slice(0, 10) + ".csv";
}

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
