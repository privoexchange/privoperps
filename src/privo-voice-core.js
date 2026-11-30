// PRIVO voice: turns what a speech recognizer heard ("by twenty dollars of Tesla.", "sell half of n v d a") into the typed
// form PRIVO AI already reads ("buy 20 dollars of Tesla", "sell half of NVDA"), and writes the short line PRIVO AI says
// back. Pure functions, shared by the PRIVO app and the tests (test/ai/voice-test.mjs). It never trades: the
// result goes through the same parser and checks as typed text, and the trader still reviews and signs every ticket.

const ONES = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE = { hundred: 100, thousand: 1000, million: 1e6 };
const FRAC = { half: 0.5, quarter: 0.25 };

// Words a recognizer writes for a market's name or sound, mapped to the ticker (written in capitals so the parser takes it).
export const SPOKEN = {
  google: "GOOGL", alphabet: "GOOGL", facebook: "META", meta: "META", amazon: "AMZN", netflix: "NFLX", nvidia: "NVDA",
  "n video": "NVDA", "in video": "NVDA", tesla: "TSLA", apple: "AAPL", microsoft: "MSFT", palantir: "PLTR",
  coinbase: "COIN", "micro strategy": "MSTR", microstrategy: "MSTR", robinhood: "HOOD", "robin hood": "HOOD",
  bitcoin: "BTC", ethereum: "ETH", ether: "ETH", "e t h": "ETH", privo: "PRIVO", "privo token": "PRIVO", "pre vo": "PRIVO",
  gold: "GLD", silver: "SLV", oil: "USO",
};

// "twenty five" -> 25, "one hundred and fifty" -> 150, "two point five" -> 2.5, "a hundred" -> 100. Returns [value, words used].
function readNumber(w, i) {
  let total = 0, cur = 0, used = 0, any = false;
  for (let j = i; j < w.length; j++) {
    const x = w[j];
    if (x === "a" && !any && SCALE[w[j + 1]]) { cur = 1; any = true; used++; continue; }
    if (x === "and" && any && (ONES[w[j + 1]] != null || TENS[w[j + 1]] != null)) { used++; continue; }
    if (ONES[x] != null && !(x === "oh" && !any)) { cur += ONES[x]; any = true; used++; continue; }
    // "three eighty" is 380 (how prices are said), "twenty five" is 25
    if (TENS[x] != null) { cur = any && cur > 0 && cur < 10 && total === 0 ? cur * 100 + TENS[x] : cur + TENS[x]; any = true; used++; continue; }
    if (SCALE[x] && any) { if (x === "hundred") cur *= 100; else { total += cur * SCALE[x]; cur = 0; } used++; continue; }
    if (/^\d+(\.\d+)?$/.test(x) && !any) { cur = parseFloat(x); any = true; used++; continue; }
    break;
  }
  if (!any) return null;
  let v = total + cur;
  // decimals: "point five", "point two five"
  if (w[i + used] === "point") {
    let d = "", k = i + used + 1;
    while (k < w.length && (ONES[w[k]] != null && ONES[w[k]] < 10 || /^\d$/.test(w[k]))) { d += /^\d$/.test(w[k]) ? w[k] : ONES[w[k]]; k++; }
    if (d) { v = parseFloat(v + "." + d); used = k - i; }
  }
  return [v, used];
}

export function normalizeSpeech(heard) {
  let t = String(heard || "").replace(/[‘’]/g, "'").trim().slice(0, 300);
  if (!t) return "";
  // punctuation a recognizer adds ("NVDA." would not match a ticker); keep $, %, decimals and commas inside numbers
  t = t.replace(/(\d{1,3})((?:,\d{3})+)(?!\d)/g, (m, a, b) => a + b.replace(/,/g, "")).replace(/(\d)[.,](?=\d)/g, "$1\u0000").replace(/[.,!?;:]+/g, " ").replace(/\u0000/g, ".").replace(/\s+/g, " ").trim();
  // spelled tickers: "n v d a", "N. V. D. A." -> NVDA (three or more single letters in a row)
  t = t.replace(/\b([a-z])(?:\s+([a-z])\b){2,5}/gi, m => m.replace(/\s+/g, "").toUpperCase());

  let w = t.toLowerCase().split(" ");
  const out = [];
  for (let i = 0; i < w.length;) {
    // numbers written as words
    const n = readNumber(w, i);
    if (n && !(n[1] === 1 && /^\d/.test(w[i]))) {
      let [v, used] = n;
      if (w[i + used] === "and" && w[i + used + 1] === "a" && FRAC[w[i + used + 2]]) { v += FRAC[w[i + used + 2]]; used += 3; }
      out.push(String(v)); i += used; continue;
    }
    out.push(t.split(" ")[i] ?? w[i]); i++;
  }
  t = out.join(" ");

  // words for symbols and sounds a recognizer mishears
  t = t.replace(/\s*\bper ?cent\b/gi, "%")
    .replace(/\b(\d+(?:\.\d+)?)\s+(?:us\s+)?dollars?\b/gi, "$1 dollars")
    .replace(/\busd ?g\b|\busd ?gee\b|\bu s d g\b|\bUSDG\b/gi, "USDG")
    .replace(/\b(?:t ?wap|tee ?wap|tea ?wap)\b/gi, "twap")
    .replace(/\b(?:d c a|dee see ay)\b/gi, "dca");
  // "by"/"bye"/"bi" at the start of a request (or after please/limit/now) is "buy"; "cell" and "sale" are "sell"
  t = t.replace(/(^|\b(?:please|limit|now|then|and)\s+)(?:by|bye|bi)\b/gi, "$1buy")
    .replace(/(^|\b(?:please|limit|now|then|and)\s+)(?:cell|sale|sail)\b/gi, "$1sell");
  // names spoken for a market -> $TICKER (longest names first so "micro strategy" wins over "strategy")
  for (const name of Object.keys(SPOKEN).sort((a, b) => b.length - a.length)) {
    const re = new RegExp("(^|[^a-z$])" + name.replace(/ /g, "\\s+") + "(?![a-z])", "i");
    t = t.replace(re, (m, pre) => pre + SPOKEN[name]);
  }
  // "PRIVO token", "TSLA stock" -> the ticker
  t = t.replace(/\b([A-Z]{2,6})\s+(?:token|stock|shares?)\b/g, "$1");
  return t.replace(/\s+/g, " ").trim();
}

/* ---------- what PRIVO AI says back ---------- */
const amountWords = x => x.usdg != null ? x.usdg + " dollars of" : x.pct != null ? (x.pct === 100 ? "all of your" : x.pct === 50 ? "half of your" : x.pct + " percent of your") : x.qty != null ? String(x.qty) : "";
// One short sentence for a reply card. Never advice; always ends by telling the trader to check and sign.
export function spokenReply(m) {
  if (!m) return "";
  if (m.error) return String(m.error).replace(/\s*Try "help".*$/, "");
  if (m.say != null) {
    // the first two sentences, without list marks or markdown, so a long answer is not read out in full
    const plain = String(m.say).replace(/[*`#]/g, "").replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, "").replace(/\s+/g, " ").trim();
    const two = (plain.match(/[^.!?]+[.!?]+/g) || [plain]).slice(0, 2).join(" ").trim();
    return two + (m.intents?.length ? " Check each ticket and sign if it looks right." : "");
  }
  if (m.help) return "Here are some things you can say.";
  if (m.info) return m.info.type === "price" ? "Here is the price of " + m.info.sym + "." : m.info.type === "balance" ? "Here are your balances." : m.info.type === "radar" ? "Here is what ranked wallets are trading." : "Here you go.";
  const x = m.intent;
  if (!x) return "";
  const check = " Check the ticket and sign if it looks right.";
  if (x.type === "basket") return "A basket of " + x.legs.length + " stocks" + (x.usdg ? " for " + x.usdg + " dollars" : "") + "." + check;
  if (x.type === "rebalance") return "Rebalancing " + (x.basket ? "your " + x.basket + " basket" : "your basket") + "." + check;
  if (x.type === "open") return "Opening " + x.sym + ".";
  const what = [x.side === "buy" ? "Buy" : "Sell", amountWords(x), x.sym].filter(Boolean).join(" ");
  if (x.type === "limit") return what + " at " + x.price + "." + check;
  if (x.type === "twap") return what + " in " + x.slices + " slices." + check;
  if (x.type === "dca") return "Buy " + (x.usdg ? amountWords({ usdg: x.usdg }) + " " : "") + x.sym + " every " + x.every + ", " + x.buys + " times." + check;
  return what + "." + check;
}

/* ---------- hands-free: the wake word ---------- */
// Hands-free mode keeps the browser's recognizer listening and acts only on what follows the wake word at the start of an
// utterance: "PRIVO, buy 20 dollars of Tesla" or "hey PRIVO" (then the order). Spellings recognizers write for "PRIVO" are
// accepted. A request that merely names $PRIVO later on ("buy 20 dollars of privo") is not a wake word.
const WAKE = /^\s*(?:(?:hey|hi|ok|okay|yo)[\s,]+)?(?:privo|pri vo|pre vo|pree vo|prevo|previo|privio|privoh|preevo|brevo|privy oh)\b[\s,.!?:;-]*/i;
export function wakeSplit(heard) {
  const t = String(heard || "").trim();
  const m = WAKE.exec(t);
  return m ? { wake: true, rest: t.slice(m[0].length).trim() } : { wake: false, rest: t };
}

/* ---------- recorded audio for browsers without speech recognition ---------- */
// Firefox and Safari record a short clip; it is resampled to 16 kHz mono and sent as a 16-bit PCM WAV file (small, and read
// by every speech model). samples: Float32Array in [-1, 1] at fromRate.
export function downsample(samples, fromRate, toRate = 16000) {
  if (fromRate <= toRate) return Float32Array.from(samples);
  const ratio = fromRate / toRate, n = Math.floor(samples.length / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let s = 0; for (let j = a; j < b; j++) s += samples[j];
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}
export function encodeWav(samples, rate = 16000) {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Uint8Array(buf);
}
// A WAV the server accepts: RIFF/WAVE, PCM, mono, 8 to 48 kHz, 16-bit, at most maxSeconds long. Returns seconds or null.
export function wavSeconds(bytes, maxSeconds = 20) {
  if (!bytes || bytes.length < 44) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), tag = o => String.fromCharCode(...bytes.slice(o, o + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(12) !== "fmt " || tag(36) !== "data") return null;
  const fmt = v.getUint16(20, true), ch = v.getUint16(22, true), rate = v.getUint32(24, true), bits = v.getUint16(34, true), len = v.getUint32(40, true);
  if (fmt !== 1 || ch !== 1 || bits !== 16 || rate < 8000 || rate > 48000 || len > bytes.length - 44) return null;
  const sec = len / (rate * 2);
  return sec > 0 && sec <= maxSeconds ? sec : null;
}
// What a speech model wrote back, as plain words (no quotes, labels or notes), at most 300 characters.
export function cleanTranscript(s) {
  let t = String(s || "").replace(/\r?\n+/g, " ").trim();
  t = t.replace(/^(?:transcript(?:ion)?|text)\s*:\s*/i, "").replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "").trim();
  if (/^\(?(?:no speech|silence|inaudible|empty)\)?\.?$/i.test(t) || /^\[.*\]$/.test(t)) return "";
  return t.slice(0, 300);
}
