// Perps calculator: profit and loss, the exit price for a target return, an estimated liquidation price and a position size
// from the amount you are willing to lose. Everything is worked out in the browser; nothing is sent and no order is placed.
// Open it with Calculator on the Perps ticket or /app/trade/calculator.   window.PrivoCalc.open({ sym, side })
import { liqEstimate, symbolInfo, perpSymbol } from "./privo-perps.js";
import { PERPS } from "./privo-feed.js";

const ok = x => Number.isFinite(x);
const dirOf = side => (side === "SELL" ? -1 : 1);

// PnL of a trade from entry to exit: qty in the base asset, feeRate per side (0.0006 = 0.06%), paid on entry and exit value.
// roe is the net return on the margin (notional / leverage); move is the price change in the trade's favour.
export function pnlCalc({ side, entry, exit, qty, lev = 1, feeRate = 0 }) {
  if (!(entry > 0) || !(exit > 0) || !(qty > 0) || !(lev >= 1) || !(feeRate >= 0)) return null;
  const d = dirOf(side), notional = entry * qty, margin = notional / lev;
  const gross = d * (exit - entry) * qty, fees = (entry + exit) * qty * feeRate, net = gross - fees;
  return { notional, margin, gross, fees, net, roe: net / margin, move: (d * (exit - entry)) / entry };
}

// Exit price that returns roe on the margin (0.5 = +50%, -0.2 = -20%), after fees on both sides.
// Per unit: d*(x - e) - (e + x)*f = roe*e/lev, so x = (roe*e/lev + d*e + e*f) / (d - f).
export function targetPrice({ side, entry, lev = 1, roe, feeRate = 0 }) {
  if (!(entry > 0) || !(lev >= 1) || !ok(roe) || !(feeRate >= 0) || feeRate >= 1) return null;
  const d = dirOf(side), x = ((roe * entry) / lev + d * entry + entry * feeRate) / (d - feeRate);
  return x > 0 ? x : null;
}

// Liquidation price when the position's own margin (notional / leverage) is all that backs it. Orderly uses cross margin,
// so free balance in the account moves the real price further away; this is the nearest it can be.
export function liqCalc({ side, entry, lev, mmr }) {
  if (!(entry > 0) || !(lev >= 1) || !(mmr >= 0) || mmr >= 1) return null;
  const px = liqEstimate({ side, qty: 1, entry, collateral: entry / lev, mmr });
  return px ? { px, dist: (dirOf(side) * (entry - px)) / entry } : null;
}

// Position size that loses riskPct of the account if the stop is hit, fees included. The side follows the stop:
// below the entry is a long, above it a short. lev is the leverage the size needs on the whole account.
export function sizeForRisk({ account, riskPct, entry, stop, feeRate = 0 }) {
  if (!(account > 0) || !(riskPct > 0) || riskPct > 100 || !(entry > 0) || !(stop > 0) || stop === entry || !(feeRate >= 0)) return null;
  const risk = (account * riskPct) / 100, perUnit = Math.abs(entry - stop) + (entry + stop) * feeRate, qty = risk / perUnit;
  return { side: stop < entry ? "BUY" : "SELL", risk, qty, notional: qty * entry, lev: (qty * entry) / account, stopDist: Math.abs(entry - stop) / entry };
}

// "1,234.5" or "1 234,5"-free input to a number; empty or junk is NaN.
export const num = v => { const s = String(v ?? "").trim().replace(/[,_\s]/g, ""); return s === "" ? NaN : +s; };

/* ---------- UI ---------- */
const money = (x, d = 2) => (x < 0 ? "−" : "") + "$" + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = x => (x > 0 ? "+" : "") + money(x);
const pct = (x, d = 2) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(d) + "%";
const price = x => { const d = x >= 1000 ? 2 : x >= 1 ? 4 : x >= 0.01 ? 6 : 8; return x.toLocaleString("en-US", { maximumFractionDigits: d }); };
const qtyFmt = x => x.toLocaleString("en-US", { maximumFractionDigits: x >= 100 ? 2 : x >= 1 ? 4 : 6 });

let K = null;
const st = { tab: "pnl", sym: "ETH", side: "BUY", info: {} };
try { const p = JSON.parse(localStorage.getItem("privo-calc") || "{}"); if (["pnl", "target", "liq", "size"].includes(p.tab)) st.tab = p.tab; } catch {}

// The taker fee shown on the Perps ticket once the account is set up ("0.060% / 0.030%"), else none.
function takerFee() { const m = /([\d.]+)%/.exec(document.getElementById("pFees")?.textContent || ""); return m ? m[1] : ""; }
const markPx = sym => { const p = window.PrivoApp?.M?.[sym]?.px; return p > 0 ? p : null; };

function build() {
  if (K) return K;
  const css = document.createElement("style");
  css.textContent = `.calcm{position:fixed;inset:0;z-index:200;display:grid;padding:16px;background:rgba(0,0,0,.72);backdrop-filter:blur(6px);overflow:auto}
.calcm[hidden]{display:none}
.calcbox{width:min(560px,100%);margin:auto;background:var(--vault,#0d0c0b);border:1px solid var(--seam2,#35302b);border-radius:18px;padding:18px;display:grid;gap:14px;box-shadow:0 30px 80px #000c}
.calchead{display:flex;align-items:center;gap:10px}.calchead b{font-size:17px;margin-right:auto}
.calcx{border:0;background:transparent;color:var(--ash,#958d84);font-size:26px;cursor:pointer;line-height:1;padding:0 4px}
.calcseg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:3px;padding:3px;background:var(--ink,#060606);border:1px solid var(--seam,#262320);border-radius:10px}
.calcseg button{border:0;background:transparent;color:var(--ash,#958d84);font:600 13px/1 inherit;padding:9px 6px;border-radius:7px;cursor:pointer;white-space:nowrap}
.calcseg button[aria-pressed="true"]{background:var(--bone,#f6efe8);color:var(--ink,#060606)}
.calcseg.side button[data-v="BUY"][aria-pressed="true"]{background:var(--up,#8fd3a8)}.calcseg.side button[data-v="SELL"][aria-pressed="true"]{background:var(--down,#e58f8f)}
.calcrow{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.calcf{display:grid;gap:5px;font-size:12px;color:var(--ash,#958d84)}
.calcf select{width:100%;background:var(--ink,#060606);border:1px solid var(--seam,#262320);border-radius:10px;padding:10px;color:inherit;font:14px var(--f-mono,monospace);color:var(--bone,#f6efe8)}
.calcf .lab{display:flex;justify-content:space-between;gap:6px}.calcf .lab button{border:0;background:transparent;color:var(--glow,#e9cdb0);font:inherit;cursor:pointer;padding:0}
.calcf[hidden]{display:none}
.calcout{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--seam,#262320);border:1px solid var(--seam,#262320);border-radius:12px;overflow:hidden}
.calcout div{background:var(--ink,#060606);padding:11px 12px;display:grid;gap:4px}
.calcout span{font-size:11.5px;color:var(--ash,#958d84)}.calcout b{font:600 16px var(--f-mono,monospace)}
.calcout div.big{grid-column:1/-1}.calcout div.big b{font-size:24px}
.calcout b.up{color:var(--up,#8fd3a8)}.calcout b.down{color:var(--down,#e58f8f)}
.calcout p{grid-column:1/-1;background:var(--ink,#060606);margin:0;padding:14px 12px;font-size:13px;color:var(--ash,#958d84)}
.calcnote{margin:0;font-size:11.5px;line-height:1.5;color:var(--ash,#958d84)}.calcnote.warn{color:var(--down,#e58f8f)}
@media (max-width:520px){.calcm{padding:0}.calcbox{min-height:100%;border-radius:0;align-content:start}.calcseg.tabs button{font-size:12px;padding:9px 2px}}`;
  document.head.append(css);
  const el = document.createElement("div"); el.className = "calcm"; el.hidden = true;
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Perps calculator");
  const opts = Object.keys(PERPS).map(s => `<option value="${s}">${s}-PERP</option>`).join("");
  const f = (id, label, ph, extra = "") => `<label class="calcf" data-f="${id}"><span class="lab"><span>${label}</span>${extra}</span><input class="input" id="calc-${id}" inputmode="decimal" autocomplete="off" placeholder="${ph}"></label>`;
  el.innerHTML = `<div class="calcbox">
    <div class="calchead"><b>Perps calculator</b><button class="calcx" type="button" aria-label="Close">×</button></div>
    <div class="calcseg tabs" role="group" aria-label="What to work out"><button type="button" data-t="pnl">PnL</button><button type="button" data-t="target">Target price</button><button type="button" data-t="liq">Liquidation</button><button type="button" data-t="size">Position size</button></div>
    <div class="calcrow">
      <label class="calcf"><span class="lab"><span>Market</span></span><select id="calc-sym">${opts}</select></label>
      <div class="calcf" data-f="side"><span class="lab"><span>Side</span></span><div class="calcseg side" role="group" aria-label="Side"><button type="button" data-v="BUY">Long</button><button type="button" data-v="SELL">Short</button></div></div>
    </div>
    <div class="calcrow">
      ${f("entry", "Entry price", "0.00", '<button type="button" data-use="entry">Use price</button>')}
      ${f("lev", "Leverage", "10")}
      ${f("exit", "Exit price", "0.00")}
      ${f("qty", "Quantity", "0.0")}
      ${f("roe", "Target return on margin (%)", "50")}
      ${f("mmr", "Maintenance margin (%)", "")}
      ${f("account", "Account balance (USDC)", "1000")}
      ${f("risk", "Risk per trade (%)", "1")}
      ${f("stop", "Stop loss price", "0.00")}
      ${f("fee", "Fee per side (%)", "0")}
    </div>
    <div class="calcout" aria-live="polite"></div>
    <p class="calcnote" id="calc-note"></p>
  </div>`;
  document.body.append(el);
  const q = s => el.querySelector(s);
  K = { el, out: q(".calcout"), note: q("#calc-note"), sym: q("#calc-sym") };
  const close = () => { el.hidden = true; if (window.PrivoNav?.cur() === "trade/calculator") window.PrivoNav.replace("trade"); };
  K.close = close;
  q(".calcx").onclick = close; el.onclick = e => { if (e.target === el) close(); };
  addEventListener("keydown", e => { if (e.key === "Escape" && !el.hidden) close(); });
  q(".calcseg.tabs").onclick = e => { const b = e.target.closest("button[data-t]"); if (!b) return; st.tab = b.dataset.t; try { localStorage.setItem("privo-calc", JSON.stringify({ tab: st.tab })); } catch {} render(); };
  q(".calcseg.side").onclick = e => { const b = e.target.closest("button[data-v]"); if (!b) return; st.side = b.dataset.v; render(); };
  K.sym.onchange = () => { st.sym = K.sym.value; const p = markPx(st.sym); q("#calc-entry").value = p ? String(+p.toPrecision(8)) : ""; loadInfo(); render(); };
  q('[data-use="entry"]').onclick = () => { const p = markPx(st.sym); if (p) { q("#calc-entry").value = String(+p.toPrecision(8)); render(); } };
  el.addEventListener("input", e => { if (e.target.matches("input")) { if (e.target.id === "calc-mmr") e.target.dataset.own = "1"; render(); } });
  return K;
}

// Orderly's maintenance margin and maximum leverage for the market (public, cached); typed values are kept.
async function loadInfo() {
  const sym = st.sym;
  try {
    const i = st.info[sym] || (st.info[sym] = await symbolInfo(perpSymbol(sym)));
    if (sym !== st.sym || !K) return;
    const m = K.el.querySelector("#calc-mmr");
    if (!m.dataset.own) m.value = String(+(i.mmr * 100).toFixed(4));
    render();
  } catch { /* offline or unknown market: the fields stay as typed */ }
}

const FIELDS = { pnl: ["entry", "exit", "qty", "lev", "fee"], target: ["entry", "lev", "roe", "fee"], liq: ["entry", "lev", "mmr"], size: ["account", "risk", "entry", "stop", "fee"] };

function render() {
  if (!K || K.el.hidden) return;
  const el = K.el, v = id => num(el.querySelector("#calc-" + id).value), info = st.info[st.sym];
  el.querySelectorAll(".calcseg.tabs button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.t === st.tab)));
  el.querySelectorAll(".calcseg.side button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === st.side)));
  el.querySelectorAll(".calcf[data-f]").forEach(x => { x.hidden = x.dataset.f === "side" ? st.tab === "size" : !FIELDS[st.tab].includes(x.dataset.f); });
  const fee = ok(v("fee")) ? v("fee") / 100 : 0, lev = v("lev"), maxLev = info?.maxLev;
  const cell = (label, value, cls = "", big = false) => `<div${big ? ' class="big"' : ""}><span>${label}</span><b class="${cls}">${value}</b></div>`;
  const empty = t => { K.out.innerHTML = `<p>${t}</p>`; };
  let html = "", note = "", warn = false;
  if (maxLev && lev > maxLev && st.tab !== "size") { note = `${st.sym}-PERP allows at most ${maxLev}x on Orderly.`; warn = true; }
  if (st.tab === "pnl") {
    const r = pnlCalc({ side: st.side, entry: v("entry"), exit: v("exit"), qty: v("qty"), lev, feeRate: fee });
    if (!r) return empty("Enter the entry and exit price, the quantity and the leverage."), K.note.textContent = note;
    const c = r.net > 0 ? "up" : r.net < 0 ? "down" : "";
    html = cell("Net PnL after fees", signed(r.net), c, true) + cell("Return on margin", pct(r.roe), c) + cell("Price move", pct(r.move)) +
      cell("Position value", money(r.notional)) + cell("Margin", money(r.margin)) + cell("PnL before fees", signed(r.gross)) + cell("Fees (entry + exit)", money(r.fees));
  } else if (st.tab === "target") {
    const roe = v("roe") / 100, x = targetPrice({ side: st.side, entry: v("entry"), lev, roe, feeRate: fee });
    if (!x) return empty(ok(roe) && v("entry") > 0 && lev >= 1 ? "No price gives that return: a loss can't be larger than the margin." : "Enter the entry price, the leverage and the return you want."), K.note.textContent = note;
    const liq = info ? liqCalc({ side: st.side, entry: v("entry"), lev, mmr: info.mmr }) : null;
    html = cell("Exit price", price(x), "", true) + cell("Price move needed", pct((x - v("entry")) / v("entry"))) + cell("Return on margin", pct(roe));
    if (liq) { html += cell("Liquidation (est.)", price(liq.px)); if (dirOf(st.side) * (x - liq.px) < 0) { note = (note ? note + " " : "") + "That price is past the estimated liquidation price, so the position would be closed first."; warn = true; } }
  } else if (st.tab === "liq") {
    const mmr = v("mmr") / 100, r = liqCalc({ side: st.side, entry: v("entry"), lev, mmr });
    if (!r) return empty("Enter the entry price, the leverage and the maintenance margin."), K.note.textContent = note;
    html = cell("Liquidation price (est.)", price(r.px), "down", true) + cell("Distance from entry", pct((r.px - v("entry")) / v("entry"))) + cell("Margin per $1,000 position", money(1000 / lev));
    note = (note ? note + " " : "") + "Estimate on the position's own margin. Orderly uses cross margin, so free balance in your account moves the real price further away.";
  } else {
    const r = sizeForRisk({ account: v("account"), riskPct: v("risk"), entry: v("entry"), stop: v("stop"), feeRate: fee });
    if (!r) return empty("Enter your balance, the share of it you will risk, the entry and the stop loss."), K.note.textContent = note;
    const ml = info?.maxLev;
    html = cell("Quantity", qtyFmt(r.qty) + " " + st.sym, "", true) + cell("Side", r.side === "BUY" ? "Long (stop below)" : "Short (stop above)", r.side === "BUY" ? "up" : "down") +
      cell("Position value", money(r.notional)) + cell("Loss at the stop", money(r.risk), "down") + cell("Leverage on the account", r.lev.toFixed(2) + "x") + cell("Stop distance", pct(r.stopDist).replace("+", ""));
    if (ml && r.lev > ml) { note = `That size needs ${r.lev.toFixed(1)}x, more than the ${ml}x ${st.sym}-PERP allows. Widen the stop, lower the risk or add balance.`; warn = true; }
  }
  K.out.innerHTML = html;
  K.note.textContent = note || "Worked out in your browser. No order is placed; funding is not included.";
  K.note.classList.toggle("warn", warn);
}

if (typeof window !== "undefined") window.PrivoCalc = {
  open(o = {}) {
    const k = build(), was = st.sym;
    const sym = (o.sym || document.body.dataset.market || st.sym || "ETH").toUpperCase();
    st.sym = PERPS[sym] ? sym : PERPS[st.sym] ? st.sym : "ETH";
    if (o.side === "BUY" || o.side === "SELL") st.side = o.side;
    if (o.tab && FIELDS[o.tab]) st.tab = o.tab;
    k.sym.value = st.sym;
    const e = k.el.querySelector("#calc-entry"), p = markPx(st.sym);
    if (p && (!e.value || was !== st.sym)) e.value = String(+p.toPrecision(8));
    const fe = k.el.querySelector("#calc-fee"); if (!fe.value) fe.value = takerFee();
    const lv = k.el.querySelector("#calc-lev"); if (!lv.value) lv.value = "10";
    k.el.hidden = false; render(); loadInfo();
    k.el.querySelector(".calcx").focus();
  },
  close() { K?.close(); },
};
// /app/trade/calculator opens it (a link to share)
const fromRoute = () => { if (window.PrivoNav?.cur() === "trade/calculator") window.PrivoCalc.open(); };
if (typeof window !== "undefined") { addEventListener("privo:route", fromRoute); setTimeout(fromRoute, 0); }
