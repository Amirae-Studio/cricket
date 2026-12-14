'use strict';
/* Willow Kings 2027 — gameplay: physics, batting, bowling, fielding, running, umpiring, DRS, replays, match flow */
window.G = window.G || {};
(function (G) {
  const { v, clamp, lerp, rand, randn, pick, hyp, smooth, angLerp } = G.M;
  const A = G.Audio;
  const UI = () => G.UI;
  const GRAV = 9.81, BR = 0.036, SHW = 0.114, STH = 0.71, KD = 0.0075, RUN_LEN = 17.7;
  const FC = G.FIELD.FC, BOUND = G.FIELD.BOUND;
  const POSES = G.POSES;
  const D2R = Math.PI / 180;

  // extra poses that need game context
  POSES.bat_ns = (t) => { const p = POSES.stand(t, {}); p.rha = v(0.3, 0.92, 0.12); p.bat = { h: p.rha, t: v(0.42, 0.06, 0.32) }; return p; };
  POSES.bat_wait = (t) => { const p = POSES.stand(t, {}); p.rha = v(0.28, 0.95, 0.1); p.lha = v(0.2, 0.98, 0.12); p.bat = { h: p.rha, t: v(0.4, 0.08, 0.36) }; return p; };

  function kitFor(team, pi, role) {
    const P = team.players[pi] || {}, nm = (P.name || '').split(' ');
    const k = { shirt: team.shirt, trim: team.trim, pants: team.helmet, skin: team.skin[(pi * 7 + 3) % team.skin.length], helmetCol: team.helmet, cap: team.helmet, shoe: '#f2f2f2',
      sleeve: team.helmet, chest: team.name.toUpperCase().slice(0, 11), num: P.num, surname: (nm[nm.length - 1] || '').toUpperCase(),
      look: { beard: P.beard, hair: P.hair, hairCol: P.hairCol, w: P.w, h: P.h } };
    if (role === 'bat') { k.pads = true; k.gloves = true; k.helmet = true; }
    if (role === 'keeper') { k.pads = true; k.gloves = true; k.gloveCol = '#e8e8e8'; }
    return k;
  }
  const UMP_KIT = (skin) => ({ shirt: '#e8edf5', trim: '#9aa7bd', pants: '#1c1d24', skin, hat: '#efe9d8', shoe: '#222' });

  const Game = G.Game = {
    phase: 'menu', t: 0, pt: 0, paused: false, timers: [], ents: [], ball: null, match: null, inn: null,
    excite: 0, rec: [], recording: false, replay: null, night: false, aim: { x: 0.18, z: 6.0 }, delivery: null,
    meter: null, camMode: 'main', camPos: null, camTgt: null, banners: [], drsView: null, timeScale: 1,

    init(canvas) {
      this.cam = new G.Camera(); this.stadium = new G.Stadium(); this.canvas = canvas;
      this.camPos = v(0, 4.4, 31); this.camTgt = v(0, 1, 3.5);
      this.menuScene();
    },
    after(sec, fn) { this.timers.push({ t: this.t + sec, fn }); },
    clearTimers() { this.timers = []; },
    runTimers() {
      if (!this.timers.length) return;
      const due = this.timers.filter(x => x.t <= this.t); if (!due.length) return;
      this.timers = this.timers.filter(x => x.t > this.t); due.forEach(x => x.fn());
    },
    setPhase(p) { this.phase = p; this.pt = 0; },
    get D() { return this.match ? G.DIFF[this.match.diff] : G.DIFF.medium; },
    get userBatting() { return !!this.inn && this.inn.batIdx === 0; },
    get userBowling() { return !!this.inn && this.inn.bowlIdx === 0; },

    // ------------------------------------------------ menu backdrop
    menuScene() {
      this.setPhase('menu'); this.inn = null; this.ball = null;
      const t1 = G.TEAMS[0], t2 = G.TEAMS[1];
      this.ents = [];
      const s = this.ent('striker', kitFor(t1, 0, 'bat'), 0.38, 0.95, -Math.PI / 2, 'bat_stance'); s.pp = { tap: true };
      this.ents.push(s);
      this.ents.push(this.ent('ns', kitFor(t1, 1, 'bat'), 1.25, 19.6, Math.PI, 'bat_ns'));
      this.ents.push(this.ent('keeper', kitFor(t2, 4, 'keeper'), -0.4, -12.5, 0, 'keeper'));
      this.ents.push(this.ent('ump', UMP_KIT('#c99a78'), 0.75, 22, Math.PI, 'ump_stand'));
      G.FIELDS.pace.balanced.forEach((f, i) => { const e = this.ent('f', kitFor(t2, i + 2, 'f'), -Math.sin(f.a * D2R) * f.d, Math.cos(f.a * D2R) * f.d, 0, 'ready'); this.faceTo(e, 0, 1); this.ents.push(e); });
      this.camMode = 'orbit';
    },

    ent(role, kit, x, z, face, pose) { return { role, kit, x, z, y: 0, face, pose, pt: Math.random() * 3, pp: {}, prate: 1, pmax: 0, spd: 7, react: 0.3, bx: x, bz: z, mirror: false }; },
    setPose(e, pose, pp, rate, pmax) { if (e.pose !== pose) { e.pose = pose; e.pt = 0; } e.pp = pp || e.pp || {}; e.prate = rate || 1; e.pmax = pmax || 0; },
    faceTo(e, x, z, k = 1) { const a = Math.atan2(x - e.x, z - e.z); e.face = angLerp(e.face, a, k); },
    // ball is dead: nobody keeps running on the spot. Fielders stroll back towards their spot, everyone else stands still.
    settlePlayers(dt) {
      if (this.phase === 'appeal' || this.phase === 'signal') { // let appeals / the umpire signal play out, only stop leg-running
        for (const e of this.ents) if (!e.walkOff && (e.pose === 'run' || e.pose === 'walk')) this.setPose(e, e.role === 'f' ? 'ready' : 'stand');
        return;
      }
      const b = this.ball, lookX = b ? b.p.x : 0, lookZ = b ? b.p.z : 10;
      for (const e of this.ents) {
        if (e.walkOff || e.role === 'ump') continue;
        const moving = e.pose === 'run' || e.pose === 'walk' || e.pose === 'dive' || e.pose === 'bat_dive' || e.pose === 'throw' || e.pose === 'pickup';
        if (e.role === 'f' && e.bx !== undefined) {
          const far = hyp(e.bx - e.x, e.bz - e.z) > 1.5;
          if (far && !(b && b.holder === e && this.t - (e._heldT || 0) < 0.6)) { if (this.moveTo(e, e.bx, e.bz, 1.7, dt, 'walk')) this.setPose(e, 'ready'); }
          else if (moving) { this.setPose(e, 'ready'); this.faceTo(e, lookX, lookZ, 0.3); }
        } else if (moving) {
          this.setPose(e, e.role === 'keeper' ? 'keeper' : e.role === 'ns' || e.role === 'striker' ? 'stand' : 'stand', e.carryBat ? { bat: true } : {});
          e.prate = 1;
        }
      }
    },
    moveTo(e, tx, tz, spd, dt, pose = 'run') {
      const dx = tx - e.x, dz = tz - e.z, d = hyp(dx, dz);
      if (d < 0.06) return true;
      const st = Math.min(d, spd * dt); e.x += dx / d * st; e.z += dz / d * st;
      e.face = angLerp(e.face, Math.atan2(dx, dz), Math.min(1, dt * 12));
      if (e.pose !== pose) { e.pose = pose; e.pt = 0; }
      e.pp = { s: clamp(spd / 7, 0.35, 1), bat: e.carryBat }; e.prate = pose === 'walk' ? 0.25 + spd * 0.3 : 3 + spd * 1.2; e.pmax = 0;
      return d - st < 0.06;
    },

    // ------------------------------------------------ match setup
    newMatch(cfg) {
      this.clearTimers(); this.inn = null; this.replay = null; this.tutHold = false; this.waitReady = false; this.drsView = null; this.ball = null; this.paused = false; this.recording = false;
      UI().showBowlPanel(false); UI().showBatPad(false); UI().hideTransient(); UI().replayTag(false);
      const mk = id => ({ def: G.TEAMS.find(t => t.id === id) });
      this.match = { teams: [mk(cfg.user), mk(cfg.opp)], overs: cfg.practice ? 99 : cfg.overs, diff: cfg.diff, inns: [], cur: -1, done: false, toss: null };
      if (cfg.practice) this.match.practice = { stage: 'bat', n: 0, N: 6 };
      this.night = false;
    },
    afterToss(userBatsFirst) {
      this.startInnings(userBatsFirst ? 0 : 1);
    },
    startInnings(batIdx) {
      const m = this.match, bt = m.teams[batIdx].def, bw = m.teams[1 - batIdx].def;
      const inn = {
        batIdx, bowlIdx: 1 - batIdx, runs: 0, wkts: 0, balls: 0, extras: 0,
        bats: bt.players.map(p => ({ p, runs: 0, balls: 0, f4: 0, f6: 0, out: false, how: 'not out', batted: false })),
        bowls: bw.players.map(p => ({ p, balls: 0, runs: 0, wk: 0, maidens: 0 })),
        atA: 0, atB: 1, next: 2, bowler: -1, lastBowler: -1, overRuns: 0, overLog: [], freeHit: false,
        reviews: { bat: 2, bowl: 2 }, fieldStyle: { pace: 'balanced', spin: 'balanced' }, field: { pace: G.FIELDS.pace.balanced.map(f => ({ ...f })), spin: G.FIELDS.spin.balanced.map(f => ({ ...f })) },
        target: m.inns.length && !m.practice ? m.inns[0].runs + 1 : null, fow: [], partnership: 0
      };
      inn.bats[0].batted = inn.bats[1].batted = true;
      m.inns.push(inn); m.cur = m.inns.length - 1; this.inn = inn;
      this.night = m.cur === 1 && !m.practice;
      UI().showHUD(true); UI().practiceTag();
      if (m.practice) UI().banner(m.practice.stage === 'bowl' ? 'BOWLING NETS' : 'BATTING NETS', 'info', 2.0);
      else UI().banner(m.cur === 0 ? `${bt.name} to bat` : `${bt.name} need ${inn.target} to win`, 'info', 2.0);
      this.after(1.6, () => this.startBall());
      this.setPhase('wait'); this.camMode = 'main';
      this.setupPreview();
    },
    setupPreview() { // stage entities while waiting
      const inn = this.inn; if (inn.bowler < 0) { const list = this.eligibleBowlers(); inn.bowler = list.length ? list[0] : 7; inn._tmpBowler = true; }
      this.setupBall();
      if (inn._tmpBowler) { inn.bowler = -1; inn._tmpBowler = false; }
    },
    maxOvers() { return Math.max(1, Math.ceil(this.match.overs / 5)); },
    eligibleBowlers() {
      const inn = this.inn, mx = this.maxOvers();
      let list = inn.bowls.map((b, i) => i).filter(i => inn.bowls[i].p.bowl && Math.floor(inn.bowls[i].balls / 6) < mx && i !== inn.lastBowler);
      if (!list.length) list = inn.bowls.map((b, i) => i).filter(i => inn.bowls[i].p.bowl && i !== inn.lastBowler);
      return list.sort((a, b) => inn.bowls[b].p.bowlSkill - inn.bowls[a].p.bowlSkill);
    },
    aiPickBowler() {
      const inn = this.inn, list = this.eligibleBowlers(), over = Math.floor(inn.balls / 6), death = over >= this.match.overs - 2;
      const score = i => { const p = inn.bowls[i].p; return p.bowlSkill + rand(0, 14) + (death && (p.bowl === 'fast') ? 10 : 0) + (over < 2 && !G.isSpinType(p.bowl) ? 8 : 0) - inn.bowls[i].runs * 0.15; };
      list.sort((a, b) => score(b) - score(a));
      return list[0];
    },
    get bowlKind() { const b = this.inn.bowls[this.inn.bowler].p.bowl; return G.isSpinType(b) ? 'spin' : 'pace'; },
    currentField() { return this.inn.field[this.bowlKind]; },
    setFieldStyle(style) { const k = this.bowlKind; this.inn.fieldStyle[k] = style; this.inn.field[k] = G.FIELDS[k][style].map(f => ({ ...f })); this.placeFielders(); },
    aiField() {
      const inn = this.inn, k = this.bowlKind, over = Math.floor(inn.balls / 6), total = this.match.overs;
      let style = 'balanced';
      const rr = inn.balls ? inn.runs / inn.balls * 6 : 0;
      const frac = over / total;
      if (total >= 5 && frac < 0.3 && inn.wkts < 3) style = 'attacking';
      else if (total < 5 && over === 0 && inn.wkts < 2 && Math.random() < 0.3) style = 'attacking';
      if ((total >= 3 && frac >= 0.8) || rr > 11) style = 'defensive';
      if (inn.target && (inn.target - inn.runs) <= 6) style = 'defensive';
      if (inn.fieldStyle[k] !== style) { inn.fieldStyle[k] = style; inn.field[k] = G.FIELDS[k][style].map(f => ({ ...f })); }
    },

    // ------------------------------------------------ per-ball setup
    setupBall() {
      const inn = this.inn, m = this.match, bt = m.teams[inn.batIdx].def, bw = m.teams[inn.bowlIdx].def;
      const sP = bt.players[inn.atA], nP = bt.players[inn.atB], bP = bw.players[inn.bowler];
      this.hand = sP.hand; this.btDef = bt; this.bwDef = bw;
      const kind = bP.bowl; this.isSpin = G.isSpinType(kind); this.bowlType = kind; this.arm = bP.arm || 1;
      const ents = [];
      const st = this.striker = this.ent('striker', kitFor(bt, inn.atA, 'bat'), this.hand * 0.38, 0.95, -this.hand * Math.PI / 2, 'bat_stance');
      st.mirror = this.hand < 0; st.bi = inn.atA; st.pp = { tap: true }; st.carryBat = true;
      const ns = this.nonStriker = this.ent('ns', kitFor(bt, inn.atB, 'bat'), 1.7 * (bP.arm || 1), 20.3, Math.PI, 'bat_ns'); ns.bi = inn.atB; ns.mirror = nP.hand < 0; ns.carryBat = true;
      const runLen = kind === 'fast' ? 13 : kind === 'medium' ? 10 : 4.5;
      const bo = this.bowler = this.ent('bowler', kitFor(bw, inn.bowler, 'f'), -0.62 * this.arm, 19.35 + runLen, Math.PI, 'stand'); bo.mirror = this.arm < 0; bo.spd = kind === 'fast' ? 7.6 : kind === 'medium' ? 6.6 : 4.2; bo.react = 0.45;
      let wk = bw.players.findIndex(p => p.role === 'WK'); if (wk < 0) wk = 4;
      const kz = this.isSpin ? -0.85 : -12.5;
      const ke = this.keeper = this.ent('keeper', kitFor(bw, wk, 'keeper'), -this.hand * (this.isSpin ? 0.3 : 0.5), kz, 0, 'keeper'); ke.spd = 6.2; ke.react = 0.12; ke.isKeeper = true;
      if (this.isSpin) ke.kit.helmet = true;
      ents.push(st, ns, bo, ke);
      this.fielders = [];
      const others = bw.players.map((p, i) => i).filter(i => i !== inn.bowler && i !== wk);
      const field = this.currentField();
      field.forEach((f, i) => {
        const pi = others[i % others.length];
        const e = this.ent('f', kitFor(bw, pi, 'f'), 0, 0, 0, 'ready'); e.pi = pi; e.slot = i; e.posName = f.n;
        e.spd = rand(6.6, 7.4); this.fielders.push(e); ents.push(e);
      });
      this.placeFielders();
      this.umpire = this.ent('ump', UMP_KIT('#c99a78'), 0.75 * (bP.arm || 1), 22.0, Math.PI, 'ump_stand');
      this.legUmp = this.ent('ump', UMP_KIT('#7a4d33'), this.hand * 22, 1.0, -this.hand * Math.PI / 2, 'ump_stand');
      ents.push(this.umpire, this.legUmp);
      this.ents = ents;
      this.stumpsA = { broken: false }; this.stumpsB = { broken: false };
      this.ball = null;
    },
    fielderXZ(f) { const a = f.a * D2R; let x = -this.hand * Math.sin(a) * f.d, z = Math.cos(a) * f.d; const dd = hyp(x - FC.x, z - FC.z); if (dd > BOUND - 3) { const k = (BOUND - 3) / dd; x = FC.x + (x - FC.x) * k; z = FC.z + (z - FC.z) * k; } return { x, z }; },
    placeFielders() {
      if (!this.fielders) return;
      const field = this.currentField();
      this.fielders.forEach((e, i) => { const f = field[i]; const p = this.fielderXZ(f); e.x = e.bx = p.x; e.z = e.bz = p.z; e.posName = f.n; this.faceTo(e, 0, 1.5); this.setPose(e, 'ready'); });
    },

    // ------------------------------------------------ ball flow
    startBall() {
      const inn = this.inn;
      this.clearTimers();
      this.ballFinished = false; this.swing = null; this.aiSwing = null; this.aiPredX = undefined; this.insideEdge = false; this.replanAt = 0; this.recStopAt = 0; this.nearEdge = false; this.ballWide = false; this.ballNB = false; this.appeal = null;
      this.run = { active: false, prog: 0, done: 0, queued: false, fromA: inn.atA, fromB: inn.atB };
      this.shuffle = 0; this.waitReady = false; this.tutHold = false; UI().showReady(false); UI().practiceTag(); UI().timingBar(null);
      this.chaser = null; this.backup = null; this.hitTime = 0; this.boundaryLikely = false; this.rec = []; this.recording = false; this.replay = null; this.drsView = null;
      UI().hideTransient();
      if (inn.bowler < 0) {
        this.setPhase('selectBowler');
        if (this.userBowling) { UI().selectBowler(this.eligibleBowlers(), i => { inn.bowler = i; this.startBall(); }); return; }
        inn.bowler = this.aiPickBowler();
        const p = inn.bowls[inn.bowler].p; UI().toast(`${p.name} (${G.BOWL_NAME[p.bowl]}) to bowl`);
      }
      if (!this.userBowling) this.aiField();
      this.setupBall();
      this.setPhase('preBall'); this.camMode = 'main';
      UI().updateScore();
      if (inn.freeHit) UI().banner('FREE HIT', 'free', 1.4);
      if (this.userBowling) { UI().showBowlPanel(true); this.delivery = this.delivery && G.DELIVERIES[this.bowlType].find(d => d.id === this.delivery.id) || G.DELIVERIES[this.bowlType][0]; UI().setDeliveries(G.DELIVERIES[this.bowlType], this.delivery.id); }
      else if (this.userBatting) { this.waitReady = true; UI().showReady(true); UI().tutEvent('preBall'); }
      else { this.after(rand(0.9, 1.3), () => { this.aiChooseDelivery(); this.startRunup(); }); }
      if (this.userBatting) UI().showBatPad(true, false); else UI().showBatPad(false);
    },
    // the user takes as long as they like to aim and pick a shot, then taps READY
    batterReady() {
      if (!this.waitReady || this.phase !== 'preBall') return;
      this.waitReady = false; UI().showReady(false); A.click();
      this.after(0.7, () => { this.aiChooseDelivery(); this.startRunup(); });
    },
    aiChooseDelivery() {
      const list = G.DELIVERIES[this.bowlType], D = this.D, inn = this.inn, hand = this.hand;
      const over = Math.floor(inn.balls / 6), death = over >= this.match.overs - 2 && this.match.overs > 2;
      let w = list.map(d => d.id === 'normal' || d.id === 'offbreak' || d.id === 'legbreak' ? 4 : 1.4);
      list.forEach((d, i) => { if (d.id === 'yorker' && death) w[i] = 4; if (d.id === 'bouncer') w[i] = death ? 1.2 : 1.0; });
      let s = w.reduce((a, b) => a + b, 0) * Math.random(), k = 0; while (s > w[k]) { s -= w[k]; k++; }
      const del = list[Math.min(k, list.length - 1)];
      let line = rand(0.02, 0.32); if (Math.random() < 0.4) line = rand(-0.12, 0.1);
      let len = this.isSpin ? rand(3.2, 5.6) : rand(4.6, 7.6);
      if (Math.random() < (this.match.diff === 'easy' ? 0.18 : this.match.diff === 'medium' ? 0.08 : 0.03)) { // loose ball
        const r = Math.random(); if (r < 0.35) len = rand(8.5, 10); else if (r < 0.6) len = rand(0.0, 1.0); else line = rand(0.5, 0.75);
      }
      const P = this.match.practice;
      if (P) { // tutorial: easy full balls first, a short one for the back-foot lesson
        line = rand(0.05, 0.22); len = P.n === 4 ? (this.isSpin ? 7.5 : 9.2) : this.isSpin ? rand(2.6, 3.6) : rand(3.4, 5.0);
      }
      const err = P ? { x: 0, z: 0 } : { x: randn() * D.aiAcc * 0.6, z: randn() * D.aiAcc * 2.2 };
      this.delivery = del;
      this.pendingDel = { del, target: { x: -hand * line - (del.turn || 0) * 0.22, z: len }, err, quality: 1 - D.aiAcc, nb: Math.random() < 0.018 };
    },
    startRunup() {
      this.setPhase('runup'); this.recording = true; this.rec = []; this.released = false;
      const bo = this.bowler; this.setPose(bo, 'bowl_run');
      if (this.userBowling) {
        UI().showBowlPanel(false);
        // arc meter: fills once from 0 to 1 during the run-up; best release 0.72-0.86, the red end = no-ball
        this.meter = { val: 0, locked: null, rate: 0.36 * this.D.meter, t0: this.t };
        UI().showMeter(true);
      }
      if (this.userBatting) UI().showBatPad(true, true);
      A.whoosh();
    },
    userBowlPress() {
      if (!this.userBowling) return;
      if (this.phase === 'preBall') this.startRunup(); else if (this.phase === 'runup') this.userLockMeter();
    },
    setAimFromScreen(sx, sy) {
      if (!(this.phase === 'preBall' && this.userBowling)) return false;
      const g = this.cam.groundAt(sx, sy); if (!g) return false;
      this.aim = { x: clamp(g.x, -1.6, 1.6), z: clamp(g.z, 0.3, 12) }; return true;
    },
    setDelivery(id) { const d = G.DELIVERIES[this.bowlType].find(x => x.id === id); if (d) this.delivery = d; },
    userLockMeter() { if (this.meter && this.meter.locked === null) { this.meter.locked = this.meter.val; A.click(); } },
    updRunup(dt) {
      const bo = this.bowler, dd = this.isSpin ? 0.62 : 0.55;
      if (this.meter && this.meter.locked === null) this.meter.val = Math.min(1, this.meter.val + this.meter.rate * dt);
      if (this.meter) UI().setMeter(this.meter.locked !== null ? this.meter.locked : this.meter.val, this.meter.locked !== null);
      if (bo.pose !== 'bowl_deliver') {
        if (bo.z > 19.5) { this.moveTo(bo, -0.62 * this.arm, 19.3, bo.spd, dt, 'bowl_run'); bo.face = Math.PI; }
        else { this.setPose(bo, 'bowl_deliver', {}, 1 / dd, 1); }
      } else {
        bo.z -= dt * (this.isSpin ? 0.8 : 2.2);
        if (!this.released && bo.pt >= 0.62) this.release();
      }
      // fielders walk in
      for (const f of this.fielders) { if (f.d0 === undefined) f.d0 = 0; const k = Math.min(1, this.pt / 1.5); const dx = -f.bx, dz = 1 - f.bz, dl = hyp(dx, dz) || 1; f.x = f.bx + dx / dl * k * 1.2; f.z = f.bz + dz / dl * k * 1.2; this.setPose(f, k < 1 ? 'walk' : 'ready'); f.prate = 1; }
      if (this.isSpin) this.setPose(this.keeper, 'keeper', { up: 0 });
    },
    release() {
      this.released = true;
      let pd;
      if (this.userBowling) {
        const f = this.meter ? (this.meter.locked !== null ? this.meter.locked : this.meter.val) : 0.4;
        const m = f >= 0.97 ? 1 : clamp((f - 0.79) * 2.6, -0.92, 0.92), am = Math.abs(m);
        const del = this.delivery;
        pd = { del, target: { x: this.aim.x, z: this.aim.z }, err: { x: m * 0.42 + randn() * 0.03, z: am * rand(-1.5, 1.5) + randn() * 0.08 }, quality: am < 0.1 ? 1.15 : am < 0.3 ? 1.0 : 0.8, nb: am > 0.93 };
        UI().showMeter(false);
        const lbl = am < 0.1 ? 'PERFECT RELEASE' : am < 0.3 ? 'GOOD' : am > 0.93 ? 'OVERSTEPPED!' : 'LOOSE';
        UI().timing(lbl, am < 0.3 ? 'good' : 'bad');
        this.meter = null;
      } else pd = this.pendingDel;
      this.ballNB = !!pd.nb;
      const bo = this.bowler, bP = this.inn.bowls[this.inn.bowler].p, D = this.D, hand = this.hand;
      const del = pd.del; const skill = bP.bowlSkill / 100;
      let speed = G.BOWL_SPEED[bP.bowl] * del.speed * (0.9 + skill * 0.12) * (this.userBowling ? 1 : D.aiSpeed) * rand(0.98, 1.02);
      const rel = v(bo.x + 0.24 * this.arm, this.isSpin ? 2.05 : 2.2, bo.z - 0.4);
      let tx = pd.target.x + pd.err.x, tz = pd.target.z + pd.err.z;
      if (del.length) tz = del.length + pd.err.z * 0.35 + randn() * 0.15;
      if (del.loop) speed *= 0.97;
      tz = clamp(tz, -1.0, 13); tx = clamp(tx, -2.2, 2.2);
      const dx = tx - rel.x, dz = tz - rel.z, horiz = Math.abs(dz);
      const T = horiz / speed;
      const q = pd.quality || 1;
      const ax = (del.swing || 0) * 4.6 * hand * (0.6 + skill * 0.5) * q * (this.night ? 1.15 : 1);
      const vx = (dx - 0.5 * ax * T * T) / T;
      const vy = (BR - rel.y + 0.5 * GRAV * T * T) / T;
      let turn = (del.turn || 0) * (0.55 + skill * 0.55) * q;
      if (!this.isSpin) turn += randn() * 0.35 * (this.inn.balls < 30 ? 1.2 : 0.8);
      const b = this.ball = {
        p: { ...rel }, v: v(vx, vy, dz / T), ax, turn, e: (this.isSpin ? 0.62 : 0.72) * (del.bounce || 1), bounced: false, state: 'delivery', t: 0,
        speed, kph: Math.round(speed * 3.6 * (0.97 + Math.random() * 0.02)), target: { x: tx, z: tz }, pitch: null, trail: [], air: true, del
      };
      UI().speed(b.kph, del.label);
      if (this.ballNB) { UI().toast('NO BALL!', 'warn'); }
      this.setPhase('delivery');
      if (!this.userBatting) this.aiBat();
    },
    stepDelivery(b, dt) {
      if (!b.bounced) b.v.x += b.ax * dt;
      b.v.y -= GRAV * dt;
      b.p.x += b.v.x * dt; b.p.y += b.v.y * dt; b.p.z += b.v.z * dt; b.t += dt;
      if (b.p.y < BR && b.v.y < 0) {
        b.p.y = BR;
        if (!b.bounced) { b.bounced = true; b.pitch = { x: b.p.x, z: b.p.z }; b.v.y = -b.v.y * b.e; b.v.x += b.turn; b.v.z *= this.isSpin ? 0.9 : 0.93; if (!b.sim) A.bounce(); }
        else { b.v.y = -b.v.y * 0.45; b.v.x *= 0.85; b.v.z *= 0.85; }
      }
    },
    cloneBall(b) { return { ...b, p: { ...b.p }, v: { ...b.v }, sim: true }; },
    predictAt(b, zPlane, naive) {
      const c = this.cloneBall(b); if (naive) { c.turn = 0; c.ax = 0; }
      for (let i = 0; i < 2000 && c.p.z > zPlane; i++) this.stepDelivery(c, 1 / 240);
      return c;
    },

    // --- batting (user) ---
    // move the batter across the crease before the ball is bowled (world metres, + = towards x+)
    moveBatsman(dx) {
      if (!this.userBatting || !this.striker || this.swing) return;
      if (!(this.phase === 'preBall' || (this.phase === 'runup' && !this.released) || this.phase === 'delivery')) return;
      this.shuffle = clamp((this.shuffle || 0) + dx, -0.5, 0.5);
      this.striker.x = this.hand * 0.38 + this.shuffle; this.striker.bx = this.striker.x;
    },
    // pro controls: mode (push / stroke / loft) + foot (front / back / special) + joystick direction
    userProShot(foot) {
      if (!this.userBatting || this.swing || !this.ball) return;
      if (this.phase !== 'delivery' && !(this.phase === 'runup' && this.released)) return;
      const b = this.ball, hand = this.hand, mode = this.batMode || 'stroke', loft = mode === 'loft', sh = this.shuffle || 0;
      const at = this.predictAt(b, foot === 'back' ? 1.05 : 1.6, false); const off = -(at.p.x - sh) * hand, y = at.p.y;
      let dir = this.aimDir;
      if (foot === 'special') {
        if (dir !== null && dir !== undefined && dir > 25) return this.userShot('sweep', clamp(dir, 60, 130), loft, 1);
        return this.userShot('sweep', dir === null || dir === undefined ? -75 : clamp(dir, -140, -20), loft, 1);
      }
      if (mode === 'push' && (dir === null || dir === undefined)) return this.userShot('defend', 5, false, 1);
      if (dir === null || dir === undefined) dir = y > 1.15 ? (off > 0.4 ? 95 : -80) : off > 0.45 ? 35 : off < -0.05 ? -35 : 4;
      const a = Math.abs(dir); let kind;
      if (foot === 'back') kind = a <= 50 ? 'punch' : dir > 0 ? 'cut' : 'pull';
      else kind = a <= 62 ? (loft ? 'loft' : dir < -14 ? 'flick' : 'drive') : dir > 0 ? (loft ? 'loft' : 'drive') : 'flick';
      this.userShot(kind, clamp(dir, -150, 150), loft, mode === 'push' ? 0.55 : 1);
    },
    // easy controls: HIT / LOFT only; front or back foot is chosen from the ball's height
    userEasyShot(loft) {
      if (!this.userBatting || this.swing || !this.ball) return;
      if (this.phase !== 'delivery' && !(this.phase === 'runup' && this.released)) return;
      const y = this.predictAt(this.ball, 1.4, false).p.y;
      const keep = this.batMode; this.batMode = loft ? 'loft' : 'stroke';
      this.userProShot(y > 1.0 ? 'back' : 'front'); this.batMode = keep;
    },
    userShot(kind, dir, loft, power) {
      if (!this.userBatting) return;
      if (this.swing) return;
      if (this.phase === 'play' && kind === 'run') return;
      if (this.phase !== 'delivery' && this.phase !== 'runup') return;
      if (this.phase === 'runup') { if (!this.released) return; }
      const b = this.ball; if (!b) return;
      this.beginSwing({ kind, dir, loft, power: power || 1, at: b.t + 0.18 });
    },
    beginSwing(s) {
      this.swing = s;
      const st = this.striker;
      if (s.kind === 'leave') { this.setPose(st, 'bat_leave', {}, 1, 1); return; }
      this.setPose(st, 'bat_shot', { dir: s.dir, loft: s.loft, kind: s.kind }, 1 / 0.43, 1.0);
    },
    aiBat() {
      const b = this.ball, inn = this.inn, D = this.D, hand = this.hand;
      const p = inn.bats[inn.atA].p; const skill = p.bat / 100;
      const readProb = 0.55 + skill * 0.4 - (this.match.diff === 'easy' ? 0.15 : 0) + (this.match.diff === 'hard' ? 0.08 : 0);
      const naive = Math.random() > readProb;
      const at = this.predictAt(b, 1.6, naive);
      this.aiPredX = at.p.x;
      const off = -at.p.x * hand, y = at.p.y;
      // aggression
      let ag = D.aiAggro * (0.7 + skill * 0.5);
      const ballsLeft = this.match.overs * 6 - inn.balls;
      if (inn.target) { const need = inn.target - inn.runs; const rrr = need / Math.max(1, ballsLeft) * 6; ag *= clamp(rrr / 8, 0.55, 1.7); }
      else { const over = inn.balls / 6; ag *= over > this.match.overs * 0.75 ? 1.35 : over < 1 ? 0.75 : 1; }
      if (inn.wkts >= 7) ag *= 0.8;
      const r = Math.random();
      let s;
      const loft = Math.random() < clamp((ag - 0.6) * 0.55, 0, 0.75);
      if (off > 0.78 && r < 0.75 - ag * 0.25) s = { kind: 'leave' };
      else if (y > 1.2) s = off > 0.45 ? { kind: 'cut', dir: 95 } : { kind: 'pull', dir: -80 + rand(-15, 15), loft: loft && Math.random() < 0.5 };
      else if (y < 0.28 && at.bounced && at.pitch && at.pitch.z < 1.6) s = Math.random() < 0.5 ? { kind: 'defend', dir: 5 } : { kind: 'flick', dir: -35 };
      else if (!at.bounced && y < 1.0) s = loft ? { kind: 'loft', dir: off > 0.2 ? 40 : -30, loft: true } : { kind: 'drive', dir: off > 0.3 ? 35 : off > -0.05 ? 5 : -35 };
      else if (y > 0.95 && off > 0.35) s = { kind: 'cut', dir: 100 };
      else {
        if (!loft && r < 0.26 / ag) s = { kind: 'defend', dir: rand(-10, 20) };
        else if (off > 0.4) s = loft ? { kind: 'loft', dir: rand(30, 55), loft: true } : { kind: 'drive', dir: rand(30, 60) };
        else if (off > 0.05) s = loft ? { kind: 'loft', dir: rand(-8, 12), loft: true } : { kind: 'drive', dir: rand(-6, 14) };
        else s = loft ? { kind: 'loft', dir: rand(-60, -35), loft: true } : { kind: 'flick', dir: rand(-55, -25) };
        if (this.isSpin && Math.random() < 0.12 && off < 0.4) s = { kind: 'sweep', dir: -75 };
      }
      if (s.kind === 'leave') { this.aiLeaveAt = at.t * 0.55; this.aiSwing = { kind: 'leave', at: at.t * 0.55 }; return; }
      const cz = (s.kind === 'pull' || s.kind === 'cut') ? 1.05 : s.kind === 'sweep' ? 1.7 : 1.6;
      const atc = this.predictAt(b, cz, false);
      const sigma = D.aiBatSigma * (1.5 - skill * 0.6);
      s.at = atc.t + randn() * sigma;
      this.aiSwing = s;
    },
    contactZ(kind) { return (kind === 'pull' || kind === 'cut' || kind === 'punch') ? 1.05 : kind === 'sweep' ? 1.7 : 1.6; },
    resolveSwing(lateErr) {
      const b = this.ball, s = this.swing, hand = this.hand, D = this.D;
      if (s.kind === 'leave') return 'miss';
      const cz = this.contactZ(s.kind);
      const vz = Math.max(6, -b.v.z);
      const late = lateErr !== null && lateErr !== undefined;
      const timeErr = late ? lateErr : (b.p.z - cz) / vz; // + = early, - = late
      const off = -(b.p.x - (this.userBatting ? this.shuffle || 0 : 0)) * hand, y = b.p.y;
      const window = 0.1 * (this.userBatting ? D.window : 1.0);
      if (this.userBatting && s.kind !== 'leave') UI().timingBar(timeErr / (window * 2.2));
      if (late && b.p.z < cz - 0.05) b.p.z = cz - 0.05;
      const lbl = (txt, cls) => { if (this.userBatting) UI().timing(txt, cls); };
      s.timeErr = timeErr;
      if (!late && b.p.z < 0.25) { lbl('TOO LATE', 'bad'); s.result = 'miss'; return 'miss'; }
      if (timeErr > 0.32) { lbl('TOO EARLY', 'bad'); s.result = 'miss'; return 'miss'; }
      const yMax = (s.kind === 'pull') ? 2.15 : 1.85;
      if (off < -0.62 || off > 1.22 || y > yMax) {
        if (off > 0.9 && off < 1.35 && Math.abs(timeErr) < window * 1.6 && y < 1.6) { this.nearEdge = Math.random() < 0.5; }
        lbl(off > 1.22 ? 'PLAY & MISS' : 'MISSED', 'bad'); s.result = 'miss'; return 'miss';
      }
      let mm = 0;
      const k = s.kind;
      if (k === 'pull') { if (y < 0.55) mm += 0.45; if (off > 0.75) mm += 0.2; }
      if (k === 'cut') { if (off < 0.15) mm += 0.55; if (y < 0.25) mm += 0.3; }
      if (k === 'drive' || k === 'loft') { if (y > 1.25) mm += 0.45; if (s.dir > 25 && off < -0.15) mm += 0.35; if (s.dir < -20 && off > 0.45) mm += 0.4; }
      if (k === 'loft' && y < 0.14) mm += 0.25;
      if (y < 0.2 && k !== 'defend' && b.bounced && b.pitch && b.pitch.z < 2.2) mm += 0.32; // yorker at the toes
      if (k === 'flick') { if (off > 0.5) mm += 0.45; }
      if (k === 'punch') { if (y < 0.45) mm += 0.4; if (off < -0.3) mm += 0.2; }
      if (k === 'sweep') { if (y > 0.8) mm += 0.5; if (b.speed > 30) mm += 0.4; }
      // late movement (swing / seam / spin) can beat the bat; AI batters can also misread the delivery
      mm += (Math.abs(b.turn || 0) * 0.12 + Math.abs(b.ax || 0) * 0.02) * Math.random();
      if (!this.userBatting && this.aiPredX !== undefined) mm += clamp(Math.abs(b.p.x - this.aiPredX) * 1.8 - 0.05, 0, 0.7);
      const skill = this.inn.bats[this.inn.atA].p.bat / 100;
      let q = 1 - Math.abs(timeErr) / window - mm + randn() * 0.05 + (skill - 0.75) * 0.25;
      if (k === 'defend') {
        if (Math.abs(timeErr) < window * 1.8 && mm < 0.4) { this.launchHit('defend', 0.6, timeErr); lbl('DEFENDED', 'ok'); return 'hit'; }
        q = Math.min(q, -0.1);
      }
      if (q > 0.12) {
        const qq = clamp(q, 0, 1);
        lbl(Math.abs(timeErr) < window * 0.3 && mm < 0.1 ? 'PERFECT!' : Math.abs(timeErr) < window * 0.65 ? 'GOOD' : timeErr > 0 ? 'EARLY' : 'LATE', Math.abs(timeErr) < window * 0.65 ? 'good' : 'ok');
        this.launchHit(k, qq, timeErr, mm);
        return 'hit';
      }
      if (q > -0.7 && Math.random() < 0.55) {
        const top = mm > 0.3 && y > 0.9 && Math.random() < 0.6;
        lbl(top ? 'TOP EDGE!' : 'EDGED!', 'bad');
        this.launchEdge(top, off);
        return 'hit';
      }
      if (Math.abs(timeErr) < window * 2 && off > 0.05 && off < 1.0) this.nearEdge = Math.random() < 0.45;
      lbl(timeErr > 0 ? 'EARLY - MISSED' : 'LATE - MISSED', 'bad'); s.result = 'miss'; return 'miss';
    },
    worldDir(aDeg) { const a = aDeg * D2R; return { x: Math.sin(a) * -this.hand, z: Math.cos(a) }; },
    launchHit(kind, q, timeErr, mm = 0) {
      const b = this.ball, s = this.swing;
      let a = (s.dir || 0) - timeErr * 230 + randn() * 7 * (1 - q);
      let spd, elev;
      const paceBonus = clamp((b.speed - 25) * 0.12, 0, 1.6);
      if (kind === 'defend') { spd = rand(2.5, 6); elev = rand(-8, 2); a = (s.dir || 0) + randn() * 18; }
      else if (s.loft || kind === 'loft') { spd = 21.5 + 14 * q + paceBonus; elev = lerp(46, 29, q) + rand(-4, 4); }
      else if (kind === 'pull' || kind === 'cut') { spd = 19 + 14 * q + paceBonus; elev = (b.p.y > 1.35 && q < 0.5) ? rand(10, 26) : rand(-3, 5); if (s.loft) elev = rand(22, 32); }
      else if (kind === 'sweep') { spd = 16 + 13 * q; elev = q < 0.3 ? rand(6, 16) : rand(-3, 5); }
      else { spd = 16 + 17 * q + paceBonus; elev = q < 0.3 ? rand(3, 13) : rand(-4, 3); }
      a = clamp(a, -178, 178);
      if (kind !== 'defend') spd *= (s.power || 1);
      const d = this.worldDir(a), ce = Math.cos(elev * D2R), se = Math.sin(elev * D2R);
      b.v = v(d.x * spd * ce, spd * se, d.z * spd * ce);
      b.p.y = Math.max(b.p.y, 0.25);
      this.afterContact(kind === 'defend' ? 0.35 : 0.6 + q * 0.5, false);
    },
    launchEdge(top, off) {
      const b = this.ball;
      let a, spd, elev;
      if (top) { a = rand(-120, 120); spd = rand(9, 15); elev = rand(55, 75); }
      else {
        const thick = Math.random() < 0.4;
        if (!thick && off > -0.05 && off < 0.35 && Math.random() < 0.3) { a = 178; spd = rand(5, 9); elev = rand(-5, 3); this.insideEdge = true; } // inside edge onto stumps
        else if (off >= -0.1) { a = thick ? rand(110, 150) : rand(148, 172); spd = thick ? rand(12, 20) : rand(15, 26); elev = thick ? rand(-4, 8) : rand(-2, 9); b.thinEdge = !thick; }
        else { a = -rand(125, 170); spd = rand(12, 22); elev = rand(-3, 10); b.thinEdge = Math.random() < 0.5; }
      }
      const d = this.worldDir(a), ce = Math.cos(elev * D2R), se = Math.sin(elev * D2R);
      b.v = v(d.x * spd * ce, spd * se, d.z * spd * ce);
      this.afterContact(0.3, true);
    },
    afterContact(power, edge) {
      const b = this.ball;
      b.state = 'free'; b.air = true; b.hitAt = this.t; b.edge = edge; b.trail = [];
      if (edge) A.edge(); else A.bat(power);
      this.hitTime = this.t; this.hitBallT = b.t;
      this.setPhase('play');
      this.planChase();
      this.afterHitRunDecision();
      if (this.userBatting) { UI().showBatPad(false); UI().showRun(true); }
      this.camDelay = this.t + 0.35;
    },

    // ------------------------------------------------ delivery phase update
    updDelivery(dt) {
      const b = this.ball; if (!b) return;
      if (!this.userBatting && this.aiSwing && !this.swing && b.t >= this.aiSwing.at - 0.18) this.beginSwing(this.aiSwing);
      const N = 4, h = dt / N;
      for (let i = 0; i < N; i++) {
        const pz = b.p.z;
        this.stepDelivery(b, h);
        const sw = this.swing;
        if (sw && !sw.done) {
          if (sw.kind === 'leave') sw.done = true;
          else {
            const cz = this.contactZ(sw.kind), win = 0.1 * (this.userBatting ? this.D.window : 1);
            let lateErr = null, go = false;
            if (b.t >= sw.at) go = true;
            else if (pz > cz && b.p.z <= cz) { const late = sw.at - b.t; if (late < win * 1.7) { go = true; lateErr = -late; } }
            if (go) { sw.done = true; if (this.resolveSwing(lateErr) === 'hit') return; }
          }
        }
        if (!this.swing && this.userBatting && b.p.z < 0.6 && !b.noShot) { b.noShot = true; }
        // full toss above waist = no-ball (beamer)
        if (!b.bounced && pz > 1.25 && b.p.z <= 1.25 && b.p.y > 1.05) { this.ballNB = true; UI().toast('NO BALL - above waist', 'warn'); }
        const s = this.swing, back = s && (s.kind === 'pull' || s.kind === 'cut');
        const padZ = !s || s.kind === 'leave' ? 1.05 : back ? 0.85 : 1.3;
        if (!b.padDone && pz > padZ && b.p.z <= padZ) { b.padDone = true; if (this.checkPad()) return; }
        if (!b.stumpDone && pz > 0 && b.p.z <= 0) { b.stumpDone = true; if (this.checkStumps()) return; this.checkWide(); }
        if (b.p.z <= this.keeper.z + 0.35 || b.p.z < -25) { this.keeperTake(); return; }
      }
      // keeper anticipates line
      const ke = this.keeper;
      if (b.p.z < 8) {
        const tx = clamp(b.p.x + b.v.x * Math.max(0, (b.p.z - ke.z) / -b.v.z) * 0.9, -2.5, 2.5);
        ke.x = lerp(ke.x, tx, Math.min(1, dt * 6));
        const hy = clamp((b.p.y) - 0.5, -0.3, 1.6);
        this.setPose(ke, 'keeper', { up: b.p.z < 4 ? 1 : 0.4, hy: hy * 0.5, hx: 0 });
      }
      b.trail.push({ ...b.p }); if (b.trail.length > 8) b.trail.shift();
    },
    checkPad() {
      const b = this.ball, hand = this.hand, s = this.swing;
      if (s && s.result === 'hit') return false;
      const leg = (b.p.x - (this.userBatting ? this.shuffle || 0 : 0)) * hand;
      const back = s && (s.kind === 'pull' || s.kind === 'cut' || s.kind === 'punch');
      const zone = (!s || s.kind === 'leave') ? [0.1, 0.5] : back ? [-0.02, 0.42] : [-0.12, 0.32];
      if (leg < zone[0] || leg > zone[1] || b.p.y > 0.85) return false;
      A.pad();
      const lbw = this.lbwAnalysis();
      b.v = v(b.v.x * 0.15 + rand(-1.2, 1.2), Math.abs(b.v.y) * 0.25 + 0.5, -b.v.z * 0.06 + rand(0.5, 2));
      b.state = 'padded';
      this.setPhase('padded');
      if (this.userBatting) UI().showBatPad(false);
      if (lbw.appealWorthy && !this.inn.freeHit) this.after(0.45, () => this.startAppeal('lbw', lbw));
      else this.after(1.1, () => this.finishBall({ runs: 0 }));
      return true;
    },
    lbwAnalysis() {
      const b = this.ball, hand = this.hand, s = this.swing;
      const impact = { ...b.p }, iv = { ...b.v };
      const pl = b.pitch ? b.pitch.x * hand : 0; // + = leg side
      const pitching = pl > SHW + BR ? 'OUTSIDE LEG' : pl < -(SHW + BR) ? 'OUTSIDE OFF' : 'IN LINE';
      const ix = Math.abs(impact.x);
      const impactS = ix <= SHW ? 'IN LINE' : ix <= SHW + BR ? "UMPIRE'S CALL" : 'OUTSIDE';
      const p = { ...impact }, vv = { ...iv }, pred = [{ ...p }];
      let bounced = b.bounced;
      for (let i = 0; i < 2000 && p.z > -0.6; i++) {
        const h = 1 / 240; vv.y -= GRAV * h; p.x += vv.x * h; p.y += vv.y * h; p.z += vv.z * h;
        if (p.y < BR && vv.y < 0) { p.y = BR; vv.y = -vv.y * (bounced ? 0.45 : b.e); if (!bounced) { vv.x += b.turn; bounced = true; } }
        if (i % 4 === 0) pred.push({ ...p });
        if (p.z <= 0 && !pred.atStumps) pred.atStumps = { ...p };
      }
      const at = pred.atStumps || p;
      const hitting = Math.abs(at.x) <= SHW + BR && at.y <= STH + BR;
      const full = Math.abs(at.x) <= SHW && at.y <= STH;
      const wickets = !hitting ? 'MISSING' : full ? 'HITTING' : "UMPIRE'S CALL";
      const shot = s && s.kind !== 'leave';
      const impactLeg = impact.x * hand > SHW + BR;
      let verdict;
      if (pitching === 'OUTSIDE LEG' || wickets === 'MISSING' || impactLeg || (impactS === 'OUTSIDE' && shot)) verdict = 'NOT OUT';
      else if (wickets === "UMPIRE'S CALL" || impactS === "UMPIRE'S CALL") verdict = 'UC';
      else verdict = 'OUT';
      const path = (this.rec || []).filter(f => f.ball && f.ball.vis && f.ball.z <= 19 && f.ball.z >= impact.z).map(f => ({ x: f.ball.x, y: f.ball.y, z: f.ball.z }));
      path.push({ ...impact });
      return { type: 'lbw', pitching, impact: impactS === 'OUTSIDE' && impactLeg ? 'OUTSIDE' : impactS, wickets, verdict, trueOut: verdict === 'OUT' || (verdict === 'UC' && Math.random() < 0.5), marginal: verdict === 'UC', pitch: b.pitch, imp: impact, at, pred, path, appealWorthy: Math.abs(at.x) < 0.45 && at.y < 1.05 };
    },
    checkStumps() {
      const b = this.ball;
      if (Math.abs(b.p.x) <= SHW + BR && b.p.y <= STH + BR) {
        this.breakStumps(this.stumpsA, -1);
        if (this.inn.freeHit) { UI().toast('Bowled on a FREE HIT - not out!'); b.v = v(b.v.x * 0.3, 1, -b.v.z * 0.2); this.setPhase('dead'); this.after(1.0, () => this.finishBall({ runs: 0 })); return true; }
        b.v = v(b.v.x * 0.3 + rand(-1, 1), 1.5, b.v.z * 0.35);
        this.setPhase('dead');
        this.wicketEvent({ how: 'bowled', bi: this.inn.atA, bowlerCredit: true });
        return true;
      }
      if (Math.abs(b.p.x) < 0.3 && b.p.y < 1.0 && !this.swing) UI().toast('Just over the stumps!');
      return false;
    },
    checkWide() {
      const b = this.ball, off = -b.p.x * this.hand;
      if (this.swing && this.swing.result === 'hit') return;
      if (off > 0.98 || off < -0.5 || b.p.y > 2.0) this.ballWide = true;
    },
    keeperTake() {
      const b = this.ball, ke = this.keeper;
      b.state = 'held'; b.holder = ke; A.catchBall();
      this.setPose(ke, 'keeper', { up: 1, hy: 0.3 });
      if (this.userBatting) UI().showBatPad(false);
      this.setPhase('dead');
      if (this.nearEdge && !this.inn.freeHit) { this.after(0.3, () => this.startAppeal('ct', { type: 'ct', edge: false, trueOut: false, catcher: ke })); return; }
      if (this.ballWide) { this.after(0.7, () => this.finishBall({ runs: 0, wd: true })); return; }
      this.after(0.8, () => this.finishBall({ runs: 0 }));
    },
    breakStumps(st, dir) {
      if (st.broken) return;
      st.broken = true; st.t = this.t; st.dir = dir; st.sx = [rand(-1, 1), rand(-1, 1), rand(-1, 1)];
      st.bv = [v(rand(-2, 2), rand(2, 4), dir * rand(1, 3)), v(rand(-2, 2), rand(2, 4), dir * rand(1, 3))];
      A.stumps();
    },

    // ------------------------------------------------ ball in play
    stepHit(b, dt) {
      const sp = Math.sqrt(b.v.x * b.v.x + b.v.y * b.v.y + b.v.z * b.v.z);
      const air = b.p.y > BR + 0.005 || b.v.y > 0.01;
      if (air) { const k = KD * sp * dt; b.v.x -= b.v.x * k; b.v.y -= b.v.y * k; b.v.z -= b.v.z * k; b.v.y -= GRAV * dt; }
      else {
        const hs = hyp(b.v.x, b.v.z);
        if (hs > 0) { const ns = Math.max(0, hs - (2.7 + KD * 0.8 * hs * hs) * dt); b.v.x *= ns / hs; b.v.z *= ns / hs; }
        b.v.y = 0; b.p.y = BR; b.air = false;
      }
      b.p.x += b.v.x * dt; b.p.y += b.v.y * dt; b.p.z += b.v.z * dt;
      if (b.p.y < BR) {
        b.p.y = BR;
        if (b.v.y < -1.3) { b.v.y = -b.v.y * 0.33; b.v.x *= 0.74; b.v.z *= 0.74; if (!b.sim) A.bounce(); }
        else b.v.y = 0;
        b.air = false;
      }
    },
    predictHit() {
      const c = this.cloneBall(this.ball); const out = []; let t = 0;
      for (let i = 0; i < 600; i++) {
        this.stepHit(c, 1 / 60); t += 1 / 60;
        if (i % 2 === 0) out.push({ t, x: c.p.x, y: c.p.y, z: c.p.z, air: c.air });
        if (hyp(c.p.x - FC.x, c.p.z - FC.z) > BOUND) { out.boundary = { t, air: c.air }; break; }
        if (!c.air && hyp(c.v.x, c.v.z) < 0.05) break;
      }
      return out;
    },
    allFielders() { return [...this.fielders, this.keeper, this.bowler]; },
    planChase() {
      const S = this.predictHit(); this.pred = S;
      const elapsed = 0;
      const fl = this.allFielders();
      for (const f of fl) {
        f.icT = Infinity; f.ic = null; f.tried = f.tried || false;
        for (const s of S) {
          if (s.t < 0.12) continue;
          const ok = s.air ? s.y < 2.55 : s.y < 1.0; if (!ok) continue;
          if (hyp(s.x - FC.x, s.z - FC.z) > BOUND - 0.8) continue;
          const d = Math.max(0, hyp(s.x - f.x, s.z - f.z) - (s.air ? 1.0 : 0.85));
          if (d / f.spd + f.react + (d > 2 ? 0.35 : 0) <= s.t + elapsed) { f.icT = s.t; f.ic = s; break; }
        }
      }
      const sorted = fl.slice().sort((a, b) => a.icT - b.icT);
      let ch = sorted[0];
      if (!isFinite(ch.icT)) {
        const last = S[S.length - 1] || { x: this.ball.p.x, z: this.ball.p.z };
        const dist = f => hyp(last.x - f.x, last.z - f.z) / f.spd;
        const s2 = fl.slice().sort((a, b) => dist(a) - dist(b));
        ch = s2[0]; ch.ic = { x: last.x, z: last.z, t: S.length ? S[S.length - 1].t : 0 }; this.boundaryLikely = !!S.boundary;
        this.backup = s2[1];
      } else { this.boundaryLikely = false; this.backup = sorted[1]; }
      this.chaser = ch;
      if (this.backup === this.keeper || this.backup === this.bowler) this.backup = null;
    },
    afterHitRunDecision() {
      if (this.userBatting) return;
      this.after(0.25, () => { if (this.phase === 'play' && !this.run.active && this.aiShouldRun()) this.startRun(); });
    },
    aiShouldRun() {
      const b = this.ball; if (!b || this.ballFinished) return false;
      const ends = [{ x: 0, z: 0.3 }, { x: 0, z: 19.8 }];
      let tBall;
      const from = b.state === 'held' && b.holder ? { x: b.holder.x, z: b.holder.z } : this.chaser && this.chaser.ic ? this.chaser.ic : { x: b.p.x, z: b.p.z };
      const dEnd = Math.min(...ends.map(e => hyp(from.x - e.x, from.z - e.z)));
      if (b.state === 'thrown') return false;
      if (b.state === 'held') tBall = 0.35 + dEnd / 27;
      else { const ch = this.chaser; const rem = ch && ch.ic ? Math.max(0, ch.ic.t - (this.t - this.hitTime)) : 2.5; tBall = rem + 0.45 + dEnd / 27; }
      if (this.boundaryLikely) return this.run.done === 0;
      const tRun = RUN_LEN / 6.8 + 0.2;
      let ag = this.D.aiAggro; if (this.inn.target) { const need = this.inn.target - this.inn.runs; const balls = this.match.overs * 6 - this.inn.balls; if (need / Math.max(1, balls) > 1.6) ag *= 1.15; }
      return tBall * ag > tRun + 0.3;
    },
    startRun() {
      const r = this.run; if (this.ballFinished || this.phase !== 'play') return;
      if (r.active || (r.downUntil && this.t < r.downUntil)) { r.queued = true; return; }
      r.active = true; r.prog = 0; r.queued = false; r.dived = false; r.fromA = this.inn.atA; r.fromB = this.inn.atB;
      A.click();
    },
    // stretch for the crease: reach it a little sooner, but the batters need a moment to get up again
    dive() {
      const r = this.run; if (!r || !r.active || r.dived || r.prog < 0.55 || this.phase !== 'play') return;
      r.dived = true; r.diveT = this.t; r.prog = Math.min(0.995, r.prog + 1.0 / RUN_LEN);
      UI().showDive(false); A.click && A.click();
    },
    batEnt(bi) { return this.striker.bi === bi ? this.striker : this.nonStriker; },
    updRunners(dt) {
      const r = this.run, inn = this.inn;
      if (r.active) {
        r.prog += dt * 6.8 * (r.dived ? 1.25 : 1) / RUN_LEN;
        if (!this.userBatting && !r.dived && r.prog > 0.68 && this.ball && this.ball.state === 'thrown') this.dive();
        if (r.prog >= 1) {
          if (r.dived) r.downUntil = this.t + 0.85;
          r.active = false; r.prog = 0; r.done++;
          const t = inn.atA; inn.atA = inn.atB; inn.atB = t;
          if (this.userBatting) UI().runCount(r.done);
          if (r.queued && !r.dived) this.startRun();
          else if (r.queued) this.after(0.86, () => { if (this.phase === 'play' && !this.run.active) { this.run.queued = false; this.startRun(); } });
          else if (!this.userBatting) { if (this.aiShouldRun()) this.startRun(); }
        }
      }
      const ea = this.batEnt(r.active ? r.fromA : inn.atA), eb = this.batEnt(r.active ? r.fromB : inn.atB);
      if (r.active) {
        const k = r.prog;
        ea.x = -0.75; ea.z = lerp(1.0, 19.4, k); ea.face = 0; eb.x = 0.75; eb.z = lerp(19.4, 1.0, k); eb.face = Math.PI;
        if (r.dived) for (const e of [ea, eb]) { if (e.pose !== 'bat_dive') this.setPose(e, 'bat_dive', {}, 1, 0); }
        else for (const e of [ea, eb]) { if (e.pose !== 'run') { e.pose = 'run'; e.pt = 0; } e.pp = { s: 1, bat: true }; e.prate = 11; e.pmax = 0; }
        if (this.userBatting) UI().showDive(!r.dived && r.prog > 0.55);
      } else {
        for (const [e, z] of [[ea, 1.1], [eb, 19.3]]) {
          if (e.pose === 'bat_dive' && r.downUntil && this.t < r.downUntil) continue; // still getting up
          if (Math.abs(e.z - z) > 0.2 || e.pose === 'run') { this.moveTo(e, z < 10 ? 0.75 : 0.75, z, 3, dt); if (Math.abs(e.z - z) < 0.25) this.setPose(e, 'bat_wait'); }
          else if (e.pose !== 'bat_shot' || this.t - this.hitTime > 1.2) { this.setPose(e, 'bat_wait'); this.faceTo(e, this.ball ? this.ball.p.x : 0, this.ball ? this.ball.p.z : 10, 0.1); }
        }
      }
    },
    updPlay(dt) {
      const b = this.ball, inn = this.inn;
      const N = 3, h = dt / N;
      for (let i = 0; i < N; i++) {
        if (b.state === 'free') {
          const pz = b.p.z;
          this.stepHit(b, h);
          if ((this.insideEdge || this.t - this.hitTime < 0.8) && pz > 0 && b.p.z <= 0 && Math.abs(b.p.x) <= SHW + BR && b.p.y <= STH + BR) {
            this.breakStumps(this.stumpsA, -1); this.insideEdge = false;
            if (!inn.freeHit) { this.wicketEvent({ how: 'bowled', bi: inn.atA, bowlerCredit: true, playedOn: true }); return; }
          }
          if (hyp(b.p.x - FC.x, b.p.z - FC.z) > BOUND) { this.boundary(b.air ? 6 : 4); return; }
        } else if (b.state === 'thrown') {
          b.v.y -= GRAV * h; b.p.x += b.v.x * h; b.p.y += b.v.y * h; b.p.z += b.v.z * h;
          if (b.p.y < BR) { b.p.y = BR; b.v.y = Math.abs(b.v.y) * 0.3; }
          const tg = b.throwTo;
          if (hyp(b.p.x - tg.x, b.p.z - tg.z) < 0.7 || this.t > b.throwEnd) { this.ballArrives(tg.end); return; }
        } else if (b.state === 'held') {
          const hd = b.holder; b.p = v(hd.x, 1.0, hd.z);
        }
      }
      b.trail.push({ ...b.p }); if (b.trail.length > 10) b.trail.shift();
      this.updRunners(dt);
      this.updFielders(dt);
      if (this.userBatting) UI().runHint(this.aiShouldRun());
    },
    updFielders(dt) {
      const b = this.ball, ch = this.chaser, bu = this.backup;
      if (this.replanAt && this.t >= this.replanAt) { this.replanAt = 0; this.planChase(); }
      for (const f of this.allFielders()) {
        if (f.busyUntil && this.t < f.busyUntil) continue;
        if (b.state === 'held' && b.holder === f) continue;
        if (f === ch && b.state === 'free') {
          const tx = f.ic ? f.ic.x : b.p.x, tz = f.ic ? f.ic.z : b.p.z;
          const arrived = this.moveTo(f, tx, tz, f.spd, dt);
          if (arrived) { this.faceTo(f, b.p.x, b.p.z, 0.3); this.setPose(f, b.air ? (b.p.y > 1.4 ? 'catch_high' : 'catch_low') : 'ready'); }
          // if ball rolled past, chase it directly
          if (!b.air && f.ic && this.t - this.hitTime > f.ic.t + 0.4) f.ic = { x: b.p.x + b.v.x * 0.3, z: b.p.z + b.v.z * 0.3, t: 0 };
        } else if (f === bu && b.state === 'free' && !b.air && ch && ch.ic && hyp(ch.ic.x - ch.x, ch.ic.z - ch.z) > 10) {
          const tx = (f.ic ? f.ic.x : b.p.x), tz = (f.ic ? f.ic.z : b.p.z);
          const px = ch && ch.ic ? ch.ic.x + (ch.ic.x - FC.x) * 0.12 : tx, pz = ch && ch.ic ? ch.ic.z + (ch.ic.z - FC.z) * 0.12 : tz;
          this.moveTo(f, px, pz, f.spd * 0.85, dt);
        } else if (f === this.keeper) {
          if (this.moveTo(f, 0, -0.7, f.spd, dt)) { this.faceTo(f, b.p.x, b.p.z, 0.2); this.setPose(f, 'keeper', { up: 1 }); }
        } else if (f === this.bowler) {
          if (this.moveTo(f, 0.5, 20.9, f.spd, dt)) { this.faceTo(f, b.p.x, b.p.z, 0.2); this.setPose(f, 'ready'); }
        } else {
          // everyone else stays in position: at most a couple of walking steps if the ball comes their way
          const dx = b.p.x - f.bx, dz = b.p.z - f.bz, dl = hyp(dx, dz) || 1, lim = dl < 30 ? Math.min(1.5, dl * 0.06) : 0;
          if (lim > 0.2) { if (this.moveTo(f, f.bx + dx / dl * lim, f.bz + dz / dl * lim, 1.6, dt, 'walk')) { this.faceTo(f, b.p.x, b.p.z, 0.2); this.setPose(f, 'ready'); } }
          else { this.faceTo(f, b.p.x, b.p.z, 0.15); if (f.pose !== 'ready') this.setPose(f, 'ready'); }
        }
        // interaction
        if (b.state === 'free' && !this.ballFinished) {
          const dh = hyp(b.p.x - f.x, b.p.z - f.z);
          if (b.air && !f.tried && dh < (f.isKeeper ? 1.5 : 1.1) + 0.7 && b.p.y < 2.6 && b.p.y > 0.05 && this.t - this.hitTime > 0.08) { this.attemptCatch(f, dh); if (this.ballFinished || b.state !== 'free') return; }
          else if (!b.air && dh < 0.95 && b.p.y < 1.1) { this.collect(f); return; }
        }
      }
    },
    attemptCatch(f, dh) {
      const b = this.ball, D = this.D; f.tried = true;
      const sp = Math.sqrt(b.v.x * b.v.x + b.v.y * b.v.y + b.v.z * b.v.z);
      const dive = dh > (f.isKeeper ? 1.4 : 1.1);
      let p = (this.userBowling ? D.userCatch : D.aiCatch) * (dive ? (f.isKeeper ? 0.7 : 0.42) : 1) * (sp > 26 ? 0.82 : 1) * (b.p.y > 2.2 ? 0.8 : 1) * (f.isKeeper ? 1.04 : 1);
      if (this.inn.freeHit) p = 0;
      if (dive) { const side = ((b.p.x - f.x) * Math.cos(f.face) - (b.p.z - f.z) * Math.sin(f.face)) > 0 ? -1 : 1; this.setPose(f, 'dive', { side }, 1, 1); f.busyUntil = this.t + 1.2; }
      if (Math.random() < p) {
        b.state = 'held'; b.holder = f; A.catchBall();
        if (!dive) this.setPose(f, b.p.y > 1.4 ? 'catch_high' : 'catch_low');
        this.setPhase('dead');
        const name = f.isKeeper ? this.bwDef.players.findIndex(p => p.role === 'WK') : f === this.bowler ? this.inn.bowler : f.pi;
        if (b.thinEdge && (f.isKeeper || (f.posName || '').includes('Slip'))) { this.after(0.5, () => this.startAppeal('ct', { type: 'ct', edge: true, trueOut: true, catcher: f, catcherIdx: name })); }
        else this.wicketEvent({ how: 'caught', bi: this.inn.atA, fielderIdx: name, bowlerCredit: true, catcher: f });
      } else {
        A.groan(); UI().toast(this.inn.freeHit ? 'Free hit - catch doesn\'t count' : 'DROPPED!', 'warn');
        const k = rand(0.1, 0.25); b.v = v(b.v.x * k + rand(-2, 2), Math.abs(b.v.y) * 0.2, b.v.z * k + rand(-2, 2)); b.air = false;
        if (this.inn.freeHit) { b.state = 'held'; b.holder = f; this.after(0.6, () => this.doThrow(f)); return; }
        this.replanAt = this.t + 0.25;
      }
    },
    collect(f) {
      const b = this.ball;
      if (Math.random() < 0.035) { A.groan(); UI().toast('Misfield!'); b.v.x *= 0.5; b.v.z *= 0.5; b.v.x += rand(-3, 3); b.v.z += rand(-3, 3); f.busyUntil = this.t + 0.6; this.replanAt = this.t + 0.2; return; }
      b.state = 'held'; b.holder = f; b.v = v(0, 0, 0);
      this.setPose(f, 'pickup', {}, 1, 1); f.busyUntil = this.t + 0.4;
      this.after(0.38, () => this.doThrow(f));
    },
    doThrow(f) {
      const b = this.ball; if (this.ballFinished || b.state !== 'held' || b.holder !== f) return;
      const r = this.run;
      const ends = { A: { x: 0, z: 0.1, end: 'A' }, B: { x: 0, z: 20.0, end: 'B' } };
      let end;
      if (r.active) {
        const remA = (1 - r.prog) * RUN_LEN / 6.8, remB = remA; // both runners same progress
        const tA = hyp(f.x - ends.A.x, f.z - ends.A.z) / 27, tB = hyp(f.x - ends.B.x, f.z - ends.B.z) / 27;
        end = (remA - tA) < (remB - tB) ? 'A' : 'B';
        if (r.prog > 0.75) end = tA < tB ? 'A' : 'B';
      } else end = hyp(f.x, f.z - 0.1) < hyp(f.x, f.z - 20) ? 'A' : 'B';
      if (end === 'A' && f === this.keeper && hyp(f.x, f.z) < 3) { this.ballArrives('A'); return; }
      if (end === 'B' && f === this.bowler && hyp(f.x, f.z - 20) < 3) { this.ballArrives('B'); return; }
      const tg = ends[end];
      const from = v(f.x, 1.7, f.z), dist = hyp(tg.x - from.x, tg.z - from.z);
      const T = Math.max(0.18, dist / 27);
      b.p = from; b.v = v((tg.x - from.x) / T, (0.7 - from.y + 0.5 * GRAV * T * T) / T, (tg.z - from.z) / T);
      b.state = 'thrown'; b.throwTo = tg; b.throwEnd = this.t + T + 0.2; b.holder = null;
      this.setPose(f, 'throw', {}, 1.5, 1); this.faceTo(f, tg.x, tg.z); f.busyUntil = this.t + 0.6;
    },
    ballArrives(end) {
      const b = this.ball, r = this.run, inn = this.inn;
      const col = end === 'A' ? this.keeper : this.bowler;
      b.state = 'held'; b.holder = col; A.catchBall();
      if (r.active) {
        const outBi = end === 'B' ? r.fromA : r.fromB;
        const remain = (1 - r.prog) * RUN_LEN / 6.8;
        this.breakStumps(end === 'A' ? this.stumpsA : this.stumpsB, end === 'A' ? -1 : 1);
        this.setPhase('dead');
        const close = remain < 0.4;
        const out = remain > 0.04;
        const doIt = () => {
          if (out) this.wicketEvent({ how: 'run out', bi: outBi, runout: { end, done: r.done }, bowlerCredit: false });
          else { r.active = false; const t = inn.atA; inn.atA = inn.atB; inn.atB = t; this.finishBall({ runs: r.done + 1 }); }
        };
        if (close) this.thirdUmpireRunOut(out, end, doIt); else doIt();
        return;
      }
      this.setPhase('dead');
      this.after(0.5, () => this.finishBall({ runs: r.done }));
    },
    boundary(n) {
      this.setPhase('dead'); this.run.active = false;
      if (this.run.done % 2) { const inn = this.inn, t = inn.atA; inn.atA = inn.atB; inn.atB = t; }
      this.finishBall({ runs: n, boundary: n });
    },

    // ------------------------------------------------ wickets, appeals, DRS
    wicketEvent(w) {
      if (this.ballFinished) return;
      this.setPhase('dead');
      this.finishBall({ runs: w.how === 'run out' ? w.runout.done : 0, wicket: w });
    },
    startAppeal(type, data) {
      this.setPhase('appeal'); this.appeal = data; data.type = type;
      const bo = this.bowler; this.setPose(bo, 'appeal', {}, 1, 1); this.faceTo(bo, this.umpire.x, this.umpire.z);
      this.setPose(this.keeper, 'appeal', {}, 1, 1);
      for (const f of this.fielders) if (hyp(f.x, f.z) < 20) this.setPose(f, 'appeal', {}, 1, 1);
      UI().banner('HOWZAT?!', 'appeal', 1.1); A.cheer(0.6);
      this.after(1.2, () => {
        const D = this.D;
        const acc = data.marginal ? 0.6 : D.umpAcc;
        data.given = data.trueOut ? Math.random() < acc : Math.random() > acc + (data.type === 'ct' ? 0.04 : 0);
        this.camMode = 'umpire';
        this.setPose(this.umpire, data.given ? 'ump_out' : 'ump_notout', {}, 1, 1);
        UI().banner(data.given ? 'OUT!' : 'NOT OUT', data.given ? 'out' : 'info', 1.4);
        if (data.given) A.cheer(0.8); else A.groan();
        this.after(1.6, () => this.reviewStage(data));
      });
    },
    reviewStage(data) {
      const inn = this.inn;
      const side = data.given ? 'bat' : 'bowl';
      const userSide = data.given ? this.userBatting : this.userBowling;
      if (inn.reviews[side] <= 0) { this.applyAppeal(data, data.given); return; }
      if (userSide) {
        this.setPhase('drsPrompt');
        UI().drsPrompt(inn.reviews[side], 8, yes => { if (yes) this.runDRS(data, side); else this.applyAppeal(data, data.given); });
      } else {
        const wrong = data.given !== (data.verdict ? data.verdict === 'OUT' : data.trueOut);
        const p = wrong ? 0.7 : 0.12;
        if (Math.random() < p) { UI().toast(`${data.given ? this.btDef.name : this.bwDef.name} take a REVIEW`, 'info'); this.after(0.8, () => this.runDRS(data, side)); }
        else this.applyAppeal(data, data.given);
      }
    },
    runDRS(data, side) {
      this.setPhase('drs'); UI().hideTransient(); A.beep(520);
      const onField = data.given;
      let final, retained = false;
      if (data.type === 'lbw') {
        if (data.verdict === 'UC') { final = onField; retained = true; } else final = data.verdict === 'OUT';
      } else final = data.edge;
      const successful = final !== onField;
      this.drsView = { data, t0: this.t, side };
      this.camMode = data.type === 'lbw' ? 'drs' : 'replayEdge';
      if (data.type === 'ct') { this.startReplay({ drsEdge: true, noEnd: true }); }
      UI().drsPanel(data, () => {
        if (!successful && !retained) this.inn.reviews[side]--;
        UI().banner(final ? 'OUT' : 'NOT OUT', final ? 'out' : 'info', 1.8);
        if (successful) UI().toast('DECISION OVERTURNED', 'warn'); else if (retained) UI().toast("UMPIRE'S CALL - review retained"); else UI().toast('Review lost');
        this.after(2.0, () => { this.drsView = null; this.replay = null; this.applyAppeal(data, final, true); });
      });
    },
    applyAppeal(data, out, viaDrs) {
      this.camMode = 'main';
      if (out) {
        const how = data.type === 'lbw' ? 'lbw' : 'caught';
        const fi = data.type === 'ct' ? (data.catcherIdx !== undefined ? data.catcherIdx : this.bwDef.players.findIndex(p => p.role === 'WK')) : null;
        this.finishBall({ runs: 0, wicket: { how, bi: this.inn.atA, fielderIdx: fi, bowlerCredit: true, appealDone: true } });
      } else this.finishBall({ runs: 0, wd: this.ballWide && !this.swing });
    },
    thirdUmpireRunOut(out, end, done) {
      this.setPhase('third');
      UI().banner('RUN OUT CHECK', 'info', 1.2); A.beep(600);
      this.after(1.2, () => {
        this.startReplay({ runout: end, noEnd: true });
        UI().thirdUmpire(out, () => { this.replay = null; this.camMode = 'main'; done(); });
      });
    },

    // ------------------------------------------------ end of ball
    finishBall(r) {
      if (this.ballFinished) return; this.ballFinished = true;
      const inn = this.inn, m = this.match;
      UI().showRun(false); UI().showBatPad(false); UI().showBowlPanel(false); UI().showMeter(false);
      const nb = this.ballNB, wd = !!r.wd && !nb;
      const legal = !nb && !wd;
      const sb = inn.bats[inn.atA];
      const bw = inn.bowls[inn.bowler];
      let runs = r.runs || 0;
      const extra = (nb ? 1 : 0) + (wd ? 1 : 0);
      inn.runs += runs + extra; inn.extras += extra; bw.runs += runs + extra;
      if (!wd) { sb.balls++; }
      sb.runs += runs; if (r.boundary === 4) sb.f4++; if (r.boundary === 6) sb.f6++;
      if (legal) { inn.balls++; bw.balls++; }
      inn.overRuns += runs + extra; inn.partnership += runs + extra;
      let sym = wd ? 'wd' : nb ? 'nb' : String(runs);
      let wk = r.wicket;
      if (wk && inn.freeHit && wk.how !== 'run out') wk = null;
      const prevBatRuns = sb.runs - runs;
      if (wk) {
        sym = 'W';
        const out = inn.bats[wk.bi]; out.out = true;
        const fname = wk.fielderIdx !== undefined && wk.fielderIdx !== null && wk.fielderIdx >= 0 ? this.bwDef.players[wk.fielderIdx].name.split(' ').slice(-1)[0] : '';
        const bname = bw.p.name.split(' ').slice(-1)[0];
        out.how = wk.how === 'bowled' ? `b ${bname}` : wk.how === 'lbw' ? `lbw b ${bname}` : wk.how === 'caught' ? (fname === bname ? `c & b ${bname}` : `c ${fname} b ${bname}`) : 'run out';
        if (wk.bowlerCredit) bw.wk++;
        inn.wkts++; inn.fow.push(`${inn.runs}-${inn.wkts}`); inn.partnership = 0;
        // reposition batters
        if (inn.wkts < 10) {
          const nbI = inn.next++; inn.bats[nbI].batted = true;
          if (wk.how === 'run out') {
            const end = wk.runout.end; // out batter was heading to `end`; survivor to the other end
            const survivor = wk.bi === this.run.fromA ? this.run.fromB : this.run.fromA;
            if (this.run.active || true) { if (end === 'A') { inn.atA = nbI; inn.atB = survivor; } else { inn.atB = nbI; inn.atA = survivor; } }
          } else {
            if (inn.atA === wk.bi) inn.atA = nbI; else inn.atB = nbI;
            if (wk.how === 'caught' && inn.atB === nbI) { inn.atB = inn.atA; inn.atA = nbI; }
          }
        }
        this.lastWicket = { name: out.p.name, how: out.how, runs: out.runs, balls: out.balls };
      }
      inn.overLog.push(sym);
      if (nb) inn.freeHit = true; else if (legal) inn.freeHit = false;
      if (r.boundary || wk) this.recStopAt = this.t + (r.boundary ? 1.4 : 1.2);
      // --- presentation sequence
      const seq = [];
      if (wk) {
        this.excite = 1; A.cheer(1.2);
        UI().banner(wk.how === 'bowled' ? 'BOWLED!' : wk.how === 'lbw' ? 'LBW!' : wk.how === 'caught' ? 'CAUGHT!' : 'RUN OUT!', 'out', 1.6);
        this.setPose(this.bowler, 'celebrate', {}, 1); for (const f of this.fielders) if (hyp(f.x - this.bowler.x, f.z - this.bowler.z) < 25 || f.isKeeper) this.setPose(f, 'celebrate', {}, 1);
        this.setPose(this.keeper, 'celebrate', {}, 1);
        const outEnt = this.batEnt(wk.bi); if (outEnt) { this.setPose(outEnt, 'sad', { bat: true }, 1); outEnt.walkOff = true; }
        if (!wk.appealDone) seq.push(['signal', 'ump_out']);
        seq.push(['replay']);
        seq.push(['wkt']);
      } else if (r.boundary) {
        this.excite = r.boundary === 6 ? 1 : 0.6; A.cheer(r.boundary === 6 ? 1.3 : 0.9);
        UI().banner(r.boundary === 6 ? 'SIX!' : 'FOUR!', r.boundary === 6 ? 'six' : 'four', 1.6);
        seq.push(['signal', r.boundary === 6 ? 'ump_six' : 'ump_four']); seq.push(['replay']);
      } else {
        if (runs > 0) UI().toast(`${runs} run${runs > 1 ? 's' : ''}`);
      }
      if (wd) { UI().banner('WIDE', 'info', 1.0); seq.unshift(['signal', 'ump_wide']); }
      if (nb) { seq.unshift(['signal', 'ump_noball']); }
      // milestones
      if (!wk && prevBatRuns < 50 && sb.runs >= 50) seq.push(['milestone', sb.runs >= 100 ? 'CENTURY!' : 'FIFTY!', sb.p.name]);
      else if (!wk && prevBatRuns < 100 && sb.runs >= 100) seq.push(['milestone', 'CENTURY!', sb.p.name]);
      UI().updateScore();
      const step = () => {
        if (!seq.length) { this.afterBall(legal); return; }
        const [k, a, b2] = seq.shift();
        if (k === 'signal') {
          this.setPhase('signal'); this.camMode = 'umpire'; this.setPose(this.umpire, a, {}, 1, 0);
          this.after(1.9, step);
        } else if (k === 'replay') {
          const wait = Math.max(0, (this.recStopAt || this.t) - this.t);
          this.after(wait, () => { this.startReplay({ onEnd: step }); });
        } else if (k === 'wkt') {
          const lw = this.lastWicket; UI().wicketCard(lw); this.after(2.2, step);
        } else if (k === 'milestone') {
          UI().banner(a, 'six', 2); UI().toast(b2); A.cheer(1); const e = this.striker; this.setPose(e, 'celebrate', { bat: true }, 1); this.after(2.0, step);
        }
      };
      this.after(wk || r.boundary ? 1.7 : 0.9, step);
    },
    afterBall(legal) {
      const inn = this.inn, m = this.match;
      this.camMode = 'main';
      const allOut = inn.wkts >= 10, oversDone = inn.balls >= m.overs * 6, chased = inn.target && inn.runs >= inn.target;
      if (legal && inn.balls % 6 === 0 && inn.balls > 0) {
        const bw = inn.bowls[inn.bowler]; if (inn.overRuns === 0) bw.maidens++;
        UI().overSummary(inn, Math.floor(inn.balls / 6));
        inn.overRuns = 0; inn.overLog = [];
        const t = inn.atA; inn.atA = inn.atB; inn.atB = t;
        inn.lastBowler = inn.bowler; inn.bowler = -1;
      }
      this.saveProgress();
      const P = m.practice;
      if (P) {
        P.n++;
        if (inn.wkts >= 9) { inn.wkts = 0; inn.bats.forEach(x => { x.out = false; }); inn.next = 2; }
        if (P.n >= P.N) { this.setPhase('between'); this.after(1.2, () => this.nextPracticeStage()); return; }
      } else if (allOut || oversDone || chased) { this.endInnings(); return; }
      // a calm 3 second gap between balls (a little longer at the end of an over)
      const gap = inn.balls % 6 === 0 && legal ? 3.5 : 3.0;
      UI().countdown(gap);
      this.after(gap, () => this.startBall());
      this.setPhase('between');
    },
    nextPracticeStage() {
      const m = this.match, P = m.practice; if (!P) return;
      this.clearTimers(); this.replay = null; this.drsView = null; UI().hideTransient(); UI().countdown(0);
      UI().showBatPad(false); UI().showBowlPanel(false); UI().showMeter(false); UI().showRun(false);
      m.done = true; this.setPhase('result'); this.camMode = 'orbit'; UI().showHUD(false);
      G.save = G.save || {}; G.save.practiced = true; G.SDK.save(G.save);
      UI().practiceDone();
    },
    endInnings() {
      const m = this.match;
      this.setPhase('inningsEnd'); UI().showHUD(false);
      if (m.cur === 0) {
        UI().inningsBreak(m, () => this.startInnings(m.inns[0].bowlIdx));
      } else this.endMatch();
    },
    endMatch() {
      const m = this.match, i1 = m.inns[0], i2 = m.inns[1];
      let winner, text;
      if (i2.runs >= i2.target) { winner = i2.batIdx; text = `${m.teams[winner].def.name} won by ${10 - i2.wkts} wicket${10 - i2.wkts === 1 ? '' : 's'}`; }
      else if (i2.runs === i2.target - 1) { winner = -1; text = 'Match TIED!'; }
      else { winner = i1.batIdx; const d = i2.target - 1 - i2.runs; text = `${m.teams[winner].def.name} won by ${d} run${d === 1 ? '' : 's'}`; }
      m.done = true; m.winner = winner; m.resultText = text;
      // player of the match
      let best = null, bestS = -1;
      for (const inn of m.inns) {
        inn.bats.forEach(b => { const s = b.runs + (b.balls ? (b.runs / b.balls) * 8 : 0); if (s > bestS) { bestS = s; best = b.p.name; } });
        inn.bowls.forEach(b => { const s = b.wk * 25 + (b.balls ? Math.max(0, 12 - b.runs / b.balls * 6) : 0); if (s > bestS) { bestS = s; best = b.p.name; } });
      }
      m.pom = best;
      const st = G.save || {}; st.played = (st.played || 0) + 1; if (winner === 0) st.won = (st.won || 0) + 1;
      const userInn = m.inns.find(i => i.batIdx === 0); st.best = Math.max(st.best || 0, userInn ? userInn.runs : 0);
      G.save = st; G.SDK.save(st); G.SDK.sendScore(st.best);
      if (winner === 0) { this.excite = 1; A.cheer(1.5); }
      UI().result(m);
      this.setPhase('result'); this.camMode = 'orbit';
    },
    saveProgress() { /* light-weight: totals only saved at match end */ },

    // ------------------------------------------------ replays
    record() {
      if (!this.recording) return;
      if (this.recStopAt && this.t > this.recStopAt) { this.recording = false; return; }
      const b = this.ball;
      this.rec.push({
        t: this.t,
        ball: b ? { x: b.p.x, y: b.p.y, z: b.p.z, vis: b.state !== 'held' && b.state !== undefined } : null,
        ents: this.ents.map(e => ({ x: e.x, z: e.z, y: e.y, face: e.face, pose: e.pose, pt: e.pt, pp: e.pp, kit: e.kit, mirror: e.mirror, role: e.role })),
        sA: { ...this.stumpsA }, sB: { ...this.stumpsB }
      });
      if (this.rec.length > 1400) this.rec.shift();
    },
    startReplay(opt) {
      this.recording = false;
      const rec = this.rec; if (!rec || rec.length < 10) { if (opt.onEnd) opt.onEnd(); return; }
      let i0 = 0;
      const rel = rec.findIndex(f => f.ball && f.ball.vis);
      if (rel > 0) i0 = Math.max(0, rel - 50);
      const hitT = this.hitTime && this.hitTime > rec[i0].t ? this.hitTime : null;
      this.replay = { rec, i0, t: rec[i0].t, t0: rec[i0].t, t1: rec[rec.length - 1].t, hitT, opt, done: false };
      this.prevPhase = this.phase; this.setPhase(opt.noEnd ? this.phase : 'replay');
      if (!opt.noEnd) this.replayActive = true;
      UI().replayTag(true, !opt.noEnd);
    },
    skipReplay() { if (this.replay && !this.replay.opt.noEnd) this.endReplay(); },
    endReplay() {
      const r = this.replay; if (!r || r.done) return; r.done = true;
      UI().replayTag(false); this.replay = null; this.replayActive = false;
      this.camMode = 'main';
      if (r.opt.onEnd) r.opt.onEnd();
    },
    updReplay(dt) {
      const r = this.replay; if (!r) return;
      const nearHit = r.hitT && r.t > r.hitT - 0.6 && r.t < r.hitT + 0.8;
      let rate = r.opt.drsEdge ? 0.25 : r.opt.runout ? 0.35 : nearHit ? 0.3 : (r.hitT && r.t > r.hitT) ? 0.85 : 0.6;
      r.t += dt * rate;
      if (r.t >= r.t1) { if (r.opt.noEnd) { r.t = r.t0; } else { this.endReplay(); return; } }
      // camera selection
      if (r.opt.runout) this.camMode = r.opt.runout === 'A' ? 'repStumpsA' : 'repStumpsB';
      else if (r.opt.drsEdge) this.camMode = 'repBat';
      else if (!r.hitT) this.camMode = (this.lastWicket && this.inn.bats.find(b => b.p.name === this.lastWicket.name) && this.lastWicket.how.startsWith('b ')) ? (r.t > r.t1 - 2.2 ? 'repStumpsA' : 'repBehind') : 'repBehind';
      else this.camMode = r.t < r.hitT + 0.35 ? 'repSide' : 'repFollow';
    },
    replayFrame() {
      const r = this.replay; if (!r) return null;
      const rec = r.rec; let lo = r.i0, hi = rec.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rec[m].t <= r.t) lo = m; else hi = m; }
      const a = rec[lo], b = rec[Math.min(rec.length - 1, lo + 1)];
      const k = b.t > a.t ? clamp((r.t - a.t) / (b.t - a.t), 0, 1) : 0;
      const ents = a.ents.map((e, i) => { const eb = b.ents[i]; if (!eb) return e; return { ...e, x: lerp(e.x, eb.x, k), z: lerp(e.z, eb.z, k), face: angLerp(e.face, eb.face, k), pt: e.pose === eb.pose ? lerp(e.pt, eb.pt, k) : e.pt }; });
      let ball = a.ball; if (a.ball && b.ball) ball = { x: lerp(a.ball.x, b.ball.x, k), y: lerp(a.ball.y, b.ball.y, k), z: lerp(a.ball.z, b.ball.z, k), vis: a.ball.vis };
      return { ents, ball, sA: a.sA, sB: a.sB, t: a.t };
    },

    // ------------------------------------------------ main update
    update(dt) {
      if (this.paused) return;
      if (this.tutHold) { this.updCamera(dt); return; } // tutorial: frozen while the coach explains
      if (this.match && this.match.practice) { UI().tutTick(); if (this.tutHold) return; }
      this.t += dt; this.pt += dt;
      this.excite = Math.max(0, this.excite - dt * 0.25);
      this.runTimers();
      switch (this.phase) {
        case 'runup': this.updRunup(dt); break;
        case 'delivery': this.updDelivery(dt); break;
        case 'play': this.updPlay(dt); break;
        case 'replay': this.updReplay(dt); break;
        case 'padded': case 'dead': case 'appeal': case 'signal': case 'drsPrompt': case 'between': {
          const b = this.ball;
          if (b && b.state === 'free') { this.stepHit(b, dt); if (hyp(b.p.x - FC.x, b.p.z - FC.z) > BOUND + 3) { b.v = v(0, 0, 0); } }
          else if (b && b.state === 'padded') { this.stepHit(b, dt); }
          else if (b && b.state === 'delivery') { this.stepDelivery(b, dt); if (b.p.z < this.keeper.z + 0.3) { b.state = 'held'; b.holder = this.keeper; } }
          else if (b && b.state === 'held' && b.holder) b.p = v(b.holder.x, 1.0, b.holder.z);
          for (const e of this.ents) if (e.walkOff) { this.moveTo(e, e.x + this.hand * 6, e.z - 8, 1.6, dt, 'sad'); e.pp = { bat: true }; e.prate = 4.5; }
          this.settlePlayers(dt);
          break;
        }
        default: break;
      }
      if (this.replay && this.replay.opt.noEnd) this.updReplay(dt);
      for (const e of this.ents) { e.pt += dt * (e.prate || 1); if (e.pmax) e.pt = Math.min(e.pt, e.pmax); }
      this.record();
      this.updCamera(dt);
    },

    // ------------------------------------------------ camera
    camPreset() {
      const c = this.cam, port = c.h > c.w * 1.05, b = this.ball ? this.ball.p : v(0, 0, 10);
      const hand = this.hand || 1;
      switch (this.camMode) {
        case 'orbit': { const a = this.t * 0.07; return { pos: v(Math.sin(a) * 42, 13, 10 + Math.cos(a) * 42), tgt: v(0, 0, 10), fov: 42, minX: 40, snap: true }; }
        case 'umpire': { const u = this.umpire || { x: 0.75, z: 22 }; return { pos: v(u.x + 0.9, 1.7, u.z - 4.6), tgt: v(u.x, 1.35, u.z), fov: port ? 40 : 30, minX: 24 }; }
        case 'follow': {
          const dist = hyp(b.x, b.z - 1), w = clamp(dist / 8, 0, 1);
          let dx = b.x / (dist || 1) * w, dz = (b.z - 1) / (dist || 1) * w + (1 - w); const dl = hyp(dx, dz) || 1; dx /= dl; dz /= dl;
          const by = Math.min(b.y, 25), back = 20 + dist * 0.3 + by * 0.4;
          return { pos: v(b.x - dx * back, 11 + dist * 0.15 + by * 0.6, b.z - dz * back), tgt: v(b.x, by * 0.7, b.z), fov: port ? 56 : 44, minX: 40 };
        }
        case 'drs': return { pos: v(-hand * 3.2, 3.4, 25), tgt: v(0, 0.3, 5.5), fov: port ? 34 : 28, minX: 22 };
        case 'repBehind': return { pos: v(-hand * 0.9, 1.55, -6.2), tgt: v(0, 1.0, 14), fov: port ? 36 : 28, minX: 22 };
        case 'repSide': return { pos: v(-hand * 13, 1.9, 3.2), tgt: v(0, 1.0, 2.2), fov: port ? 38 : 26, minX: 22 };
        case 'repBat': return { pos: v(-hand * 4.2, 1.4, 2.6), tgt: v(0, 0.9, 1.4), fov: port ? 34 : 24, minX: 18 };
        case 'repStumpsA': return { pos: v(-4.5, 0.9, -0.8), tgt: v(0, 0.45, 0.6), fov: port ? 40 : 30, minX: 26 };
        case 'repStumpsB': return { pos: v(-4.5, 0.9, 20.9), tgt: v(0, 0.45, 19.5), fov: port ? 40 : 30, minX: 26 };
        case 'repFollow': {
          const dist = hyp(b.x, b.z - 1), by = Math.min(b.y, 25);
          return { pos: v(b.x * 0.5 + 12, 8 + dist * 0.15 + by * 0.6, b.z * 0.5 - 14), tgt: v(b.x, by * 0.7, b.z), fov: port ? 56 : 44, minX: 40 };
        }
        default: // main broadcast
          return port ? { pos: v(0, 6.0, 50), tgt: v(0, 1.4, 5.0), fov: 26, minX: 8.5 } : { pos: v(0, 5.3, 46), tgt: v(0, 1.7, 3.5), fov: 16, minX: 13 };
      }
    },
    updCamera(dt) {
      if (this.phase === 'play' && this.camMode === 'main' && this.t > (this.camDelay || 0)) this.camMode = 'follow';
      if (this.replay) {
        const f = this.replayFrame(); if (f && f.ball) this._rb = f.ball;
      }
      const saveBall = this.ball;
      let pr;
      if (this.replay && this._rb && (this.camMode === 'repFollow')) { const tmp = this.ball; this.ball = { p: this._rb }; pr = this.camPreset(); this.ball = tmp; }
      else pr = this.camPreset();
      this.ball = saveBall;
      const k = pr.snap || this.camSnap ? 1 : 1 - Math.exp(-dt * (this.camMode === 'follow' || this.camMode === 'repFollow' ? 4.5 : 5));
      if (this.lastCamMode !== this.camMode && this.camMode !== 'follow' && this.camMode !== 'main') { this.camPos = pr.pos; this.camTgt = pr.tgt; }
      else if (this.lastCamMode !== this.camMode && this.camMode === 'main' && this.lastCamMode !== 'follow') { this.camPos = pr.pos; this.camTgt = pr.tgt; }
      else { this.camPos = G.M.lerp3(this.camPos, pr.pos, k); this.camTgt = G.M.lerp3(this.camTgt, pr.tgt, k); }
      this.lastCamMode = this.camMode;
      this.cam.minFovX = pr.minX || 30;
      this.cam.set(this.camPos, this.camTgt, pr.fov);
    },

    // ------------------------------------------------ rendering
    render(ctx) {
      const cam = this.cam;
      ctx.clearRect(0, 0, cam.w, cam.h);
      const r3 = G.R3D && G.R3D.ok;
      if (!r3) this.stadium.draw(ctx, cam, this.t, this.excite, this.night);
      const fr = this.replay ? this.replayFrame() : null;
      const ents = fr ? fr.ents : this.ents;
      const ball = fr ? fr.ball : (this.ball ? { ...this.ball.p, vis: this.ball.state !== 'held' } : null);
      const sA = fr ? fr.sA : this.stumpsA, sB = fr ? fr.sB : this.stumpsB;
      const umpD = this.camMode === 'umpire' && this.umpire ? cam.depth({ x: this.umpire.x, y: 1, z: this.umpire.z }) - 0.6 : -1e9;
      const vis = ents.filter(e => !(this.drsView && this.drsView.data.type === 'lbw' && (e.role === 'striker' || e.role === 'keeper')) && cam.depth({ x: e.x, y: 1, z: e.z }) >= umpD);
      const pip = fr ? null : this.pipState();
      if (r3) G.R3D.render(this, vis, ball, sA, sB, fr ? fr.t : this.t, pip);
      // aim marker / pitch marker
      if (this.phase === 'preBall' && this.userBowling) this.drawRing(ctx, this.aim.x, this.aim.z, 0.22, 'rgba(255,60,60,0.95)', true);
      if (!fr && this.userBatting) {
        const sp = this.D.showPitch;
        // where the bowler is going to land it: visible from the start of the run-up
        if (this.phase === 'runup' && !this.released && this.pendingDel) {
          const pd = this.pendingDel, pul = 0.75 + 0.25 * Math.sin(this.t * 9);
          const hard = sp === 'never', tx = pd.target.x + (hard ? 0 : pd.err.x), tz = pd.target.z + (hard ? 0 : pd.err.z);
          this.drawRing(ctx, tx, tz, hard ? 0.42 : 0.2, `rgba(255,230,0,${0.55 * pul})`, true);
          this.drawRing(ctx, tx, tz, hard ? 0.42 : 0.2, 'rgba(255,240,120,0.95)', false);
        }
        if (this.phase === 'delivery' && this.ball && this.ball.target && !this.ball.bounced) {
          const bt = this.ball.t;
          if (sp === 'always' || (sp === 'brief' && bt < 0.3)) this.drawRing(ctx, this.ball.target.x, this.ball.target.z, 0.18, 'rgba(255,230,0,0.9)', false);
        }
        // shot direction arrow on the grass
        if ((this.phase === 'preBall' || this.phase === 'runup' || this.phase === 'delivery') && this.aimDir !== null && this.aimDir !== undefined && this.striker) {
          const d = this.worldDir(this.aimDir), sx = this.striker.x, sz = 1.2;
          for (let i = 0; i < 9; i++) {
            const a0 = 2.5 + i * 3.2, a1 = a0 + 1.9;
            G.R.line3(ctx, cam, v(sx + d.x * a0, 0.02, sz + d.z * a0), v(sx + d.x * a1, 0.02, sz + d.z * a1), 0, `rgba(255,255,255,${0.75 - i * 0.07})`, 0.16);
          }
        }
      }
      if (this.ball && this.ball.pitch && !fr && (this.phase === 'delivery' || this.phase === 'dead' || this.phase === 'padded') && this.ball.state !== 'free') this.drawRing(ctx, this.ball.pitch.x, this.ball.pitch.z, 0.09, 'rgba(255,255,255,0.35)', true);
      if (r3) { if (ball && ball.vis) this.drawBall(ctx, ball, true); }
      else {
      // shadows
      for (const e of ents) G.shadow(ctx, cam, e.x + 0.15, e.z + 0.1, 0.45, 0.22);
      if (ball && ball.vis) G.shadow(ctx, cam, ball.x, ball.z, 0.06 + ball.y * 0.01, clamp(0.45 - ball.y * 0.02, 0.08, 0.45));
      // depth-sorted drawables
      const list = [];
      for (const e of vis) list.push({ d: cam.depth({ x: e.x, y: 1, z: e.z }), f: () => G.drawPerson(ctx, cam, e, this.t) });
      list.push({ d: cam.depth({ x: 0, y: 0.4, z: 0 }), f: () => G.drawStumps(ctx, cam, 0, sA, fr ? fr.t : this.t) });
      list.push({ d: cam.depth({ x: 0, y: 0.4, z: 20.12 }), f: () => G.drawStumps(ctx, cam, 20.12, sB, fr ? fr.t : this.t) });
      if (ball && ball.vis) list.push({ d: cam.depth(ball) - 0.05, f: () => this.drawBall(ctx, ball) });
      list.sort((a, b) => b.d - a.d);
      for (const it of list) it.f();
      }
      if (this.drsView) this.drawDRS(ctx);
      if (pip) this.drawRunPIP(ctx, pip, r3);
    },
    // where the side-on batters view goes (null when hidden)
    pipState() {
      const run = this.run, show = this.phase === 'play' && run && this.hitTime && this.t - this.hitTime > 0.45 && !this.boundaryDone;
      this.pipA = Math.max(0, Math.min(1, (this.pipA || 0) + (show ? 0.12 : -0.12)));
      if (this.pipA <= 0 || !this.striker) return null;
      const W = this.cam.w, H = this.cam.h, port = H > W;
      const w = Math.round(Math.min(port ? W * 0.66 : W * 0.42, 440)), h = Math.round(w * 0.42);
      const x = 12, y = port ? H - h - 40 : H - h - 14;
      const pc = this.pipCam || (this.pipCam = new G.Camera());
      if (pc.w !== w || pc.h !== h) pc.resize(w, h);
      pc.minFovX = 66; pc.set(v(16, 3.4, 10.06), v(0, 0.6, 10.06), 24);
      return { x, y, w, h, cam: pc, a: this.pipA };
    },
    // small side-on view of the 22 yards so you can see the batters running while the main camera follows the ball
    drawRunPIP(ctx, pip, r3) {
      const run = this.run, x0 = pip.x, y0 = pip.y, w = pip.w, h = pip.h, pc = pip.cam;
      if (!r3) {
      ctx.save(); ctx.globalAlpha = this.pipA; ctx.translate(x0, y0);
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(0, 0, w, h, 12); else ctx.rect(0, 0, w, h); ctx.clip();
      const gr = ctx.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2d6a36'); gr.addColorStop(0.35, '#3f8f45'); gr.addColorStop(1, '#2c6e34'); ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
      G.R.fillPoly(ctx, pc, [v(-1.5, 0, -2.5), v(1.5, 0, -2.5), v(1.5, 0, 22.6), v(-1.5, 0, 22.6)], '#cdb27a');
      for (const z of [1.22, 18.9]) G.R.line3(ctx, pc, v(-1.8, 0.01, z), v(1.8, 0.01, z), 0, 'rgba(255,255,255,0.9)', 0.06);
      const list = [];
      list.push({ d: pc.depth(v(0, 0.4, 0)), f: () => G.drawStumps(ctx, pc, 0, this.stumpsA, this.t) });
      list.push({ d: pc.depth(v(0, 0.4, 20.12)), f: () => G.drawStumps(ctx, pc, 20.12, this.stumpsB, this.t) });
      for (const e of this.ents) if (Math.abs(e.x) < 7 && e.z > -4 && e.z < 25) list.push({ d: pc.depth(v(e.x, 1, e.z)), f: () => G.drawPerson(ctx, pc, e, this.t) });
      const b = this.ball;
      if (b && Math.abs(b.p.x) < 9 && b.p.z > -4 && b.p.z < 25) list.push({ d: pc.depth(b.p), f: () => { const q = pc.project(b.p); if (q) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(2.5, BR * q.s), 0, 6.283); ctx.fill(); } } });
      list.sort((a, c) => c.d - a.d); for (const it of list) it.f();
      ctx.restore();
      }
      ctx.save(); ctx.globalAlpha = this.pipA;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, 12); else ctx.rect(x0, y0, w, h); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x0 + 10, y0 + 8, 112, 20);
      ctx.fillStyle = run.active ? '#7dff98' : '#fff'; ctx.font = '900 12px system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.fillText(run.active ? `RUNNING · ${run.done || 0}` : 'BATTERS', x0 + 16, y0 + 18);
      ctx.restore();
    },
    drawBall(ctx, p, trailOnly) {
      const q = this.cam.project(p); if (!q) return;
      const r = Math.max(2.2, BR * q.s);
      if (trailOnly) { // 3D draws the ball itself; keep a faint trail and a minimum-size dot so it never vanishes
        if (this.ball && this.ball.trail && !this.replay && this.ball.trail.length > 1 && r < 8) {
          ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = r * 1.1; ctx.lineCap = 'round'; ctx.beginPath();
          let first = true; for (const t of this.ball.trail) { const tq = this.cam.project(t); if (!tq) continue; if (first) { ctx.moveTo(tq.x, tq.y); first = false; } else ctx.lineTo(tq.x, tq.y); }
          ctx.lineTo(q.x, q.y); ctx.stroke();
        }
        if (BR * q.s < 2.2) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q.x, q.y, 2.2, 0, 6.283); ctx.fill(); }
        return;
      }
      if (this.ball && this.ball.trail && !this.replay && this.ball.trail.length > 1 && r < 8) {
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = r * 1.2; ctx.beginPath();
        let first = true; for (const t of this.ball.trail) { const tq = this.cam.project(t); if (!tq) continue; if (first) { ctx.moveTo(tq.x, tq.y); first = false; } else ctx.lineTo(tq.x, tq.y); }
        ctx.lineTo(q.x, q.y); ctx.stroke();
      }
      const g = ctx.createRadialGradient(q.x - r * 0.35, q.y - r * 0.35, r * 0.1, q.x, q.y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfcfcf');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 6.283); ctx.fill();
      if (r > 4) { ctx.strokeStyle = 'rgba(30,60,200,0.6)'; ctx.lineWidth = Math.max(0.6, r * 0.12); ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.7, -0.6, 1.2); ctx.stroke(); }
    },
    drawRing(ctx, x, z, r, col, fill) {
      const pts = []; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; pts.push(v(x + Math.cos(a) * r, 0.01, z + Math.sin(a) * r * 1.6)); }
      if (G.R.polyPath(ctx, this.cam, pts)) { if (fill) { ctx.fillStyle = col.replace(/[\d.]+\)$/, '0.35)'); ctx.fill(); } ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); }
    },
    drawDRS(ctx) {
      const dv = this.drsView, d = dv.data, cam = this.cam; if (d.type !== 'lbw') return;
      const t = this.t - dv.t0;
      ctx.fillStyle = 'rgba(5,10,30,0.45)'; ctx.fillRect(0, 0, cam.w, cam.h);
      // in-line corridor
      G.R.fillPoly(ctx, cam, [v(-SHW, 0.005, 0), v(SHW, 0.005, 0), v(SHW, 0.005, 19), v(-SHW, 0.005, 19)], 'rgba(40,120,255,0.35)');
      G.R.fillPoly(ctx, cam, [v(-1.5, 0.004, 0), v(1.5, 0.004, 0), v(1.5, 0.004, 19), v(-1.5, 0.004, 19)], 'rgba(255,255,255,0.06)');
      G.drawStumps(ctx, cam, 0, null, this.t);
      // stumps zone outline
      G.R.line3(ctx, cam, v(-SHW, 0, 0), v(-SHW, STH, 0), 0, 'rgba(120,200,255,0.9)', 0.012);
      G.R.line3(ctx, cam, v(SHW, 0, 0), v(SHW, STH, 0), 0, 'rgba(120,200,255,0.9)', 0.012);
      G.R.line3(ctx, cam, v(-SHW, STH, 0), v(SHW, STH, 0), 0, 'rgba(120,200,255,0.9)', 0.012);
      const tube = (pts, col, k) => { const n = Math.max(2, Math.floor(pts.length * clamp(k, 0, 1))); for (let i = 1; i < n; i++) G.R.line3(ctx, cam, pts[i - 1], pts[i], 0, col, BR * 2); };
      tube(d.path, 'rgba(255,80,60,0.95)', t / 1.6);
      if (d.pitch && t > 0.9) { this.drawRing(ctx, d.pitch.x, d.pitch.z, 0.05, d.pitching === 'IN LINE' ? 'rgba(80,255,120,1)' : 'rgba(255,60,60,1)', true); }
      if (t > 1.6) { const q = cam.project(d.imp); if (q) { ctx.fillStyle = d.impact === 'IN LINE' ? '#39ff88' : d.impact === 'OUTSIDE' ? '#ff4b4b' : '#ffcc33'; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(3, BR * q.s * 1.4), 0, 6.283); ctx.fill(); } }
      if (t > 2.4) tube(d.pred, 'rgba(90,170,255,0.85)', (t - 2.4) / 1.2);
      if (t > 3.6) { const q = cam.project(d.at); if (q) { ctx.fillStyle = d.wickets === 'HITTING' ? 'rgba(255,40,40,0.95)' : d.wickets === 'MISSING' ? 'rgba(60,220,120,0.95)' : 'rgba(255,200,40,0.95)'; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(4, BR * q.s), 0, 6.283); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); } }
    }
  };
})(window.G);
