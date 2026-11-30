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

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
