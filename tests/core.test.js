const Core = require('../app/src/main/assets/core.js');
const assert = require('assert');
let id = 1000;
const T = (n, s = 0) => ({ id: id++, n, s });
function blank(mode = 'steady') {
  const s = Core.newGame(mode, 1);
  s.cols = [[], [], [], [], [], [], []];
  s.dropsLeft = s.dropsPer = 99;
  return s;
}
const heights = s => s.cols.map(c => c.length).join('');

// 1. column match: a 2 landing on a column of height 1 pops (column now holds 2)
{
  const s = blank(); s.cols[0] = [T(7)]; s.cur = { n: 2, s: 0 };
  const ev = Core.drop(s, 0);
  assert.equal(ev[1].t, 'clear'); assert.equal(ev[1].tiles.length, 1); assert.equal(ev[1].tiles[0].n, 2);
  assert.equal(heights(s), '1000000'); assert.equal(s.score, 10);
}
// 2. row match: a 3 completing a run of 3 pops; height 1 column does not matter
{
  const s = blank(); s.cols[0] = [T(7)]; s.cols[1] = [T(7)]; s.cur = { n: 3, s: 0 };
  const ev = Core.drop(s, 2);
  assert.equal(ev[1].tiles.length, 1); assert.equal(heights(s), '1100000');
}
// 3. a gap breaks the run: 7 7 _ 7 and a 3 dropped at col 4 sits in a run of 2 -> no pop
{
  const s = blank(); s.cols[0] = [T(7)]; s.cols[1] = [T(7)]; s.cols[3] = [T(7)]; s.cur = { n: 3, s: 0 };
  const ev = Core.drop(s, 4);
  assert.equal(ev.length, 1); assert.equal(heights(s), '1101100');
}
// 4. no pop when number matches neither count
{
  const s = blank(); s.cur = { n: 5, s: 0 };
  assert.equal(Core.drop(s, 3).length, 1);
}
// 5. a 1 alone pops at once (run of 1)
{
  const s = blank(); s.cur = { n: 1, s: 0 };
  const ev = Core.drop(s, 3); assert.equal(ev[1].t, 'clear'); assert.equal(ev[2].t, 'sweep');
  assert.equal(s.score, 10 + Core.SWEEP_BONUS);
}
// 6. clay chips once per popped neighbour; two neighbours popping together open it, then it chains
{
  const s = blank();
  const clay = T(1, 2);
  s.cols[0] = [T(3)]; s.cols[1] = [clay]; s.cols[2] = [T(7)];   // 3 ? 7  -> run of 3: the 3 pops
  s.cur = { n: 6, s: 0 };
  // replace the 7 by a 3 so both ends pop together
  s.cols[2] = [T(3)];
  // run is already 3, so matches exist before the drop: trigger with a far-away drop
  const ev = Core.drop(s, 6);
  const clears = ev.filter(e => e.t === 'clear');
  assert.equal(clears[0].tiles.length, 2);
  assert.equal(clears[0].cracks.length, 1); assert.equal(clears[0].cracks[0].s, 0);
  // opened 1 now sits alone in its row: pops as chain 2 worth 50
  assert.equal(clears[1].chain, 2); assert.equal(clears[1].tiles[0].id, clay.id); assert.equal(clears[1].pts, 50);
  assert.equal(s.score, 20 + 50); assert.equal(s.bestChain, 2);
}
// 7. a single neighbour only cracks clay (2 -> 1), and clay never pops while sealed
{
  const s = blank();
  const clay = T(2, 2);
  s.cols[0] = [clay]; s.cur = { n: 2, s: 0 };
  const ev = Core.drop(s, 0);          // column height 2: the open 2 pops, clay below (also a 2) stays
  assert.equal(ev[1].tiles.length, 1); assert.equal(ev[1].cracks[0].s, 1);
  assert.equal(s.cols[0][0].s, 1); assert.equal(heights(s), '1000000');
}
// 8. gravity: popping the bottom tile drops the ones above and can chain on the new column height
{
  const s = blank();
  s.cols[0] = [T(7), T(7), T(2)];      // heights 3; the 2 is inert at height 3
  s.cols[1] = [T(7)];
  s.cur = { n: 3, s: 0 };
  // drop a 3 on column 0? height becomes 4 -> no. Instead pop bottom via row: make bottom a 2 (run of 2)
  s.cols[0][0] = T(2);
  const ev = Core.drop(s, 6);
  const clears = ev.filter(e => e.t === 'clear');
  assert.equal(clears[0].tiles.length, 1);               // bottom 2 pops (row run 2)
  assert.equal(clears[0].falls.length, 2);
  assert.equal(clears[1].chain, 2);                      // column 0 is now height 2: the top 2 pops
  assert.equal(heights(s), '1100001');
}
// 9. wave: after the last drop a clay row rises, bonus is paid, the gap shrinks in Steady
{
  const s = blank(); s.dropsPer = 28; s.dropsLeft = 1; s.cur = { n: 6, s: 0 };
  const ev = Core.drop(s, 0);
  const rise = ev.find(e => e.t === 'rise');
  assert.ok(rise && !rise.overflow); assert.equal(s.wave, 2); assert.equal(s.dropsPer, 27); assert.equal(s.dropsLeft, 27);
  assert.equal(heights(s), '2111111'); assert.ok(s.cols.every(c => c[0].s === 2));
  assert.equal(s.score, Core.WAVE_BONUS);
}
// 10. wave onto a full column ends the game
{
  const s = blank(); s.dropsLeft = 1; s.cols[3] = [T(6, 2), T(6, 2), T(6, 2), T(6, 2), T(6, 2), T(6, 2)]; s.cur = { n: 5, s: 2 };
  const ev = Core.drop(s, 3);
  assert.ok(s.over); assert.equal(ev[ev.length - 1].t, 'over'); assert.equal(Core.drop(s, 0), null);
}
// 11. cannot drop on a full column
{
  const s = blank(); s.cols[2] = [T(6, 2), T(6, 2), T(6, 2), T(6, 2), T(6, 2), T(6, 2), T(6, 2)];
  assert.equal(Core.canDrop(s, 2), false); assert.equal(Core.drop(s, 2), null);
}
// 12. new games start with no pending pops, and saved state round-trips deterministically
for (let seed = 1; seed < 300; seed++) {
  const s = Core.newGame('steady', seed);
  assert.equal(Core.findMatches(s).length, 0);
  assert.ok(s.cols.every(c => c.length <= 3));
  const copy = JSON.parse(JSON.stringify(s));
  for (let i = 0; i < 40; i++) { const c = i % 7; Core.drop(s, c); Core.drop(copy, c); }
  assert.deepEqual(copy, s);
}
// invariants under random play: board never has pending matches or heights over 7 while live
function play(mode, seed, pick) {
  const s = Core.newGame(mode, seed);
  while (!s.over) {
    const open = []; for (let c = 0; c < 7; c++) if (Core.canDrop(s, c)) open.push(c);
    assert.ok(open.length);
    Core.drop(s, pick(s, open));
    if (!s.over) { assert.equal(Core.findMatches(s).length, 0); assert.ok(s.cols.every(c => c.length <= 7)); }
    if (s.drops > 20000) break;
  }
  return s;
}
let r = 7; const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const randomBot = (s, open) => open[Math.floor(rnd() * open.length)];
// greedy: take the move with the best immediate score, ties to the lowest column
const greedyBot = (s, open) => {
  let best = open[0], bestV = -1e9;
  for (const c of open) {
    const k = JSON.parse(JSON.stringify(s)); const before = k.score; Core.drop(k, c);
    const maxH = Math.max(...k.cols.map(x => x.length));
    const v = (k.over ? -1e6 : 0) + (k.score - before) - maxH * 15 - k.cols[c].length;
    if (v > bestV) { bestV = v; best = c; }
  }
  return best;
};
for (const mode of ['steady', 'surge']) for (const [name, bot] of [['random', randomBot], ['greedy', greedyBot]]) {
  const n = 60, res = [];
  for (let i = 0; i < n; i++) res.push(play(mode, 5000 + i, bot));
  const avg = k => Math.round(res.reduce((a, s) => a + s[k], 0) / n);
  console.log(mode.padEnd(7), name.padEnd(7), 'drops', avg('drops'), 'wave', avg('wave'), 'score', avg('score'), 'bestChain max', Math.max(...res.map(s => s.bestChain)));
}
console.log('all rule checks passed');
