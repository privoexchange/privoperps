// Daily market recap: breadth, movers, volume, stocks vs crypto, perps and Smart Money.   node test/recap/recap-test.mjs
const { recapStats, dayKey } = await import("../../src/privo-recap.js");
const { MARKETS } = await import("../../src/privo-swap.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) bad++; };

const spot = {
  TSLA: { px: 420, chg: 4.2, vol: 150000, depth: 4e5 }, NVDA: { px: 180, chg: -2.5, vol: 90000 }, AAPL: { px: 230, chg: 1.1, vol: 20000 },
  AMZN: { px: 200, chg: 0.01, vol: 5000 }, ETH: { px: 3000, chg: 6.5, vol: 300000 }, BTC: { px: 90000, chg: null, vol: 1000 },
  PRIVO: { px: 0.00002, chg: -8, vol: 4000 }, NOPE: { px: 1, chg: 50, vol: 1e9 },
};
const perps = { BTC: { chg24: 2, mark: 90000, funding: 0.01, oi: 10, vol: 5e6 }, SOL: { chg24: -7, mark: 150, funding: -0.03, oi: 100, vol: 2e6 }, TSLA: { chg24: 3.9, mark: 421, funding: 0.005, oi: 5, vol: 1e5 } };
const s = recapStats({ spot, perps, names: { TSLA: "Tesla" }, now: Date.UTC(2026, 11, 2, 12) });
ok(s.count === 7 && !s.markets.some(m => m.sym === "NOPE"), "only listed markets with a price count (an unknown symbol is ignored)");
ok(s.markets.find(m => m.sym === "BTC").chg === 2, "a pool without its own 24h change falls back to the Orderly change");
ok(s.up === 4 && s.down === 2 && s.flat === 1, "breadth: 4 up, 2 down, AMZN at +0.01% counts as flat");
ok(s.gainers.map(m => m.sym).join() === "ETH,TSLA,BTC" && s.losers.map(m => m.sym).join() === "PRIVO,NVDA", "top gainers and losers, biggest first");
ok(s.active[0].sym === "ETH" && s.active.length === 5 && s.totalVol === 570000, "most traded by pool volume, total across markets");
ok(s.mood.name === "Mixed day", "4 of 7 up is a mixed day");
ok(Math.abs(s.stocks - 0.555) < 1e-9 && s.crypto === 2, "stocks vs crypto use the median move (even count: the middle two averaged)");
ok(s.perps.up.sym === "TSLA" && s.perps.down.sym === "SOL" && s.perps.down.perpOnly && s.perps.funding.sym === "SOL" && s.perps.busiest.sym === "BTC", "perps: biggest gain and drop, strongest funding, busiest");
ok(s.smart === null, "no radar, no Smart Money slide");

const allUp = recapStats({ spot: { TSLA: { px: 1, chg: 1 }, NVDA: { px: 1, chg: 2 }, ETH: { px: 1, chg: 3 } } });
ok(allUp.mood.name === "Green day" && allUp.losers.length === 0, "everything up is a green day with no losers");
const allDown = recapStats({ spot: { TSLA: { px: 1, chg: -1 }, NVDA: { px: 1, chg: -2 }, ETH: { px: 1, chg: 1 } } });
ok(allDown.mood.name === "Red day", "two of three down is a red day");
ok(recapStats({}).mood === null && recapStats({}).count === 0, "no feed, no recap");

const radar = { tracked: { wallets: 1200, smart: 40, trades24h: 900 }, flows: [
  { sym: "TSLA", smartBuy: 5, smartSell: 1, buyers: 40, sellers: 20 }, { sym: "NVDA", smartBuy: 1, smartSell: 4, buyers: 10, sellers: 30 },
  { sym: "ETH", smartBuy: 2, smartSell: 2, buyers: 80, sellers: 70 }] };
const r = recapStats({ spot, radar });
ok(r.smart.buying.map(f => f.sym).join() === "TSLA" && r.smart.selling.map(f => f.sym).join() === "NVDA" && r.smart.crowd.sym === "ETH" && r.smart.trades === 900, "Smart Money: lean by ranked wallets, busiest crowd, trade count");
ok(r.smart.capped === false && recapStats({ spot, radar: { ...radar, tracked: { ...radar.tracked, trades24h: 25000 } } }).smart.capped && !recapStats({ spot, radar: { ...radar, rules: { maxMoves: 50000 }, tracked: { ...radar.tracked, trades24h: 25000 } } }).smart.capped, "a full radar buffer reads as more than, against its own cap");
ok(recapStats({ spot, radar: { warming: true } }).smart === null && recapStats({ spot, radar: { error: true } }).smart === null, "a warming or failed radar is left out");
ok(dayKey(new Date(2026, 11, 2, 23, 59).getTime()) === "2026-12-2" && dayKey(new Date(2026, 11, 3, 0, 1).getTime()) === "2026-12-3", "the dot resets at local midnight");
ok(Object.keys(MARKETS).includes("PRIVO"), "PRIVO is a listed market");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
