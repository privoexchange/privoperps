// PRIVO Wrapped: a wallet's trading year as a story (tap through) and a shareable 1200x675 card.
// Spot trades come from the trade journal in this browser (privo-journal.js), perps fills from Orderly when Perps is enabled
// here. Everything is worked out in the browser; the card never shows the wallet address and "Hide amounts" leaves out every
// dollar figure. Open from Portfolio (Wrapped button) or /app/portfolio/wrapped.   window.PrivoWrapped.open()
// wrapStats() and persona() are wallet-free and tested in Node (tools/wrapped/wrapped-test.mjs).
import { realizedEvents } from "./privo-journal.js";
import { MARKETS } from "./privo-swap.js";

const DAY = 86400000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const kindOf = s => MARKETS[s]?.kind || (MARKETS[s] ? "stock" : "crypto"); // perps-only markets (SOL…) are crypto
const pName = s => String(s).replace("PERP_", "").replace("_USDC", "");

// The year shown: this year, or last year during the first two weeks of January.
export function wrapYear(now = new Date()) { return now.getMonth() === 0 && now.getDate() <= 14 ? now.getFullYear() - 1 : now.getFullYear(); }

// spot: journal trades { ts, sym, side, qty, usdg, hash }. perps: Orderly /v1/trades rows. Weekday and hour use local time
// (tzOffsetMin: minutes to add to UTC, for tests); the year is the local calendar year.
export function wrapStats(spot = [], perps = [], { year = wrapYear(), tzOffsetMin = null } = {}) {
  const local = ts => tzOffsetMin == null ? new Date(ts) : new Date(ts + tzOffsetMin * 60000);
  const get = (d, k) => tzOffsetMin == null ? d["get" + k]() : d["getUTC" + k]();
  const inYear = ts => get(local(ts), "FullYear") === year;
  const fills = [];
  for (const t of spot) if (t.qty > 0 && inYear(t.ts)) fills.push({ ts: t.ts, sym: t.sym, product: "spot", side: t.side, vol: +t.usdg || 0 });
  for (const r of perps) {
    const ts = +r.executed_timestamp, qty = +r.executed_quantity, px = +r.executed_price;
    if (qty > 0 && inYear(ts)) fills.push({ ts, sym: pName(r.symbol), product: "perp", side: r.side === "BUY" ? "buy" : "sell", vol: qty * px, pnl: +r.realized_pnl || 0 });
  }
  fills.sort((a, b) => a.ts - b.ts);
  // Realized results: spot sales at average cost over the whole journal (a sale in this year can close a buy from last year),
  // perps fills that realized PnL. ret is percent of cost (spot) or of the fill's size (perps, so before leverage).
  const closes = realizedEvents(spot).filter(e => inYear(e.ts)).map(e => ({ ts: e.ts, sym: e.sym, product: "spot", pnl: e.pnl, ret: e.cost > 0 ? e.pnl / e.cost * 100 : 0, holdMs: e.holdMs }))
    .concat(fills.filter(f => f.product === "perp" && f.pnl).map(f => ({ ts: f.ts, sym: f.sym, product: "perp", pnl: f.pnl, ret: f.vol > 0 ? f.pnl / f.vol * 100 : 0 })));
  const sum = (a, k) => a.reduce((x, y) => x + (y[k] || 0), 0);
  const volume = sum(fills, "vol"), perpVol = sum(fills.filter(f => f.product === "perp"), "vol");
  const byMkt = {};
  for (const f of fills) { const m = byMkt[f.sym] ||= { sym: f.sym, vol: 0, trades: 0, kind: kindOf(f.sym) }; m.vol += f.vol; m.trades++; }
  const markets = Object.values(byMkt).sort((a, b) => b.vol - a.vol || b.trades - a.trades);
  const cryptoVol = sum(markets.filter(m => m.kind === "crypto"), "vol");
  const days = {}, wd = Array(7).fill(0), hr = Array(24).fill(0);
  for (const f of fills) {
    const d = local(f.ts), key = get(d, "FullYear") + "-" + String(get(d, "Month") + 1).padStart(2, "0") + "-" + String(get(d, "Date")).padStart(2, "0");
    days[key] = (days[key] || 0) + 1; wd[get(d, "Day")]++; hr[get(d, "Hours")]++;
  }
  const busiest = Object.entries(days).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  const holds = closes.filter(c => c.holdMs != null);
  const wins = closes.filter(c => c.pnl > 0).length;
  const byPnl = [...closes].sort((a, b) => b.pnl - a.pnl);
  const s = {
    year, trades: fills.length, spotTrades: fills.filter(f => f.product === "spot").length, perpTrades: fills.filter(f => f.product === "perp").length,
    buys: fills.filter(f => f.side === "buy").length, sells: fills.filter(f => f.side === "sell").length,
    volume, perpShare: volume > 0 ? perpVol / volume : 0, cryptoShare: volume > 0 ? cryptoVol / volume : 0,
    markets, marketCount: markets.length, top: markets[0] || null,
    realized: sum(closes, "pnl"), closes: closes.length, wins, winRate: closes.length ? wins / closes.length : null,
    best: byPnl.length && byPnl[0].pnl > 0 ? byPnl[0] : null, worst: byPnl.length && byPnl[byPnl.length - 1].pnl < 0 ? byPnl[byPnl.length - 1] : null,
    avgHoldMs: holds.length ? sum(holds, "holdMs") / holds.length : null, longestHoldMs: holds.length ? Math.max(...holds.map(h => h.holdMs)) : null,
    busiestDay: busiest ? { date: busiest[0], trades: busiest[1] } : null, activeDays: Object.keys(days).length,
    weekdays: wd, favWeekday: fills.length ? wd.indexOf(Math.max(...wd)) : null, hours: hr, favHour: fills.length ? hr.indexOf(Math.max(...hr)) : null,
    first: fills[0]?.ts || null,
  };
  s.persona = persona(s);
  return s;
}

// One trader type from the year's numbers, checked in this order.
export function persona(s) {
  const P = (key, name, line) => ({ key, name, line });
  if (s.trades < 3) return P("newcomer", "The Newcomer", "Your first steps on chain. Next year starts now.");
  if (s.perpShare >= 0.6) return P("pilot", "The Perps Pilot", "Most of your volume ran on perps.");
  if (s.trades >= 20 && s.avgHoldMs != null && s.avgHoldMs < DAY) return P("scalper", "The Scalper", "In and out, usually within a day.");
  if (s.closes >= 5 && s.winRate >= 0.6) return P("sniper", "The Sniper", "Few misses: most of your closes made money.");
  if (s.sells === 0 || (s.avgHoldMs != null && s.avgHoldMs >= 30 * DAY)) return P("diamond", "Diamond Hands", "You buy and you hold.");
  if (s.marketCount >= 10) return P("collector", "The Collector", "Ten markets or more. Why pick one?");
  if (s.cryptoShare >= 0.6) return P("native", "Crypto Native", "Tokens over tickers.");
  return P("picker", "The Stock Picker", "Tokenized stocks, picked one by one.");
}

// A made-up year for "See an example" (the card says EXAMPLE).
export function sampleData(year = wrapYear()) {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const syms = ["NVDA", "TSLA", "ETH", "PLTR", "AAPL", "COIN", "HOOD", "META"], spot = [], perps = [], t0 = new Date(year, 1, 3, 15).getTime();
  for (let i = 0; i < 46; i++) {
    const sym = syms[Math.floor(r() ** 1.6 * syms.length)], ts = t0 + i * 6.4 * DAY + Math.floor(r() * 8) * 3600000, px = 50 + r() * 300, usdg = Math.round(40 + r() * 460);
    spot.push({ hash: "0xex" + i, ts, sym, side: "buy", qty: usdg / px, usdg });
    if (r() < 0.55) spot.push({ hash: "0xes" + i, ts: ts + Math.floor(2 + r() * 20) * DAY, sym, side: "sell", qty: usdg / px * 0.8, usdg: Math.round(usdg * 0.8 * (0.9 + r() * 0.35)) });
  }
  for (let i = 0; i < 12; i++) perps.push({ id: i, symbol: "PERP_ETH_USDC", side: i % 2 ? "SELL" : "BUY", executed_price: 2800 + r() * 900, executed_quantity: 0.2 + r() * 0.5, realized_pnl: i % 2 ? Math.round((r() - 0.3) * 120) : 0, executed_timestamp: t0 + (40 + i * 18) * DAY });
  return { spot: spot.filter(t => t.ts < Date.now() || year < new Date().getFullYear()), perps };
}

/* ---------- formatting ---------- */
const money = v => { const a = Math.abs(v); return (v < 0 ? "−$" : "$") + (a >= 1e6 ? (a / 1e6).toFixed(2) + "M" : a >= 1e4 ? (a / 1e3).toFixed(1) + "K" : a.toLocaleString("en-US", { maximumFractionDigits: a >= 100 ? 0 : 2 })); };
const signed = v => (v >= 0 ? "+" : "−") + money(Math.abs(v)).replace("−", "");
const pctS = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + "%";
const hold = ms => ms == null ? "—" : ms < 3600000 ? Math.max(1, Math.round(ms / 60000)) + " min" : ms < 2 * DAY ? Math.round(ms / 3600000) + " hours" : Math.round(ms / DAY) + " days";
const hourName = h => h == null ? "—" : (h % 12 || 12) + (h < 12 ? " am" : " pm");
const dateName = k => new Date(k + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" });

/* ---------- the share card (1200x675) ---------- */
const CW = 1200, CH = 675;
const C = { ink: "#070605", bone: "#f6efe8", ash: "#958d84", glow: "#e9cdb0", deep: "#c99c72", up: "#8fd3a8", down: "#e58f7f", seam: "#2b2621" };
export function drawCard(cv, s, { hide = false, example = false } = {}) {
  const x = cv.getContext("2d"); cv.width = CW; cv.height = CH;
  const bg = x.createRadialGradient(980, 120, 40, 900, 300, 900); bg.addColorStop(0, "#3a2a1c"); bg.addColorStop(.45, "#140f0b"); bg.addColorStop(1, C.ink);
  x.fillStyle = bg; x.fillRect(0, 0, CW, CH);
  // faint year in the back
  x.font = "800 360px Geist"; x.fillStyle = "rgba(233,205,176,.05)"; x.textAlign = "right"; x.fillText(String(s.year), CW + 20, 560); x.textAlign = "left";
  x.font = "600 18px 'Geist Mono'"; x.fillStyle = C.deep; x.fillText("PRIVO WRAPPED " + s.year + (example ? "  ·  EXAMPLE" : ""), 72, 92);
  x.font = "800 74px Geist"; x.fillStyle = C.bone; x.fillText(s.persona.name, 72, 178);
  x.font = "italic 300 26px Geist"; x.fillStyle = C.glow; x.fillText(s.persona.line, 72, 222);
  const stats = [
    ["TRADES", s.trades.toLocaleString("en-US")],
    hide ? ["MARKETS", String(s.marketCount)] : ["VOLUME", money(s.volume)],
    ["TOP MARKET", s.top ? s.top.sym : "—"],
    ["WIN RATE", s.winRate == null ? "—" : Math.round(s.winRate * 100) + "%"],
  ];
  stats.forEach(([k, v], i) => {
    const sx = 72 + (i % 2) * 260, sy = 300 + Math.floor(i / 2) * 110;
    x.font = "600 14px 'Geist Mono'"; x.fillStyle = C.ash; x.fillText(k, sx, sy);
    x.font = "700 46px 'Geist Mono'"; x.fillStyle = C.bone; x.fillText(v, sx, sy + 52);
  });
  if (s.best) {
    x.font = "600 14px 'Geist Mono'"; x.fillStyle = C.ash; x.fillText("BEST CALL", 72, 532);
    x.font = "700 30px 'Geist Mono'"; x.fillStyle = C.up;
    x.fillText(s.best.sym + "  " + (hide ? pctS(s.best.ret) : signed(s.best.pnl) + "  " + pctS(s.best.ret)), 72, 572);
  }
  // right: top markets by volume share
  const top = s.markets.slice(0, 5), max = top[0]?.vol || 1;
  x.font = "600 14px 'Geist Mono'"; x.fillStyle = C.ash; x.fillText("TOP MARKETS", 640, 300);
  top.forEach((m, i) => {
    const y = 326 + i * 46, w = Math.max(70, 340 * (m.vol / max));
    const g = x.createLinearGradient(640, 0, 640 + w, 0); g.addColorStop(0, i ? "rgba(201,156,114,.55)" : C.deep); g.addColorStop(1, i ? "rgba(233,205,176,.35)" : C.glow);
    x.fillStyle = g; x.beginPath(); x.roundRect(640, y, w, 32, 8); x.fill();
    x.font = "700 17px 'Geist Mono'"; x.fillStyle = i ? C.bone : C.ink; x.fillText(m.sym, 652, y + 22);
    x.textAlign = "right"; x.fillStyle = C.ash; x.font = "500 15px 'Geist Mono'"; x.fillText(m.trades + (m.trades === 1 ? " trade" : " trades"), 1128, y + 22); x.textAlign = "left";
  });
  x.fillStyle = "rgba(233,205,176,.12)"; x.fillRect(0, 622, CW, 1);
  x.font = "italic 300 20px Geist"; x.fillStyle = C.glow; x.fillText(s.activeDays + " active days · busiest on " + (s.favWeekday == null ? "—" : WEEKDAYS[s.favWeekday] + "s"), 72, 655);
  x.textAlign = "right"; x.font = "500 18px 'Geist Mono'"; x.fillStyle = C.bone; x.fillText("privoexchange.com", CW - 64, 655); x.textAlign = "left";
}

/* ---------- story ---------- */
let S = null;
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function build() {
  if (S) return S;
  const st = document.createElement("style");
  st.textContent = `.wrapm{position:fixed;inset:0;z-index:210;display:grid;place-items:center;background:rgba(0,0,0,.82);backdrop-filter:blur(8px);animation:tin .25s}
.wrapm[hidden]{display:none}
.wrapst{position:relative;isolation:isolate;cursor:pointer;width:min(430px,100vw);height:min(780px,100dvh);overflow:hidden;border-radius:22px;border:1px solid var(--seam2,#35302b);background:#0b0907;color:var(--bone,#f6efe8);box-shadow:0 40px 120px #000;user-select:none}
@media (max-width:480px){.wrapst{border-radius:0;border:0;height:100dvh}}
.wrapbars{position:absolute;top:12px;left:14px;right:14px;display:flex;gap:4px;z-index:3}
.wrapbars i{flex:1;height:3px;border-radius:2px;background:rgba(246,239,232,.22);overflow:hidden}
.wrapbars i b{display:block;height:100%;width:0;background:var(--bone,#f6efe8)}
.wrapx{position:absolute;top:24px;right:12px;z-index:4;border:0;background:transparent;color:var(--bone,#f6efe8);font-size:28px;cursor:pointer;line-height:1;padding:4px 8px}
.wrapsl{position:absolute;inset:0;padding:72px 28px 34px;display:flex;flex-direction:column;justify-content:center;gap:14px;animation:wrin .5s ease both}
.wrapsl .k{font:600 12px/1 var(--f-mono,"Geist Mono",monospace);letter-spacing:.14em;color:var(--deep,#c99c72);text-transform:uppercase}
.wrapsl h2{margin:0;font:800 clamp(40px,12vw,56px)/1.02 var(--f-sans,Geist,sans-serif);letter-spacing:-.02em}
.wrapsl .big{font:700 clamp(54px,17vw,84px)/1 var(--f-mono,"Geist Mono",monospace);letter-spacing:-.04em}
.wrapsl p{margin:0;color:var(--ash,#958d84);font-size:16px;line-height:1.45}.wrapsl p b{color:var(--bone,#f6efe8)}
.wrapsl .up{color:#8fd3a8}.wrapsl .down{color:#e58f7f}
.wraplist{display:grid;gap:8px;margin-top:8px}.wraplist div{display:flex;justify-content:space-between;padding:10px 12px;border:1px solid var(--seam,#262320);border-radius:12px;background:rgba(255,255,255,.02);font:600 15px var(--f-mono,"Geist Mono",monospace)}
.wraplist span{color:var(--ash,#958d84);font-weight:500}
.wrapsplit{display:flex;height:12px;border-radius:6px;overflow:hidden;background:#262320}.wrapsplit i{display:block;background:var(--glow,#e9cdb0)}.wrapsplit i+i{background:#5c4a3a}
.wrapwd{display:flex;align-items:flex-end;gap:6px;height:120px;margin-top:6px}.wrapwd div{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end;font:500 11px var(--f-mono,"Geist Mono",monospace);color:var(--ash,#958d84)}
.wrapwd i{display:block;width:100%;border-radius:6px 6px 2px 2px;background:#3b3128;min-height:4px}.wrapwd .on i{background:linear-gradient(var(--glow,#e9cdb0),var(--deep,#c99c72))}.wrapwd .on{color:var(--bone,#f6efe8)}
.wrapglow{position:absolute;inset:-30%;z-index:-1;background:radial-gradient(circle at 70% 25%,rgba(201,156,114,.35),transparent 45%),radial-gradient(circle at 20% 85%,rgba(143,211,168,.12),transparent 40%);animation:wrspin 18s linear infinite}
.wrapsl canvas{width:100%;height:auto;border-radius:12px;border:1px solid var(--seam,#262320)}
.wrapacts{display:grid;grid-template-columns:1fr 1fr;gap:8px}.wrapacts .btn{min-height:40px}
.wrapopt{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ash,#958d84)}
.wrapnote{min-height:18px;font-size:12.5px;color:var(--glow,#e9cdb0)}
.wrapsl .btn,.wrapsl canvas,.wrapopt{cursor:auto}.wrapsl .btn{cursor:pointer}
@keyframes wrin{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
@keyframes wrspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.wrapsl,.wrapglow{animation:none}}`;
  document.head.append(st);
  const el = document.createElement("div"); el.className = "wrapm"; el.hidden = true;
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "PRIVO Wrapped");
  el.innerHTML = `<div class="wrapst"><div class="wrapglow"></div><div class="wrapbars"></div><button class="wrapx" type="button" aria-label="Close">×</button><div class="wrapbody" aria-live="polite"></div></div>`;
  document.body.append(el);
  const q = c => el.querySelector(c);
  S = { el, bars: q(".wrapbars"), body: q(".wrapbody"), i: 0, slides: [], timer: 0, t0: 0, raf: 0, s: null, example: false, hide: false };
  try { S.hide = localStorage.getItem("privo-pnl-hide") === "1"; } catch {}
  q(".wrapx").onclick = close; el.onclick = e => { if (e.target === el) close(); };
  // tap the left third to go back, anywhere else to go on (not on buttons, the card or its options)
  q(".wrapst").onclick = e => {
    if (e.target.closest("button,a,input,label,canvas,.wrapacts")) return;
    const r = q(".wrapst").getBoundingClientRect(); go(e.clientX - r.left < r.width / 3 ? S.i - 1 : S.i + 1);
  };
  addEventListener("keydown", e => {
    if (el.hidden) return;
    if (e.key === "Escape") close(); else if (e.key === "ArrowRight" || (e.key === " " && !e.target.closest?.("button,input,a"))) { e.preventDefault(); go(S.i + 1); } else if (e.key === "ArrowLeft") go(S.i - 1);
  });
  return S;
}
function close() {
  if (!S) return; S.el.hidden = true; cancelAnimationFrame(S.raf);
  if (window.PrivoNav?.cur() === "portfolio/wrapped") window.PrivoNav.replace("portfolio");
}
const SLIDE_MS = 5200;
function go(i) {
  if (i < 0) i = 0; if (i >= S.slides.length) return;
  S.i = i; cancelAnimationFrame(S.raf);
  const html = (S.example ? '<div class="k" style="color:#e58f7f">Example · not a real wallet</div>' : "") + S.slides[i]();
  S.body.innerHTML = '<div class="wrapsl">' + html + "</div>";
  S.body.querySelectorAll("[data-count]").forEach(countUp);
  S.bars.innerHTML = S.slides.map((_, k) => `<i><b style="width:${k < i ? 100 : 0}%"></b></i>`).join("");
  // the last slide (the card) and message slides stay; the others move on by themselves
  const last = i === S.slides.length - 1, bar = S.bars.children[i]?.firstChild;
  S.body.querySelector("canvas") && drawCard(S.body.querySelector("canvas"), S.s, { hide: S.hide, example: S.example });
  wireCard();
  if (last) { if (bar) bar.style.width = "100%"; return; }
  S.t0 = performance.now();
  const tick = now => { const p = Math.min(1, (now - S.t0) / SLIDE_MS); if (bar) bar.style.width = p * 100 + "%"; if (p >= 1) return go(S.i + 1); S.raf = requestAnimationFrame(tick); };
  S.raf = requestAnimationFrame(tick);
}
function countUp(n) {
  const to = +n.dataset.count, fmt = n.dataset.fmt, t0 = performance.now();
  const f = v => fmt === "money" ? money(v) : Math.round(v).toLocaleString("en-US");
  const step = now => { const p = Math.min(1, (now - t0) / 1100), e = 1 - Math.pow(1 - p, 3); n.textContent = f(to * e); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function wireCard() {
  const box = S.body; const cv = box.querySelector("canvas"); if (!cv) return;
  const say = t => { const n = box.querySelector(".wrapnote"); if (n) n.textContent = t; };
  const blob = () => new Promise(res => cv.toBlob(res, "image/png"));
  const name = "privo-wrapped-" + S.s.year + ".png";
  const text = () => `My ${S.s.year} on PRIVO: ${S.s.persona.name}. ${S.s.trades} trades across ${S.s.marketCount} market${S.s.marketCount === 1 ? "" : "s"}${S.s.top ? ", most of it in $" + S.s.top.sym : ""}.`;
  const link = () => { const c = window.PrivoReferral?.state?.info?.referrer_info?.referral_codes?.[0]?.code; return "https://privoexchange.com/app/portfolio/wrapped" + (c ? "?ref=" + encodeURIComponent(c) : ""); };
  const hideBox = box.querySelector(".wraphide");
  if (hideBox) { hideBox.checked = S.hide; hideBox.onchange = () => { S.hide = hideBox.checked; try { localStorage.setItem("privo-pnl-hide", S.hide ? "1" : ""); } catch {} drawCard(cv, S.s, { hide: S.hide, example: S.example }); }; }
  const on = (c, f) => { const b = box.querySelector(c); if (b) b.onclick = f; };
  on(".wrdl", async () => { const a = document.createElement("a"); a.href = URL.createObjectURL(await blob()); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); say("Saved " + name); });
  on(".wrcp", async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": await blob() })]); say("Image copied"); } catch { say("Copy is not supported here; use Download."); } });
  on(".wrsh", async () => { const f = new File([await blob()], name, { type: "image/png" }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], text: text() + " " + link() }); } catch {} } else say("Sharing files is not supported here; use Download or Copy."); });
  on(".wrx", () => { window.open("https://x.com/intent/tweet?text=" + encodeURIComponent(text()) + "&url=" + encodeURIComponent(link()), "_blank", "noopener"); say("Attach the card: Copy image or Download, then paste it into the post."); });
  on(".wrreplay", () => go(0));
}

function storySlides(s, example) {
  const H = () => S.hide, amt = (v, f = money) => H() ? "•••" : f(v);
  const sl = [];
  sl.push(() => `<div class="k">PRIVO Wrapped</div><div class="big" style="font-size:clamp(96px,30vw,150px);background:linear-gradient(var(--glow,#e9cdb0),var(--deep,#c99c72));-webkit-background-clip:text;background-clip:text;color:transparent">${s.year}</div><p>Your year of trading on Robinhood Chain, worked out in this browser. Tap to continue.</p>`);
  sl.push(() => `<div class="k">You traded</div><div class="big"><span data-count="${s.trades}">0</span></div><p>trades, ${s.buys} buys and ${s.sells} sells${s.perpTrades ? `, ${s.perpTrades} of them on perps` : ""}.</p>
    <div class="k" style="margin-top:18px">Volume</div><div class="big" style="font-size:clamp(40px,12vw,58px)">${H() ? "•••" : `<span data-count="${s.volume}" data-fmt="money">$0</span>`}</div>
    <p>across <b>${s.marketCount}</b> market${s.marketCount === 1 ? "" : "s"} on <b>${s.activeDays}</b> day${s.activeDays === 1 ? "" : "s"}.</p>
    <div class="wrapsplit" title="Stocks vs crypto by volume"><i style="width:${(1 - s.cryptoShare) * 100}%"></i><i style="width:${s.cryptoShare * 100}%"></i></div><p>${Math.round((1 - s.cryptoShare) * 100)}% stocks · ${Math.round(s.cryptoShare * 100)}% crypto</p>`);
  if (s.top) sl.push(() => `<div class="k">Your number one</div><h2>${esc(s.top.sym)}</h2><p>${esc(MARKETS[s.top.sym]?.name || s.top.sym)}: <b>${s.top.trades}</b> trade${s.top.trades === 1 ? "" : "s"}${H() ? "" : `, <b>${money(s.top.vol)}</b>`}. ${s.volume > 0 ? Math.round(s.top.vol / s.volume * 100) + "% of everything you traded." : ""}</p>
    <div class="wraplist">${s.markets.slice(0, 5).map((m, i) => `<div><b>${i + 1}. ${esc(m.sym)}</b><span>${m.trades} trade${m.trades === 1 ? "" : "s"}${H() ? "" : " · " + money(m.vol)}</span></div>`).join("")}</div>`);
  if (s.best || s.worst) sl.push(() => `<div class="k">Best call</div>${s.best ? `<h2>${esc(s.best.sym)}</h2><div class="big up" style="font-size:clamp(40px,12vw,60px)">${H() ? pctS(s.best.ret) : signed(s.best.pnl)}</div><p>${H() ? "" : pctS(s.best.ret) + " " + (s.best.product === "perp" ? "of the fill's size" : "on what it cost") + ", "}closed ${new Date(s.best.ts).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.</p>` : "<p>No winning close this year yet.</p>"}
    ${s.worst ? `<div class="k" style="margin-top:18px">The one that got away</div><p><b>${esc(s.worst.sym)}</b> <span class="down">${H() ? pctS(s.worst.ret) : signed(s.worst.pnl)}</span></p>` : ""}
    <p style="margin-top:10px">Realized this year: <b class="${s.realized >= 0 ? "up" : "down"}">${amt(s.realized, signed)}</b>${s.winRate == null ? "" : ` · win rate <b>${Math.round(s.winRate * 100)}%</b> of ${s.closes} closes`}</p>`);
  sl.push(() => { const mx = Math.max(...s.weekdays, 1);
    return `<div class="k">Your rhythm</div><h2>${s.favWeekday == null ? "—" : WEEKDAYS[s.favWeekday] + "s"}</h2><p>Your busiest day of the week. Favourite hour: <b>${hourName(s.favHour)}</b>.</p>
    <div class="wrapwd">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="${d === s.favWeekday ? "on" : ""}"><i style="height:${Math.max(4, s.weekdays[d] / mx * 100)}%"></i>${WEEKDAYS[d].slice(0, 2)}</div>`).join("")}</div>
    ${s.busiestDay ? `<p>Busiest single day: <b>${dateName(s.busiestDay.date)}</b>, ${s.busiestDay.trades} trade${s.busiestDay.trades === 1 ? "" : "s"}.</p>` : ""}
    ${s.longestHoldMs != null ? `<p>Longest hold before selling: <b>${hold(s.longestHoldMs)}</b>.</p>` : ""}`; });
  sl.push(() => `<div class="k">Your trader type</div><h2>${esc(s.persona.name)}</h2><p style="font-size:19px;color:var(--glow,#e9cdb0)">${esc(s.persona.line)}</p>`);
  sl.push(() => `<div class="k">Share your ${s.year}</div><canvas width="${CW}" height="${CH}"></canvas>
    <label class="wrapopt"><input type="checkbox" class="wraphide"> Hide amounts (no dollar figures)</label>
    <div class="wrapacts"><button class="btn solid wrdl" type="button">Download</button><button class="btn wrcp" type="button">Copy image</button><button class="btn wrsh" type="button">Share</button><button class="btn wrx" type="button">Post on X</button></div>
    <button class="btn wrreplay" type="button">Watch again</button><div class="wrapnote"></div>`);
  return sl;
}
function messageSlide(title, text, withExample) {
  return [() => `<div class="k">PRIVO Wrapped ${wrapYear()}</div><h2>${esc(title)}</h2><p>${esc(text)}</p>${withExample ? '<button class="btn solid wrex" type="button" style="margin-top:12px">See an example</button>' : ""}`];
}

async function open({ example = false } = {}) {
  const st = build(); st.el.hidden = false; st.example = example;
  const tok = st.tok = (st.tok || 0) + 1, stale = () => st.el.hidden || st.tok !== tok; // closed or reopened while loading
  const year = wrapYear(), live = window.PrivoLive, addr = live?.state?.addr;
  let spot = [], perps = [];
  if (example) ({ spot, perps } = sampleData(year));
  else if (addr) {
    const J = await import("./privo-journal.js"); spot = J.load(addr).trades;
    st.slides = messageSlide("Wrapping your year…", "Reading your trades in this browser and your perps fills."); go(0);
    if (live.perps?.ready?.()) perps = await live.perps.allTrades(new Date(year, 0, 1).getTime()).catch(() => live.perps.state?.()?.trades?.rows || []);
    if (stale()) return;
  }
  const s = wrapStats(spot, perps, { year });
  st.s = s;
  if (!example && !addr) st.slides = messageSlide("Sign in to see your year", "Wrapped reads your trades on PRIVO in this browser. Sign in with your wallet, or look at an example first.", true);
  else if (!s.trades) st.slides = messageSlide("No trades in " + year + " yet", "Make a trade on PRIVO and your Wrapped fills in. Trades made from another browser show up after the journal syncs.", true);
  else st.slides = storySlides(s, example);
  go(0);
  const ex = st.body.querySelector(".wrex"); if (ex) ex.onclick = () => open({ example: true });
}
if (typeof window !== "undefined") {
  window.PrivoWrapped = { open, close };
  const b = document.getElementById("wWrapBtn"); if (b) b.textContent = "✦ Wrapped " + wrapYear();
  const fromRoute = () => { if (window.PrivoNav?.cur() === "portfolio/wrapped") open(); };
  addEventListener("privo:route", fromRoute); setTimeout(fromRoute, 0);
}
