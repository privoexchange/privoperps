// Perps calculator: PnL, target price, liquidation and position size from risk.   node test/calc/calc-test.mjs
const { pnlCalc, targetPrice, liqCalc, sizeForRisk, num } = await import("../../src/privo-calc.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) bad++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

const l = pnlCalc({ side: "BUY", entry: 2000, exit: 2100, qty: 2, lev: 10, feeRate: 0.0005 });
ok(near(l.notional, 4000) && near(l.margin, 400) && near(l.gross, 200), "long: value, margin and gross PnL");
ok(near(l.fees, (4000 + 4200) * 0.0005) && near(l.net, 200 - 4.1) && near(l.roe, (200 - 4.1) / 400) && near(l.move, 0.05), "long: fees on entry and exit value, net, return on margin");
const s = pnlCalc({ side: "SELL", entry: 2000, exit: 2100, qty: 2, lev: 5 });
ok(near(s.gross, -200) && near(s.roe, -0.25) && near(s.move, -0.05), "short loses when the price rises");
ok(pnlCalc({ side: "BUY", entry: 0, exit: 1, qty: 1 }) === null && pnlCalc({ side: "BUY", entry: 1, exit: 1, qty: 1, lev: 0.5 }) === null, "bad input gives nothing");

for (const side of ["BUY", "SELL"]) for (const roe of [0.5, -0.3, 2]) {
  const x = targetPrice({ side, entry: 1500, lev: 20, roe, feeRate: 0.0006 });
  const back = pnlCalc({ side, entry: 1500, exit: x, qty: 3, lev: 20, feeRate: 0.0006 });
  ok(near(back.roe, roe, 1e-9), `target price round-trips: ${side} ${roe * 100}% at 20x`);
}
ok(near(targetPrice({ side: "BUY", entry: 100, lev: 10, roe: 0.5 }), 105), "long +50% at 10x without fees is a 5% move");
ok(targetPrice({ side: "BUY", entry: 100, lev: 1, roe: -1.5 }) === null, "a loss larger than the margin has no price");

const lq = liqCalc({ side: "BUY", entry: 100, lev: 10, mmr: 0.05 });
ok(near(lq.px, 90 / 0.95) && lq.dist > 0 && lq.dist < 0.1, "long liquidation below entry, within 1/leverage");
const sq = liqCalc({ side: "SELL", entry: 100, lev: 10, mmr: 0.05 });
ok(near(sq.px, 110 / 1.05) && sq.px > 100, "short liquidation above entry");
ok(liqCalc({ side: "BUY", entry: 100, lev: 1, mmr: 0.05 }) === null, "1x long with its own margin is never liquidated (price would be 0)");

const z = sizeForRisk({ account: 1000, riskPct: 1, entry: 100, stop: 95, feeRate: 0 });
ok(z.side === "BUY" && near(z.risk, 10) && near(z.qty, 2) && near(z.notional, 200) && near(z.lev, 0.2), "1% of $1,000 with a $5 stop is 2 units long");
const zf = sizeForRisk({ account: 1000, riskPct: 1, entry: 100, stop: 105, feeRate: 0.001 });
const lossAtStop = pnlCalc({ side: "SELL", entry: 100, exit: 105, qty: zf.qty, feeRate: 0.001 }).net;
ok(zf.side === "SELL" && near(lossAtStop, -10, 1e-9), "stop above entry is a short, and the loss at the stop with fees is exactly the risk");
ok(sizeForRisk({ account: 1000, riskPct: 1, entry: 100, stop: 100 }) === null && sizeForRisk({ account: 1000, riskPct: 0, entry: 100, stop: 90 }) === null, "no size without a stop distance or a risk");

ok(num("1,234.5") === 1234.5 && Number.isNaN(num("")) && Number.isNaN(num("abc")) && num(" 2 000 ") === 2000, "number input");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
