// PRIVO Achievements: badges earned by trading on PRIVO, an XP level, unlock toasts and a 1200x675 card to share.
// Everything is worked out in this browser from what PRIVO already keeps here: the spot trade journal (privo-journal.js),
// the perps fills Orderly returned to this page, saved orders, price alerts and followed traders. The card never shows the
// wallet address or dollar amounts. Open from Portfolio (Badges button) or /app/portfolio/badges.   window.PrivoBadges.open()
// badgeState() and levelFor() are wallet-free and tested in Node (tools/badges/badges-test.mjs).
import { realizedEvents } from "./privo-journal.js";
import { MARKETS } from "./privo-swap.js";

const DAY = 86400000;
const kindOf = s => MARKETS[s]?.kind || (MARKETS[s] ? "stock" : "crypto"); // perps-only markets (SOL…) are crypto
const pName = s => String(s).replace("PERP_", "").replace("_USDC", "");
const PTS = { bronze: 10, silver: 25, gold: 50 };

// Each badge: id, name, how to earn it, tier, glyph and what it measures (cur against goal).
export const BADGES = [
  { id: "first", name: "First Fill", how: "Make your first trade", tier: "bronze", g: "1", m: s => [s.trades, 1] },
  { id: "ten", name: "Getting Going", how: "Make 10 trades", tier: "bronze", g: "10", m: s => [s.trades, 10] },
  { id: "fifty", name: "Half Century", how: "Make 50 trades", tier: "silver", g: "50", m: s => [s.trades, 50] },
  { id: "hundred", name: "Centurion", how: "Make 100 trades", tier: "gold", g: "C", m: s => [s.trades, 100] },
  { id: "explorer", name: "Explorer", how: "Trade 5 different markets", tier: "bronze", g: "◇", m: s => [s.markets, 5] },
  { id: "collector", name: "Collector", how: "Trade 15 different markets", tier: "gold", g: "◆", m: s => [s.markets, 15] },
  { id: "both", name: "Both Worlds", how: "Trade a tokenized stock and a crypto token", tier: "bronze", g: "⇄", m: s => [(s.stock ? 1 : 0) + (s.crypto ? 1 : 0), 2] },
  { id: "basket", name: "Basket Builder", how: "Buy a basket of stocks in one go", tier: "silver", g: "▦", m: s => [s.baskets, 1] },
  { id: "green", name: "In the Green", how: "Close a trade in profit", tier: "bronze", g: "↗", m: s => [s.wins, 1] },
  { id: "hothand", name: "Hot Hand", how: "Close 3 trades in profit in a row", tier: "silver", g: "≋", m: s => [s.winStreak, 3] },
  { id: "sharp", name: "Sharpshooter", how: "Close 10 trades with 60% or more in profit", tier: "gold", g: "◎", m: s => s.closes < 10 ? [s.closes, 10] : [Math.round(s.winRate * 100), 60, "%"] }, // 10 closes first, then the win rate
  { id: "diamond", name: "Diamond Hands", how: "Hold a position for 30 days", tier: "silver", g: "◈", m: s => [Math.min(30, Math.floor(s.longestHold / DAY)), 30] },
  { id: "big", name: "Big Ticket", how: "Make a single trade of $1,000 or more", tier: "silver", g: "$", m: s => [s.biggest >= 1000 ? 1 : 0, 1] },
  { id: "roller", name: "High Roller", how: "Trade $10,000 in total", tier: "gold", g: "★", m: s => [Math.min(10000, Math.floor(s.volume)), 10000] },
  { id: "owl", name: "Night Owl", how: "Trade between midnight and 5 am", tier: "bronze", g: "☾", m: s => [s.night ? 1 : 0, 1] },
  { id: "weekend", name: "Weekend Warrior", how: "Trade on a Saturday or a Sunday", tier: "bronze", g: "S", m: s => [s.weekend ? 1 : 0, 1] },
  { id: "streak", name: "Seven Straight", how: "Trade on 7 days in a row", tier: "gold", g: "7", m: s => [s.dayStreak, 7] },
  { id: "orders", name: "Set and Forget", how: "Place a limit, TWAP or DCA order", tier: "bronze", g: "◷", m: s => [s.orders, 1] },
  { id: "alert", name: "Watchtower", how: "Set a price alert", tier: "bronze", g: "◉", m: s => [s.alerts, 1] },
  { id: "follow", name: "Tuned In", how: "Follow a trader", tier: "bronze", g: "+", m: s => [s.follows, 1] },
  { id: "perps", name: "Perps Pilot", how: "Make a perps trade", tier: "silver", g: "↯", m: s => [s.perpTrades, 1] },
];

export const LEVELS = [[0, "Rookie"], [30, "Trader"], [80, "Regular"], [150, "Pro"], [240, "Veteran"], [350, "Elite"], [480, "Legend"]];
export function levelFor(xp) {
  let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++;
  const [from, name] = LEVELS[i], next = LEVELS[i + 1];
  return { n: i + 1, name, xp, from, next: next ? next[0] : null, nextName: next ? next[1] : null, pct: next ? (xp - from) / (next[0] - from) : 1 };
}

// spot: journal trades { ts, sym, side, qty, usdg, hash }. perps: Orderly /v1/trades rows. extra: counts of saved orders,
// price alerts and followed traders. Hours and days use local time (tzOffsetMin: minutes to add to UTC, for tests).
export function tradeFacts(spot = [], perps = [], extra = {}, { now = Date.now(), tzOffsetMin = null } = {}) {
  const local = ts => tzOffsetMin == null ? new Date(ts) : new Date(ts + tzOffsetMin * 60000);
  const get = (d, k) => tzOffsetMin == null ? d["get" + k]() : d["getUTC" + k]();
  const fills = [];
  for (const t of spot) if (t.qty > 0) fills.push({ ts: t.ts, sym: t.sym, vol: +t.usdg || 0 });
  let perpTrades = 0;
  for (const r of perps) { const q = +r.executed_quantity, px = +r.executed_price; if (q > 0) { perpTrades++; fills.push({ ts: +r.executed_timestamp, sym: pName(r.symbol), vol: q * px }); } }
  const syms = new Set(fills.map(f => f.sym));
  // closes in time order: spot sales at average cost, perps fills that realized PnL
  const closes = realizedEvents(spot).map(e => ({ ts: e.ts, pnl: e.pnl, holdMs: e.holdMs }))
    .concat(perps.filter(r => +r.realized_pnl).map(r => ({ ts: +r.executed_timestamp, pnl: +r.realized_pnl })))
    .sort((a, b) => a.ts - b.ts);
  let run = 0, winStreak = 0; for (const c of closes) { run = c.pnl > 0 ? run + 1 : 0; winStreak = Math.max(winStreak, run); }
  const wins = closes.filter(c => c.pnl > 0).length;
  // longest hold: a sale's hold time, or a position still open since its quantity-weighted purchase time
  let longestHold = Math.max(0, ...closes.map(c => c.holdMs || 0));
  const pos = {};
  for (const t of [...spot].sort((a, b) => a.ts - b.ts)) {
    const p = pos[t.sym] ||= { qty: 0, tsw: 0 };
    if (t.side === "buy") { p.tsw = (p.tsw * p.qty + t.ts * t.qty) / (p.qty + t.qty || 1); p.qty += t.qty; }
    else { p.qty = Math.max(0, p.qty - t.qty); if (p.qty < 1e-12) { p.qty = 0; p.tsw = 0; } }
  }
  for (const p of Object.values(pos)) if (p.qty > 0 && p.tsw) longestHold = Math.max(longestHold, now - p.tsw);
  // a basket buy is one transaction that buys two or more markets
  const legs = {}; for (const t of spot) if (t.side === "buy" && t.hash) (legs[t.hash.toLowerCase()] ||= new Set()).add(t.sym);
  const days = [...new Set(fills.map(f => { const d = local(f.ts); return Date.UTC(get(d, "FullYear"), get(d, "Month"), get(d, "Date")); }))].sort((a, b) => a - b);
  let dayStreak = days.length ? 1 : 0; for (let i = 1, r = 1; i < days.length; i++) { r = days[i] - days[i - 1] === DAY ? r + 1 : 1; dayStreak = Math.max(dayStreak, r); }
  return {
    trades: fills.length, perpTrades, markets: syms.size,
    stock: [...syms].some(s => kindOf(s) !== "crypto"), crypto: [...syms].some(s => kindOf(s) === "crypto"),
    baskets: Object.values(legs).filter(s => s.size >= 2).length,
    closes: closes.length, wins, winRate: closes.length ? wins / closes.length : 0, winStreak, longestHold,
    biggest: Math.max(0, ...fills.map(f => f.vol)), volume: fills.reduce((a, f) => a + f.vol, 0),
    night: fills.some(f => get(local(f.ts), "Hours") < 5), weekend: fills.some(f => [0, 6].includes(get(local(f.ts), "Day"))), dayStreak,
    orders: +extra.orders || 0, alerts: +extra.alerts || 0, follows: +extra.follows || 0,
  };
}

// Every badge with its progress, the XP from earned badges and the level.
export function badgeState(facts) {
  const list = BADGES.map(b => { const [cur, goal, unit = ""] = b.m(facts); return { id: b.id, name: b.name, how: b.how, tier: b.tier, g: b.g, cur: Math.min(cur, goal), goal, unit, done: cur >= goal, pts: PTS[b.tier] }; });
  const xp = list.reduce((a, b) => a + (b.done ? b.pts : 0), 0);
  return { list, earned: list.filter(b => b.done).length, total: list.length, xp, level: levelFor(xp) };
}

// Saved orders (privo-orders, shared by every wallet in this browser) that this wallet made.
export const ordersOf = (list, addr) => Array.isArray(list) && addr ? list.filter(x => String(x?.order?.maker || "").toLowerCase() === addr.toLowerCase()).length : 0;

// Badges earned that were not earned before (for the unlock toast).
export const newlyEarned = (st, seen) => st.list.filter(b => b.done && !seen.includes(b.id));

// A made-up wallet for "See an example" (the card says EXAMPLE).
export function sampleFacts() {
  return { trades: 64, perpTrades: 9, markets: 11, stock: true, crypto: true, baskets: 2, closes: 21, wins: 13, winRate: 13 / 21, winStreak: 4,
    longestHold: 41 * DAY, biggest: 820, volume: 18400, night: true, weekend: true, dayStreak: 5, orders: 3, alerts: 4, follows: 0 };
}

/* ---------- the share card (1200x675) ---------- */
const CW = 1200, CH = 675;
const C = { ink: "#070605", bone: "#f6efe8", ash: "#958d84", glow: "#e9cdb0", deep: "#c99c72", seam: "#2b2621" };
const TIER = { bronze: ["#c9875a", "#7a4a2c"], silver: ["#e4e1dc", "#8a8680"], gold: ["#f3d58c", "#b98a3e"] };
export function drawCard(cv, st, { example = false } = {}) {
  const x = cv.getContext("2d"); cv.width = CW; cv.height = CH;
  const bg = x.createRadialGradient(1000, 90, 40, 900, 300, 950); bg.addColorStop(0, "#33281a"); bg.addColorStop(.5, "#120e0a"); bg.addColorStop(1, C.ink);
  x.fillStyle = bg; x.fillRect(0, 0, CW, CH);
  x.font = "600 18px 'Geist Mono'"; x.fillStyle = C.deep; x.fillText("PRIVO ACHIEVEMENTS" + (example ? "  ·  EXAMPLE" : ""), 72, 92);
  x.font = "800 80px Geist"; x.fillStyle = C.bone; x.fillText(st.level.name, 72, 182);
  const lw = x.measureText(st.level.name).width;
  x.font = "600 22px 'Geist Mono'"; x.fillStyle = C.glow; x.fillText("LEVEL " + st.level.n, 72 + lw + 24, 182);
  x.font = "italic 300 26px Geist"; x.fillStyle = C.glow;
  x.fillText(st.earned + " of " + st.total + " badges · " + st.xp + " XP", 72, 228);
  // xp bar to the next level
  x.fillStyle = "#2a231c"; x.beginPath(); x.roundRect(72, 254, 470, 10, 5); x.fill();
  const g = x.createLinearGradient(72, 0, 542, 0); g.addColorStop(0, C.deep); g.addColorStop(1, C.glow);
  x.fillStyle = g; x.beginPath(); x.roundRect(72, 254, Math.max(10, 470 * st.level.pct), 10, 5); x.fill();
  x.font = "500 15px 'Geist Mono'"; x.fillStyle = C.ash;
  x.fillText(st.level.next == null ? "MAX LEVEL" : (st.level.next - st.xp) + " XP TO " + st.level.nextName.toUpperCase(), 72, 292);
  // badge grid, 7 x 3
  st.list.forEach((b, i) => {
    const col = i % 7, row = Math.floor(i / 7), cx = 72 + col * 154 + 56, cy = 378 + row * 92;
    const [hi, lo] = TIER[b.tier];
    x.save();
    x.beginPath(); x.arc(cx, cy, 30, 0, Math.PI * 2);
    if (b.done) { const rg = x.createLinearGradient(cx - 30, cy - 30, cx + 30, cy + 30); rg.addColorStop(0, hi); rg.addColorStop(1, lo); x.fillStyle = rg; x.fill(); }
    else { x.fillStyle = "#17130f"; x.fill(); x.strokeStyle = "#3a322a"; x.lineWidth = 2; x.stroke(); }
    x.font = "700 " + (b.g.length > 1 ? 19 : 24) + "px 'Geist Mono'"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillStyle = b.done ? C.ink : "#4a4038"; x.fillText(b.g, cx, cy + 1);
    x.restore();
    x.font = "500 12.5px 'Geist Mono'"; x.textAlign = "left"; x.fillStyle = b.done ? C.bone : "#5a5048";
    const nm = b.name.toUpperCase(), w = x.measureText(nm).width; x.fillText(nm, cx - Math.min(w, 140) / 2, cy + 48, 140);
  });
  x.fillStyle = "rgba(233,205,176,.12)"; x.fillRect(0, 622, CW, 1);
  x.font = "italic 300 20px Geist"; x.fillStyle = C.glow; x.fillText("Earned by trading on PRIVO", 72, 655);
  x.textAlign = "right"; x.font = "500 18px 'Geist Mono'"; x.fillStyle = C.bone; x.fillText("privoexchange.com", CW - 64, 655); x.textAlign = "left";
}

/* ---------- the panel ---------- */
let P = null;
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const num = v => Math.round(v).toLocaleString("en-US");
const SEEN = a => "privo-badges-seen:" + a.toLowerCase();
function build() {
  if (P) return P;
  const st = document.createElement("style");
  st.textContent = `.bdgm{position:fixed;inset:0;z-index:210;display:grid;place-items:center;background:rgba(0,0,0,.78);backdrop-filter:blur(8px);padding:16px}
.bdgm[hidden]{display:none}
.bdgp{position:relative;width:min(760px,100%);max-height:min(860px,100%);overflow:auto;border-radius:20px;border:1px solid var(--seam2,#35302b);background:#0b0907;color:var(--bone,#f6efe8);padding:24px;box-shadow:0 40px 120px #000}
@media (max-width:520px){.bdgm{padding:0}.bdgp{border-radius:0;border:0;height:100dvh;max-height:none;padding:20px 16px}}
.bdgx{position:absolute;top:12px;right:12px;border:0;background:transparent;color:var(--bone,#f6efe8);font-size:28px;cursor:pointer;line-height:1;padding:4px 8px}
.bdgk{font:600 12px/1 var(--f-mono,"Geist Mono",monospace);letter-spacing:.14em;color:var(--deep,#c99c72);text-transform:uppercase}
.bdglv{display:flex;align-items:baseline;gap:12px;margin:10px 0 4px}.bdglv h2{margin:0;font:800 clamp(34px,9vw,48px)/1 var(--f-sans,Geist,sans-serif);letter-spacing:-.02em}
.bdglv span{font:600 14px var(--f-mono,"Geist Mono",monospace);color:var(--glow,#e9cdb0)}
.bdgxp{height:8px;border-radius:4px;background:#2a231c;overflow:hidden;margin:10px 0 6px}.bdgxp i{display:block;height:100%;background:linear-gradient(90deg,var(--deep,#c99c72),var(--glow,#e9cdb0))}
.bdgsub{font-size:13.5px;color:var(--ash,#958d84)}
.bdggrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin:18px 0}
.bdg{display:flex;gap:10px;align-items:flex-start;padding:12px;border:1px solid var(--seam,#262320);border-radius:14px;background:rgba(255,255,255,.02)}
.bdg.on{border-color:rgba(233,205,176,.35);background:linear-gradient(140deg,rgba(201,156,114,.12),rgba(255,255,255,.02))}
.bdgi{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font:700 15px var(--f-mono,"Geist Mono",monospace);background:#17130f;border:1px solid #3a322a;color:#5a5048}
.bdg.on .bdgi{color:#070605;border:0}.bdg.on.bronze .bdgi{background:linear-gradient(135deg,#c9875a,#7a4a2c)}.bdg.on.silver .bdgi{background:linear-gradient(135deg,#e4e1dc,#8a8680)}.bdg.on.gold .bdgi{background:linear-gradient(135deg,#f3d58c,#b98a3e)}
.bdg b{display:block;font-size:14px}.bdg small{display:block;font-size:12px;color:var(--ash,#958d84);line-height:1.35;margin-top:2px}
.bdgpr{height:4px;border-radius:2px;background:#2a231c;margin-top:7px;overflow:hidden}.bdgpr i{display:block;height:100%;background:var(--deep,#c99c72)}
.bdgt{font:500 10.5px var(--f-mono,"Geist Mono",monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--ash,#958d84);margin-top:5px}
.bdgp canvas{width:100%;height:auto;border-radius:12px;border:1px solid var(--seam,#262320);margin-top:8px}
.bdgacts{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}@media (max-width:520px){.bdgacts{grid-template-columns:1fr 1fr}}
.bdgnote{min-height:18px;font-size:12.5px;color:var(--glow,#e9cdb0);margin-top:8px}
.bdgex{color:#e58f7f}`;
  document.head.append(st);
  const el = document.createElement("div"); el.className = "bdgm"; el.hidden = true;
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "PRIVO Achievements");
  el.innerHTML = `<div class="bdgp"><button class="bdgx" type="button" aria-label="Close">×</button><div class="bdgbody"></div></div>`;
  document.body.append(el);
  P = { el, body: el.querySelector(".bdgbody"), st: null, example: false };
  el.querySelector(".bdgx").onclick = close; el.onclick = e => { if (e.target === el) close(); };
  addEventListener("keydown", e => { if (!el.hidden && e.key === "Escape") close(); });
  return P;
}
function close() {
  if (!P) return; P.el.hidden = true;
  if (window.PrivoNav?.cur() === "portfolio/badges") window.PrivoNav.replace("portfolio");
}

async function gather(addr) {
  const J = await import("./privo-journal.js"), live = window.PrivoLive;
  const read = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  const al = read("privo-alerts"), fo = read("privo-follow"), ord = read("privo-orders");
  const extra = { orders: ordersOf(ord, addr), alerts: (al?.list?.length || 0) + (al?.done?.length || 0), follows: fo?.list?.length || 0 };
  const perps = live?.perps?.state?.()?.trades?.rows || [];
  return tradeFacts(J.load(addr).trades, perps, extra);
}

function render() {
  const st = P.st, lv = st.level, ex = P.example;
  P.body.innerHTML = `${ex ? '<div class="bdgk bdgex" style="margin-bottom:10px">Example · not a real wallet</div>' : ""}<div class="bdgk">PRIVO Achievements</div>
    <div class="bdglv"><h2>${esc(lv.name)}</h2><span>Level ${lv.n} · ${st.xp} XP</span></div>
    <div class="bdgxp"><i style="width:${Math.round(lv.pct * 100)}%"></i></div>
    <div class="bdgsub">${st.earned} of ${st.total} badges${lv.next == null ? " · max level" : ` · ${lv.next - st.xp} XP to ${esc(lv.nextName)}`}. Bronze 10 XP, silver 25, gold 50.</div>
    <div class="bdggrid">${st.list.map(b => `<div class="bdg ${b.tier}${b.done ? " on" : ""}"><div class="bdgi" aria-hidden="true">${esc(b.g)}</div><div><b>${esc(b.name)}</b><small>${esc(b.how)}</small>
      ${b.done ? `<div class="bdgt">${b.tier} · earned</div>` : `<div class="bdgpr"><i style="width:${Math.round(b.cur / b.goal * 100)}%"></i></div><div class="bdgt">${b.tier} · ${b.unit === "%" ? b.cur + "% won, " + b.goal + "% needed" : b.goal > 1 ? num(b.cur) + " / " + num(b.goal) : "not yet"}</div>`}</div></div>`).join("")}</div>
    <div class="bdgk">Share your badges</div><canvas width="${CW}" height="${CH}"></canvas>
    <div class="bdgacts"><button class="btn solid bddl" type="button">Download</button><button class="btn bdcp" type="button">Copy image</button><button class="btn bdsh" type="button">Share</button><button class="btn bdx" type="button">Post on X</button></div>
    <div class="bdgnote"></div>
    <p class="fine" style="margin:6px 0 0;color:var(--ash,#958d84);font-size:12px">Worked out in this browser from your PRIVO trade journal, perps fills loaded on this page, saved orders, alerts and follows. Trades from another browser count once the journal syncs. The card shows no wallet address and no amounts.</p>`;
  const cv = P.body.querySelector("canvas"); drawCard(cv, st, { example: ex });
  const say = t => { P.body.querySelector(".bdgnote").textContent = t; };
  const blob = () => new Promise(res => cv.toBlob(res, "image/png")), name = "privo-badges.png";
  const text = () => `Level ${lv.n} ${lv.name} on PRIVO: ${st.earned} of ${st.total} badges earned.`;
  const link = () => { const c = window.PrivoReferral?.state?.info?.referrer_info?.referral_codes?.[0]?.code; return "https://privoexchange.com/app/portfolio/badges" + (c ? "?ref=" + encodeURIComponent(c) : ""); };
  const on = (c, f) => { P.body.querySelector(c).onclick = f; };
  on(".bddl", async () => { const a = document.createElement("a"); a.href = URL.createObjectURL(await blob()); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); say("Saved " + name); });
  on(".bdcp", async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": await blob() })]); say("Image copied"); } catch { say("Copy is not supported here; use Download."); } });
  on(".bdsh", async () => { const f = new File([await blob()], name, { type: "image/png" }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], text: text() + " " + link() }); } catch {} } else say("Sharing files is not supported here; use Download or Copy."); });
  on(".bdx", () => { window.open("https://x.com/intent/tweet?text=" + encodeURIComponent(text()) + "&url=" + encodeURIComponent(link()), "_blank", "noopener"); say("Attach the card: Copy image or Download, then paste it into the post."); });
}

async function open({ example = false } = {}) {
  build(); P.el.hidden = false; P.example = example;
  const addr = window.PrivoLive?.state?.addr;
  if (!example && !addr) {
    P.body.innerHTML = `<div class="bdgk">PRIVO Achievements</div><div class="bdglv"><h2>Sign in to see your badges</h2></div><p class="bdgsub">Badges are earned by trading on PRIVO: first trade, a basket, a 7-day streak, a profitable close and more. Sign in with your wallet, or look at an example first.</p><button class="btn solid bdgexb" type="button" style="margin-top:14px">See an example</button>`;
    P.body.querySelector(".bdgexb").onclick = () => open({ example: true }); return;
  }
  const st = badgeState(example ? sampleFacts() : await gather(addr));
  if (P.el.hidden || P.example !== example) return; // closed, or reopened another way, while loading
  P.st = st;
  if (!example) announce(addr, st);
  render();
}

// Unlock toasts: the first look at a wallet records what it already has without a toast; after that each new badge gets one.
function announce(addr, st) {
  let seen = null; try { seen = JSON.parse(localStorage.getItem(SEEN(addr)) || "null"); } catch {}
  if (Array.isArray(seen)) for (const b of newlyEarned(st, seen).slice(0, 3)) window.PrivoLive?.toast?.("Badge unlocked: " + b.name, b.how + " · +" + b.pts + " XP. Portfolio → Badges");
  try { localStorage.setItem(SEEN(addr), JSON.stringify(st.list.filter(b => b.done).map(b => b.id))); } catch {}
}
async function check() {
  const btn = document.getElementById("wBadgeBtn"), addr = window.PrivoLive?.state?.addr;
  if (!addr) { if (btn) btn.textContent = "◆ Badges"; return; } // signed out: no other wallet's level
  const st = badgeState(await gather(addr));
  if (window.PrivoLive?.state?.addr !== addr) return; // the wallet changed while reading
  announce(addr, st);
  if (btn) btn.textContent = "◆ Lv " + st.level.n + " · " + st.earned + "/" + st.total;
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.PrivoBadges = { open, close, check };
  const fromRoute = () => { if (window.PrivoNav?.cur() === "portfolio/badges") open(); };
  addEventListener("privo:route", fromRoute); setTimeout(fromRoute, 0);
  setTimeout(check, 4000); setInterval(check, 20000);
}
