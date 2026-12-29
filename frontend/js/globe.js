/* HICORE globe: the fleet's sites on a dot-matrix Earth, drawn on a canvas.
   Data: js/globe-data.js (land points of a 64,000-point Fibonacci lattice, India's points, country borders).
   Projection: orthographic (the Earth as seen from far away). A point (lon, lat) as a unit vector P is turned so that
   the view centre (lon0, lat0) faces the viewer:
     t  = Px cos(lon0) + Py sin(lon0)
     x' = Py cos(lon0) - Px sin(lon0)          screen x = cx + R x'
     y' = cos(lat0) Pz - sin(lat0) t           screen y = cy - R y'
     z' = sin(lat0) Pz + cos(lat0) t           z' > 0: on the near side, drawn; z' <= 0: behind the Earth
   Two looks: night (ink-blue space, ice dots) and day (white glass, ink dots), following the page's theme
   (<html data-eff="light|dark">, set by js/app.js); theme() redraws after a switch.
   API: HC.globe.mount(canvas, {onSelect, onHover}) -> {sites(list), select(id), fly(lon, lat, scale, ms), fit(ids), resize(), theme()} */
(function () {
  'use strict';
  const HC = window.HC = window.HC || {};
  const D2R = Math.PI / 180;
  const STATUS = { act: '#ff6161', plan: '#f6b44b', ok: '#3fd69a', nd: '#7c8aa5' };
  /* The two looks. land/landA: dot colour and four brightness steps (how squarely a dot faces the viewer). */
  const PAL = {
    dark: { atm: 'rgba(120,170,255,0.28)', oc0: '#12213a', oc1: '#070d18', rim: 'rgba(169,205,250,0.22)', land: '169,205,250', landA: [0.16, 0.26, 0.36, 0.46],
      ind: 'rgba(214,232,255,0.82)', grat: 'rgba(169,205,250,0.07)', bord: 'rgba(169,205,250,0.16)', indL: 'rgba(214,232,255,0.55)',
      st: STATUS, label: '#e8eef7', halo: 'rgba(6,10,18,0.85)', count: '#8796b0', bracket: '#d6e8ff', glow: 12 },
    light: { atm: 'rgba(31,95,191,0.17)', oc0: '#ffffff', oc1: '#dbe6f6', rim: 'rgba(31,95,191,0.32)', land: '30,70,140', landA: [0.13, 0.21, 0.31, 0.42],
      ind: 'rgba(16,60,140,0.82)', grat: 'rgba(31,95,191,0.09)', bord: 'rgba(31,95,191,0.22)', indL: 'rgba(16,60,140,0.62)',
      st: { act: '#d63a3a', plan: '#d98200', ok: '#0f9462', nd: '#8392a8' }, label: '#0d1726', halo: 'rgba(255,255,255,0.92)', count: '#4f607a', bracket: '#1f5fbf', glow: 7 }
  };
  const pal = () => PAL[document.documentElement.dataset.eff === 'light' ? 'light' : 'dark'];
  const ORDER = ['act', 'plan', 'nd', 'ok'], RANKS = { act: 0, plan: 1, nd: 2, ok: 3 };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- the lattice, rebuilt from the bitmasks ---------- */
  function lattice() {
    const G = window.HC_GLOBE, bits = Uint8Array.from(atob(G.land), c => c.charCodeAt(0)), ind = Uint8Array.from(atob(G.ind), c => c.charCodeAt(0));
    const n = [];
    for (let i = 0; i < G.n; i++) if (bits[i >> 3] & (1 << (i & 7))) n.push(i);
    const X = new Float32Array(n.length), Y = new Float32Array(n.length), Z = new Float32Array(n.length), IN = new Uint8Array(n.length);
    n.forEach((i, j) => {
      const lat = Math.asin(1 - 2 * (i + 0.5) / G.n), lon = (((i * G.ga) % 360) - 180) * D2R;
      X[j] = Math.cos(lat) * Math.cos(lon); Y[j] = Math.cos(lat) * Math.sin(lon); Z[j] = Math.sin(lat);
      IN[j] = ind[j >> 3] & (1 << (j & 7)) ? 1 : 0;
    });
    const poly = list => list.map(flat => { const out = []; let x = 0, y = 0; for (let k = 0; k < flat.length; k += 2) { x += flat[k]; y += flat[k + 1]; out.push(vec(x / 10, y / 10)); } return out; });
    const grat = [];
    for (let lat = -80; lat <= 80; lat += 10) { const l = []; for (let lon = -180; lon <= 180; lon += 2) l.push(vec(lon, lat)); grat.push(l); }
    for (let lon = -180; lon < 180; lon += 10) { const l = []; for (let lat = -80; lat <= 80; lat += 2) l.push(vec(lon, lat)); grat.push(l); }
    return { X, Y, Z, IN, borders: poly(G.borders), india: poly(G.india), grat };
  }
  const vec = (lon, lat) => { const a = lon * D2R, b = lat * D2R; return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]; };
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const wrap = d => ((d + 540) % 360) - 180;

  function mount(canvas, opt) {
    opt = opt || {};
    const ctx = canvas.getContext('2d');
    const L = lattice();
    const V = { lon: 40, lat: 18, scale: 1, cx: 0, cy: 0, R: 100, w: 0, h: 0, dpr: 1, padR: 0, padB: 0 };
    let sites = [], sel = null, hov = null, fly = null, drift = 0, spin = null, dirty = true, raf = 0, lastT = 0;
    const drag = { on: false, x: 0, y: 0, moved: 0, vx: 0, vy: 0, pts: new Map(), pinch: 0 };

    function resize() {
      const r = canvas.getBoundingClientRect();
      V.dpr = Math.min(2, window.devicePixelRatio || 1);
      V.w = r.width; V.h = r.height;
      canvas.width = Math.round(r.width * V.dpr); canvas.height = Math.round(r.height * V.dpr);
      const pad = opt.pad ? opt.pad() : { r: 0, b: 0 };
      V.padR = pad.r; V.padB = pad.b;
      V.cx = (V.w - V.padR) / 2; V.cy = (V.h - V.padB) / 2;
      dirty = true; kick();
    }
    const baseR = () => 0.42 * Math.min(V.w - V.padR, V.h - V.padB);
    function rot() {
      const a = V.lon * D2R, b = V.lat * D2R;
      return { ca: Math.cos(a), sa: Math.sin(a), cb: Math.cos(b), sb: Math.sin(b) };
    }
    function proj(P, r) {
      const t = P[0] * r.ca + P[1] * r.sa;
      return [V.cx + V.R * (P[1] * r.ca - P[0] * r.sa), V.cy - V.R * (r.cb * P[2] - r.sb * t), r.sb * P[2] + r.cb * t];
    }

    /* ---------- drawing ---------- */
    function draw(now) {
      const c = ctx, r = rot(), R = V.R = baseR() * V.scale, P = pal(), ST = P.st;
      if (!(R > 4) || V.w < 10 || V.h < 10) return;
      c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
      c.clearRect(0, 0, V.w, V.h);
      // atmosphere and ocean
      let g = c.createRadialGradient(V.cx, V.cy, R * 0.96, V.cx, V.cy, R * 1.16);
      g.addColorStop(0, P.atm); g.addColorStop(1, P.atm.replace(/[\d.]+\)$/, '0)'));
      c.fillStyle = g; c.beginPath(); c.arc(V.cx, V.cy, R * 1.16, 0, 7); c.fill();
      g = c.createRadialGradient(V.cx - R * 0.35, V.cy - R * 0.4, R * 0.1, V.cx, V.cy, R);
      g.addColorStop(0, P.oc0); g.addColorStop(1, P.oc1);
      c.fillStyle = g; c.beginPath(); c.arc(V.cx, V.cy, R, 0, 7); c.fill();
      c.strokeStyle = P.rim; c.lineWidth = 1; c.stroke();
      // land dots: four brightness steps by how squarely they face the viewer, India brighter
      const s = Math.max(1.1, Math.min(4.2, R / 300)), h = s / 2, X = L.X, Y = L.Y, Z = L.Z, IN = L.IN;
      const buckets = [[], [], [], []], ind = [];
      for (let j = 0; j < X.length; j++) {
        const t = X[j] * r.ca + Y[j] * r.sa, z = r.sb * Z[j] + r.cb * t;
        if (z <= 0.02) continue;
        const x = V.cx + R * (Y[j] * r.ca - X[j] * r.sa), y = V.cy - R * (r.cb * Z[j] - r.sb * t);
        if (x < -4 || y < -4 || x > V.w + 4 || y > V.h + 4) continue;
        if (IN[j]) ind.push(x, y); else buckets[z > 0.75 ? 3 : z > 0.45 ? 2 : z > 0.2 ? 1 : 0].push(x, y);
      }
      buckets.forEach((b, k) => { c.fillStyle = `rgba(${P.land},${P.landA[k]})`; for (let i = 0; i < b.length; i += 2) c.fillRect(b[i] - h, b[i + 1] - h, s, s); });
      c.fillStyle = P.ind; for (let i = 0; i < ind.length; i += 2) c.fillRect(ind[i] - h, ind[i + 1] - h, s, s);
      // borders, then India's outline brighter
      const lines = (list, style, lw) => {
        c.strokeStyle = style; c.lineWidth = lw; c.beginPath();
        for (const line of list) { let pen = false; for (const P of line) { const p = proj(P, r); if (p[2] > 0) { if (pen) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); pen = true; } else pen = false; } }
        c.stroke();
      };
      lines(L.grat, P.grat, 0.8);
      lines(L.borders, P.bord, 0.8);
      lines(L.india, P.indL, 1.1);
      // sites
      const pulse = reduce.matches ? 0 : (now % 2000) / 2000;
      const labels = V.scale >= 2.2;
      for (const st of sites) {
        const p = proj(st.P, r); st.sx = p[0]; st.sy = p[1]; st.vis = p[2] > 0.05;
        if (!st.vis) continue;
        const dim = st.dim ? 0.28 : 1, rad = 7 + 2.6 * Math.sqrt(st.n);
        st.hitR = rad + 8;
        c.globalAlpha = dim;
        if (st.worst === 'act' && !st.dim && pulse) {          // a ring that grows and fades: this site needs action
          c.strokeStyle = ST.act; c.globalAlpha = (1 - pulse) * 0.7; c.lineWidth = 1.5;
          c.beginPath(); c.arc(p[0], p[1], rad + 4 + pulse * 18, 0, 7); c.stroke(); c.globalAlpha = dim;
        }
        // the status mix as a ring of arcs, most urgent first from 12 o'clock, a 2 px gap between parts
        let a0 = -Math.PI / 2; const tot = st.n || 1;
        c.lineWidth = 3.2;
        for (const k of ORDER) {
          const v = st.c[k]; if (!v) continue;
          const a1 = a0 + 2 * Math.PI * v / tot, gap = st.parts > 1 ? 2.2 / rad : 0;
          c.strokeStyle = ST[k]; c.beginPath(); c.arc(p[0], p[1], rad, a0 + gap / 2, a1 - gap / 2); c.stroke(); a0 = a1;
        }
        c.fillStyle = ST[st.worst]; c.shadowColor = ST[st.worst]; c.shadowBlur = st.dim ? 0 : P.glow;
        c.beginPath(); c.arc(p[0], p[1], 3.6, 0, 7); c.fill(); c.shadowBlur = 0;
        if (st === sel || st === hov) {                           // a targeting bracket around the chosen site
          const q = rad + 9, k = 6; c.strokeStyle = P.bracket; c.lineWidth = 1.4; c.beginPath();
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(p[0] + sx * q, p[1] + sy * (q - k)); c.lineTo(p[0] + sx * q, p[1] + sy * q); c.lineTo(p[0] + sx * (q - k), p[1] + sy * q); }
          c.stroke();
        }
        st.rad = rad;
        c.globalAlpha = 1;
      }
      // labels: placed after every marker, each at the first free spot right, left, below or above its marker
      const boxes = sites.filter(st => st.vis).map(st => [st.sx - st.rad - 2, st.sy - st.rad - 2, st.sx + st.rad + 2, st.sy + st.rad + 2]);
      const free = b => !boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
      const order = sites.filter(st => st.vis && (labels || st === sel || st === hov)).sort((a, b) => (b === sel) - (a === sel) || RANKS[a.worst] - RANKS[b.worst]);
      for (const st of order) {
        c.font = '600 14px Rajdhani, Inter, sans-serif';
        const w1 = c.measureText(st.short).width, w = w1 + 6 + 8 * String(st.n).length, hh = 16, g = st.rad + 10;
        const spots = [[st.sx + g, st.sy - hh / 2], [st.sx - g - w, st.sy - hh / 2], [st.sx - w / 2, st.sy + g - 2], [st.sx - w / 2, st.sy - g - hh + 2]];
        const at = spots.find(([x, y]) => free([x - 2, y - 2, x + w + 2, y + hh + 2]));
        if (!at) continue;                                     // no room: the label waits for a closer zoom or a tap
        boxes.push([at[0] - 2, at[1] - 2, at[0] + w + 2, at[1] + hh + 2]);
        const tx = at[0], ty = at[1] + hh / 2;
        c.globalAlpha = st.dim ? 0.4 : 1; c.textBaseline = 'middle';
        c.lineWidth = 4; c.strokeStyle = P.halo; c.strokeText(st.short, tx, ty);
        c.fillStyle = P.label; c.fillText(st.short, tx, ty);
        c.font = '500 12px Inter, sans-serif'; c.strokeText(String(st.n), tx + w1 + 6, ty + 0.5); c.fillStyle = P.count; c.fillText(String(st.n), tx + w1 + 6, ty + 0.5);
        c.globalAlpha = 1;
      }
    }

    /* ---------- animation: only while something moves ---------- */
    function frame(now) {
      raf = 0;
      if (!canvas.offsetParent) return;                       // page not showing: stop; resize() restarts it
      let moving = false;
      if (fly) {
        const k = Math.min(1, (now - fly.t0) / fly.ms), e = ease(k);
        V.lon = fly.lon0 + fly.dl * e; V.lat = fly.lat0 + (fly.lat1 - fly.lat0) * e; V.scale = fly.s0 + (fly.s1 - fly.s0) * e;
        if (k >= 1) { fly = null; if (spin) spin.t0 = now; }
        moving = true;
      } else if (!drag.on && (Math.abs(drag.vx) > 0.01 || Math.abs(drag.vy) > 0.01)) {
        V.lon = wrap(V.lon - drag.vx); V.lat = Math.max(-75, Math.min(75, V.lat + drag.vy)); drag.vx *= 0.92; drag.vy *= 0.92; moving = true;
      } else if (spin && !drag.on && !reduce.matches) {          // idle: a slow sway around the fleet
        const t = (now - spin.t0) / 1000; V.lon = spin.lon + 2.2 * Math.sin(t / 7); moving = true;
      }
      const pulsing = !reduce.matches && sites.some(s => s.worst === 'act' && s.vis && !s.dim);
      if (moving || dirty || (pulsing && now - lastT > 33)) { draw(now); lastT = now; dirty = false; }
      if (moving || pulsing) raf = requestAnimationFrame(frame);
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

    function flyTo(lon, lat, scale, ms) {
      const dl = wrap(lon - V.lon);
      if (reduce.matches || !ms) { V.lon = lon; V.lat = lat; V.scale = scale; fly = null; dirty = true; kick(); return; }
      fly = { t0: performance.now(), ms, lon0: V.lon, dl, lat0: V.lat, lat1: lat, s0: V.scale, s1: scale };
      if (spin) spin.lon = lon;
      kick();
    }
    /* Centre on a set of sites and zoom so all of them fit with a margin. */
    function fit(list, ms) {
      const pts = list.length ? list : sites;
      if (!pts.length) return;
      let x = 0, y = 0, z = 0; pts.forEach(s => { x += s.P[0]; y += s.P[1]; z += s.P[2]; });
      const m = Math.hypot(x, y, z) || 1; x /= m; y /= m; z /= m;
      const lon = Math.atan2(y, x) / D2R, lat = Math.asin(z) / D2R;
      let th = 0; pts.forEach(s => { th = Math.max(th, Math.acos(Math.min(1, s.P[0] * x + s.P[1] * y + s.P[2] * z))); });
      const want = Math.sin(Math.min(Math.PI / 2, th + 7 * D2R));
      const scale = Math.max(1, Math.min(2.6, 0.95 / want));   // farthest site at 80 % of the free half-width; capped so the Earth still reads as a sphere
      spin = { lon, t0: performance.now() };
      flyTo(lon, lat, pts.length === 1 ? Math.max(scale, 4.2) : scale, ms == null ? 1400 : ms);
    }

    /* ---------- pointer: drag to turn, wheel or pinch to zoom, tap a site ---------- */
    const hit = (x, y) => { let best = null, bd = 1e9; for (const s of sites) { if (!s.vis) continue; const d = Math.hypot(s.sx - x, s.sy - y); if (d < s.hitR && d < bd) { bd = d; best = s; } } return best; };
    const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId); drag.pts.set(e.pointerId, local(e));
      if (drag.pts.size === 2) { const [a, b] = [...drag.pts.values()]; drag.pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); drag.s0 = V.scale; }
      const [x, y] = local(e); drag.on = true; drag.x = x; drag.y = y; drag.moved = 0; drag.vx = drag.vy = 0; fly = null;
    });
    canvas.addEventListener('pointermove', e => {
      const [x, y] = local(e);
      if (drag.pts.has(e.pointerId)) drag.pts.set(e.pointerId, [x, y]);
      if (drag.on && drag.pts.size === 2) {
        const [a, b] = [...drag.pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        V.scale = Math.max(0.8, Math.min(7, drag.s0 * d / (drag.pinch || d))); dirty = true; kick(); return;
      }
      if (drag.on) {
        const dx = x - drag.x, dy = y - drag.y; drag.x = x; drag.y = y; drag.moved += Math.abs(dx) + Math.abs(dy);
        const k = 57.3 / V.R * 0.9;
        drag.vx = dx * k; drag.vy = dy * k;
        V.lon = wrap(V.lon - dx * k); V.lat = Math.max(-75, Math.min(75, V.lat + dy * k));
        if (spin) spin.lon = V.lon;
        dirty = true; kick(); return;
      }
      const h = hit(x, y);
      if (h !== hov) { hov = h; canvas.style.cursor = h ? 'pointer' : 'grab'; dirty = true; kick(); if (opt.onHover) opt.onHover(h ? h.id : null); }
    });
    const up = e => {
      drag.pts.delete(e.pointerId);
      if (!drag.on) return;
      if (drag.pts.size) return;
      drag.on = false;
      if (drag.moved < 6) { const [x, y] = local(e), h = hit(x, y); select(h ? h.id : null, true); drag.vx = drag.vy = 0; }
      else if (spin) { spin.lon = V.lon; spin.t0 = performance.now(); }
      kick();
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { if (hov && !drag.on) { hov = null; dirty = true; kick(); if (opt.onHover) opt.onHover(null); } });
    canvas.addEventListener('wheel', e => { e.preventDefault(); fly = null; V.scale = Math.max(0.8, Math.min(7, V.scale * Math.exp(-e.deltaY * 0.0015))); dirty = true; kick(); }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const step = 6 / V.scale, k = e.key;
      if (k === 'ArrowLeft') V.lon = wrap(V.lon - step); else if (k === 'ArrowRight') V.lon = wrap(V.lon + step);
      else if (k === 'ArrowUp') V.lat = Math.min(75, V.lat + step); else if (k === 'ArrowDown') V.lat = Math.max(-75, V.lat - step);
      else if (k === '+' || k === '=') V.scale = Math.min(7, V.scale * 1.2); else if (k === '-') V.scale = Math.max(0.8, V.scale / 1.2);
      else return;
      e.preventDefault(); fly = null; if (spin) spin.lon = V.lon; dirty = true; kick();
    });

    function select(id, fromTap) {
      sel = sites.find(s => s.id === id) || null; dirty = true; kick();
      if (sel && fromTap) flyTo(sel.lon, sel.lat, Math.max(V.scale, 3.6), 900);
      if (opt.onSelect) opt.onSelect(sel ? sel.id : null, !!fromTap);
    }
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas); else addEventListener('resize', resize);
    reduce.addEventListener('change', () => { dirty = true; kick(); });
    resize();
    return {
      sites(list) {                                   // [{id, short, lat, lon, n, c:{act,plan,ok,nd}, worst, dim}]
        const keep = sel && sel.id;
        sites = list.map(s => Object.assign({}, s, { P: vec(s.lon, s.lat), parts: ORDER.filter(k => s.c[k]).length, sx: 0, sy: 0, vis: false, hitR: 0 }));
        sel = keep ? sites.find(s => s.id === keep) || null : null; hov = null; dirty = true; kick();
      },
      select(id) { select(id, false); const s = sites.find(x => x.id === id); if (s) flyTo(s.lon, s.lat, Math.max(V.scale, 3.6), 900); },
      fit(ids, ms) { fit(sites.filter(s => !ids || ids.includes(s.id)), ms); },
      fly: flyTo, resize, view: () => Object.assign({}, V),
      theme() { dirty = true; kick(); }
    };
  }
  HC.globe = { mount, STATUS };
})();
