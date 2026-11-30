// Market heatmap: treemap layout, colours and which markets show.   node test/heatmap/heatmap-test.mjs
const { squarify, heatColor, heatItems } = await import("../../src/privo-heatmap.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-6;

const items = [60, 30, 20, 12, 6, 4, 2].map((v, i) => ({ sym: "S" + i, v }));
const t = squarify(items, 0, 0, 600, 400);
ok(t.length === items.length, "every item gets a tile");
ok(near(t.reduce((a, r) => a + r.w * r.h, 0), 600 * 400), "the tiles fill the whole rectangle");
ok(t.every(r => near(r.w * r.h / (600 * 400), r.v / 134)), "each tile's area is its share of the total");
ok(t.every(r => r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= 600 + 1e-6 && r.y + r.h <= 400 + 1e-6), "no tile leaves the rectangle");
let overlap = false;
for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
  const a = t[i], b = t[j];
  if (a.x + 1e-6 < b.x + b.w && b.x + 1e-6 < a.x + a.w && a.y + 1e-6 < b.y + b.h && b.y + 1e-6 < a.y + a.h) overlap = true;
}
ok(!overlap, "no two tiles overlap");
ok(Math.max(...t.slice(0, 3).map(r => Math.max(r.w / r.h, r.h / r.w))) < 3, "the large tiles stay close to square");
ok(squarify([], 0, 0, 100, 100).length === 0 && squarify(items, 0, 0, 0, 100).length === 0, "nothing to lay out: no tiles");

ok(heatColor(0) === "rgb(36,32,28)", "0%: dark neutral");
ok(heatColor(5) === heatColor(12) && heatColor(5) === "rgb(31,122,78)", "+5% and above: full green");
ok(heatColor(-5) === "rgb(150,48,38)", "−5%: full red");

const M = {
  TSLA: { name: "Tesla", px: 400, chg: 2, vol: 1e6, depth: 5e5 }, NVDA: { name: "NVIDIA", px: 180, chg: -1, vol: 0, depth: 2e6 },
  ETH: { name: "Ether", px: 3000, chg: 1, vol: 5e5, depth: 1e6 }, SOL: { name: "Solana", px: 150, chg: 3, vol: 9e9, perpOnly: true },
  AI: { name: "Artificial Inu", px: 1, chg: 0, vol: 1e6 },
};
const s = heatItems(M, { cat: "stock" });
ok(s.map(r => r.sym).join() === "TSLA,NVDA", "Stocks: stock markets only, largest volume first");
ok(near(s[1].v, 1e6 * 0.04), "a market with no volume keeps a minimum share (here 4%) so it can be clicked");
ok(heatItems(M, { cat: "crypto" }).map(r => r.sym).join() === "ETH", "Crypto: spot crypto only; perps-only (SOL) and delisted (AI) are left out");
ok(heatItems(M, { cat: "all", size: "depth" })[0].sym === "NVDA", "Liquidity sizes tiles by pool depth");
console.log(bad ? `\n${bad} failed` : "\nall checks passed");
process.exit(bad ? 1 : 0);
