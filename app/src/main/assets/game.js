/* Tallyfall view: canvas drawing, animation, touch input, sound, saving.
   The rules live in core.js; this file plays back the events a move returns. */
(function () {
  'use strict';
  const W = Core.W, H = Core.H, MODES = Core.MODES;
  const $ = function (id) { return document.getElementById(id); };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(document.documentElement);
  const tok = function (n) { return css.getPropertyValue(n).trim(); };
  const INK = tok('--ink') || '#10262D', WELL = tok('--well') || '#0A1C22', CLAY = tok('--clay') || '#EADFCB';
  const TEXT = tok('--text') || '#F3EBDD', ACCENT = tok('--accent') || '#FFD84D', ALARM = tok('--alarm') || '#FF6B6B';
  const COLORS = [null];
  for (let i = 1; i <= 7; i++) COLORS.push(tok('--t' + i) || '#FFD84D');
  const DISPLAY = '"Bagel Fat One","Arial Rounded MT Bold","Trebuchet MS",system-ui,sans-serif';

  /* ---------- storage ---------- */
  const store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* play on without saving */ } }
  };
  const PREFS = 'tallyfall.prefs.v1', SAVE = 'tallyfall.game.v1';
  const prefs = Object.assign({ muted: false, haptics: true, mode: 'steady', coached: false, best: {} }, store.get(PREFS) || {});
  prefs.best = Object.assign({ steady: 0, surge: 0 }, prefs.best || {});

  /* ---------- sound: everything is synthesized, nothing is loaded ---------- */
  const Sfx = (function () {
    let ac = null, out = null, noiseBuf = null;
    const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
    function unlock() {
      if (prefs.muted) return;
      try {
        if (!ac) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          ac = new AC();
          const comp = ac.createDynamicsCompressor();
          out = ac.createGain(); out.gain.value = 0.55;
          out.connect(comp); comp.connect(ac.destination);
          noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.6, ac.sampleRate);
          const d = noiseBuf.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (ac.state === 'suspended') ac.resume();
      } catch (e) { ac = null; }
    }
    function ok() { return ac && !prefs.muted && ac.state === 'running'; }
    function tone(o) {
      if (!ok()) return;
      const t = ac.currentTime + (o.at || 0), g = ac.createGain(), osc = ac.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t + (o.attack || 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      osc.connect(g); g.connect(out);
      osc.start(t); osc.stop(t + o.dur + 0.03);
    }
    function noise(o) {
      if (!ok()) return;
      const t = ac.currentTime + (o.at || 0), src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noiseBuf;
      f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); f.Q.value = o.q || 1;
      if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
      g.gain.setValueAtTime(o.vol || 0.2, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      src.connect(f); f.connect(g); g.connect(out);
      src.start(t, Math.random() * 0.3, o.dur + 0.03);
    }
    const hz = function (i) { return 392 * Math.pow(2, SCALE[Math.min(i, SCALE.length - 1)] / 12); };
    return {
      unlock: unlock,
      aim: function () { tone({ f: 620, dur: 0.03, vol: 0.035, type: 'triangle' }); },
      mark: function (n) { tone({ f: hz(Math.min((n - 1) * 2, 12)) / 2, dur: 0.1, vol: 0.07, type: 'triangle' }); },
      release: function () { tone({ f: 300, to: 140, dur: 0.09, vol: 0.12 }); },
      land: function (depth) { tone({ f: 150 - depth * 6, to: 60, dur: 0.12, vol: 0.3 }); noise({ f: 500, dur: 0.05, vol: 0.12, type: 'lowpass' }); },
      thud: function () { tone({ f: 110, to: 55, dur: 0.1, vol: 0.2 }); },
      pop: function (i) {
        const f = hz(i);
        tone({ f: f, dur: 0.24, vol: 0.2, type: 'triangle' });
        tone({ f: f * 2, dur: 0.12, vol: 0.07 });
        tone({ f: f * 0.5, to: f * 0.25, dur: 0.08, vol: 0.14 });
        noise({ f: 5000, dur: 0.035, vol: 0.09, type: 'highpass' });
      },
      crack: function () { noise({ f: 2400, to: 900, dur: 0.07, vol: 0.2, q: 2 }); tone({ f: 190, to: 90, dur: 0.05, vol: 0.1, type: 'square' }); },
      reveal: function (i) { tone({ f: hz(i) * 2, dur: 0.16, vol: 0.08, at: 0.03 }); tone({ f: hz(i) * 3, dur: 0.1, vol: 0.04, at: 0.06 }); },
      chain: function (n) {
        const i = Math.min(n * 2, 12);
        tone({ f: hz(i) / 2, dur: 0.3, vol: 0.09, type: 'sawtooth' });
        tone({ f: hz(i + 2) / 2, dur: 0.3, vol: 0.07, type: 'sawtooth' });
      },
      rumble: function () { noise({ f: 180, to: 60, dur: 0.4, vol: 0.5, type: 'lowpass' }); tone({ f: 70, to: 45, dur: 0.35, vol: 0.3, type: 'sawtooth' }); },
      wave: function () { [0, 2, 4, 7].forEach(function (s, k) { tone({ f: hz(s + 3), dur: 0.18, vol: 0.13, type: 'triangle', at: 0.16 + k * 0.07 }); }); },
      sweep: function () { [0, 2, 4, 5, 7, 9, 10, 12].forEach(function (s, k) { tone({ f: hz(s), dur: 0.25, vol: 0.14, type: 'triangle', at: k * 0.06 }); }); },
      nope: function () { tone({ f: 140, dur: 0.09, vol: 0.14, type: 'square' }); tone({ f: 105, dur: 0.12, vol: 0.14, type: 'square', at: 0.09 }); },
      over: function () { [9, 7, 4, 2, 0].forEach(function (s, k) { tone({ f: hz(s) / 2, dur: 0.4, vol: 0.15, type: 'triangle', at: k * 0.16 }); }); },
      tick: function () { tone({ f: 880, dur: 0.04, vol: 0.06, type: 'triangle' }); }
    };
  })();
  const canBuzz = typeof navigator.vibrate === 'function';
  function buzz(p) { if (calm || !prefs.haptics || !canBuzz) return; try { navigator.vibrate(p); } catch (e) { /* no haptics here */ } }

  /* ---------- canvas, layout, sprites ---------- */
  const stage = $('stage'), cv = $('cv'), ctx = cv.getContext('2d');
  let dpr = 1, cw = 0, ch = 0, cell = 40, ox = 0, oy = 0, L = 52;
  let SPR = {}, boardCv = null, redraw = true;
  const LAUNCH_Y = H + 0.2;                      // launcher height, in rows above the floor

  function mix(hex, other, k) {
    const a = parseInt(hex.slice(1), 16), b = parseInt(other.slice(1), 16);
    const ch3 = function (sh) { return Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k); };
    return 'rgb(' + ch3(16) + ',' + ch3(8) + ',' + ch3(0) + ')';
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) { g.roundRect(x, y, w, h, r); return; }
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  const px = function (c) { return ox + (c + 0.5) * cell; };
  const py = function (y) { return oy + (H - 1 - y + 0.5) * cell; };

  function sprite(draw) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(L * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr); g.translate(L / 2, L / 2);
    draw(g, cell * 0.9);
    return c;
  }
  function face(g, s, color) {
    const h = s / 2, r = s * 0.3, lip = s * 0.085;
    g.fillStyle = 'rgba(0,0,0,.3)'; rr(g, -h, -h + lip * 1.9, s, s - lip, r); g.fill();
    g.fillStyle = mix(color, '#000000', 0.32); rr(g, -h, -h + lip, s, s - lip, r); g.fill();
    const grd = g.createLinearGradient(0, -h, 0, h - lip);
    grd.addColorStop(0, mix(color, '#ffffff', 0.2)); grd.addColorStop(1, color);
    g.fillStyle = grd; rr(g, -h, -h, s, s - lip, r); g.fill();
    const hl = g.createLinearGradient(0, -h, 0, 0);
    hl.addColorStop(0, 'rgba(255,255,255,.55)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = hl; g.lineWidth = Math.max(1, s * 0.035);
    rr(g, -h + g.lineWidth, -h + g.lineWidth, s - g.lineWidth * 2, s - lip - g.lineWidth * 2, r * 0.86); g.stroke();
    g.save(); g.translate(-s * 0.2, -s * 0.29); g.rotate(-0.4);
    g.fillStyle = 'rgba(255,255,255,.34)'; g.beginPath(); g.ellipse(0, 0, s * 0.15, s * 0.055, 0, 0, 6.3); g.fill(); g.restore();
  }
  function numeral(g, s, n) {
    const lip = s * 0.085, str = String(n);
    g.font = Math.round(s * 0.64) + 'px ' + DISPLAY; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const m = g.measureText(str);
    const y = -lip / 2 + ((m.actualBoundingBoxAscent || s * 0.45) - (m.actualBoundingBoxDescent || 0)) / 2;
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillText(str, 0, y + Math.max(1, s * 0.03));
    g.fillStyle = INK; g.fillText(str, 0, y);
  }
  function clayFace(g, s, cracked) {
    const h = s / 2, lip = s * 0.085;
    face(g, s, CLAY);
    g.save(); rr(g, -h, -h, s, s - lip, s * 0.3); g.clip();
    g.fillStyle = 'rgba(110,86,48,.22)';
    [[-.25, -.2, .05], [.22, -.28, .035], [.05, .08, .045], [-.3, .22, .03], [.3, .18, .05], [-.02, -.33, .025], [.14, .3, .03]].forEach(function (p) {
      g.beginPath(); g.arc(p[0] * s, p[1] * s - lip / 2, p[2] * s, 0, 6.3); g.fill();
    });
    if (cracked) {
      g.strokeStyle = '#5d4b33'; g.lineWidth = Math.max(1.2, s * 0.05); g.lineJoin = 'round'; g.lineCap = 'round';
      const P = function (pts) { g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p[0] * s, p[1] * s); else g.moveTo(p[0] * s, p[1] * s); }); g.stroke(); };
      P([[-.3, -.55], [-.12, -.2], [-.24, .0], [.02, .16], [-.08, .5]]);
      P([[-.12, -.2], [.16, -.3], [.3, -.1], [.55, -.16]]);
      P([[.02, .16], [.26, .24], [.34, .5]]);
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = Math.max(1, s * 0.02);
      P([[-.27, -.52], [-.09, -.19], [-.21, .01], [.05, .17]]);
    }
    g.restore();
  }
  function buildSprites() {
    L = cell * 1.3;
    SPR = {};
    for (let n = 1; n <= 7; n++) SPR['n' + n] = sprite(function (g, s) { face(g, s, COLORS[n]); numeral(g, s, n); });
    SPR.solid = sprite(function (g, s) { clayFace(g, s, false); });
    SPR.crack = sprite(function (g, s) { clayFace(g, s, true); });
    SPR.white = sprite(function (g, s) { g.fillStyle = '#fff'; rr(g, -s / 2, -s / 2, s, s, s * 0.3); g.fill(); });
  }
  function buildBoard() {
    boardCv = document.createElement('canvas');
    boardCv.width = cv.width; boardCv.height = cv.height;
    const g = boardCv.getContext('2d'); g.scale(dpr, dpr);
    const pad = Math.max(4, cell * 0.09);
    g.fillStyle = WELL; rr(g, ox - pad, oy - pad, W * cell + pad * 2, H * cell + pad * 2, cell * 0.36); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1.5;
    rr(g, ox - pad + 0.75, oy - pad + 0.75, W * cell + pad * 2 - 1.5, H * cell + pad * 2 - 1.5, cell * 0.36); g.stroke();
    for (let c = 0; c < W; c++) for (let r = 0; r < H; r++) {
      g.fillStyle = 'rgba(255,255,255,' + ((c + r) % 2 ? '.028' : '.045') + ')';
      rr(g, ox + c * cell + cell * 0.08, oy + r * cell + cell * 0.08, cell * 0.84, cell * 0.84, cell * 0.26); g.fill();
    }
  }
  function layout() {
    const r = stage.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    cw = r.width; ch = r.height;
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    cell = Math.max(18, Math.floor(Math.min((cw - 14) / W, (ch - 10) / (H + 1.3))));
    ox = Math.round((cw - cell * W) / 2);
    oy = Math.round((ch - cell * (H + 1.3)) / 2 + cell * 1.25);
    buildSprites(); buildBoard(); redraw = true;
  }

  /* ---------- animation plumbing ---------- */
  const tweens = [], parts = [], rings = [], floats = [];
  let shake = 0;
  const lin = function (p) { return p; }, easeIn = function (p) { return p * p; };
  const easeOut = function (p) { return 1 - (1 - p) * (1 - p) * (1 - p); };
  function tween(dur, fn, ease, delay) {
    return new Promise(function (res) {
      tweens.push({ t0: performance.now() + (delay || 0), dur: Math.max(1, dur), fn: fn, ease: ease || lin, res: res });
    });
  }
  const wait = function (ms) { return tween(ms, function () {}); };
  function stepTweens(now) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i], p = (now - tw.t0) / tw.dur;
      if (p >= 1) { tweens.splice(i, 1); tw.fn(1); tw.res(); }
      else if (p >= 0) tw.fn(tw.ease(p));
    }
  }
  function burst(x, y, color, count, power) {
    if (calm) count = Math.ceil(count / 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, v = (0.35 + Math.random() * 0.75) * power * cell / 100;
      parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * cell / 260, g: cell / 42000,
        life: 1, fade: 1 / (300 + Math.random() * 320), size: cell * (0.07 + Math.random() * 0.1), color: color,
        rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.02 });
    }
  }
  function ring(x, y, color) { rings.push({ x: x, y: y, life: 1, color: color }); }
  function floatText(x, y, text, size, color, hold) { floats.push({ x: x, y: y, text: text, size: size, color: color, age: 0, max: hold || 800 }); }

  /* ---------- game state the view keeps ---------- */
  let state = null, busy = false, queued = null, aiming = false, aimCol = 3, launchX = 3, launchK = 1, nopeX = 0;
  let noteIdx = 0, view = { score: 0, shown: 0, left: 0, per: 0, wave: 1 }, sheet = null;
  const sprites = new Map();
  const kind = function (sp) { return sp.s === 2 ? 'solid' : sp.s === 1 ? 'crack' : 'n' + sp.n; };

  function addSprite(t, c, y) {
    const sp = { id: t.id, n: t.n, s: t.s, c: c, y: y, k: 1, qx: 1, qy: 1, a: 1, flash: 0, jx: 0 };
    sprites.set(t.id, sp); return sp;
  }
  function reconcile() {
    sprites.clear();
    state.cols.forEach(function (col, c) { col.forEach(function (t, r) { addSprite(t, c, r); }); });
    if (state.over) sprites.forEach(function (sp) { sp.a = 0.38; });
    redraw = true;
  }

  /* ---------- drawing ---------- */
  function drawTile(key, x, y, kx, ky, alpha, flash) {
    const img = SPR[key]; if (!img) return;
    ctx.save();
    ctx.translate(x, y + (1 - ky) * cell * 0.45);
    ctx.scale(kx, ky);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, -L / 2, -L / 2, L, L);
    if (flash > 0.01) { ctx.globalAlpha = alpha * flash; ctx.drawImage(SPR.white, -L / 2, -L / 2, L, L); }
    ctx.restore();
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (shake > 0.2 && !calm) ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    ctx.drawImage(boardCv, 0, 0, cw, ch);

    const live = state && !state.over;
    if (live) {
      const full = !Core.canDrop(state, aimCol);
      ctx.fillStyle = full ? 'rgba(255,107,107,.10)' : 'rgba(255,255,255,' + (aiming ? '.085' : '.035') + ')';
      rr(ctx, ox + aimCol * cell + 2, oy + 2, cell - 4, H * cell - 4, cell * 0.28); ctx.fill();
      if (!full && !busy) {
        const r = Core.landingRow(state, aimCol), s = cell * 0.78;
        ctx.strokeStyle = 'rgba(255,255,255,' + (aiming ? '.5' : '.2') + ')'; ctx.lineWidth = 2; ctx.setLineDash([cell * 0.14, cell * 0.1]);
        rr(ctx, px(aimCol) - s / 2, py(r) - s / 2, s, s, s * 0.3); ctx.stroke(); ctx.setLineDash([]);
      }
    }

    // tiles, clipped at the floor so a rising wave slides out from under it
    ctx.save();
    ctx.beginPath(); ctx.rect(-40, -40, cw + 80, oy + H * cell + 40 + Math.max(2, cell * 0.04)); ctx.clip();
    sprites.forEach(function (sp) {
      drawTile(kind(sp), px(sp.c) + sp.jx, py(sp.y), sp.k * sp.qx, sp.k * sp.qy, sp.a, sp.flash);
    });
    ctx.restore();

    if (live) {
      const key = state.cur.s === 2 ? 'solid' : 'n' + state.cur.n;
      drawTile(key, px(launchX) + nopeX, py(LAUNCH_Y), launchK, launchK, busy ? 0.55 : 1, 0);
    }

    for (let i = 0; i < rings.length; i++) {
      const o = rings[i], p = 1 - o.life;
      ctx.globalAlpha = o.life * 0.8; ctx.strokeStyle = o.color; ctx.lineWidth = cell * 0.09 * o.life + 1;
      ctx.beginPath(); ctx.arc(o.x, o.y, cell * (0.35 + p * 0.75), 0, 6.3); ctx.stroke();
    }
    for (let i = 0; i < parts.length; i++) {
      const o = parts[i];
      ctx.save(); ctx.globalAlpha = Math.min(1, o.life * 1.6); ctx.translate(o.x, o.y); ctx.rotate(o.rot);
      ctx.fillStyle = o.color; rr(ctx, -o.size / 2, -o.size / 2, o.size, o.size, o.size * 0.3); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (let i = 0; i < floats.length; i++) {
      const o = floats[i], p = o.age / o.max, inP = Math.min(1, o.age / 140);
      const pop = calm ? 1 : (inP < 1 ? 0.4 + 0.6 * (1 + 2.2 * Math.pow(inP - 1, 3) + 1.2 * Math.pow(inP - 1, 2)) : 1);
      ctx.save(); ctx.translate(o.x, o.y - p * cell * 0.55); ctx.scale(pop, pop);
      ctx.globalAlpha = p > 0.7 ? (1 - p) / 0.3 : 1;
      ctx.font = Math.round(o.size) + 'px ' + DISPLAY;
      ctx.strokeStyle = INK; ctx.lineWidth = Math.max(4, o.size * 0.22); ctx.strokeText(o.text, 0, 0);
      ctx.fillStyle = o.color; ctx.fillText(o.text, 0, 0); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(48, now - last); last = now;
    const moving = tweens.length || parts.length || rings.length || floats.length || shake > 0.2 ||
      Math.abs(launchX - aimCol) > 0.002 || Math.abs(view.shown - view.score) > 0.5;
    stepTweens(now);
    if (!moving && !redraw) return;
    redraw = false;
    launchX += (aimCol - launchX) * Math.min(1, dt / 55);
    if (Math.abs(launchX - aimCol) < 0.002) launchX = aimCol;
    shake *= Math.pow(0.86, dt / 16.7);
    for (let i = parts.length - 1; i >= 0; i--) {
      const o = parts[i];
      o.vy += o.g * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.rot += o.vr * dt; o.life -= o.fade * dt;
      if (o.life <= 0) parts.splice(i, 1);
    }
    for (let i = rings.length - 1; i >= 0; i--) { rings[i].life -= dt / 320; if (rings[i].life <= 0) rings.splice(i, 1); }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].age += dt; if (floats[i].age >= floats[i].max) floats.splice(i, 1); }
    if (Math.abs(view.shown - view.score) > 0.5) {
      view.shown += (view.score - view.shown) * Math.min(1, dt / 90);
      if (Math.abs(view.shown - view.score) <= 0.5) view.shown = view.score;
      $('score').textContent = Math.round(view.shown).toLocaleString('en-US');
    }
    if (state) draw();
  }

  /* ---------- HUD ---------- */
  const fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };
  function setTileEl(el, p) {
    el.className = 'tile' + (p.s ? ' clay' : '');
    if (p.s) { el.removeAttribute('data-n'); el.textContent = ''; el.setAttribute('aria-label', 'clay tile'); }
    else { el.dataset.n = p.n; el.textContent = p.n; el.removeAttribute('aria-label'); }
  }
  function bumpScore() { const el = $('score'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  function buildMeter() {
    const m = $('meter'); if (m.children.length === view.per) return;
    m.textContent = '';
    for (let i = 0; i < view.per; i++) m.appendChild(document.createElement('i'));
  }
  function hud() {
    $('best').textContent = fmt(Math.max(prefs.best[state.mode] || 0, view.score));
    $('wave').textContent = view.wave;
    setTileEl($('nextTile'), state.next);
    buildMeter();
    const kids = $('meter').children;
    for (let i = 0; i < kids.length; i++) kids[i].className = i < view.left ? 'on' : '';
    $('foot').classList.toggle('low', view.left <= 3 && !state.over);
    const txt = $('meterText');
    if (!prefs.coached && state.drops < 4) txt.textContent = 'Drag to aim, lift to drop. A tile pops when its number matches the count of tiles in its row or column.';
    else if (state.over) txt.textContent = 'Game over';
    else { txt.textContent = ''; const b = document.createElement('b'); b.textContent = view.left; txt.append(b, view.left === 1 ? ' drop until the next wave' : ' drops until the next wave'); }
  }
  function syncView() {
    view.score = view.shown = state.score; view.left = state.dropsLeft; view.per = state.dropsPer; view.wave = state.wave;
    $('score').textContent = fmt(state.score);
    hud();
  }

  /* ---------- playing back a move ---------- */
  // Pacing of a pop, in milliseconds. Raise these to slow chains down, lower them to speed up.
  const TELL_IN = 100;     // matched tiles light up
  const TELL_HOLD = 210;   // ...and hold so the match can be read
  const POP_OUT = 160;     // each tile swells and fades
  const AFTER_POP = 130;   // pause before the tiles above fall
  const SETTLE = 140;      // pause after they land, before the next step of a chain
  const play = {
    drop: async function (ev) {
      const sp = addSprite(ev, ev.c, LAUNCH_Y), from = LAUNCH_Y, dist = from - ev.r;
      launchK = 0; tween(180, function (p) { launchK = p; }, easeOut, 60);
      Sfx.release();
      await tween(55 + 52 * Math.sqrt(dist), function (p) { sp.y = from + (ev.r - from) * p; }, easeIn);
      Sfx.land(ev.r); buzz(8);
      burst(px(ev.c), py(ev.r) + cell * 0.4, 'rgba(255,255,255,.5)', 5, 26);
      tween(260, function (p) { const e = p >= 1 ? 0 : Math.exp(-5 * p) * Math.cos(p * 11); sp.qx = 1 + 0.2 * e; sp.qy = 1 - 0.2 * e; });
      view.left = ev.left; hud();
      await wait(70);
    },
    clear: async function (ev) {
      const mid = { x: 0, y: 0 };
      ev.tiles.forEach(function (t) { mid.x += px(t.c) / ev.tiles.length; mid.y += py(t.r) / ev.tiles.length; });
      if (ev.chain >= 2) {
        floatText(ox + W * cell / 2, oy + cell * 0.2 - cell * 0.95, 'Chain \u00d7' + ev.chain, Math.min(cell * (0.62 + ev.chain * 0.05), cell * 1.05), ACCENT, 900);
        Sfx.chain(ev.chain);
      }
      noteIdx = Math.max(noteIdx, (ev.chain - 1) * 2);
      const order = ev.tiles.slice().sort(function (a, b) { return a.r - b.r || a.c - b.c; });

      // The tell: every tile that is about to pop lights up together and holds for a beat,
      // so the player can see what matched before anything disappears.
      const marked = order.map(function (t) { return sprites.get(t.id); }).filter(Boolean);
      Sfx.mark(ev.chain);
      await tween(TELL_IN, function (p) { marked.forEach(function (sp) { sp.flash = 0.5 * p; sp.k = 1 + 0.12 * p; }); }, easeOut);
      await tween(TELL_HOLD, function (p) { marked.forEach(function (sp) { sp.k = 1.12 + (calm ? 0 : 0.035 * Math.sin(p * Math.PI)); }); });

      // The pop: one tile after another, each swelling and fading instead of blinking out.
      const gap = order.length > 1 ? Math.min(80, 280 / order.length) : 0;
      const jobs = order.map(function (t, i) {
        const sp = sprites.get(t.id);
        return wait(i * gap).then(function () {
          Sfx.pop(noteIdx++);
          burst(px(t.c), py(t.r), COLORS[t.n], 9 + Math.min(ev.chain * 2, 10), 34 + ev.chain * 4);
          ring(px(t.c), py(t.r), COLORS[t.n]);
          view.score += ev.pts; bumpScore();
          return tween(POP_OUT, function (p) { if (sp) { sp.flash = 0.5 + 0.5 * p; sp.k = 1.12 + 0.3 * p; sp.a = 1 - p; } }, easeOut);
        }).then(function () { sprites.delete(t.id); });
      });
      ev.cracks.forEach(function (k) {
        const sp = sprites.get(k.id); if (!sp) return;
        jobs.push(wait(70).then(function () {
          sp.s = k.s;
          Sfx.crack();
          burst(px(k.c), py(k.r), CLAY, 6, 24);
          tween(240, function (p) { sp.jx = p >= 1 ? 0 : Math.sin(p * 18) * (1 - p) * cell * 0.07; });
          if (k.s === 0) {
            Sfx.reveal(noteIdx);
            return tween(340, function (p) { sp.flash = 1 - p; sp.k = 1 + 0.16 * (1 - p); }, easeOut);
          }
        }));
      });
      await Promise.all(jobs);
      const total = ev.pts * ev.tiles.length;
      floatText(Math.max(ox + cell, Math.min(ox + W * cell - cell, mid.x)), mid.y, '+' + fmt(total), cell * Math.min(0.42 + ev.chain * 0.06, 0.8), TEXT, 750);
      shake = Math.max(shake, Math.min(2 + ev.chain * 2.2, 13));
      buzz(ev.chain >= 2 ? [12, 20, 16] : 10);
      hud();
      if (ev.falls.length) {
        await wait(AFTER_POP);
        await Promise.all(ev.falls.map(function (f) {
          const sp = sprites.get(f.id); if (!sp) return null;
          return tween(100 + 55 * Math.sqrt(f.from - f.to), function (p) { sp.y = f.from + (f.to - f.from) * p; }, easeIn).then(function () {
            tween(220, function (p) { const e = p >= 1 ? 0 : Math.exp(-5 * p) * Math.cos(p * 11); sp.qx = 1 + 0.12 * e; sp.qy = 1 - 0.12 * e; });
          });
        }));
        Sfx.thud();
        await wait(SETTLE);
      } else await wait(AFTER_POP + 40);
    },
    sweep: async function (ev) {
      view.score += ev.pts; bumpScore(); Sfx.sweep(); buzz([20, 30, 20, 30, 40]);
      floatText(ox + W * cell / 2, oy + H * cell * 0.42, 'Clean sweep', cell * 0.95, ACCENT, 1500);
      floatText(ox + W * cell / 2, oy + H * cell * 0.42 + cell, '+' + fmt(ev.pts), cell * 0.7, TEXT, 1500);
      for (let i = 0; i < 7; i++) burst(px(i), oy + H * cell * 0.5, COLORS[i + 1], 10, 60);
      await wait(700);
    },
    rise: async function (ev) {
      queued = null;
      Sfx.rumble(); buzz([14, 40, 14]);
      ev.tiles.forEach(function (t) { addSprite({ id: t.id, n: t.n, s: 2 }, t.c, -1); });
      const start = new Map(); sprites.forEach(function (sp) { start.set(sp.id, sp.y); });
      shake = Math.max(shake, 5);
      await tween(calm ? 120 : 340, function (p) { sprites.forEach(function (sp) { const y0 = start.get(sp.id); if (y0 !== undefined) sp.y = y0 + p; }); }, easeOut);
      for (let c = 0; c < W; c++) burst(px(c), oy + H * cell, 'rgba(234,223,203,.7)', 3, 22);
      if (ev.overflow) { await wait(150); return; }
      view.score += ev.pts; view.wave = ev.wave; view.per = ev.dropsPer; view.left = ev.dropsPer; bumpScore(); Sfx.wave();
      floatText(ox + W * cell / 2, oy + H * cell * 0.4, 'Wave ' + ev.wave, cell * 0.9, TEXT, 1100);
      floatText(ox + W * cell / 2, oy + H * cell * 0.4 + cell * 0.85, '+' + fmt(ev.pts), cell * 0.55, ACCENT, 1100);
      hud();
      await wait(260);
    },
    over: async function () {
      queued = null;
      Sfx.over(); buzz([30, 60, 30, 60, 80]);
      const all = Array.from(sprites.values()).sort(function (a, b) { return b.y - a.y || a.c - b.c; });
      all.forEach(function (sp, i) {
        if (sp.y > H - 0.5) { sp.flash = 0.8; tween(500, function (p) { sp.flash = 0.8 * (1 - p); }); }
        tween(260, function (p) { sp.a = 1 - 0.62 * p; sp.k = 1 - 0.05 * Math.sin(p * 3.14); }, lin, i * 14);
      });
      await wait(all.length * 14 + 520);
    }
  };

  async function run(events) {
    busy = true; noteIdx = 0;
    for (let i = 0; i < events.length; i++) await play[events[i].t](events[i]);
    reconcile();
    view.score = state.score; view.left = state.dropsLeft; view.per = state.dropsPer; view.wave = state.wave;
    if (state.drops >= 4 && !prefs.coached) { prefs.coached = true; store.set(PREFS, prefs); }
    hud(); save();
    busy = false; redraw = true;
    if (state.over) { finish(); return; }
    if (queued !== null) { const c = queued; queued = null; tryDrop(c); }
  }
  function tryDrop(col) {
    if (!state || state.over || sheet) return;
    if (busy) { queued = col; return; }
    if (!Core.canDrop(state, col)) {
      Sfx.nope(); buzz(30);
      tween(240, function (p) { nopeX = p >= 1 ? 0 : Math.sin(p * 20) * (1 - p) * cell * 0.12; });
      return;
    }
    const events = Core.drop(state, col);
    if (events) run(events);
  }

  /* ---------- saving ---------- */
  function save() {
    if (state.over) store.set(SAVE, null); else store.set(SAVE, state);
  }
  function finish() {
    const best = prefs.best[state.mode] || 0, isBest = state.score > best;
    if (isBest) { prefs.best[state.mode] = state.score; store.set(PREFS, prefs); }
    $('overBadge').hidden = !(isBest && best > 0);
    $('overScore').textContent = fmt(state.score);
    $('overWave').textContent = state.wave;
    $('overChain').textContent = state.bestChain ? '\u00d7' + state.bestChain : '0';
    $('overPops').textContent = fmt(state.pops);
    hud();
    open('sheetOver', 'btnAgain');
  }
  function start(mode) {
    prefs.mode = MODES[mode] ? mode : 'steady'; store.set(PREFS, prefs);
    state = Core.newGame(prefs.mode, (Date.now() ^ (Math.random() * 4294967296)) | 0);
    busy = false; queued = null; parts.length = rings.length = floats.length = 0;
    reconcile(); syncView(); save();
    // tiles drop in, staggered, when a new game starts
    sprites.forEach(function (sp) {
      const to = sp.y; sp.y = to + H + 1 + sp.c * 0.15;
      tween(260 + to * 40, function (p) { sp.y = to + (1 - p) * (H + 1); }, easeIn, sp.c * 35 + to * 50).then(function () {
        tween(220, function (p) { const e = p >= 1 ? 0 : Math.exp(-5 * p) * Math.cos(p * 11); sp.qx = 1 + 0.14 * e; sp.qy = 1 - 0.14 * e; });
      });
    });
  }

  /* ---------- sheets ---------- */
  let pickMode = prefs.mode;
  function open(id, focusId) {
    if (sheet) $(sheet).hidden = true;
    sheet = id; $(id).hidden = false; aiming = false;
    const f = $(focusId); if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 30);
  }
  function close() { if (sheet) $(sheet).hidden = true; sheet = null; redraw = true; }
  function showMenu() {
    pickMode = state ? state.mode : prefs.mode;
    document.querySelectorAll('.mode').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.mode === pickMode)); });
    $('bestSteady').textContent = fmt(prefs.best.steady || 0);
    $('bestSurge').textContent = fmt(prefs.best.surge || 0);
    $('btnBack').hidden = !state || state.over;
    open('sheetMenu', 'btnStart');
  }
  document.querySelectorAll('.mode').forEach(function (b) {
    b.addEventListener('click', function () {
      Sfx.unlock(); Sfx.tick(); pickMode = b.dataset.mode;
      document.querySelectorAll('.mode').forEach(function (o) { o.setAttribute('aria-checked', String(o === b)); });
    });
  });
  $('btnMenu').addEventListener('click', function () { Sfx.unlock(); Sfx.tick(); showMenu(); });
  $('btnStart').addEventListener('click', function () { Sfx.unlock(); close(); start(pickMode); });
  $('btnBack').addEventListener('click', function () { Sfx.tick(); close(); });
  $('btnHelp').addEventListener('click', function () { Sfx.unlock(); Sfx.tick(); open('sheetHelp', 'btnHelpClose'); });
  $('btnHelpClose').addEventListener('click', function () {
    Sfx.tick(); close();
    if (state && state.over) finish();
  });
  $('btnAgain').addEventListener('click', function () { Sfx.unlock(); close(); start(state.mode); });
  $('btnMode').addEventListener('click', function () { Sfx.tick(); showMenu(); });
  ['sheetMenu', 'sheetHelp'].forEach(function (id) {
    $(id).addEventListener('click', function (e) { if (e.target === $(id) && state && !state.over) close(); });
  });
  function paintSound() { $('btnSound').setAttribute('aria-pressed', String(!prefs.muted)); $('btnSound').setAttribute('aria-label', prefs.muted ? 'Sound is off' : 'Sound is on'); }
  $('btnSound').addEventListener('click', function () {
    prefs.muted = !prefs.muted; store.set(PREFS, prefs); paintSound();
    if (!prefs.muted) { Sfx.unlock(); setTimeout(function () { Sfx.pop(2); }, 60); }
  });

  function paintHaptic() {
    const b = $('btnHaptic');
    b.hidden = !canBuzz || calm;                  // only shown where the device can vibrate
    b.setAttribute('aria-pressed', String(!!prefs.haptics));
    b.setAttribute('aria-label', prefs.haptics ? 'Vibration is on' : 'Vibration is off');
  }
  $('btnHaptic').addEventListener('click', function () {
    prefs.haptics = !prefs.haptics; store.set(PREFS, prefs); paintHaptic();
    Sfx.unlock(); Sfx.tick();
    if (prefs.haptics) buzz(25);
  });

  /* ---------- input ---------- */
  let pid = null;
  function colAt(e) {
    const r = stage.getBoundingClientRect();
    return Math.max(0, Math.min(W - 1, Math.floor((e.clientX - r.left - ox) / cell)));
  }
  function setAim(c) { if (c !== aimCol) { aimCol = c; redraw = true; if (aiming) Sfx.aim(); } }
  stage.addEventListener('pointerdown', function (e) {
    if (sheet || !state || state.over) return;
    Sfx.unlock();
    aiming = true; pid = e.pointerId;
    try { stage.setPointerCapture(pid); } catch (err) { /* older browsers */ }
    aimCol = colAt(e); redraw = true;
    e.preventDefault();
  });
  stage.addEventListener('pointermove', function (e) {
    if (sheet) return;
    if (aiming && e.pointerId === pid) setAim(colAt(e));
    else if (e.pointerType === 'mouse' && !aiming) setAim(colAt(e));
  });
  stage.addEventListener('pointerup', function (e) {
    if (!aiming || e.pointerId !== pid) return;
    Sfx.unlock();                                 // iOS only lets audio start on the lift, not the touch
    aiming = false; redraw = true;
    const r = stage.getBoundingClientRect();
    if (e.clientY < r.top - 70 || e.clientY > r.bottom + 70) return;   // dragged well away: cancel the drop
    setAim(colAt(e));
    tryDrop(aimCol);
  });
  stage.addEventListener('click', function () { Sfx.unlock(); });
  stage.addEventListener('pointercancel', function () { aiming = false; redraw = true; });
  stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheet && state && !state.over) { close(); return; }
    if (sheet || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.activeElement && document.activeElement.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key === 'ArrowLeft') { setAim(Math.max(0, aimCol - 1)); Sfx.unlock(); Sfx.aim(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { setAim(Math.min(W - 1, aimCol + 1)); Sfx.unlock(); Sfx.aim(); e.preventDefault(); }
    else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown') { Sfx.unlock(); tryDrop(aimCol); e.preventDefault(); }
    else if (e.key >= '1' && e.key <= '7') { Sfx.unlock(); setAim(Number(e.key) - 1); tryDrop(aimCol); }
  });

  /* ---------- boot ---------- */
  function boot(data) {
    const saved = (data && data.state) || store.get(SAVE);
    const good = saved && saved.v === 1 && !saved.over && MODES[saved.mode] && Array.isArray(saved.cols) && saved.cols.length === W && saved.cur && saved.next;
    paintSound(); paintHaptic();
    layout();
    if (good) { state = saved; reconcile(); syncView(); }
    else start(prefs.mode);
    if (window.ResizeObserver) new ResizeObserver(layout).observe(stage); else addEventListener('resize', layout);
    if (document.fonts && document.fonts.load) {
      document.fonts.load('20px "Bagel Fat One"').then(function () { buildSprites(); redraw = true; }).catch(function () {});
    }
    requestAnimationFrame(frame);
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(function () { return state && !state.over ? { state: state } : {}; });
  if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
})();
