'use strict';
/* Engine: math, perspective camera on Canvas2D, stadium, procedural IK players & poses */
window.G = window.G || {};
(function (G) {
  // ---------------- math ----------------
  const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
  const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
  const mul = (a, s) => v(a.x * s, a.y * s, a.z * s);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const len = a => Math.sqrt(dot(a, a));
  const norm = a => { const l = len(a) || 1; return v(a.x / l, a.y / l, a.z / l); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerp3 = (a, b, t) => v(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const easeOut = t => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); };
  const rand = (a, b) => a + Math.random() * (b - a);
  const randn = () => { let u = 0, w = 0; while (!u) u = Math.random(); while (!w) w = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * w); };
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  const hyp = (x, z) => Math.sqrt(x * x + z * z);
  const angLerp = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };
  G.M = { v, add, sub, mul, dot, cross, len, norm, lerp, lerp3, clamp, smooth, easeOut, rand, randn, pick, hyp, angLerp };

  // ---------------- camera ----------------
  const NEAR = 0.15;
  class Camera {
    constructor() { this.pos = v(0, 4.5, 30); this.tgt = v(0, 1, 2); this.w = 800; this.h = 600; this.fovY = 34; this.minFovX = 30; this.update(); }
    resize(w, h) { this.w = w; this.h = h; this.update(); }
    set(pos, tgt, fovY) { this.pos = pos; this.tgt = tgt; if (fovY) this.fovY = fovY; this.update(); }
    update() {
      const f = norm(sub(this.tgt, this.pos));
      let r = cross(f, v(0, 1, 0)); if (len(r) < 1e-5) r = v(1, 0, 0); r = norm(r);
      const u = cross(r, f);
      this.f = f; this.r = r; this.u = u;
      const d2r = Math.PI / 180;
      const fy = (this.h / 2) / Math.tan(this.fovY * d2r / 2);
      const fx = (this.w / 2) / Math.tan(this.minFovX * d2r / 2);
      this.focal = Math.min(fy, fx); this.cx = this.w / 2; this.cy = this.h / 2;
    }
    toCam(p) { const dx = p.x - this.pos.x, dy = p.y - this.pos.y, dz = p.z - this.pos.z, r = this.r, u = this.u, f = this.f; return { x: dx * r.x + dy * r.y + dz * r.z, y: dx * u.x + dy * u.y + dz * u.z, z: dx * f.x + dy * f.y + dz * f.z }; }
    proj(c) { const s = this.focal / c.z; return { x: this.cx + c.x * s, y: this.cy - c.y * s, s, d: c.z }; }
    project(p) { const c = this.toCam(p); if (c.z < NEAR) return null; return this.proj(c); }
    depth(p) { return (p.x - this.pos.x) * this.f.x + (p.y - this.pos.y) * this.f.y + (p.z - this.pos.z) * this.f.z; }
    groundAt(sx, sy) {
      const dx = (sx - this.cx) / this.focal, dy = -(sy - this.cy) / this.focal;
      const dir = add(add(this.f, mul(this.r, dx)), mul(this.u, dy));
      if (dir.y > -1e-4) return null;
      const t = -this.pos.y / dir.y; return v(this.pos.x + dir.x * t, 0, this.pos.z + dir.z * t);
    }
  }
  G.Camera = Camera;

  function clipNear(pts) {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], ain = a.z >= NEAR, bin = b.z >= NEAR;
      if (ain) out.push(a);
      if (ain !== bin) { const t = (NEAR - a.z) / (b.z - a.z); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR }); }
    }
    return out;
  }
  function polyPath(ctx, cam, pts) {
    const k = clipNear(pts.map(p => cam.toCam(p)));
    if (k.length < 3) return false;
    ctx.beginPath();
    for (let i = 0; i < k.length; i++) { const q = cam.proj(k[i]); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }
    ctx.closePath(); return true;
  }
  function fillPoly(ctx, cam, pts, style) { if (polyPath(ctx, cam, pts)) { ctx.fillStyle = style; ctx.fill(); } }
  function line3(ctx, cam, a, b, width, style, worldWidth) {
    let ca = cam.toCam(a), cb = cam.toCam(b);
    if (ca.z < NEAR && cb.z < NEAR) return;
    if (ca.z < NEAR) { const t = (NEAR - ca.z) / (cb.z - ca.z); ca = { x: ca.x + (cb.x - ca.x) * t, y: ca.y + (cb.y - ca.y) * t, z: NEAR }; }
    if (cb.z < NEAR) { const t = (NEAR - cb.z) / (ca.z - cb.z); cb = { x: cb.x + (ca.x - cb.x) * t, y: cb.y + (ca.y - cb.y) * t, z: NEAR }; }
    const p = cam.proj(ca), q = cam.proj(cb);
    ctx.strokeStyle = style; ctx.lineWidth = worldWidth ? Math.max(1, worldWidth * (p.s + q.s) / 2) : width;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  G.R = { polyPath, fillPoly, line3, NEAR };

  // ---------------- stadium ----------------
  const FC = v(0, 0, 10.06), BOUND = 64.5;
  G.FIELD = { FC, BOUND, PITCH: 20.12, CIRCLE: 27.4 };
  class Stadium {
    constructor() {
      this.N = 56;
      this.crowd = [];
      const cols = ['#e63946', '#f1faee', '#ffb703', '#219ebc', '#8ecae6', '#fb8500', '#ffffff', '#2a9d8f', '#e9c46a', '#f4a261', '#90be6d', '#c77dff', '#ff4d6d'];
      for (let i = 0; i < 7000; i++) {
        const a = Math.random() * Math.PI * 2, s = Math.random();
        const r = 72 + s * 24, y = 2.0 + s * 17 + 0.6;
        this.crowd.push({ x: FC.x + Math.sin(a) * r, y, z: FC.z + Math.cos(a) * r, c: pick(cols), sk: pick(['#c48f6c', '#8d5a3b', '#e8b892', '#a06a45']), ph: Math.random() * 6.28 });
      }
      this.ads = ['#1d4fc4', '#e63946', '#ffb703', '#2a9d8f', '#14161c', '#fb8500'];
      this.adText = ['WILLOW KINGS', 'SIXER COLA', 'PLAY 2027', 'BOUNDARY BANK', 'SPEEDSTER', 'HOWZAT TV'];
    }
    ring(r, y, i, N) { const a = i / N * Math.PI * 2; return v(FC.x + Math.sin(a) * r, y, FC.z + Math.cos(a) * r); }
    draw(ctx, cam, t, excite, night) {
      const W = cam.w, H = cam.h;
      // sky
      const hz = cam.project(add(cam.pos, v(cam.f.x * 1000, 0, cam.f.z * 1000)));
      const hy = hz ? hz.y : H * 0.3;
      const g = ctx.createLinearGradient(0, Math.min(0, hy - H), 0, hy);
      if (night) { g.addColorStop(0, '#05081a'); g.addColorStop(1, '#1b2550'); }
      else { g.addColorStop(0, '#2f6fd1'); g.addColorStop(0.7, '#86b9ef'); g.addColorStop(1, '#d4e8fb'); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const N = this.N;
      // stands: far first
      const segs = [];
      for (let i = 0; i < N; i++) {
        const mid = this.ring(84, 8, i + 0.5, N);
        segs.push({ i, d: cam.depth(mid) });
      }
      segs.sort((a, b) => b.d - a.d);
      for (const s of segs) {
        const i = s.i;
        const shade = (i % 2) ? '#3b4252' : '#353b49';
        // roof / upper tier back wall
        fillPoly(ctx, cam, [this.ring(96, 19.6, i, N), this.ring(96, 19.6, i + 1, N), this.ring(98, 27, i + 1, N), this.ring(98, 27, i, N)], night ? '#1a1f2e' : '#5b6474');
        // seating slope
        fillPoly(ctx, cam, [this.ring(71, 1.6, i, N), this.ring(71, 1.6, i + 1, N), this.ring(96, 19.6, i + 1, N), this.ring(96, 19.6, i, N)], shade);
        // front wall
        fillPoly(ctx, cam, [this.ring(70, 0, i, N), this.ring(70, 0, i + 1, N), this.ring(71, 1.6, i + 1, N), this.ring(71, 1.6, i, N)], '#20242e');
      }
      // floodlights
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + k * Math.PI / 2;
        const base = v(FC.x + Math.sin(a) * 100, 0, FC.z + Math.cos(a) * 100), top = add(base, v(0, 46, 0));
        line3(ctx, cam, base, top, 0, '#6b7280', 0.9);
        const p = cam.project(top);
        if (p) { const w = 7 * p.s, h = 4 * p.s; ctx.fillStyle = night ? '#fffbe0' : '#e5e7eb'; ctx.fillRect(p.x - w / 2, p.y - h, w, h); if (night) { ctx.fillStyle = 'rgba(255,250,210,0.18)'; ctx.beginPath(); ctx.arc(p.x, p.y - h / 2, w * 1.6, 0, 6.29); ctx.fill(); } }
      }
      // crowd
      const jump = excite || 0;
      for (const c of this.crowd) {
        const yy = c.y + (jump > 0 ? Math.max(0, Math.sin(t * 9 + c.ph)) * 0.6 * jump : 0);
        const cp = cam.toCam({ x: c.x, y: yy, z: c.z }); if (cp.z < 1) continue;
        const q = cam.proj(cp); const sz = Math.max(1, 0.26 * q.s);
        if (q.x < -5 || q.x > W + 5 || q.y < -5 || q.y > H + 5) continue;
        ctx.fillStyle = c.c; ctx.fillRect(q.x - sz / 2, q.y - sz, sz, sz * 1.3); if (sz > 3) { ctx.fillStyle = c.sk; ctx.fillRect(q.x - sz * 0.28, q.y - sz * 1.55, sz * 0.56, sz * 0.55); }
      }
      // outfield apron
      const outer = [], ground = [];
      for (let i = 0; i < N; i++) { outer.push(this.ring(70, 0, i, N)); ground.push(this.ring(BOUND + 1.5, 0, i, N)); }
      fillPoly(ctx, cam, outer, '#2f7a32');
      // ad boards
      for (const s of segs) {
        const i = s.i, r = BOUND + 2.6;
        const pts = [this.ring(r, 0, i, N), this.ring(r, 0, i + 1, N), this.ring(r, 0.95, i + 1, N), this.ring(r, 0.95, i, N)];
        fillPoly(ctx, cam, pts, this.ads[i % this.ads.length]);
        const c = cam.project(this.ring(r, 0.45, i + 0.5, N));
        if (c && c.s > 3 && cam.depth(this.ring(r, 0.45, i + 0.5, N)) > 2) {
          ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.min(40, 0.55 * c.s) | 0}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(this.adText[i % this.adText.length], c.x, c.y);
        }
      }
      // main grass with mowing stripes
      ctx.save();
      if (polyPath(ctx, cam, ground)) {
        ctx.fillStyle = '#4f9e3a'; ctx.fill(); ctx.clip();
        for (let x = -72, k = 0; x < 72; x += 8, k++) {
          if (k % 2) fillPoly(ctx, cam, [v(x, 0, -60), v(x + 8, 0, -60), v(x + 8, 0, 80), v(x, 0, 80)], 'rgba(220,255,170,0.15)');
        }
        for (let z = -60, k = 0; z < 80; z += 10, k++) {
          if (k % 2) fillPoly(ctx, cam, [v(-70, 0, z), v(70, 0, z), v(70, 0, z + 10), v(-70, 0, z + 10)], 'rgba(0,40,0,0.07)');
        }
      }
      ctx.restore();
      // boundary rope
      for (let i = 0; i < N; i++) line3(ctx, cam, this.ring(BOUND, 0.05, i, N), this.ring(BOUND, 0.05, i + 1, N), 0, '#f8f8f8', 0.22);
      // 30-yard circle (dashes)
      const CN = 80;
      for (let i = 0; i < CN; i += 2) line3(ctx, cam, this.ring(G.FIELD.CIRCLE, 0.01, i, CN), this.ring(G.FIELD.CIRCLE, 0.01, i + 0.8, CN), 0, 'rgba(255,255,255,0.75)', 0.12);
      // square (lighter rectangle) + pitch
      fillPoly(ctx, cam, [v(-9, 0, -3), v(9, 0, -3), v(9, 0, 23.2), v(-9, 0, 23.2)], 'rgba(170,210,120,0.18)');
      fillPoly(ctx, cam, [v(-1.52, 0, -1.6), v(1.52, 0, -1.6), v(1.52, 0, 21.7), v(-1.52, 0, 21.7)], '#cdb27a');
      fillPoly(ctx, cam, [v(-1.0, 0, 3), v(1.0, 0, 3), v(1.0, 0, 17), v(-1.0, 0, 17)], 'rgba(255,240,200,0.18)');
      // creases
      const W2 = 0.05, wc = '#fafafa';
      const cr = (x1, z1, x2, z2) => line3(ctx, cam, v(x1, 0.003, z1), v(x2, 0.003, z2), 0, wc, W2);
      cr(-1.83, 1.22, 1.83, 1.22); cr(-1.83, 18.9, 1.83, 18.9);
      cr(-1.32, 0, 1.32, 0); cr(-1.32, 20.12, 1.32, 20.12);
      cr(-1.32, -1.2, -1.32, 1.22); cr(1.32, -1.2, 1.32, 1.22); cr(-1.32, 18.9, -1.32, 21.3); cr(1.32, 18.9, 1.32, 21.3);
      cr(-0.89, 1.22, -0.89, 2.2); cr(0.89, 1.22, 0.89, 2.2); // wide guidelines
    }
  }
  G.Stadium = Stadium;

  // ---------------- skeleton / poses ----------------
  // local frame: x = player's right, y = up, z = forward
  const P = v;
  function ik(A, C, l1, l2, pole) {
    let d = sub(C, A); let dl = len(d); const max = l1 + l2 - 0.002;
    const dir = norm(d); if (dl > max) dl = max; if (dl < 0.02) dl = 0.02;
    const a = (l1 * l1 + dl * dl - l2 * l2) / (2 * dl); const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    let pv = sub(pole, mul(dir, dot(pole, dir))); pv = norm(pv);
    return add(add(A, mul(dir, a)), mul(pv, h));
  }
  function build(p) {
    const sy = p.sy || 0, hy = p.hy || 0;
    const sa = P(Math.cos(sy), 0, -Math.sin(sy)), ha = P(Math.cos(hy), 0, -Math.sin(hy));
    const sw = p.sw || 0.165;
    const lsh = add(p.chs, mul(sa, -sw)), rsh = add(p.chs, mul(sa, sw));
    lsh.y -= 0.045; rsh.y -= 0.045;
    const lhi = add(p.pel, mul(ha, -0.12)), rhi = add(p.pel, mul(ha, 0.12));
    const J = {
      pel: p.pel, chs: p.chs, hed: p.hed, lsh, rsh, lhi, rhi, lha: p.lha, rha: p.rha, lft: p.lft, rft: p.rft,
      lel: ik(lsh, p.lha, 0.31, 0.3, p.lap || P(-0.4, -1, -0.6)), rel: ik(rsh, p.rha, 0.31, 0.3, p.rap || P(0.4, -1, -0.6)),
      lkn: ik(lhi, p.lft, 0.47, 0.47, p.lkp || P(0, 0, 1)), rkn: ik(rhi, p.rft, 0.47, 0.47, p.rkp || P(0, 0, 1)),
      bat: p.bat || null, look: p.look || null, ball: p.ball || null
    };
    if (p.roll) { // rotate everything around z-axis (dive) about pivot
      const c = Math.cos(p.roll), s = Math.sin(p.roll), pv = p.pivot || P(0, 0, 0);
      const rot = q => { if (!q) return q; const x = q.x - pv.x, y = q.y - pv.y; return P(pv.x + x * c - y * s, pv.y + x * s + y * c, q.z); };
      for (const k of Object.keys(J)) { if (k === 'bat' && J.bat) J.bat = { h: rot(J.bat.h), t: rot(J.bat.t) }; else if (k !== 'look' && k !== 'bat' && J[k]) J[k] = rot(J[k]); }
    }
    return J;
  }
  function standBase(b = 0) {
    return { pel: P(0, 0.98 + b, 0), chs: P(0, 1.44 + b, 0), hed: P(0, 1.67 + b, 0.01), lha: P(-0.25, 0.9 + b, 0.04), rha: P(0.25, 0.9 + b, 0.04), lft: P(-0.12, 0.07, 0.02), rft: P(0.12, 0.07, 0.02) };
  }
  function runPose(ph, s, carryBat) {
    const sw = Math.sin(ph), cs = Math.cos(ph), b = Math.abs(cs) * 0.05 * s - 0.03 * s;
    const p = standBase(b);
    p.chs.z += 0.14 * s; p.hed.z += 0.17 * s; p.pel.z += 0.03 * s;
    p.lft = P(-0.11, 0.07 + Math.max(0, sw) * 0.3 * s, sw * 0.5 * s);
    p.rft = P(0.11, 0.07 + Math.max(0, -sw) * 0.3 * s, -sw * 0.5 * s);
    p.lha = P(-0.22, 1.0 + b + 0.1 * s * Math.max(0, -sw), 0.08 - sw * 0.38 * s);
    p.rha = P(0.22, 1.0 + b + 0.1 * s * Math.max(0, sw), 0.08 + sw * 0.38 * s);
    p.lap = P(-0.3, -0.6, -1); p.rap = P(0.3, -0.6, -1);
    if (carryBat) { p.rha = P(0.24, 1.0 + b, 0.15 + sw * 0.2 * s); p.bat = { h: p.rha, t: add(p.rha, P(0.05, 0.25, 0.82)) }; }
    return p;
  }
  // batting shot keyframes; pp: {dir (deg, + off side), loft, kind}
  function batShotPose(t, pp) {
    const a = (pp.dir || 0) * Math.PI / 180;
    const d = P(-Math.cos(a), 0, Math.sin(a)); // local direction of shot
    const kind = pp.kind || 'drive';
    const back = kind === 'pull' || kind === 'cut' || kind === 'punch';
    const front = !back;
    const stance = batStance(0);
    const K1 = { h: P(0.14, 1.32, 0.1), t: P(0.42, 1.98, -0.1) };
    let hC = add(P(-0.12, 0.92, 0.3), mul(d, 0.12));
    let bv;
    if (kind === 'defend') { hC = P(-0.28, 0.98, 0.32); bv = P(-0.12, -0.95, 0.12); }
    else if (back) { hC = add(P(-0.05, 1.12, 0.3), mul(d, 0.12)); bv = add(mul(d, 1), P(0, -0.22, 0)); }
    else if (kind === 'sweep') { hC = P(-0.2, 0.55, 0.4); bv = add(mul(d, 0.9), P(0, -0.45, 0)); }
    else bv = P(d.x * 0.35 - 0.1, -0.85, d.z * 0.35 + 0.1);
    const KC = { h: hC, t: add(hC, mul(norm(bv), 0.86)) };
    let KF;
    if (kind === 'defend') KF = KC;
    else {
      const hF = add(add(P(0.0, pp.loft ? 1.4 : 1.2, 0.1), mul(d, 0.25)), P(0, 0, 0));
      KF = { h: hF, t: add(hF, mul(norm(P(d.x * 0.4 + 0.25, 0.85, d.z * 0.4 - 0.35)), 0.86)) };
    }
    let h, tp;
    const K0 = stance.bat;
    if (t < 0.3) { const k = smooth(t / 0.3); h = lerp3(K0.h, K1.h, k); tp = lerp3(K0.t, K1.t, k); }
    else if (t < 0.42) { const k = (t - 0.3) / 0.12; h = lerp3(K1.h, KC.h, k); tp = lerp3(K1.t, KC.t, k); }
    else { const k = easeOut((t - 0.42) / 0.58); h = lerp3(KC.h, KF.h, k); tp = lerp3(KC.t, KF.t, k); }
    const p = stance;
    const step = smooth(t / 0.4);
    if (front) {
      p.lft = lerp3(p.lft, add(P(-0.62, 0.07, 0.12), mul(d, 0.12)), step); p.pel = lerp3(p.pel, P(-0.18, 0.84, 0.05), step);
      p.chs = lerp3(p.chs, P(-0.3, 1.27, 0.14), step); p.hed = lerp3(p.hed, P(-0.36, 1.46, 0.18), step);
      if (kind === 'sweep') { p.rft = P(0.25, 0.07, 0); p.pel = P(-0.1, 0.55, 0.05); p.chs = P(-0.32, 0.98, 0.2); p.hed = P(-0.4, 1.18, 0.24); p.rkp = P(0, -1, 0.4); }
    } else {
      p.rft = lerp3(p.rft, P(0.36, 0.07, -0.05), step); p.pel = lerp3(p.pel, P(0.12, 0.92, 0), step);
      p.chs = lerp3(p.chs, P(0.08, 1.38, 0.05), step); p.hed = lerp3(p.hed, P(0.02, 1.58, 0.06), step);
    }
    p.sy = -0.55 * smooth((t - 0.3) / 0.6) * (kind === 'defend' ? 0.3 : 1);
    p.lha = add(h, P(0, 0.07, 0)); p.rha = add(h, P(0, -0.05, 0.01));
    p.bat = { h, t: tp };
    return p;
  }
  function batStance(tap) {
    return {
      pel: P(0.02, 0.9, 0), chs: P(-0.04, 1.36, 0.08), hed: P(-0.1, 1.56, 0.1), sy: 0.05,
      lft: P(-0.3, 0.07, 0.02), rft: P(0.22, 0.07, 0.0), lkp: P(-0.2, 0, 1), rkp: P(0.1, 0, 1),
      lha: P(-0.01, 0.98, 0.28), rha: P(0.0, 0.86, 0.29), lap: P(-0.5, -0.6, -0.2), rap: P(0.5, -0.8, -0.2),
      bat: { h: P(0, 0.92, 0.28), t: P(0.08 + tap * 0.04, 0.08 + tap * 0.06, 0.36) }, look: -1
    };
  }
  function bowlDeliver(t) {
    // t 0..1 : gather -> stride -> release (~0.62) -> follow through
    const p = standBase(0);
    const ang = -0.25 * Math.PI - t * 1.55 * Math.PI; // bowling arm angle
    const sh = P(0.19, 1.43, 0);
    p.rha = add(sh, P(0.02, -Math.cos(ang) * 0.64, Math.sin(ang) * 0.64));
    p.lha = t < 0.5 ? P(-0.2, 1.75 - t * 0.2, 0.3) : P(-0.3, 1.1 - (t - 0.5) * 0.6, -0.1);
    const stride = smooth(t / 0.55);
    p.lft = P(-0.1, 0.07 + Math.sin(Math.min(1, t / 0.55) * Math.PI) * 0.25, 0.1 + stride * 0.75);
    p.rft = P(0.12, 0.07 + (t > 0.65 ? (t - 0.65) * 0.8 : 0), -0.3 + (t > 0.65 ? (t - 0.65) * 2.2 : 0));
    p.pel = P(0, 0.95, 0.15 + stride * 0.2 + (t > 0.6 ? (t - 0.6) * 0.8 : 0));
    p.chs = P(0, 1.42, -0.05 + t * 0.55); p.hed = P(0, 1.63, 0.02 + t * 0.55);
    p.sy = 0.6 - t * 1.1;
    p.rap = P(1, 0, 0); p.lap = P(-1, -0.5, 0);
    if (t < 0.64) p.ball = p.rha;
    return p;
  }
  const POSES = {
    stand(t, pp) { const p = standBase(Math.sin(t * 2) * 0.005); if (pp.arms === 'hips') { p.lha = P(-0.28, 1.0, -0.02); p.rha = P(0.28, 1.0, -0.02); p.lap = P(-1, 0, -0.3); p.rap = P(1, 0, -0.3); } return p; },
    ready(t) { const b = Math.sin(t * 2.2) * 0.006; const p = standBase(-0.08 + b); p.chs.z += 0.12; p.hed.z += 0.14; p.lft = P(-0.2, 0.07, 0.04); p.rft = P(0.2, 0.07, 0.04); p.lha = P(-0.2, 0.86 + b, 0.3); p.rha = P(0.2, 0.86 + b, 0.3); p.lap = P(-0.6, -1, -0.3); p.rap = P(0.6, -1, -0.3); p.lkp = P(-0.25, 0, 1); p.rkp = P(0.25, 0, 1); return p; },
    walk(t) { return runPose(t * 6, 0.35); },
    run(t, pp) { return runPose(t, pp.s || 1, pp.bat); },
    bat_stance(t, pp) { const p = batStance(pp.tap ? Math.max(0, Math.sin(t * 5)) : 0); return p; },
    bat_shot(t, pp) { return batShotPose(t, pp); },
    bat_leave(t) { const p = batStance(0); const k = smooth(t * 3); p.lha = lerp3(p.lha, P(0.15, 1.55, 0.1), k); p.rha = lerp3(p.rha, P(0.15, 1.43, 0.1), k); p.bat = { h: lerp3(p.bat.h, P(0.15, 1.5, 0.1), k), t: lerp3(p.bat.t, P(0.45, 2.2, -0.2), k) }; return p; },
    bowl_run(t, pp) { const p = runPose(t, pp.s || 1); p.rha = P(0.18, 1.0, 0.25); p.lha = P(-0.18, 1.0, 0.25 + Math.sin(t) * 0.1); return p; },
    bowl_deliver(t) { return bowlDeliver(t); },
    keeper(t, pp) {
      const up = pp.up || 0; const p = standBase(-0.45 + up * 0.35);
      p.lft = P(-0.3, 0.07, 0); p.rft = P(0.3, 0.07, 0); p.chs.z += 0.2; p.hed.z += 0.2; p.lkp = P(-0.6, 0, 1); p.rkp = P(0.6, 0, 1);
      const hy = 0.5 + up * 0.5 + (pp.hy || 0);
      p.lha = P(-0.08 + (pp.hx || 0), hy, 0.45); p.rha = P(0.08 + (pp.hx || 0), hy, 0.45); return p;
    },
    // batter diving full length for the crease, bat stretched out in front
    bat_dive(t) {
      const k = smooth(t * 3.2);
      const p = runPose(t * 11, 1, true);
      const D = { pel: P(0, 0.42, 0.05), chs: P(0, 0.5, 0.52), hed: P(0, 0.62, 0.78), lha: P(-0.06, 0.28, 1.05), rha: P(0.06, 0.3, 1.0), lft: P(-0.16, 0.18, -0.72), rft: P(0.16, 0.3, -0.8) };
      for (const key of Object.keys(D)) p[key] = lerp3(p[key], D[key], k);
      p.lap = P(-0.3, 1, 0.2); p.rap = P(0.3, 1, 0.2); p.lkp = P(0, -1, 0.2); p.rkp = P(0, -1, 0.2);
      p.bat = { h: p.rha, t: add(p.rha, lerp3(P(0.05, -0.6, 0.6), P(0, -0.22, 0.85), k)) };
      return p;
    },
    dive(t, pp) {
      const side = pp.side || 1, k = smooth(t * 2.2);
      const p = standBase(-0.1); p.lha = P(-0.2 + side * 0.4, 1.8, 0.3); p.rha = P(0.2 + side * 0.4, 1.8, 0.3);
      p.lft = P(-0.15, 0.07, 0); p.rft = P(0.15, 0.07, 0);
      p.roll = -side * k * 1.35; p.pivot = P(-side * 0.1, 0, 0); return p;
    },
    throw(t) { const p = standBase(0); const k = smooth(t * 1.4); p.rha = lerp3(P(0.35, 1.5, -0.45), P(0.1, 1.2, 0.6), k); p.lha = P(-0.3, 1.45, 0.45); p.lft = P(-0.15, 0.07, 0.45); p.rft = P(0.15, 0.07, -0.35); p.sy = 0.7 - k * 1.2; p.chs.z += 0.1 * k; return p; },
    pickup(t) { const p = standBase(-0.35); p.chs.z += 0.45; p.hed.z += 0.5; p.chs.y -= 0.2; p.hed.y -= 0.25; p.lft = P(-0.2, 0.07, 0.35); p.rft = P(0.2, 0.07, -0.25); p.rha = P(0.1, 0.12, 0.55); p.lha = P(-0.1, 0.2, 0.5); return p; },
    catch_high(t) { const p = standBase(0.02); p.lha = P(-0.1, 1.95, 0.25); p.rha = P(0.1, 1.95, 0.25); p.lap = P(-1, 0, 0); p.rap = P(1, 0, 0); return p; },
    catch_low(t) { const p = standBase(-0.2); p.chs.z += 0.2; p.lha = P(-0.06, 0.6, 0.5); p.rha = P(0.06, 0.6, 0.5); return p; },
    celebrate(t, pp) {
      const j = Math.max(0, Math.sin(t * 7)) * 0.22; const p = standBase(j);
      p.lft.y += j; p.rft.y += j; p.lha = P(-0.35, 2.15 + j, 0.05); p.rha = P(0.35, 2.15 + j, 0.05); p.lap = P(-1, 0, 0); p.rap = P(1, 0, 0);
      if (pp.bat) p.bat = { h: p.rha, t: add(p.rha, P(0.2, 0.8, 0.1)) };
      return p;
    },
    appeal(t) { const p = standBase(0.05); const k = smooth(t * 3); p.lha = lerp3(p.lha, P(-0.35, 2.05, 0.35), k); p.rha = lerp3(p.rha, P(0.35, 2.05, 0.35), k); p.lap = P(-1, 0, 0); p.rap = P(1, 0, 0); p.chs.z -= 0.08 * k; p.hed.z -= 0.1 * k; return p; },
    sad(t, pp) { const p = runPose(t * 4.5, 0.3, pp.bat); p.hed.y -= 0.06; p.hed.z += 0.08; return p; },
    ump_stand(t) { const p = standBase(Math.sin(t * 1.5) * 0.004); p.chs.z += 0.03; p.lha = P(-0.05, 0.98, -0.2); p.rha = P(0.05, 0.98, -0.2); p.lap = P(-1, -0.3, -0.4); p.rap = P(1, -0.3, -0.4); return p; },
    ump_out(t) { const p = standBase(0); const k = smooth(t * 3); p.rha = lerp3(P(0.25, 0.9, 0.05), P(0.2, 2.18, 0.15), k); p.lha = P(-0.22, 0.95, 0.06); p.rap = P(1, 0, 0); return p; },
    ump_four(t) { const p = standBase(0); const w = Math.sin(t * 9) * 0.55; p.rha = P(0.75, 1.3, 0.1 + w); p.rap = P(0, -1, 0); p.lha = P(-0.22, 0.95, 0.06); return p; },
    ump_six(t) { const p = standBase(0); const k = smooth(t * 3); p.lha = lerp3(p.lha, P(-0.32, 2.2, 0.05), k); p.rha = lerp3(p.rha, P(0.32, 2.2, 0.05), k); p.lap = P(-1, 0, 0); p.rap = P(1, 0, 0); return p; },
    ump_wide(t) { const p = standBase(0); const k = smooth(t * 3); p.lha = lerp3(p.lha, P(-0.82, 1.42, 0.05), k); p.rha = lerp3(p.rha, P(0.82, 1.42, 0.05), k); p.lap = P(0, -1, 0); p.rap = P(0, -1, 0); return p; },
    ump_noball(t) { const p = standBase(0); const k = smooth(t * 3); p.rha = lerp3(p.rha, P(0.82, 1.42, 0.05), k); p.rap = P(0, -1, 0); return p; },
    ump_notout(t) { const p = standBase(0); p.lha = P(-0.1, 0.9, 0.22); p.rha = P(0.1, 0.9, 0.22); p.hed.x = Math.sin(t * 10) * 0.025; return p; },
    ump_bye(t) { const p = standBase(0); p.rha = P(0.2, 2.15, 0.1); p.rap = P(1, 0, 0); return p; }
  };
  G.POSES = POSES; G.buildPose = build;

  // ---------------- drawing people ----------------
  function shadow(ctx, cam, x, z, r, a = 0.28) {
    const c = cam.project(v(x, 0.01, z)); if (!c) return;
    const e = cam.project(v(x + r, 0.01, z)), f = cam.project(v(x, 0.01, z + r));
    const rx = e ? Math.max(1, Math.hypot(e.x - c.x, e.y - c.y)) : r * c.s, ry = f ? Math.max(0.6, Math.hypot(f.x - c.x, f.y - c.y)) : r * c.s * 0.4;
    ctx.fillStyle = `rgba(0,25,0,${a})`; ctx.beginPath(); ctx.ellipse(c.x, c.y, Math.max(rx, ry), Math.min(rx, ry), 0, 0, 6.2832); ctx.fill();
  }
  G.shadow = shadow;

  const DEF_LOOK = { beard: 0, hair: 'short', hairCol: '#1c1410', w: 1, h: 1 };
  const OL = 'rgba(22,24,34,0.88)';
  // lighten (k>0) / darken (k<0) a #rrggbb colour, cached
  const SHC = {};
  function shade(col, k) {
    const key = col + k; if (SHC[key]) return SHC[key];
    if (typeof col !== 'string' || col[0] !== '#' || col.length !== 7) return col;
    const n = parseInt(col.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = c2 => Math.round(k > 0 ? c2 + (255 - c2) * k : c2 * (1 + k));
    return (SHC[key] = `rgb(${f(r)},${f(g)},${f(b)})`);
  }
  G.shade = shade;
  // ease from the previous pose into a new one so players never snap between animations
  const JKEYS = ['pel', 'chs', 'hed', 'lsh', 'rsh', 'lhi', 'rhi', 'lha', 'rha', 'lft', 'rft', 'lel', 'rel', 'lkn', 'rkn'];
  const BLEND = 0.2;
  function blendPose(e, J, time) {
    if (e._jt !== undefined && (time < e._jt || time - e._jt > 0.5)) { e._lastJ = null; e._bFrom = null; } // replay / long gap: start fresh
    if (e._lastJ && e._lastPose !== e.pose) { e._bFrom = e._lastJ; e._bT = time; }
    e._lastPose = e.pose; e._jt = time;
    if (e._bFrom) {
      const t = (time - e._bT) / BLEND;
      if (t >= 1) e._bFrom = null;
      else {
        const k = smooth(t), F = e._bFrom;
        for (const key of JKEYS) if (F[key]) J[key] = lerp3(F[key], J[key], k);
        if (J.bat && F.bat) J.bat = { h: lerp3(F.bat.h, J.bat.h, k), t: lerp3(F.bat.t, J.bat.t, k) };
      }
    }
    const S = {}; for (const key of JKEYS) S[key] = J[key]; S.bat = J.bat; e._lastJ = S;
  }
  // ---------------- character sprites (the player's own artwork) ----------------
  // Front images are drawn as billboards for the standing poses; a back view, other teams' colours and the
  // shirt text are generated from the same image at run time.
  const SPR = {
    batter: { src: 'assets/batter.webp', cx: 0.555, h: 1.86, chest: [67, 154, 130, 178], head: [58, 2, 140, 102], kind: 'bat' },
    umpire: { src: 'assets/umpire.webp', cx: 0.5, h: 1.84, head: [33, 40, 102, 106], brim: [12, 30, 124, 58], torso: [30, 112, 104, 214], kind: 'ump' },
    bowler: { src: 'assets/bowler.webp', cx: 0.5, h: 1.82, chest: [60, 157, 130, 181], head: [48, 0, 140, 108], kind: 'bowl' },
    fielder: { src: 'assets/fielder.webp', gloves: [[18, 218, 78, 286], [144, 218, 202, 286]], cx: 0.5, h: 1.62, chest: [74, 164, 156, 190], head: [68, 44, 162, 114], kind: 'f' },
  };
  for (const k of Object.keys(SPR)) { const sp = SPR[k]; sp.img = new Image(); sp.img.onload = () => { sp.ok = true; }; sp.img.src = sp.src; }
  const SPC = new Map();
  const hex = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  function hsv(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx / 255]; }
  function fitText(x, txt, w, weight, max) { let fs = max; x.font = `${weight} ${fs}px system-ui,Arial,sans-serif`; const mw = x.measureText(txt).width; if (mw > w) { fs *= w / mw; x.font = `${weight} ${fs}px system-ui,Arial,sans-serif`; } return fs; }
  // build (once) the canvas for one sprite / kit / side
  function spriteCanvas(sp, k, back, flip) {
    const team = sp.kind === 'ump' ? 'ump' : [k.shirt, k.sleeve, k.trim, k.helmetCol, k.chest].join('|');
    const bare = sp.gloves && !k.gloves;
    const key = sp.src + '|' + team + (flip ? '|F' : '') + (bare ? '|H' : '') + (back ? '|B|' + (k.num ?? '') + '|' + (k.surname || '') + '|' + ((k.look && k.look.hairCol) || '') : '');
    let c = SPC.get(key); if (c) return c;
    const im = sp.img, W = im.naturalWidth, H = im.naturalHeight;
    c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    const native = sp.kind === 'ump' || ((sp.kind === 'bat' || sp.kind === 'bowl') && k.chest === 'INDIA' && k.shirt === '#1f5fd1') || (sp.kind === 'f' && k.chest === 'AUSTRALIA' && k.shirt === '#f3c614');
    if (!native) { // recolour the kit, keeping the artwork's shading
      const d = x.getImageData(0, 0, W, H), px = d.data;
      const shirt = hex(k.shirt), second = hex(k.sleeve || k.pants || '#333333'), trim = hex(k.trim || '#ffffff'), helm = hex(k.helmetCol || k.sleeve || '#222222');
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 10) continue;
        const r = px[i], g = px[i + 1], b = px[i + 2], [h, sat, val] = hsv(r, g, b);
        let to = null, ref = 1;
        if (sp.kind === 'f') { if (h >= 38 && h <= 72 && sat > 0.45 && val > 0.45) { to = shirt; ref = 0.92; } else if (h >= 95 && h <= 175 && sat > 0.3) { to = second; ref = 0.45; } }
        else { if (h >= 195 && h <= 240 && sat > 0.4 && val > 0.42) { to = shirt; ref = sp.kind === 'bowl' ? 0.78 : 0.8; } else if (h >= 200 && h <= 255 && sat > 0.3 && val <= 0.42) { to = helm; ref = 0.3; } else if (h >= 8 && h <= 34 && sat > 0.72 && val > 0.7) { to = trim; ref = 0.95; } }
        if (to) { const f = Math.min(1.35, val / ref); px[i] = Math.min(255, to[0] * f); px[i + 1] = Math.min(255, to[1] * f); px[i + 2] = Math.min(255, to[2] * f); }
      }
      x.putImageData(d, 0, 0);
    }
    if (bare) { // only the keeper wears gloves: paint the others' hands in skin
      const sk = hex('#c98e66');
      for (const [gx0, gy0, gx1, gy1] of sp.gloves) {
        const d = x.getImageData(gx0, gy0, gx1 - gx0, gy1 - gy0), q = d.data;
        for (let i = 0; i < q.length; i += 4) { if (q[i + 3] < 10) continue; const [h, sat, val] = hsv(q[i], q[i + 1], q[i + 2]);
          if (val > 0.55 && sat < 0.38 && (h < 75 || sat < 0.08)) { const f = Math.min(1.12, val / 0.92); q[i] = sk[0] * f; q[i + 1] = sk[1] * f; q[i + 2] = sk[2] * f; } }
        x.putImageData(d, gx0, gy0);
      }
    }
    const say = (txt, cx, cy, fill, stroke, lw) => { x.save(); if (flip) { x.translate(cx, 0); x.scale(-1, 1); x.translate(-cx, 0); } x.lineWidth = lw; x.strokeStyle = stroke; x.lineJoin = 'round'; x.strokeText(txt, cx, cy); x.fillStyle = fill; x.fillText(txt, cx, cy); x.restore(); };
    const chestFill = () => { // cover the printed team name with plain shirt colour
      const [x0, y0, x1, y1] = sp.chest; const sc = x.getImageData(Math.round((x0 + x1) / 2), y0 - 4, 1, 1).data;
      x.fillStyle = `rgb(${sc[0]},${sc[1]},${sc[2]})`; x.fillRect(x0 - 2, y0 - 1, x1 - x0 + 4, y1 - y0 + 2);
    };
    if (sp.chest && (!native || flip) && !back) { // print this team's name (also when the artwork is mirrored)
      chestFill(); const [x0, y0, x1, y1] = sp.chest;
      const fs = fitText(x, k.chest, x1 - x0, 900, y1 - y0); x.textAlign = 'center'; x.textBaseline = 'middle';
      say(k.chest, (x0 + x1) / 2, (y0 + y1) / 2 + 1, sp.kind === 'f' && native ? (k.sleeve || k.trim) : k.trim, 'rgba(15,20,30,0.8)', Math.max(1, fs * 0.12));
    }
    if (back) { // back of the head + name and number on the shirt
      const [hx0, hy0, hx1, hy1] = sp.head, cxH = (hx0 + hx1) / 2, rx = (hx1 - hx0) / 2, ry = (hy1 - hy0) / 2, cyH = (hy0 + hy1) / 2;
      const hairC = (k.look && k.look.hairCol) || '#3a2516', OLc = 'rgba(35,22,15,0.9)';
      const px1 = (X, Y) => { const d = x.getImageData(Math.round(X), Math.round(Y), 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; };
      if (sp.torso) { // plain back of the shirt: wipe buttons, pocket and badge row by row
        const [tx0, ty0, tx1, ty1] = sp.torso, d = x.getImageData(tx0, ty0, tx1 - tx0, ty1 - ty0), q = d.data, w = tx1 - tx0;
        for (let yy = 0; yy < ty1 - ty0; yy++) { const L = (yy * w) * 4, R = (yy * w + w - 1) * 4;
          for (let xx = 1; xx < w - 1; xx++) { const t = xx / (w - 1), o = (yy * w + xx) * 4; for (let ch = 0; ch < 3; ch++) q[o + ch] = q[L + ch] * (1 - t) + q[R + ch] * t; } }
        x.putImageData(d, tx0, ty0);
      }
      const skin = sp.kind === 'bat' ? '#b98060' : sp.kind === 'ump' ? px1(cxH, hy1 - 8) : '#c98e66';
      x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.ellipse(cxH, cyH, rx * 1.04, ry * 1.04, 0, 0, 6.283); x.fill(); x.restore();
      x.lineWidth = 2.2; x.strokeStyle = OLc;
      if (sp.kind === 'bat') {
        const hc = native ? '#1d2f66' : `rgb(${hex(k.helmetCol || '#222222').join(',')})`;
        x.fillStyle = skin; x.fillRect(cxH - rx * 0.3, cyH + ry * 0.5, rx * 0.6, ry * 0.56); x.strokeRect(cxH - rx * 0.3, cyH + ry * 0.5, rx * 0.6, ry * 0.56);
        const gH = x.createRadialGradient(cxH - rx * 0.3, cyH - ry * 0.5, 2, cxH, cyH, rx * 1.1); gH.addColorStop(0, shade(hc.startsWith('#') ? hc : '#1d2f66', 0.25)); gH.addColorStop(1, hc.startsWith('#') ? hc : '#1d2f66');
        x.fillStyle = hc.startsWith('#') ? gH : hc; x.beginPath(); x.ellipse(cxH, cyH - ry * 0.08, rx * 0.98, ry * 0.9, 0, 0, 6.283); x.fill(); x.stroke();
        x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.ellipse(cxH, cyH + ry * 0.62, rx * 0.8, ry * 0.18, 0, 0, Math.PI); x.fill(); // neck guard
        x.fillStyle = 'rgba(255,255,255,0.22)'; x.beginPath(); x.ellipse(cxH - rx * 0.35, cyH - ry * 0.52, rx * 0.3, ry * 0.13, -0.4, 0, 6.283); x.fill();
      } else {
        x.fillStyle = skin; // neck and ears
        x.beginPath(); x.rect(cxH - rx * 0.36, cyH + ry * 0.3, rx * 0.72, ry * 0.8); x.fill(); x.stroke();
        for (const sx of [-1, 1]) { x.beginPath(); x.ellipse(cxH + sx * rx * 0.86, cyH + ry * 0.04, rx * 0.14, ry * 0.2, 0, 0, 6.283); x.fill(); x.stroke(); }
        const gh = x.createRadialGradient(cxH - rx * 0.2, cyH - ry * 0.45, 2, cxH, cyH, rx); gh.addColorStop(0, shade(hairC.length === 7 ? hairC : '#3a2516', 0.28)); gh.addColorStop(1, hairC.length === 7 ? hairC : '#3a2516');
        x.fillStyle = gh; x.beginPath(); x.ellipse(cxH, cyH - ry * 0.06, rx * 0.84, ry * 0.86, 0, 0, 6.283); x.fill(); x.stroke();
        x.fillStyle = skin; x.beginPath(); x.ellipse(cxH, cyH + ry * 0.86, rx * 0.34, ry * 0.16, 0, Math.PI, 0); x.fill(); // nape
        x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 1.4; for (let h2 = -2; h2 <= 2; h2++) { x.beginPath(); x.moveTo(cxH + h2 * rx * 0.18, cyH - ry * 0.5); x.quadraticCurveTo(cxH + h2 * rx * 0.24, cyH + ry * 0.1, cxH + h2 * rx * 0.2, cyH + ry * 0.62); x.stroke(); }
        x.lineWidth = 2.2; x.strokeStyle = OLc;
        if (sp.brim) { // back half of the hat brim sits in front of the head
          const [bx0, by0, bx1, by1] = sp.brim, bc = px1(bx0 + 6, (by0 + by1) / 2);
          x.fillStyle = bc; x.beginPath(); x.ellipse((bx0 + bx1) / 2, (by0 + by1) / 2, (bx1 - bx0) / 2, (by1 - by0) / 2, 0, 0, Math.PI); x.fill(); x.stroke();
        }
        if (sp.kind === 'f') { // cap seen from behind: crown band and strap gap
          const cc = px1(cxH, hy0 - 22);
          x.fillStyle = cc; x.beginPath(); x.moveTo(hx0 + rx * 0.1, hy0 + ry * 0.05); x.quadraticCurveTo(cxH, hy0 + ry * 0.5, hx1 - rx * 0.1, hy0 + ry * 0.05); x.lineTo(hx1 - rx * 0.1, hy0 - 6); x.lineTo(hx0 + rx * 0.1, hy0 - 6); x.closePath(); x.fill(); x.stroke();
          x.fillStyle = hairC; x.beginPath(); x.ellipse(cxH, hy0 + ry * 0.16, rx * 0.16, ry * 0.1, 0, 0, 6.283); x.fill();
        }
      }
      if (sp.chest) {
        chestFill(); const [x0, y0, x1, y1] = sp.chest, mid = (x0 + x1) / 2; x.textAlign = 'center'; x.textBaseline = 'middle';
        const col = sp.kind === 'f' && native ? '#1f6b3a' : k.trim;
        const bw = sp.kind === 'bowl'; // the bowler's hand and ball sit low on the shirt: keep the print above them
        if (k.surname) { fitText(x, k.surname.toUpperCase(), x1 - x0, 800, 15); say(k.surname.toUpperCase(), mid, y0 - (bw ? 16 : 10), '#fff', 'rgba(15,20,30,0.8)', 3); }
        if (k.num !== undefined && k.num !== null) { x.font = `900 ${bw ? 28 : 34}px system-ui,Arial,sans-serif`; say(String(k.num), mid, bw ? y0 + 10 : y1 + 6, col, 'rgba(15,20,30,0.85)', 4); }
      }
    }
    SPC.set(key, c); return c;
  }
  const SPRITE_POSES = {
    ump: { ump_stand: 'umpire' },
    striker: { bat_ns: 'batter', bat_wait: 'batter', stand: 'batter' }, ns: { bat_ns: 'batter', bat_wait: 'batter', stand: 'batter' },
    bowler: { stand: 'bowler', bowl_run: 'bowler', ready: 'bowler' },
    f: { ready: 'fielder', stand: 'fielder' }, keeper: { keeper: 'fielder', ready: 'fielder', stand: 'fielder' },
  };
  function drawSprite(ctx, cam, e) {
    const name = (SPRITE_POSES[e.role] || {})[e.pose]; if (!name) return false;
    const sp = SPR[name]; if (!sp.ok) return false;
    const look = e.kit.look || {}, hs = look.h || 1;
    const foot = cam.project({ x: e.x, y: e.y || 0, z: e.z }); if (!foot || foot.s < 0.6) return false;
    const toCam = { x: cam.pos.x - e.x, z: cam.pos.z - e.z }, fwd = { x: Math.sin(e.face), z: Math.cos(e.face) };
    const back = (fwd.x * toCam.x + fwd.z * toCam.z) / (Math.hypot(toCam.x, toCam.z) || 1) < -0.25;
    const flip = (!!e.mirror) !== back; // the bat swaps hands for left-handers and when seen from behind
    const c = spriteCanvas(sp, e.kit, back, flip);
    const hpx = sp.h * hs * foot.s, wpx = hpx * c.width / c.height;
    let cx = sp.cx; // the bat swaps hands for left-handers and when seen from behind
    ctx.save(); ctx.imageSmoothingQuality = 'high';
    ctx.translate(foot.x, foot.y);
    if (flip) { ctx.scale(-1, 1); }
    let bob = e.pose === 'ready' || e.pose === 'keeper' ? Math.sin((e.pt || 0) * 2.2) * 0.004 * hpx : 0;
    if (e.pose === 'bowl_run') { // stride bounce and lean for the run-up
      const ph = (e.pt || 0) * Math.PI; bob = -Math.abs(Math.sin(ph)) * 0.05 * hpx + 0.02 * hpx;
      ctx.rotate(Math.sin(ph) * 0.035); ctx.scale(1 + Math.sin(ph * 2) * 0.015, 1);
    }
    ctx.drawImage(c, -cx * wpx, -hpx + bob, wpx, hpx);
    ctx.restore();
    return true;
  }
  G.drawSprite = drawSprite;
  function drawPerson(ctx, cam, e, time) {
    if (drawSprite(ctx, cam, e)) return;
    const fn = POSES[e.pose] || POSES.stand;
    const J = build(fn(e.pt || 0, e.pp || {}, time));
    blendPose(e, J, time);
    const k = e.kit, look = k.look || DEF_LOOK, hs = look.h || 1, ws = look.w || 1;
    const c = Math.cos(e.face), s = Math.sin(e.face);
    const mir = e.mirror ? -1 : 1, ox = e.x, oz = e.z, oy = e.y || 0;
    const W = q => v(ox + (-c) * (q.x * mir * hs) + s * q.z * hs, oy + q.y * hs, oz + s * (q.x * mir * hs) + c * q.z * hs);
    const pr = {}, wp = {};
    for (const key of ['pel', 'chs', 'hed', 'lsh', 'rsh', 'lhi', 'rhi', 'lha', 'rha', 'lft', 'rft', 'lel', 'rel', 'lkn', 'rkn']) {
      wp[key] = W(J[key]); const q = cam.project(wp[key]); if (!q) return; pr[key] = q;
    }
    if (pr.pel.s < 0.6) return; // too far to matter
    const detail = pr.pel.s > 9, fine = pr.pel.s > 26; // far players: flat clean colours, no gradients
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // tapered capsule limb: one clean outline + soft cross-shading (light from the upper left)
    const seg = (a, b, w, col, w2) => {
      const A = pr[a], B = pr[b];
      const ra = Math.max(0.6, w * ws * 1.12 * A.s / 2), rb = Math.max(0.6, (w2 || w) * ws * 1.12 * B.s / 2);
      const dx = B.x - A.x, dy = B.y - A.y, th = Math.atan2(dy, dx);
      ctx.beginPath(); ctx.arc(A.x, A.y, ra, th + Math.PI / 2, th + Math.PI * 1.5); ctx.arc(B.x, B.y, rb, th - Math.PI / 2, th + Math.PI / 2); ctx.closePath();
      if (fine) {
        const r = Math.max(ra, rb), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, nx = -Math.sin(th), ny = Math.cos(th), sg = nx + ny > 0 ? -1 : 1;
        const gr = ctx.createLinearGradient(mx + nx * r * sg, my + ny * r * sg, mx - nx * r * sg, my - ny * r * sg);
        gr.addColorStop(0, shade(col, 0.16)); gr.addColorStop(0.45, col); gr.addColorStop(1, shade(col, -0.26));
        ctx.fillStyle = gr; ctx.fill(); ctx.strokeStyle = OL; ctx.lineWidth = Math.max(0.8, 0.016 * (A.s + B.s) / 2); ctx.stroke();
      } else { ctx.fillStyle = col; ctx.fill(); if (detail) { ctx.strokeStyle = OL; ctx.lineWidth = 0.9; ctx.stroke(); } }
    };
    const dot = (P2, r, col) => { if (detail) { ctx.fillStyle = OL; ctx.beginPath(); ctx.arc(P2.x, P2.y, r + Math.max(0.8, 0.012 * P2.s), 0, 6.283); ctx.fill(); } const rr = Math.max(1, r); if (detail && rr > 3) { const gg = ctx.createRadialGradient(P2.x - rr * 0.35, P2.y - rr * 0.35, rr * 0.1, P2.x, P2.y, rr); gg.addColorStop(0, shade(col, 0.3)); gg.addColorStop(1, shade(col, -0.2)); ctx.fillStyle = gg; } else ctx.fillStyle = col; ctx.beginPath(); ctx.arc(P2.x, P2.y, rr, 0, 6.283); ctx.fill(); };
    const leftNear = pr.lsh.d + pr.lhi.d < pr.rsh.d + pr.rhi.d;
    const leg = side => {
      const h = side + 'hi', kn = side + 'kn', ft = side + 'ft';
      seg(h, kn, 0.245, k.pants, 0.19);
      seg(kn, ft, k.pads ? 0.2 : 0.18, k.pads ? '#f6f6f2' : k.pants, k.pads ? 0.18 : 0.14);
      if (k.pads && detail) { ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = Math.max(1, 0.02 * pr[kn].s); const A = pr[kn], B = pr[ft]; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(lerp(A.x, B.x, 0.8), lerp(A.y, B.y, 0.8)); ctx.stroke(); }
      const F = wp[ft], toe = W(add(J[ft], P(0, -0.04, 0.17)));
      const a = cam.project(F), b = cam.project(toe);
      if (a && b) { ctx.strokeStyle = OL; ctx.lineWidth = Math.max(1.5, 0.11 * a.s); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.strokeStyle = k.shoe || '#f2f2f2'; ctx.lineWidth = Math.max(1, 0.075 * a.s); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    };
    const arm = side => {
      const sh = side + 'sh', el = side + 'el', ha = side + 'ha';
      seg(sh, el, 0.16, k.shirt, 0.13); seg(el, ha, 0.118, k.sleeve || k.shirt, 0.095);
      { const S2 = pr[sh]; ctx.fillStyle = k.shirt; ctx.beginPath(); ctx.arc(S2.x, S2.y, Math.max(1, 0.072 * S2.s * ws), 0, 6.283); ctx.fill(); }
      const H = pr[ha]; dot(H, (k.gloves ? 0.08 : 0.062) * H.s * ws, k.gloves ? (k.gloveCol || '#f5f5f5') : k.skin);
    };
    const bat = () => {
      if (!J.bat) return; const h = W(J.bat.h), t = W(J.bat.t);
      const dir = norm(sub(t, h)), mid = add(h, mul(dir, 0.3));
      if (detail) line3(ctx, cam, mid, t, 0, OL, 0.14);
      line3(ctx, cam, h, mid, 0, '#2b2b2b', 0.05);
      line3(ctx, cam, mid, t, 0, '#ecd29c', 0.11);
      line3(ctx, cam, add(mid, mul(dir, 0.05)), add(mid, mul(dir, 0.17)), 0, k.trim, 0.113);
    };
    const near = leftNear ? 'l' : 'r', far = leftNear ? 'r' : 'l';
    const armFront = sd => pr[sd + 'ha'].d < pr.chs.d - 0.03;
    leg(far); for (const sd of ['l', 'r']) if (!armFront(sd)) arm(sd);
    seg('lhi', 'rhi', 0.2, k.pants);
    { // seat of the trousers: fills the gap between the thighs
      const a = pr.lhi, b = pr.rhi, la = cam.project(lerp3(wp.lhi, wp.lkn, 0.32)), lb = cam.project(lerp3(wp.rhi, wp.rkn, 0.32));
      if (la && lb) { ctx.fillStyle = k.pants; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(lb.x, lb.y); ctx.lineTo(la.x, la.y); ctx.closePath(); ctx.fill(); ctx.strokeStyle = k.pants; ctx.lineWidth = Math.max(1, 0.05 * pr.pel.s); ctx.stroke(); }
    }
    leg(near);
    // torso: boxy shirt that hangs straight from the shoulders
    const tw = 0.15 * ws;
    const hc = { x: (pr.lhi.x + pr.rhi.x) / 2, y: (pr.lhi.y + pr.rhi.y) / 2 }, sc2 = { x: (pr.lsh.x + pr.rsh.x) / 2, y: (pr.lsh.y + pr.rsh.y) / 2 };
    const ex = (q, c, f) => ({ x: c.x + (q.x - c.x) * f, y: c.y + (q.y - c.y) * f });
    const TL = ex(pr.lsh, sc2, 1.0), TR = ex(pr.rsh, sc2, 1.0), BR = ex(pr.rhi, hc, 1.45), BL = ex(pr.lhi, hc, 1.45);
    BR.y += 0.02 * pr.chs.s; BL.y += 0.02 * pr.chs.s; // shirt covers the belt
    const torsoPath = () => { ctx.beginPath(); ctx.moveTo(TL.x, TL.y); ctx.lineTo(TR.x, TR.y); ctx.lineTo(BR.x, BR.y); ctx.lineTo(BL.x, BL.y); ctx.closePath(); };
    if (fine) { const tg = ctx.createLinearGradient(TL.x, TL.y, TR.x, TR.y); const lightL = TL.x < TR.x; tg.addColorStop(0, shade(k.shirt, lightL ? 0.14 : -0.22)); tg.addColorStop(0.5, k.shirt); tg.addColorStop(1, shade(k.shirt, lightL ? -0.22 : 0.14)); ctx.fillStyle = tg; }
    else ctx.fillStyle = k.shirt;
    if (detail) { ctx.strokeStyle = OL; ctx.lineWidth = Math.max(1.5, (tw + 0.03) * pr.chs.s); torsoPath(); ctx.stroke(); }
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(1, tw * pr.chs.s);
    torsoPath(); ctx.fill(); ctx.stroke();
    // chest band in the second kit colour (fielders) + collar
    if (detail && !k.pads && k.sleeve && k.sleeve !== k.shirt && !k.hat) {
      const L1 = { x: lerp(TL.x, BL.x, 0.2), y: lerp(TL.y, BL.y, 0.2) }, R1 = { x: lerp(TR.x, BR.x, 0.2), y: lerp(TR.y, BR.y, 0.2) };
      const L2 = { x: lerp(TL.x, BL.x, 0.36), y: lerp(TL.y, BL.y, 0.36) }, R2 = { x: lerp(TR.x, BR.x, 0.36), y: lerp(TR.y, BR.y, 0.36) };
      const grow = tw * pr.chs.s * 0.5, gx = (R1.x - L1.x), gy = (R1.y - L1.y), gl = Math.hypot(gx, gy) || 1, ux = gx / gl * grow, uy = gy / gl * grow;
      ctx.fillStyle = k.sleeve; ctx.beginPath(); ctx.moveTo(L1.x - ux, L1.y - uy); ctx.lineTo(R1.x + ux, R1.y + uy); ctx.lineTo(R2.x + ux, R2.y + uy); ctx.lineTo(L2.x - ux, L2.y - uy); ctx.closePath(); ctx.fill();
    }
    if (detail && pr.chs.s > 14) {
      const nk = cam.project(W(add(J.chs, P(0, 0.035, 0.02))));
      if (nk) { ctx.strokeStyle = k.hat ? '#cfd6e2' : k.trim; ctx.lineWidth = Math.max(1, 0.03 * pr.chs.s); ctx.beginPath(); ctx.moveTo(lerp(sc2.x, TL.x, 0.38), lerp(sc2.y, TL.y, 0.38)); ctx.lineTo(nk.x, nk.y + 0.06 * pr.chs.s); ctx.lineTo(lerp(sc2.x, TR.x, 0.38), lerp(sc2.y, TR.y, 0.38)); ctx.stroke(); }
    }
    // chest/back print
    if (detail && pr.chs.s > 44) {
      const cm = lerp3(lerp3(wp.lsh, wp.rsh, 0.5), lerp3(wp.lhi, wp.rhi, 0.5), 0.42);
      const fwd = W(add(lerp3(J.chs, J.pel, 0.42), P(0, 0, 0.3)));
      const front = cam.depth(fwd) < cam.depth(cm);
      const C = cam.project(cm);
      if (C) {
        let ang = Math.atan2(pr.rsh.y - pr.lsh.y, pr.rsh.x - pr.lsh.x); if (Math.cos(ang) < 0) ang += Math.PI;
        const span = Math.hypot(pr.rsh.x - pr.lsh.x, pr.rsh.y - pr.lsh.y);
        if (span > 8) {
          ctx.save(); ctx.translate(C.x, C.y); ctx.rotate(ang); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if (front && k.chest) {
            let fs = 0.11 * C.s; ctx.font = `900 ${fs}px system-ui,sans-serif`; const mw = ctx.measureText(k.chest).width; if (mw > span * 0.95) { fs *= span * 0.95 / mw; ctx.font = `900 ${fs}px system-ui,sans-serif`; }
            ctx.lineWidth = Math.max(1, fs * 0.16); ctx.strokeStyle = OL; ctx.strokeText(k.chest, 0, fs * 0.2); ctx.fillStyle = k.trim; ctx.fillText(k.chest, 0, fs * 0.2);
          } else if (!front && (k.num !== undefined)) {
            const fs = Math.min(span * 0.7, 0.2 * C.s); ctx.font = `900 ${fs}px system-ui,sans-serif`;
            ctx.lineWidth = Math.max(1, fs * 0.12); ctx.strokeStyle = OL; ctx.strokeText(String(k.num), 0, fs * 0.35); ctx.fillStyle = k.trim; ctx.fillText(String(k.num), 0, fs * 0.35);
            if (k.surname) { const f2 = fs * 0.36; ctx.font = `800 ${f2}px system-ui,sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText(k.surname, 0, -fs * 0.42); }
          }
          ctx.restore();
        }
      }
    }
    bat();
    for (const sd of ['l', 'r']) if (armFront(sd)) arm(sd);
    // ---------- head (realistic proportions) ----------
    seg('chs', 'hed', 0.13, k.skin, 0.12);
    const hw = W(add(J.hed, P(0, 0.0, 0)));
    const Hd = cam.project(hw); if (!Hd) return;
    const hr = 0.155 * Hd.s;
    const lookL = J.look === -1 ? P(-1, 0, 0.15) : P(0, 0, 1);
    const fw = W(add(add(J.hed, P(0, 0.0, 0)), mul(lookL, 0.35)));
    const FP = cam.project(fw);
    const lx = FP ? clamp((FP.x - Hd.x) / (0.35 * Hd.s), -1, 1) : 0;
    const front = FP ? cam.depth(fw) < cam.depth(hw) + 0.02 : true;
    const side = Math.abs(lx), hairC = look.hairCol || '#1c1410', fx = lx * hr * 0.55;
    const ball3 = (x, y, r, col) => { if (r < 2.5) { ctx.fillStyle = col; } else { const gg = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r * 1.05); gg.addColorStop(0, shade(col, 0.22)); gg.addColorStop(0.7, col); gg.addColorStop(1, shade(col, -0.3)); ctx.fillStyle = gg; } ctx.beginPath(); ctx.arc(x, y, Math.max(1, r), 0, 6.283); ctx.fill(); };
    if (hr < 2.5) { ctx.fillStyle = k.helmet ? k.helmetCol : (k.cap && !k.hat) ? k.cap : k.skin; ctx.beginPath(); ctx.arc(Hd.x, Hd.y, Math.max(1.2, hr), 0, 6.283); ctx.fill(); }
    else {
      // head shape: slightly taller than wide
      const face = () => { ctx.beginPath(); ctx.ellipse(Hd.x, Hd.y, hr * 0.9, hr * 1.06, 0, 0, 6.283); };
      if (detail) { ctx.fillStyle = OL; const ow = Math.max(1, hr * 0.09); ctx.beginPath(); ctx.ellipse(Hd.x, Hd.y, hr * 0.9 + ow, hr * 1.06 + ow, 0, 0, 6.283); ctx.fill(); }
      const sg = ctx.createRadialGradient(Hd.x - hr * 0.35 + fx * 0.4, Hd.y - hr * 0.3, hr * 0.15, Hd.x, Hd.y, hr * 1.15);
      sg.addColorStop(0, shade(k.skin, 0.12)); sg.addColorStop(0.75, k.skin); sg.addColorStop(1, shade(k.skin, -0.3));
      ctx.fillStyle = sg; face(); ctx.fill();
      if (!front) {
        if (!k.helmet) { ctx.fillStyle = hairC; ctx.beginPath(); ctx.ellipse(Hd.x, Hd.y - hr * 0.08, hr * 0.9, hr * 0.96, 0, Math.PI * 1.02, Math.PI * -0.02); ctx.ellipse(Hd.x, Hd.y - hr * 0.08, hr * 0.9, hr * 0.96, 0, 0, Math.PI); ctx.fill(); ctx.fillStyle = shade(k.skin, -0.1); ctx.beginPath(); ctx.ellipse(Hd.x, Hd.y + hr * 0.86, hr * 0.42, hr * 0.2, 0, 0, 6.283); ctx.fill(); }
      } else {
        // ears
        if (!k.helmet && side < 0.85) { ctx.fillStyle = shade(k.skin, -0.12); for (const sx2 of [-1, 1]) { ctx.beginPath(); ctx.ellipse(Hd.x + sx2 * hr * 0.88 * (1 - side * 0.5) - fx * 0.3, Hd.y + hr * 0.05, hr * 0.13, hr * 0.22, 0, 0, 6.283); ctx.fill(); } }
        // hair
        if (!k.helmet && !k.cap && !k.hat) {
          ctx.fillStyle = hairC; ctx.beginPath(); ctx.ellipse(Hd.x, Hd.y - hr * 0.32, hr * 0.93, hr * 0.78, 0, Math.PI, 0); ctx.fill();
          ctx.beginPath(); ctx.ellipse(Hd.x - fx * 0.2, Hd.y - hr * 0.38, hr * 0.9, hr * 0.28, 0, 0, Math.PI); ctx.fill();
          if (look.hair === 'spiky') { ctx.beginPath(); ctx.ellipse(Hd.x, Hd.y - hr * 0.82, hr * 0.6, hr * 0.3, 0, 0, 6.283); ctx.fill(); }
        }
        // beard / stubble
        if (look.beard) { ctx.fillStyle = look.beard > 1 ? shade(hairC, 0.05) : 'rgba(30,22,16,0.32)'; ctx.globalAlpha = look.beard > 1 ? 0.85 : 1; ctx.beginPath(); ctx.ellipse(Hd.x + fx * 0.5, Hd.y + hr * 0.4, hr * 0.76 * (1 - side * 0.3), hr * 0.62, 0, 0.1, Math.PI - 0.1); ctx.fill(); ctx.globalAlpha = 1; }
        if (hr > 4) {
          const ey = Hd.y - hr * 0.04, sp = hr * 0.32 * (1 - side * 0.55);
          const eyes = side > 0.75 ? [Math.sign(lx) * sp * 0.4] : [-sp, sp];
          for (const dx of eyes) {
            const ex = Hd.x + fx + dx;
            ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(ex, ey, hr * 0.12, hr * 0.065, 0, 0, 6.283); ctx.fill();
            ctx.fillStyle = '#20140c'; ctx.beginPath(); ctx.arc(ex + lx * hr * 0.04, ey, hr * 0.055, 0, 6.283); ctx.fill();
            ctx.strokeStyle = shade(hairC, 0.1); ctx.lineWidth = Math.max(1, hr * 0.06); ctx.beginPath(); ctx.moveTo(ex - hr * 0.13, ey - hr * 0.16); ctx.quadraticCurveTo(ex, ey - hr * 0.21, ex + hr * 0.13, ey - hr * 0.15); ctx.stroke();
          }
          ctx.strokeStyle = shade(k.skin, -0.35); ctx.lineWidth = Math.max(1, hr * 0.05);
          ctx.beginPath(); ctx.moveTo(Hd.x + fx * 1.25, Hd.y + hr * 0.02); ctx.lineTo(Hd.x + fx * 1.35 + lx * hr * 0.06, Hd.y + hr * 0.24); ctx.lineTo(Hd.x + fx * 1.1, Hd.y + hr * 0.27); ctx.stroke();
          const happy = e.pose === 'celebrate' || e.pose === 'appeal';
          ctx.strokeStyle = happy ? '#5a1a14' : shade(k.skin, -0.45); ctx.lineWidth = Math.max(1, hr * (happy ? 0.09 : 0.055));
          ctx.beginPath(); if (happy) ctx.ellipse(Hd.x + fx, Hd.y + hr * 0.47, hr * 0.2, hr * 0.09, 0, 0, 6.283); else { ctx.moveTo(Hd.x + fx - hr * 0.17, Hd.y + hr * 0.47); ctx.quadraticCurveTo(Hd.x + fx, Hd.y + hr * 0.51, Hd.x + fx + hr * 0.17, Hd.y + hr * 0.46); } ctx.stroke();
        }
      }
      // helmet: shell, peak, grille, neck guard
      if (k.helmet) {
        const hc = k.helmetCol;
        ball3(Hd.x, Hd.y - hr * 0.22, hr * 1.12, hc);
        if (front) {
          ctx.fillStyle = shade(hc, -0.25); ctx.beginPath(); ctx.ellipse(Hd.x + fx * 1.3, Hd.y - hr * 0.22, hr * (0.95 + side * 0.25), hr * 0.17, 0, 0, 6.283); ctx.fill();
          ctx.strokeStyle = '#9aa3ad'; ctx.lineWidth = Math.max(1, hr * 0.075);
          for (const gy of [0.12, 0.38, 0.62]) { ctx.beginPath(); ctx.moveTo(Hd.x - hr * 0.82 + fx * 0.5, Hd.y + hr * gy - hr * 0.08); ctx.quadraticCurveTo(Hd.x + fx * 1.2, Hd.y + hr * (gy + 0.16), Hd.x + hr * 0.82 + fx * 0.5, Hd.y + hr * gy - hr * 0.08); ctx.stroke(); }
          for (const gx of [-0.35, 0, 0.35]) { ctx.beginPath(); ctx.moveTo(Hd.x + fx + gx * hr, Hd.y - hr * 0.05); ctx.lineTo(Hd.x + fx * 1.3 + gx * hr * 0.85, Hd.y + hr * 0.72); ctx.stroke(); }
          ctx.fillStyle = k.trim; ctx.beginPath(); ctx.arc(Hd.x + fx * 0.8, Hd.y - hr * 0.72, hr * 0.13, 0, 6.283); ctx.fill();
        } else { ctx.fillStyle = shade(hc, -0.2); ctx.fillRect(Hd.x - hr * 0.6, Hd.y + hr * 0.45, hr * 1.2, hr * 0.32); }
      } else if (k.hat) { // umpire's wide-brim hat
        ctx.fillStyle = shade(k.hat, -0.12); ctx.beginPath(); ctx.ellipse(Hd.x, Hd.y - hr * 0.58, hr * 1.7, hr * 0.36, 0, 0, 6.283); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.rect(Hd.x - hr * 2, Hd.y - hr * 2.2, hr * 4, hr * 1.62); ctx.clip(); ball3(Hd.x, Hd.y - hr * 0.6, hr * 0.8, k.hat); ctx.restore();
        ctx.fillStyle = '#2b2b33'; ctx.fillRect(Hd.x - hr * 0.8, Hd.y - hr * 0.78, hr * 1.6, hr * 0.15);
      } else if (k.cap) {
        ctx.save(); ctx.beginPath(); ctx.rect(Hd.x - hr * 2, Hd.y - hr * 2, hr * 4, hr * 1.75); ctx.clip(); ball3(Hd.x, Hd.y - hr * 0.2, hr * 0.98, k.cap); ctx.restore();
        if (front) { ctx.fillStyle = shade(k.cap, -0.2); ctx.beginPath(); ctx.ellipse(Hd.x + fx * 1.5, Hd.y - hr * 0.3, hr * (0.7 + side * 0.35), hr * 0.16, 0, 0, 6.283); ctx.fill(); }
        ctx.fillStyle = k.trim; ctx.beginPath(); ctx.arc(Hd.x + fx * 0.7, Hd.y - hr * 0.72, hr * 0.12, 0, 6.283); ctx.fill();
      }
    }
    // umpire's raised index finger for OUT
    if (e.pose === 'ump_out' && (e.pt || 0) > 0.2) {
      const h = wp.rha, tip = W(add(J.rha, P(0, 0.16, 0.01)));
      const A2 = cam.project(h), B2 = cam.project(tip);
      if (A2 && B2) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = OL; ctx.lineWidth = Math.max(2, 0.06 * A2.s); ctx.beginPath(); ctx.moveTo(A2.x, A2.y); ctx.lineTo(B2.x, B2.y); ctx.stroke();
        ctx.strokeStyle = k.skin; ctx.lineWidth = Math.max(1.5, 0.038 * A2.s); ctx.beginPath(); ctx.moveTo(A2.x, A2.y); ctx.lineTo(B2.x, B2.y); ctx.stroke();
        dot(A2, 0.06 * A2.s, k.skin);
      }
    }
    // held ball
    if (J.ball) { const b = cam.project(W(J.ball)); if (b) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(1.5, 0.05 * b.s), 0, 6.283); ctx.fill(); } }
    e._hand = W(J.rha);
  }
  G.drawPerson = drawPerson;

  function drawStumps(ctx, cam, zBase, st, time) {
    const xs = [-0.0815, 0, 0.0815];
    const bt = st && st.broken ? Math.min(1, (time - st.t) * 3) : 0;
    const dirz = st && st.dir ? st.dir : -1;
    xs.forEach((x, i) => {
      const tilt = bt * (0.35 + i * 0.12) * (st && st.sx ? st.sx[i] : 0);
      const top = v(x + tilt * 0.5, 0.71 * (1 - bt * 0.1), zBase + dirz * bt * (0.25 + i * 0.05));
      line3(ctx, cam, v(x, 0, zBase), top, 0, '#f3e6c4', 0.04);
      line3(ctx, cam, v(x, 0.56, zBase), v(top.x * 0.8 + x * 0.2, 0.58, lerp(zBase, top.z, 0.8)), 0, '#c8102e', 0.042);
    });
    if (!st || !st.broken) {
      line3(ctx, cam, v(-0.11, 0.725, zBase), v(0.0, 0.725, zBase), 0, '#ffd166', 0.024);
      line3(ctx, cam, v(0.0, 0.725, zBase), v(0.11, 0.725, zBase), 0, '#ffd166', 0.024);
    } else {
      const tt = Math.min(1.2, time - st.t);
      for (let i = 0; i < 2; i++) {
        const bx = (i ? 0.06 : -0.06) + st.bv[i].x * tt, by = Math.max(0.02, 0.725 + st.bv[i].y * tt - 4.9 * tt * tt), bz = zBase + st.bv[i].z * tt;
        line3(ctx, cam, v(bx - 0.05, by, bz), v(bx + 0.05, by, bz + 0.01), 0, '#ffd166', 0.024);
      }
    }
  }
  G.drawStumps = drawStumps;
})(window.G);
