// PRIVO Achievements: what each badge measures, XP and levels.   node tools/badges/badges-test.mjs
const { tradeFacts, badgeState, levelFor, newlyEarned, sampleFacts, ordersOf, BADGES, LEVELS } = await import("../../src/privo-badges.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) bad++; };
const DAY = 86400000, U = (m, d, h = 12) => Date.UTC(2026, m, d, h), NOW = U(10, 30);
const has = (st, id) => st.list.find(b => b.id === id).done;

const empty = badgeState(tradeFacts([], [], {}, { now: NOW, tzOffsetMin: 0 }));
ok(empty.earned === 0 && empty.xp === 0 && empty.level.name === "Rookie", "no trades: no badges, Rookie");

const spot = [
  { hash: "0xb", ts: U(0, 3), sym: "NVDA", side: "buy", qty: 1, usdg: 100 },        // Saturday 3 Jan, basket with TSLA
  { hash: "0xB", ts: U(0, 3), sym: "TSLA", side: "buy", qty: 1, usdg: 100 },
  { hash: "0x2", ts: U(0, 5, 2), sym: "NVDA", side: "sell", qty: 1, usdg: 130 },    // 02:00, +30
  { hash: "0x3", ts: U(0, 6), sym: "ETH", side: "buy", qty: 1, usdg: 1200 },        // big ticket, crypto
  { hash: "0x4", ts: U(0, 7), sym: "ETH", side: "sell", qty: 0.5, usdg: 700 },      // +100
  { hash: "0x5", ts: U(0, 8), sym: "ETH", side: "sell", qty: 0.5, usdg: 650 },      // +50, third win in a row
];
const f = tradeFacts(spot, [], { orders: 1, alerts: 0, follows: 2 }, { now: NOW, tzOffsetMin: 0 });
const st = badgeState(f);
ok(f.trades === 6 && f.markets === 3, "counts trades and markets");
ok(f.baskets === 1 && has(st, "basket"), "two markets bought in one transaction is a basket (hash case ignored)");
ok(f.winStreak === 3 && has(st, "hothand") && has(st, "green"), "three profitable closes in a row");
ok(has(st, "big") && f.biggest === 1200, "a $1,000+ trade is a Big Ticket");
ok(has(st, "both") && f.stock && f.crypto, "a stock and a crypto token");
ok(has(st, "owl") && has(st, "weekend"), "night and weekend trades");
ok(f.dayStreak === 4 && !has(st, "streak"), "days in a row: 5, 6, 7, 8 Jan (the 3rd is two days earlier)");
ok(has(st, "diamond") && f.longestHold > 300 * DAY, "TSLA still held since January counts as a long hold");
ok(has(st, "orders") && has(st, "follow") && !has(st, "alert"), "orders and follows count, no alert set");
ok(!has(st, "perps") && !has(st, "ten"), "no perps trade, fewer than 10 trades");

const closed = tradeFacts([{ hash: "a", ts: U(5, 1), sym: "AAPL", side: "buy", qty: 1, usdg: 10 }, { hash: "b", ts: U(5, 3), sym: "AAPL", side: "sell", qty: 1, usdg: 9 }], [], {}, { now: NOW, tzOffsetMin: 0 });
ok(closed.longestHold === 2 * DAY && closed.wins === 0 && closed.winStreak === 0, "a closed losing trade: hold time from the sale, no win");

const perps = [{ symbol: "PERP_SOL_USDC", side: "BUY", executed_price: 200, executed_quantity: 60, realized_pnl: 0, executed_timestamp: U(2, 1) },
  { symbol: "PERP_SOL_USDC", side: "SELL", executed_price: 210, executed_quantity: 60, realized_pnl: 600, executed_timestamp: U(2, 2) }];
const pf = tradeFacts([], perps, {}, { now: NOW, tzOffsetMin: 0 }), ps = badgeState(pf);
ok(pf.perpTrades === 2 && has(ps, "perps") && has(ps, "roller") && pf.crypto && !pf.stock, "perps fills count for perps, volume and crypto");

const days = Array.from({ length: 8 }, (_, i) => ({ hash: "d" + i, ts: U(3, 1 + i), sym: "HOOD", side: "buy", qty: 1, usdg: 5 }));
ok(has(badgeState(tradeFacts(days, [], {}, { now: NOW, tzOffsetMin: 0 })), "streak"), "8 days in a row earns Seven Straight");

ok(levelFor(0).name === "Rookie" && levelFor(30).name === "Trader" && levelFor(29).n === 1 && levelFor(10000).next === null, "level thresholds");
ok(Math.abs(levelFor(55).pct - 0.5) < 1e-9, "progress to the next level");
const maxXp = BADGES.reduce((a, b) => a + ({ bronze: 10, silver: 25, gold: 50 })[b.tier], 0);
ok(maxXp >= LEVELS[LEVELS.length - 1][0], "every badge together reaches the top level (" + maxXp + " XP)");
ok(new Set(BADGES.map(b => b.id)).size === BADGES.length && BADGES.length === 21, "21 badges, unique ids");

const seen = st.list.filter(b => b.done && b.id !== "big").map(b => b.id);
ok(newlyEarned(st, seen).map(b => b.id).join() === "big", "only a badge not seen before is new");
const A = "0x00000000000000000000000000000000000000aA", Bw = "0x00000000000000000000000000000000000000bB";
ok(ordersOf([{ order: { maker: A } }, { order: { maker: Bw } }, { order: { maker: A.toLowerCase() } }, null], A) === 2 && ordersOf([{ order: { maker: Bw } }], A) === 0 && ordersOf(null, A) === 0, "orders count only the signed-in wallet's (the list is shared by the browser)");
const sh = n => badgeState({ ...tradeFacts([], [], {}, { now: NOW }), ...n }).list.find(b => b.id === "sharp");
ok(sh({ closes: 6, winRate: 1 }).cur === 6 && sh({ closes: 6, winRate: 1 }).goal === 10 && !sh({ closes: 6, winRate: 1 }).done, "Sharpshooter: closes count up to 10 first");
ok(sh({ closes: 30, winRate: 0.5 }).unit === "%" && sh({ closes: 30, winRate: 0.5 }).cur === 50 && !sh({ closes: 30, winRate: 0.5 }).done, "then it shows the win rate against 60%, not a stuck 9 / 10");
ok(sh({ closes: 12, winRate: 0.6 }).done, "10+ closes at 60% earns it");
const ex = badgeState(sampleFacts());
ok(ex.earned > 8 && ex.earned < 21 && ex.level.n > 2, "the example has some badges, not all");

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
