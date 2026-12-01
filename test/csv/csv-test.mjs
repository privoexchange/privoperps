// Trade history CSV: rows, cost basis, escaping, period filter.   node tools/csv/csv-test.mjs
const { tradeRows, toCsv, cell, fileName, HEADER } = await import("../../src/privo-csv.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) bad++; };

const D = Date.UTC(2026, 10, 1, 12, 0, 0);
const spot = [
  { hash: "0xA1", ts: D, sym: "TSLA", side: "buy", qty: 2, usdg: 800 },
  { hash: "0xa2", ts: D + 86400000, sym: "TSLA", side: "buy", qty: 2, usdg: 1000 },
  { hash: "0xa3", ts: D + 2 * 86400000, sym: "TSLA", side: "sell", qty: 1, usdg: 500 },
  { hash: "0xb1", ts: D + 3 * 86400000, sym: "NVDA", side: "sell", qty: 1, usdg: 180 }, // no known cost
];
const perps = [{ id: 77, symbol: "PERP_ETH_USDC", side: "SELL", executed_price: "3000", executed_quantity: "0.5", fee: "0.6", realized_pnl: "-12.5", executed_timestamp: D + 4 * 86400000 }];
const rows = tradeRows(spot, perps);
ok(rows.length === 5, "one row per spot trade and perps fill");
ok(rows.every(r => r.length === HEADER.length), "every row has every column");
ok(rows[0][2] === "Perp" && rows[0][1] === "ETH-PERP" && rows[rows.length - 1][7] === "", "newest first, perps named like the app");
const sell = rows.find(r => r[10] === "0xa3");
ok(sell && sell[8] === "450" && sell[9] === "50", "a spot sell carries its average cost (450) and realized PnL (+50)");
ok(rows.find(r => r[10] === "0xA1")[5] === "400" && rows.find(r => r[10] === "0xA1")[8] === "", "a buy has its price and no cost basis or PnL");
ok(rows.find(r => r[10] === "0xb1")[9] === "", "a sell with no tracked purchase has no made-up PnL");
ok(rows[0][7] === "0.6" && rows[0][9] === "-12.5" && rows[0][6] === "1500", "perps fill: fee, Orderly's realized PnL and value");
ok(rows[rows.length - 1][0] === "2026-11-01 12:00:00", "times are UTC");

const recent = tradeRows(spot, perps, { from: D + 2 * 86400000 });
ok(recent.length === 3, "the period filter keeps only later trades");
ok(recent.find(r => r[10] === "0xa3")[9] === "50", "the realized PnL still uses purchases from before the period");

ok(cell("a,b") === '"a,b"' && cell('say "hi"') === '"say ""hi"""', "commas and quotes are quoted");
ok(cell("=HYPERLINK(1)") === "'=HYPERLINK(1)" && cell("@x") === "'@x", "formula-looking text stays text");
ok(cell("-12.5") === "-12.5" && cell(3) === "3", "negative and plain numbers stay numbers");
const csv = toCsv(rows);
ok(csv.startsWith("﻿Date (UTC),Market,") && csv.endsWith("\r\n") && csv.split("\r\n").length === rows.length + 2, "UTF-8 BOM, header, CRLF lines");
ok(fileName("0x1234ABCDEF", 7, D) === "privo-trades-0x1234ab-7d-2026-11-01.csv" && fileName("0xabc", 0, D).includes("-all-"), "file name has the wallet, period and date");
ok(tradeRows([], []).length === 0, "no trades, no rows");

// Orderly returns only the latest 500 fills of a query: paging back by end_t reaches the older ones.
const { pageTradesBack } = await import("../../src/privo-perps.js");
const all = Array.from({ length: 1234 }, (_, i) => ({ id: i, executed_timestamp: 1e12 + Math.floor(i / 2) * 1000 })); // two fills per second
const asked = [];
const fake = async q => { asked.push(q); const p = new URLSearchParams(q), s = +(p.get("start_t") || 0), e = +(p.get("end_t") || Infinity), n = +p.get("size");
  return all.filter(t => t.executed_timestamp >= s && t.executed_timestamp <= e).sort((a, b) => b.executed_timestamp - a.executed_timestamp).slice(0, n); };
const got = await pageTradesBack(fake);
ok(got.length === 1234 && new Set(got.map(t => t.id)).size === 1234 && got[0].id >= 1232, "every fill once, past the 500 cap, newest first (" + asked.length + " requests)");
const since = await pageTradesBack(fake, { start_t: 1e12 + 300 * 1000 });
ok(since.length === 1234 - 600 && since.every(t => t.executed_timestamp >= 1e12 + 300000), "start_t keeps only later fills");
ok((await pageTradesBack(fake, { maxPages: 1 })).length === 500, "maxPages bounds the requests");
ok((await pageTradesBack(async () => [])).length === 0, "no fills, one request, nothing");

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
