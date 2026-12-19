/* Tallyfall rules. No DOM in here: every move returns a list of events
   that the view (game.js) plays back. Also loads in Node for testing. */
(function (root) {
  'use strict';

  const W = 7, H = 7;
  const WAVE_BONUS = 3000;
  const SWEEP_BONUS = 30000;

  const MODES = {
    steady: { name: 'Steady', blurb: 'Waves start 28 drops apart and close in to 5.', startDrops: 28, minDrops: 5, step: 1, prefill: 10, sealRate: 0.15 },
    surge:  { name: 'Surge',  blurb: 'A wave every 5 drops from the first move.',      startDrops: 5,  minDrops: 5, step: 0, prefill: 0,  sealRate: 0.12 }
  };

  // Points for each tile popped at a given chain step: 10, 50, 120, 220, 350 ...
  function tilePoints(chain) { return 5 * chain * (3 * chain - 1); }

  // mulberry32, with its state kept in the game so a saved game replays the same pieces
  function rand(s) {
    s.seed = (s.seed + 0x6D2B79F5) | 0;
    let t = s.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // A piece: n is its number 1..7, s is its seal (2 solid clay, 1 cracked clay, 0 open)
  function gen(s, sealRate) {
    const n = 1 + Math.floor(rand(s) * 7);
    const sealed = rand(s) < sealRate;
    return { n: n, s: sealed ? 2 : 0 };
  }

  function emptyCols() { const c = []; for (let i = 0; i < W; i++) c.push([]); return c; }

  function newGame(mode, seed) {
    const m = MODES[mode] || MODES.steady;
    const s = {
      v: 1, mode: MODES[mode] ? mode : 'steady', seed: seed | 0,
      cols: emptyCols(), score: 0, wave: 1,
      dropsPer: m.startDrops, dropsLeft: m.startDrops,
      nextId: 1, drops: 0, pops: 0, bestChain: 0, over: false,
      cur: null, next: null
    };
    if (m.prefill) {
      for (let tries = 0; tries < 200; tries++) {
        s.cols = emptyCols();
        for (let i = 0; i < m.prefill; i++) {
          let c = Math.floor(rand(s) * W), guard = 0;
          while (s.cols[c].length >= 3 && guard++ < 20) c = (c + 1) % W;
          const p = gen(s, 0.3);
          s.cols[c].push({ id: s.nextId++, n: p.n, s: p.s });
        }
        if (findMatches(s).length === 0) break;
      }
    }
    s.cur = gen(s, m.sealRate);
    s.next = gen(s, m.sealRate);
    return s;
  }

  function occupied(s, c, r) { return c >= 0 && c < W && r >= 0 && r < s.cols[c].length; }

  // An open tile pops when its number equals the height of its column,
  // or the length of the unbroken run of tiles it sits in along its row.
  function findMatches(s) {
    const out = [];
    for (let c = 0; c < W; c++) {
      const col = s.cols[c];
      for (let r = 0; r < col.length; r++) {
        const t = col[r];
        if (t.s !== 0) continue;
        let run = 1;
        for (let x = c - 1; occupied(s, x, r); x--) run++;
        for (let x = c + 1; occupied(s, x, r); x++) run++;
        if (t.n === col.length || t.n === run) out.push({ c: c, r: r, tile: t });
      }
    }
    return out;
  }

  function resolve(s, events) {
    let chain = 0;
    for (;;) {
      const m = findMatches(s);
      if (!m.length) break;
      chain++;
      const gone = new Set(m.map(function (x) { return x.tile.id; }));
      const pts = tilePoints(chain);

      // each popped tile chips every clay tile touching it
      const hit = new Map();
      m.forEach(function (x) {
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          const c = x.c + d[0], r = x.r + d[1];
          if (!occupied(s, c, r)) return;
          const t = s.cols[c][r];
          if (gone.has(t.id) || t.s === 0) return;
          t.s -= 1;
          hit.set(t.id, { id: t.id, c: c, r: r, n: t.n, s: t.s });
        });
      });

      const before = new Map();
      for (let c = 0; c < W; c++) s.cols[c].forEach(function (t, r) { before.set(t.id, r); });
      const falls = [];
      for (let c = 0; c < W; c++) {
        s.cols[c] = s.cols[c].filter(function (t) { return !gone.has(t.id); });
        s.cols[c].forEach(function (t, r) {
          const from = before.get(t.id);
          if (from !== r) falls.push({ id: t.id, c: c, from: from, to: r });
        });
      }

      s.score += pts * m.length;
      s.pops += m.length;
      if (chain > s.bestChain) s.bestChain = chain;
      events.push({
        t: 'clear', chain: chain, pts: pts,
        tiles: m.map(function (x) { return { id: x.tile.id, c: x.c, r: x.r, n: x.tile.n }; }),
        cracks: Array.from(hit.values()), falls: falls, score: s.score
      });
    }
    if (chain > 0 && s.cols.every(function (c) { return c.length === 0; })) {
      s.score += SWEEP_BONUS;
      events.push({ t: 'sweep', pts: SWEEP_BONUS, score: s.score });
    }
    return chain;
  }

  function canDrop(s, c) { return !s.over && c >= 0 && c < W && s.cols[c].length < H; }
  function landingRow(s, c) { return s.cols[c].length; }

  function drop(s, c) {
    if (!canDrop(s, c)) return null;
    const m = MODES[s.mode];
    const events = [];
    const t = { id: s.nextId++, n: s.cur.n, s: s.cur.s };
    s.cols[c].push(t);
    s.drops++;
    s.dropsLeft--;
    events.push({ t: 'drop', id: t.id, c: c, r: s.cols[c].length - 1, n: t.n, s: t.s, left: s.dropsLeft });
    s.cur = s.next;
    s.next = gen(s, m.sealRate);
    resolve(s, events);

    if (s.dropsLeft <= 0) {
      const row = [];
      for (let x = 0; x < W; x++) {
        const p = gen(s, 0);
        row.push({ id: s.nextId++, n: p.n, s: 2 });
      }
      const overflow = s.cols.some(function (col) { return col.length >= H; });
      for (let x = 0; x < W; x++) s.cols[x].unshift(row[x]);
      if (overflow) {
        s.over = true;
        events.push({ t: 'rise', overflow: true, tiles: row.map(function (p, x) { return { id: p.id, c: x, n: p.n }; }) });
        events.push({ t: 'over', reason: 'overflow' });
        return events;
      }
      s.wave++;
      s.score += WAVE_BONUS;
      s.dropsPer = Math.max(m.minDrops, s.dropsPer - m.step);
      s.dropsLeft = s.dropsPer;
      events.push({
        t: 'rise', overflow: false, wave: s.wave, pts: WAVE_BONUS, dropsPer: s.dropsPer, score: s.score,
        tiles: row.map(function (p, x) { return { id: p.id, c: x, n: p.n }; })
      });
      resolve(s, events);
    }

    if (s.cols.every(function (col) { return col.length >= H; })) {
      s.over = true;
      events.push({ t: 'over', reason: 'full' });
    }
    return events;
  }

  const Core = {
    W: W, H: H, MODES: MODES, WAVE_BONUS: WAVE_BONUS, SWEEP_BONUS: SWEEP_BONUS,
    tilePoints: tilePoints, newGame: newGame, findMatches: findMatches,
    canDrop: canDrop, landingRow: landingRow, drop: drop
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
