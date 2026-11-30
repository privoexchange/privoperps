// PRIVO Wrapped: the year's numbers and the trader type.   node tools/wrapped/wrapped-test.mjs
const { wrapStats, persona, wrapYear, sampleData } = await import("../../src/privo-wrapped.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) bad++; };
const DAY = 86400000, U = (m, d, h = 12) => Date.UTC(2026, m, d, h);

const spot = [
  { hash: "0x0", ts: Date.UTC(2025, 11, 20, 12), sym: "TSLA", side: "buy", qty: 1, usdg: 300 }, // last year
  { hash: "0x1", ts: U(0, 5), sym: "TSLA", side: "buy", qty: 1, usdg: 500 },
  { hash: "0x2", ts: U(2, 2), sym: "TSLA", side: "sell", qty: 2, usdg: 1000 },               // avg 400 → +200
  { hash: "0x3", ts: U(2, 2, 15), sym: "NVDA", side: "buy", qty: 2, usdg: 400 },
  { hash: "0x4", ts: U(3, 1), sym: "NVDA", side: "sell", qty: 2, usdg: 360 },                 // −40
  { hash: "0x5", ts: U(4, 4), sym: "ETH", side: "buy", qty: 0.1, usdg: 300 },
];
const perps = [{ symbol: "PERP_BTC_USDC", side: "SELL", executed_price: 100000, executed_quantity: 0.01, realized_pnl: 25, executed_timestamp: U(4, 6) }];
const s = wrapStats(spot, perps, { year: 2026, tzOffsetMin: 0 });
ok(s.trades === 6 && s.spotTrades === 5 && s.perpTrades === 1, "counts only this year's trades (spot and perps)");
ok(s.volume === 500 + 1000 + 400 + 360 + 300 + 1000, "volume adds spot USDG and perps size");
ok(s.top.sym === "TSLA" && s.top.trades === 2 && s.marketCount === 4, "top market by volume, markets counted");
ok(Math.abs(s.realized - (200 - 40 + 25)) < 1e-9 && s.closes === 3 && s.wins === 2, "realized PnL uses last year's buy as cost");
ok(s.best.sym === "TSLA" && Math.abs(s.best.ret - 25) < 1e-9, "best call is the biggest win, return on cost");
ok(s.worst.sym === "NVDA" && s.worst.pnl === -40, "worst close");
ok(s.busiestDay.date === "2026-03-02" && s.busiestDay.trades === 2, "busiest day");
ok(s.favWeekday === new Date(U(2, 2)).getUTCDay(), "favourite weekday");
ok(Math.abs(s.cryptoShare - 1300 / 3560) < 1e-9, "crypto share counts ETH and BTC perps");
ok(wrapStats(spot, perps, { year: 2025, tzOffsetMin: 0 }).trades === 1, "another year shows only that year");
ok(wrapStats([], [], { year: 2026 }).trades === 0 && wrapStats([], [], { year: 2026 }).best === null, "an empty year has no numbers to invent");

const base = { trades: 30, perpShare: 0, avgHoldMs: 5 * DAY, closes: 4, winRate: 0.5, sells: 5, marketCount: 3, cryptoShare: 0 };
ok(persona({ ...base, trades: 2 }).key === "newcomer", "fewer than 3 trades: Newcomer");
ok(persona({ ...base, perpShare: 0.7 }).key === "pilot", "mostly perps: Perps Pilot");
ok(persona({ ...base, avgHoldMs: 3 * 3600000 }).key === "scalper", "short holds, many trades: Scalper");
ok(persona({ ...base, closes: 8, winRate: 0.75 }).key === "sniper", "high win rate: Sniper");
ok(persona({ ...base, sells: 0, avgHoldMs: null }).key === "diamond", "never sold: Diamond Hands");
ok(persona({ ...base, marketCount: 12 }).key === "collector", "many markets: Collector");
ok(persona({ ...base, cryptoShare: 0.8 }).key === "native", "mostly crypto: Crypto Native");
ok(persona(base).key === "picker", "otherwise: Stock Picker");

ok(wrapYear(new Date(2027, 0, 5)) === 2026 && wrapYear(new Date(2026, 11, 1)) === 2026 && wrapYear(new Date(2027, 1, 1)) === 2027, "early January still shows last year");
const ex = sampleData(2025), es = wrapStats(ex.spot, ex.perps, { year: 2025 });
ok(es.trades > 40 && es.top && es.best && es.persona, "the example year has every slide's numbers");

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
