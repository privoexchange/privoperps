// Market heatmap: every spot market on PRIVO as one tile, sized by 24h volume (or pool depth) and coloured by the 24h change.
// Reads the market list the Trade desk already keeps up to date (window.PrivoApp.M: pool prices in Live, demo values otherwise),
// so it makes no requests of its own. Clicking a tile opens that market on Trade. Open with the Heatmap button on Trade or
// /app/trade/heatmap.   window.PrivoHeat.open({ cat: "stock" | "crypto" | "all", size: "vol" | "depth" })
import { MARKETS } from "./privo-swap.js";

// Squarified treemap (Bruls, Huizing, van Wijk): items [{ v }] sorted large to small, laid out in rows that keep tiles close
// to square, in the rectangle (x, y, w, h). Returns the items with x, y, w, h set.
export function squarify(items, x, y, w, h) {
  const total = items.reduce((a, i) => a + i.v, 0);
  if (!items.length || !(total > 0) || !(w > 0) || !(h > 0)) return [];
  const k = (w * h) / total, rest = items.map(i => ({ ...i, a: i.v * k })), out = [];
  const worst = (row, side) => {
    const s = row.reduce((a, r) => a + r.a, 0), mx = Math.max(...row.map(r => r.a)), mn = Math.min(...row.map(r => r.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  let row = [];
  while (rest.length) {
    const side = Math.min(w, h), next = rest[0];
    if (!row.length || worst([...row, next], side) <= worst(row, side)) { row.push(rest.shift()); continue; }
    ({ x, y, w, h } = place(row, x, y, w, h, out)); row = [];
  }
  if (row.length) place(row, x, y, w, h, out);
  return out;
}
// Lays one row along the shorter side and returns the rectangle left over.
function place(row, x, y, w, h, out) {
  const s = row.reduce((a, r) => a + r.a, 0);
  if (w >= h) { // a column on the left
    const cw = s / h; let cy = y;
    for (const r of row) { const rh = r.a / cw; out.push({ ...r, x, y: cy, w: cw, h: rh }); cy += rh; }
    return { x: x + cw, y, w: w - cw, h };
  }
  const rh = s / w; let cx = x; // a row on top
  for (const r of row) { const rw = r.a / rh; out.push({ ...r, x: cx, y, w: rw, h: rh }); cx += rw; }
  return { x, y: y + rh, w, h: h - rh };
}

// Tile colour for a 24h change in percent: dark neutral at 0, full green or red at ±5% and beyond.
export function heatColor(chg) {
  const t = Math.min(1, Math.abs(+chg || 0) / 5), base = [36, 32, 28], to = chg >= 0 ? [31, 122, 78] : [150, 48, 38];
  return "rgb(" + base.map((b, i) => Math.round(b + (to[i] - b) * t)).join(",") + ")";
}

// The markets to show: listed spot markets (not delisted, not a pasted token, not perps-only) the app has data for.
// Every tile gets at least a share of the total (a quarter of an even share, at most 4%) so a market with little or no
// volume can still be found and clicked; a few deep pools (ETH among crypto) would otherwise leave the rest as slivers.
export function heatItems(M, { cat = "stock", size = "vol" } = {}) {
  const rows = Object.keys(MARKETS).filter(s => !MARKETS[s].delisted && !MARKETS[s].custom && M[s] && !M[s].perpOnly && (cat === "all" || (MARKETS[s].kind || "stock") === cat))
    .map(s => ({ sym: s, name: M[s].name || s, px: +M[s].px || 0, chg: +M[s].chg || 0, vol: +M[s].vol || 0, depth: +M[s].depth || 0, kind: MARKETS[s].kind }));
  const key = size === "depth" ? "depth" : "vol", total = rows.reduce((a, r) => a + r[key], 0);
  const floor = total * Math.min(0.04, 1 / (4 * (rows.length || 1)));
  return rows.map(r => ({ ...r, v: Math.max(r[key], floor, 1e-9) })).sort((a, b) => b.v - a.v);
}

const usd = v => v >= 1e6 ? "$" + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + "M" : v >= 1e3 ? "$" + (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + "K" : "$" + Math.round(v);
const pct = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2) + "%";
const price = v => { const a = Math.abs(v), d = a >= 1 ? 2 : a >= 0.01 ? 4 : 8; return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };

let H = null; // the dialog once built
const pref = { cat: "stock", size: "vol" };
try { const p = JSON.parse(localStorage.getItem("privo-heat") || "{}"); if (["stock", "crypto", "all"].includes(p.cat)) pref.cat = p.cat; if (["vol", "depth"].includes(p.size)) pref.size = p.size; } catch {}

function build() {
  if (H) return H;
  const st = document.createElement("style");
  st.textContent = `.heatm{position:fixed;inset:0;z-index:200;display:grid;padding:16px;background:rgba(0,0,0,.72);backdrop-filter:blur(6px);animation:tin .25s}
.heatm[hidden]{display:none}
.heatbox{width:min(1280px,100%);height:min(860px,calc(100vh - 32px));margin:auto;background:var(--vault,#0d0c0b);border:1px solid var(--seam2,#35302b);border-radius:18px;padding:14px;display:grid;grid-template-rows:auto 1fr auto;gap:12px;box-shadow:0 30px 80px #000;min-height:0}
.heathead{display:flex;align-items:center;gap:10px 16px;flex-wrap:wrap}.heathead>b{font-size:16px;margin-right:auto}
.heatseg{display:inline-flex;gap:3px;padding:3px;background:var(--ink,#060606);border:1px solid var(--seam,#262320);border-radius:10px}
.heatseg button{border:0;background:transparent;color:var(--ash,#958d84);font:600 12.5px/1 inherit;padding:7px 11px;border-radius:7px;cursor:pointer}
.heatseg button[aria-pressed="true"]{background:var(--bone,#f6efe8);color:var(--ink,#060606)}
.heatx{border:0;background:transparent;color:var(--ash,#958d84);font-size:26px;cursor:pointer;line-height:1;padding:0 4px}
.heatmap{position:relative;min-height:0;border-radius:12px;overflow:hidden;background:var(--ink,#060606)}
.heatmap button{position:absolute;border:1px solid rgba(6,6,6,.9);margin:0;padding:6px;color:#fff;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;overflow:hidden;text-align:center;font-family:var(--f-mono,"Geist Mono",monospace);transition:filter .15s}
.heatmap button:hover,.heatmap button:focus-visible{filter:brightness(1.25);outline:2px solid var(--glow,#e9cdb0);outline-offset:-2px;z-index:2}
.heatmap b{font-weight:700;line-height:1.05;white-space:nowrap}
.heatmap span{opacity:.92;white-space:nowrap}.heatmap small{opacity:.7;white-space:nowrap;font-size:11px}
.heatmap .empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--ash,#958d84);font-size:14px}
.heatfoot{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap;font-size:12px;color:var(--ash,#958d84)}
.heatleg{display:flex;align-items:center;gap:6px;font-family:var(--f-mono,monospace)}
.heatleg i{width:150px;height:10px;border-radius:99px;background:linear-gradient(90deg,${heatColor(-5)},${heatColor(0)},${heatColor(5)})}
@media (max-width:640px){.heatm{padding:0}.heatbox{height:100vh;height:100dvh;border-radius:0;padding:12px}.heathead>b{width:100%}}`;
  document.head.append(st);
  const el = document.createElement("div"); el.className = "heatm"; el.hidden = true;
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Market heatmap");
  el.innerHTML = `<div class="heatbox">
    <div class="heathead"><b>Market heatmap</b>
      <div class="heatseg" data-k="cat" role="group" aria-label="Markets"><button type="button" data-v="stock">Stocks</button><button type="button" data-v="crypto">Crypto</button><button type="button" data-v="all">All</button></div>
      <div class="heatseg" data-k="size" role="group" aria-label="Tile size"><button type="button" data-v="vol">Volume</button><button type="button" data-v="depth">Liquidity</button></div>
      <button class="heatx" type="button" aria-label="Close">×</button></div>
    <div class="heatmap" role="group" aria-label="Markets by 24h change"></div>
    <div class="heatfoot"><span class="heatleg">−5%<i></i>+5%</span><span class="heatwhat"></span></div>
  </div>`;
  document.body.append(el);
  const q = s => el.querySelector(s);
  H = { el, map: q(".heatmap"), what: q(".heatwhat"), timer: 0 };
  const close = () => {
    el.hidden = true; clearInterval(H.timer);
    if (window.PrivoNav?.cur() === "trade/heatmap") window.PrivoNav.replace("trade");
  };
  H.close = close;
  q(".heatx").onclick = close; el.onclick = e => { if (e.target === el) close(); };
  addEventListener("keydown", e => { if (e.key === "Escape" && !el.hidden) close(); });
  el.querySelectorAll(".heatseg").forEach(g => g.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    pref[g.dataset.k] = b.dataset.v; try { localStorage.setItem("privo-heat", JSON.stringify(pref)); } catch {}
    render();
  });
  H.map.onclick = e => {
    const b = e.target.closest("button[data-s]"); if (!b) return;
    const s = b.dataset.s; close();
    window.PrivoNav?.go("trade");
    setTimeout(() => { window.PrivoApp?.pick(s); scrollTo({ top: 0 }); }, 50);
  };
  new ResizeObserver(() => { if (!el.hidden) render(); }).observe(H.map);
  return H;
}

function render() {
  if (!H || H.el.hidden) return;
  H.el.querySelectorAll(".heatseg").forEach(g => g.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === pref[g.dataset.k]))));
  const M = window.PrivoApp?.M || {}, items = heatItems(M, pref), r = H.map.getBoundingClientRect();
  const live = items.some(i => M[i.sym]?.live);
  H.what.textContent = (pref.size === "depth" ? "Size: pool liquidity" : "Size: 24h volume") + " on Robinhood Chain · Colour: 24h change · " +
    (live ? "Uniswap pool prices, live" : "Demo prices: switch to Live for pool prices") + " · Click a tile to trade it";
  if (!items.length) { H.map.innerHTML = '<p class="empty">No markets to show.</p>'; return; }
  const tiles = squarify(items, 0, 0, r.width, r.height);
  H.map.replaceChildren(...tiles.map(t => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.s = t.sym;
    Object.assign(b.style, { left: t.x + "px", top: t.y + "px", width: t.w + "px", height: t.h + "px", background: heatColor(t.chg) });
    const big = Math.min(t.w, t.h), fs = Math.max(10, Math.min(30, Math.sqrt(t.w * t.h) / 6));
    b.title = `${t.sym} · ${t.name}\n${price(t.px)} USDG · ${pct(t.chg)} 24h\nVolume ${usd(t.vol)} · Liquidity ${usd(t.depth)}`;
    b.setAttribute("aria-label", `${t.sym}, ${t.name}, ${pct(t.chg)} in 24 hours, volume ${usd(t.vol)}. Open on Trade`);
    if (big >= 26 && t.w >= 34) {
      const s = document.createElement("b"); s.textContent = t.sym; s.style.fontSize = fs + "px"; b.append(s);
      if (t.h >= fs * 2.4) { const c = document.createElement("span"); c.textContent = pct(t.chg); c.style.fontSize = Math.max(10, fs * 0.62) + "px"; b.append(c); }
      if (t.h >= fs * 3.8 && t.w >= 90) { const p = document.createElement("small"); p.textContent = price(t.px); b.append(p); }
    }
    return b;
  }));
}

if (typeof window !== "undefined") window.PrivoHeat = {
  open(o = {}) {
    if (o.cat) pref.cat = o.cat; if (o.size) pref.size = o.size;
    const h = build(); h.el.hidden = false; render();
    clearInterval(h.timer); h.timer = setInterval(render, 10000); // the Trade desk refreshes prices in the background
    h.el.querySelector(".heatx").focus();
  },
  close() { H?.close(); },
};
// /app/trade/heatmap opens it (a link to share)
const fromRoute = () => { if (window.PrivoNav?.cur() === "trade/heatmap") window.PrivoHeat.open(); };
if (typeof window !== "undefined") { addEventListener("privo:route", fromRoute); setTimeout(fromRoute, 0); }
