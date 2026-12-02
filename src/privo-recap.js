// Daily market recap: a short story of the last 24 hours on PRIVO's markets, with a card to share.
// Spot: every listed market's Uniswap pool on Robinhood Chain (GeckoTerminal, through PRIVO's cached proxy). Perps: Orderly's
// public futures list. Smart Money: /api/v1/radar (wallet counts, never sizes). It reads these itself, so the numbers are real
// whether the Trade desk is on Live or demo prices. Open it with Recap on the Trade desk or /app/trade/recap.
//   window.PrivoRecap.open()
import { MARKETS } from "./privo-swap.js";
import { poolStats, perpStats, PERP_ONLY } from "./privo-feed.js";

const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Everything the story shows, from the raw feeds. spot: { SYM: { px, chg, vol, depth } } (chg in %, null when the pool lists
// the asset as its quote token); perps: { SYM: { chg24, mark, funding, oi, vol } }; radar: the /api/v1/radar answer or null;
// names: { SYM: "Tesla" }. Markets that are delisted or have no price are left out.
export function recapStats({ spot = {}, perps = {}, radar = null, names = {}, now = Date.now() } = {}) {
  const markets = Object.keys(MARKETS).filter(s => !MARKETS[s].delisted && !MARKETS[s].custom && spot[s]?.px > 0).map(s => {
    const p = spot[s], chg = Number.isFinite(p.chg) ? p.chg : Number.isFinite(perps[s]?.chg24) ? perps[s].chg24 : null;
    return { sym: s, name: names[s] || s, kind: MARKETS[s].kind === "crypto" ? "crypto" : "stock", px: p.px, chg, vol: +p.vol || 0, depth: +p.depth || 0 };
  });
  const moved = markets.filter(m => m.chg != null);
  const up = moved.filter(m => m.chg > 0.05).length, down = moved.filter(m => m.chg < -0.05).length, flat = moved.length - up - down;
  const byChg = [...moved].sort((a, b) => b.chg - a.chg);
  const gainers = byChg.filter(m => m.chg > 0).slice(0, 3), losers = byChg.filter(m => m.chg < 0).reverse().slice(0, 3);
  const active = [...markets].filter(m => m.vol > 0).sort((a, b) => b.vol - a.vol).slice(0, 5);
  const totalVol = markets.reduce((a, m) => a + m.vol, 0);
  const stocks = median(moved.filter(m => m.kind === "stock").map(m => m.chg)), crypto = median(moved.filter(m => m.kind === "crypto").map(m => m.chg));
  const share = moved.length ? up / moved.length : 0;
  const mood = !moved.length ? null : share >= 0.65 ? { name: "Green day", line: `${up} of ${moved.length} markets closed the 24 hours higher.` }
    : share <= 0.35 && down > up ? { name: "Red day", line: `${down} of ${moved.length} markets are down on the day.` }
    : { name: "Mixed day", line: `${up} up, ${down} down: no clear direction across the board.` };
  // Perps: every Orderly market PRIVO lists, stocks and crypto, including the perps-only ones.
  const pr = Object.entries(perps).filter(([, p]) => Number.isFinite(p.chg24) && p.mark > 0).map(([sym, p]) => ({ sym, chg: p.chg24, funding: Number.isFinite(p.funding) ? p.funding : null, oi: (+p.oi || 0) * p.mark, vol: +p.vol || 0, perpOnly: PERP_ONLY.includes(sym) }));
  const perpUp = [...pr].sort((a, b) => b.chg - a.chg)[0] || null, perpDown = [...pr].sort((a, b) => a.chg - b.chg)[0] || null;
  const funded = pr.filter(p => p.funding != null).sort((a, b) => Math.abs(b.funding) - Math.abs(a.funding));
  const perpsOut = pr.length ? { count: pr.length, up: perpUp && perpUp.chg > 0 ? perpUp : null, down: perpDown && perpDown.chg < 0 ? perpDown : null, funding: funded[0] || null, busiest: [...pr].sort((a, b) => b.vol - a.vol)[0] || null } : null;
  // Smart Money: markets where ranked wallets leaned one way (distinct wallets, no sizes).
  let smart = null;
  if (radar && !radar.error && !radar.warming && Array.isArray(radar.flows)) {
    const lean = radar.flows.map(f => ({ sym: f.sym, buy: f.smartBuy | 0, sell: f.smartSell | 0, net: (f.smartBuy | 0) - (f.smartSell | 0), buyers: f.buyers | 0, sellers: f.sellers | 0 }));
    smart = { buying: lean.filter(f => f.net > 0).sort((a, b) => b.net - a.net || b.buy - a.buy).slice(0, 3), selling: lean.filter(f => f.net < 0).sort((a, b) => a.net - b.net || b.sell - a.sell).slice(0, 3),
      trades: radar.tracked?.trades24h || 0, wallets: radar.tracked?.wallets || 0, ranked: radar.tracked?.smart || 0,
      // the radar keeps at most rules.maxMoves trades a day, so a full buffer means "at least"
      capped: (radar.tracked?.trades24h || 0) >= (radar.rules?.maxMoves || 25000),
      crowd: [...lean].sort((a, b) => (b.buyers + b.sellers) - (a.buyers + a.sellers))[0] || null };
    if (!smart.buying.length && !smart.selling.length && !smart.trades) smart = null;
  }
  return { at: now, count: markets.length, markets, up, down, flat, gainers, losers, active, totalVol, stocks, crypto, mood, perps: perpsOut, smart };
}

// The day's recap has been opened (so the Recap button stops showing its dot until tomorrow).
export const dayKey = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };

/* ---------- formatting ---------- */
const pct = (v, d = 2) => v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d) + "%";
const usd = v => v >= 1e9 ? "$" + (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? "$" + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + "M" : v >= 1e3 ? "$" + (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + "K" : "$" + Math.round(v);
const price = v => { const a = Math.abs(v), d = a >= 1000 ? 2 : a >= 1 ? 2 : a >= 0.01 ? 4 : 8; return "$" + v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };
const cls = v => v > 0 ? "up" : v < 0 ? "down" : "";
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dayName = t => new Date(t).toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
const timeName = t => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/* ---------- share card (1200 x 675) ---------- */
const CW = 1200, CH = 675;
const K = { ink: "#070605", bone: "#f6efe8", ash: "#958d84", glow: "#e9cdb0", deep: "#c99c72", up: "#8fd3a8", down: "#e58f7f" };
export function drawCard(cv, s) {
  const x = cv.getContext("2d"); cv.width = CW; cv.height = CH;
  const green = s.mood?.name === "Green day", red = s.mood?.name === "Red day";
  const bg = x.createRadialGradient(980, 140, 40, 900, 320, 900);
  bg.addColorStop(0, green ? "#16301f" : red ? "#33181a" : "#3a2a1c"); bg.addColorStop(.45, "#110e0b"); bg.addColorStop(1, K.ink);
  x.fillStyle = bg; x.fillRect(0, 0, CW, CH);
  x.font = "600 18px 'Geist Mono'"; x.fillStyle = K.deep;
  x.fillText("PRIVO DAILY RECAP  ·  " + new Date(s.at).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" }).toUpperCase(), 72, 92);
  x.font = "800 76px Geist"; x.fillStyle = green ? K.up : red ? K.down : K.bone; x.fillText(s.mood?.name || "Market recap", 72, 178);
  x.font = "italic 300 25px Geist"; x.fillStyle = K.glow; x.fillText(s.mood?.line || "", 72, 222);
  // breadth bar
  const n = s.up + s.down + s.flat || 1, bw = 470;
  x.fillStyle = "#2a2420"; x.beginPath(); x.roundRect(72, 258, bw, 12, 6); x.fill();
  x.save(); x.beginPath(); x.roundRect(72, 258, bw, 12, 6); x.clip();
  x.fillStyle = K.up; x.fillRect(72, 258, bw * s.up / n, 12); x.fillStyle = K.down; x.fillRect(72 + bw * (1 - s.down / n), 258, bw * s.down / n, 12); x.restore();
  x.font = "500 15px 'Geist Mono'"; x.fillStyle = K.ash; x.fillText(`${s.up} up · ${s.down} down · ${s.flat} flat`, 72, 298);
  const stat = (k, sym, v, col, y) => {
    x.font = "600 14px 'Geist Mono'"; x.fillStyle = K.ash; x.fillText(k, 72, y);
    x.font = "700 38px 'Geist Mono'"; x.fillStyle = K.bone; x.fillText(sym, 72, y + 46);
    const w = x.measureText(sym).width; x.font = "700 30px 'Geist Mono'"; x.fillStyle = col; x.fillText(v, 72 + w + 18, y + 46);
  };
  const g = s.gainers[0], l = s.losers[0], a = s.active[0];
  if (g) stat("TOP GAINER", g.sym, pct(g.chg), K.up, 352);
  if (l) stat("TOP LOSER", l.sym, pct(l.chg), K.down, 446);
  if (a) stat("MOST TRADED", a.sym, usd(a.vol), K.glow, 540);
  // right: biggest moves either way
  const moves = [...s.gainers, ...s.losers].sort((p, q) => Math.abs(q.chg) - Math.abs(p.chg)).slice(0, 6).sort((p, q) => q.chg - p.chg);
  const mx = Math.max(...moves.map(m => Math.abs(m.chg)), 0.01);
  x.font = "600 14px 'Geist Mono'"; x.fillStyle = K.ash; x.fillText("BIGGEST MOVES · 24H", 650, 300);
  moves.forEach((m, i) => {
    const y = 322 + i * 46, w = Math.max(60, 300 * Math.abs(m.chg) / mx);
    x.fillStyle = m.chg >= 0 ? "rgba(143,211,168,.85)" : "rgba(229,143,127,.85)"; x.beginPath(); x.roundRect(650, y, w, 32, 8); x.fill();
    x.font = "700 17px 'Geist Mono'"; x.fillStyle = K.ink; x.fillText(m.sym, 662, y + 22);
    x.textAlign = "right"; x.font = "600 17px 'Geist Mono'"; x.fillStyle = m.chg >= 0 ? K.up : K.down; x.fillText(pct(m.chg), 1128, y + 22); x.textAlign = "left";
  });
  x.fillStyle = "rgba(233,205,176,.12)"; x.fillRect(0, 622, CW, 1);
  x.font = "500 15px 'Geist Mono'"; x.fillStyle = K.ash; x.fillText("Robinhood Chain pools · last 24 hours · " + s.count + " markets", 72, 655);
  x.textAlign = "right"; x.font = "500 18px 'Geist Mono'"; x.fillStyle = K.bone; x.fillText("privoexchange.com", CW - 64, 655); x.textAlign = "left";
}

/* ---------- story ---------- */
let R = null;
function build() {
  if (R) return R;
  const st = document.createElement("style");
  st.textContent = `.recm{position:fixed;inset:0;z-index:210;display:grid;place-items:center;background:rgba(0,0,0,.82);backdrop-filter:blur(8px)}
.recm[hidden]{display:none}
.recst{position:relative;isolation:isolate;cursor:pointer;width:min(430px,100vw);height:min(780px,100dvh);overflow:hidden;border-radius:22px;border:1px solid var(--seam2,#35302b);background:#0b0907;color:var(--bone,#f6efe8);box-shadow:0 40px 120px #000;user-select:none}
@media (max-width:480px){.recst{border-radius:0;border:0;height:100dvh}}
.recbars{position:absolute;top:12px;left:14px;right:14px;display:flex;gap:4px;z-index:3}
.recbars i{flex:1;height:3px;border-radius:2px;background:rgba(246,239,232,.22);overflow:hidden}.recbars i b{display:block;height:100%;width:0;background:var(--bone,#f6efe8)}
.recx{position:absolute;top:24px;right:12px;z-index:4;border:0;background:transparent;color:var(--bone,#f6efe8);font-size:28px;cursor:pointer;line-height:1;padding:4px 8px}
.recsl{position:absolute;inset:0;padding:72px 28px 34px;display:flex;flex-direction:column;justify-content:center;gap:14px;animation:recin .5s ease both}
.recsl .k{font:600 12px/1 var(--f-mono,"Geist Mono",monospace);letter-spacing:.14em;color:var(--deep,#c99c72);text-transform:uppercase}
.recsl h2{margin:0;font:800 clamp(40px,12vw,56px)/1.02 var(--f-sans,Geist,sans-serif);letter-spacing:-.02em}
.recsl .big{font:700 clamp(50px,15vw,76px)/1 var(--f-mono,"Geist Mono",monospace);letter-spacing:-.04em}
.recsl p{margin:0;color:var(--ash,#958d84);font-size:16px;line-height:1.45}.recsl p b{color:var(--bone,#f6efe8)}
.recsl .up{color:#8fd3a8}.recsl .down{color:#e58f7f}
.reclist{display:grid;gap:8px;margin-top:6px}.reclist div{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--seam,#262320);border-radius:12px;background:rgba(255,255,255,.02);font:600 15px var(--f-mono,"Geist Mono",monospace)}
.reclist span{color:var(--ash,#958d84);font-weight:500}.reclist small{display:block;color:var(--ash,#958d84);font:400 12px var(--f-sans,Geist,sans-serif)}
.recbreadth{display:flex;height:12px;border-radius:6px;overflow:hidden;background:#2a2420}.recbreadth i{display:block}.recbreadth i:first-child{background:#8fd3a8}.recbreadth i:last-child{background:#e58f7f;margin-left:auto}
.recvs{display:grid;grid-template-columns:1fr 1fr;gap:10px}.recvs div{padding:16px 14px;border:1px solid var(--seam,#262320);border-radius:14px;display:grid;gap:6px}.recvs div.win{border-color:rgba(233,205,176,.55);background:rgba(233,205,176,.06)}
.recvs b{font:700 30px var(--f-mono,"Geist Mono",monospace)}.recvs span{font:600 11px var(--f-mono,"Geist Mono",monospace);letter-spacing:.12em;color:var(--ash,#958d84)}
.recglow{position:absolute;inset:-30%;z-index:-1;animation:recspin 18s linear infinite}
.recsl canvas{width:100%;height:auto;border-radius:12px;border:1px solid var(--seam,#262320)}
.recacts{display:grid;grid-template-columns:1fr 1fr;gap:8px}.recacts .btn{min-height:40px}
.recnote{min-height:18px;font-size:12.5px;color:var(--glow,#e9cdb0)}
.recsl .btn,.recsl canvas{cursor:auto}.recsl .btn{cursor:pointer}
.recsl .src{font-size:12px;color:#6f675f}
@keyframes recin{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
@keyframes recspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.recsl,.recglow{animation:none}}`;
  document.head.append(st);
  const el = document.createElement("div"); el.className = "recm"; el.hidden = true;
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Daily market recap");
  el.innerHTML = `<div class="recst"><div class="recglow"></div><div class="recbars"></div><button class="recx" type="button" aria-label="Close">×</button><div class="recbody" aria-live="polite"></div></div>`;
  document.body.append(el);
  const q = c => el.querySelector(c);
  R = { el, bars: q(".recbars"), body: q(".recbody"), glow: q(".recglow"), i: 0, slides: [], raf: 0, t0: 0, s: null };
  q(".recx").onclick = close; el.onclick = e => { if (e.target === el) close(); };
  q(".recst").onclick = e => {
    if (e.target.closest("button,a,input,label,canvas,.recacts")) return;
    const r = q(".recst").getBoundingClientRect(); go(e.clientX - r.left < r.width / 3 ? R.i - 1 : R.i + 1);
  };
  addEventListener("keydown", e => {
    if (el.hidden) return;
    if (e.key === "Escape") close(); else if (e.key === "ArrowRight" || (e.key === " " && !e.target.closest?.("button,input,a"))) { e.preventDefault(); go(R.i + 1); } else if (e.key === "ArrowLeft") go(R.i - 1);
  });
  // a tap on a market row opens it on Trade
  R.body.addEventListener("click", e => { const b = e.target.closest("[data-open]"); if (!b) return; e.stopPropagation(); const s = b.dataset.open; close(); window.PrivoNav?.go("trade"); setTimeout(() => { window.PrivoApp?.pick?.(s); scrollTo({ top: 0 }); }, 50); });
  return R;
}
function close() {
  if (!R) return; R.el.hidden = true; cancelAnimationFrame(R.raf);
  if (window.PrivoNav?.cur() === "trade/recap") window.PrivoNav.replace("trade");
}
const SLIDE_MS = 5600;
function go(i) {
  if (i < 0) i = 0; if (i >= R.slides.length) return;
  R.i = i; cancelAnimationFrame(R.raf);
  R.body.innerHTML = '<div class="recsl">' + R.slides[i]() + "</div>";
  R.bars.innerHTML = R.slides.map((_, k) => `<i><b style="width:${k < i ? 100 : 0}%"></b></i>`).join("");
  const last = i === R.slides.length - 1, bar = R.bars.children[i]?.firstChild, cv = R.body.querySelector("canvas");
  if (cv) { drawCard(cv, R.s); wireCard(cv); }
  if (last || R.slides.length === 1) { if (bar) bar.style.width = "100%"; return; }
  R.t0 = performance.now();
  const tick = now => { const p = Math.min(1, (now - R.t0) / SLIDE_MS); if (bar) bar.style.width = p * 100 + "%"; if (p >= 1) return go(R.i + 1); R.raf = requestAnimationFrame(tick); };
  R.raf = requestAnimationFrame(tick);
}
function wireCard(cv) {
  const box = R.body, s = R.s, say = t => { const n = box.querySelector(".recnote"); if (n) n.textContent = t; };
  const blob = () => new Promise(res => cv.toBlob(res, "image/png")), name = "privo-recap-" + dayKey(s.at) + ".png";
  const g = s.gainers[0], l = s.losers[0];
  const text = () => `Today on PRIVO: ${s.mood?.name || "market recap"}. ${s.up} of ${s.up + s.down + s.flat} markets up${g ? `, $${g.sym} leads at ${pct(g.chg)}` : ""}${l ? `, $${l.sym} lags at ${pct(l.chg)}` : ""}.`;
  const link = "https://privoexchange.com/app/trade/recap";
  const on = (c, f) => { const b = box.querySelector(c); if (b) b.onclick = f; };
  on(".rcdl", async () => { const a = document.createElement("a"); a.href = URL.createObjectURL(await blob()); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); say("Saved " + name); });
  on(".rccp", async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": await blob() })]); say("Image copied"); } catch { say("Copy is not supported here; use Download."); } });
  on(".rcsh", async () => { const f = new File([await blob()], name, { type: "image/png" }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], text: text() + " " + link }); } catch {} } else say("Sharing files is not supported here; use Download or Copy."); });
  on(".rcx", () => { window.open("https://x.com/intent/tweet?text=" + encodeURIComponent(text()) + "&url=" + encodeURIComponent(link), "_blank", "noopener"); say("Attach the card: Copy image or Download, then paste it into the post."); });
  on(".rcreplay", () => go(0));
}

const row = (m, right, sub = "") => `<div data-open="${esc(m.sym)}" role="button" tabindex="0" title="Open ${esc(m.sym)} on Trade" style="cursor:pointer"><b>${esc(m.sym)}${sub ? `<small>${esc(sub)}</small>` : ""}</b>${right}</div>`;
function storySlides(s) {
  const sl = [], n = s.up + s.down + s.flat || 1;
  const green = s.mood?.name === "Green day", red = s.mood?.name === "Red day";
  R.glow.style.background = `radial-gradient(circle at 70% 25%,${green ? "rgba(143,211,168,.30)" : red ? "rgba(229,143,127,.28)" : "rgba(201,156,114,.35)"},transparent 45%),radial-gradient(circle at 20% 85%,rgba(233,205,176,.10),transparent 40%)`;
  sl.push(() => `<div class="k">Daily recap · ${esc(dayName(s.at))}</div><h2 class="${green ? "up" : red ? "down" : ""}">${esc(s.mood.name)}</h2><p>${esc(s.mood.line)}</p>
    <div class="recbreadth" title="Up vs down, last 24 hours"><i style="width:${s.up / n * 100}%"></i><i style="width:${s.down / n * 100}%"></i></div>
    <p><b class="up">${s.up} up</b> · <b class="down">${s.down} down</b> · ${s.flat} flat, across ${s.count} markets on PRIVO.</p><p class="src">Last 24 hours, as of ${esc(timeName(s.at))}. Tap to continue.</p>`);
  if (s.gainers.length) sl.push(() => { const g = s.gainers[0]; return `<div class="k">Top gainer</div><h2>${esc(g.sym)}</h2><div class="big up">${pct(g.chg)}</div><p>${esc(g.name)} at <b>${price(g.px)}</b>.</p>
    <div class="reclist">${s.gainers.map((m, i) => row(m, `<span class="up">${pct(m.chg)}</span>`, (i + 1) + ". " + m.name)).join("")}</div>`; });
  if (s.losers.length) sl.push(() => { const l = s.losers[0]; return `<div class="k">Top loser</div><h2>${esc(l.sym)}</h2><div class="big down">${pct(l.chg)}</div><p>${esc(l.name)} at <b>${price(l.px)}</b>.</p>
    <div class="reclist">${s.losers.map((m, i) => row(m, `<span class="down">${pct(m.chg)}</span>`, (i + 1) + ". " + m.name)).join("")}</div>`; });
  if (s.active.length) sl.push(() => `<div class="k">Most traded</div><h2>${esc(s.active[0].sym)}</h2><p><b>${usd(s.active[0].vol)}</b> traded in its pool, ${s.totalVol > 0 ? Math.round(s.active[0].vol / s.totalVol * 100) + "% of the " + usd(s.totalVol) + " across every PRIVO market" : ""}.</p>
    <div class="reclist">${s.active.map((m, i) => row(m, `<span>${usd(m.vol)} · <i class="${cls(m.chg)}" style="font-style:normal">${pct(m.chg, 1)}</i></span>`, (i + 1) + ". " + m.name)).join("")}</div>`);
  if (s.stocks != null && s.crypto != null) sl.push(() => { const st = s.stocks >= s.crypto; return `<div class="k">Stocks vs crypto</div><h2>${st ? "Stocks" : "Crypto"} led</h2>
    <div class="recvs"><div class="${st ? "win" : ""}"><span>STOCK TOKENS</span><b class="${cls(s.stocks)}">${pct(s.stocks)}</b></div><div class="${st ? "" : "win"}"><span>CRYPTO</span><b class="${cls(s.crypto)}">${pct(s.crypto)}</b></div></div>
    <p>The typical (median) move of each group over the last 24 hours.</p>`; });
  if (s.perps && (s.perps.up || s.perps.down)) sl.push(() => { const p = s.perps; return `<div class="k">Perps on Orderly</div><h2>${p.up ? `${esc(p.up.sym)} <span class="up">${pct(p.up.chg, 1)}</span>` : `${esc(p.down.sym)} <span class="down">${pct(p.down.chg, 1)}</span>`}</h2>
    <div class="reclist">${p.up ? row(p.up, `<span class="up">${pct(p.up.chg)}</span>`, "Biggest gain of " + p.count + " perps") : ""}${p.down ? row(p.down, `<span class="down">${pct(p.down.chg)}</span>`, "Biggest drop") : ""}
    ${p.busiest ? row(p.busiest, `<span>${usd(p.busiest.vol)}</span>`, "Most traded perp") : ""}${p.funding ? row(p.funding, `<span class="${cls(-p.funding.funding)}">${(p.funding.funding > 0 ? "+" : "") + p.funding.funding.toFixed(4)}%</span>`, p.funding.funding > 0 ? "Highest funding: longs pay shorts" : "Most negative funding: shorts pay longs") : ""}</div>
    <p class="src">24h change on Orderly; funding is the estimated next rate.</p>`; });
  if (s.smart) sl.push(() => { const m = s.smart; return `<div class="k">Smart Money</div><h2>${m.buying[0] ? "Buying " + esc(m.buying[0].sym) : m.selling[0] ? "Selling " + esc(m.selling[0].sym) : "No clear lean"}</h2>
    <p>What the wallets with the best realized returns on PRIVO's markets did in the last 24 hours. Wallet counts, never sizes.</p>
    <div class="reclist">${m.buying.map(f => row(f, `<span class="up">${f.buy} bought · ${f.sell} sold</span>`, "Leaning buy")).join("")}${m.selling.map(f => row(f, `<span class="down">${f.sell} sold · ${f.buy} bought</span>`, "Leaning sell")).join("")}</div>
    <p class="src">${m.capped ? "More than " : ""}${m.trades.toLocaleString("en-US")} trades in 24 hours · ${m.wallets.toLocaleString("en-US")} wallets tracked · ${m.ranked} ranked. Full list on Arena.</p>`; });
  sl.push(() => `<div class="k">Share today</div><canvas width="${CW}" height="${CH}"></canvas>
    <div class="recacts"><button class="btn solid rcdl" type="button">Download</button><button class="btn rccp" type="button">Copy image</button><button class="btn rcsh" type="button">Share</button><button class="btn rcx" type="button">Post on X</button></div>
    <button class="btn rcreplay" type="button">Watch again</button><div class="recnote"></div>`);
  return sl;
}
const message = (title, text) => [() => `<div class="k">Daily recap</div><h2>${esc(title)}</h2><p>${esc(text)}</p>`];

async function open() {
  const r = build(); r.el.hidden = false;
  const tok = r.tok = (r.tok || 0) + 1, stale = () => r.el.hidden || r.tok !== tok;
  r.slides = message("Reading the market…", "Pool prices on Robinhood Chain, Orderly perps and the Smart Money radar."); go(0);
  const [sp, pp, rd] = await Promise.allSettled([poolStats(), perpStats(), fetch("/api/v1/radar").then(x => x.ok ? x.json() : null)]);
  if (stale()) return;
  const M = window.PrivoApp?.M || {}, names = Object.fromEntries(Object.keys(M).map(k => [k, M[k].name]));
  const s = recapStats({ spot: sp.status === "fulfilled" ? sp.value : {}, perps: pp.status === "fulfilled" ? pp.value : {}, radar: rd.status === "fulfilled" ? rd.value : null, names });
  r.s = s;
  if (!s.mood) { r.slides = message("The recap is not available right now", "The price feed did not answer. Try again in a minute."); go(0); return; }
  try { localStorage.setItem("privo-recap-seen", dayKey()); } catch {}
  document.getElementById("xRecap")?.classList.remove("new");
  r.slides = storySlides(s); go(0);
}
if (typeof window !== "undefined") {
  window.PrivoRecap = { open, close };
  // the Recap button shows a dot until today's recap is opened
  let seen = ""; try { seen = localStorage.getItem("privo-recap-seen") || ""; } catch {}
  if (seen !== dayKey()) document.getElementById("xRecap")?.classList.add("new");
  const fromRoute = () => { if (window.PrivoNav?.cur() === "trade/recap") open(); };
  addEventListener("privo:route", fromRoute); setTimeout(fromRoute, 0);
}
