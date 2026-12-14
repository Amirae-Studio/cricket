'use strict';
/* DOM UI: menus, toss, HUD, controls, DRS panels, field editor, scorecards */
window.G = window.G || {};
(function (G) {
  const $ = id => document.getElementById(id);
  const A = G.Audio;
  const Gm = () => G.Game;
  const SHOTS = {
    loft_off: { kind: 'loft', dir: 45, loft: true }, loft_str: { kind: 'loft', dir: 2, loft: true }, loft_leg: { kind: 'loft', dir: -50, loft: true },
    cut: { kind: 'cut', dir: 95 }, defend: { kind: 'defend', dir: 8 }, pull: { kind: 'pull', dir: -85 },
    drive_off: { kind: 'drive', dir: 38 }, drive_str: { kind: 'drive', dir: 4 }, flick: { kind: 'flick', dir: -40 },
    sweep: { kind: 'sweep', dir: -75 }, leave: { kind: 'leave' }
  };
  const timers = {};
  const flash = (el, cls, dur, key) => { clearTimeout(timers[key]); el.className = cls + ' show'; timers[key] = setTimeout(() => { el.className = cls; }, dur * 1000); };
  const fmtOv = b => `${Math.floor(b / 6)}.${b % 6}`;
  const last = n => n.split(' ').slice(-1)[0];

  const UI = G.UI = {
    cfg: { user: 'IND', opp: 'AUS', overs: 2, diff: 'medium' },
    init() {
      this.buildSetup();
      $('mPlay').onclick = () => { A.init(); A.click(); this.screen(G.save && G.save.practiced ? 'setup' : 'firstTime'); };
      $('mHow').onclick = () => { A.init(); this.screen('howto'); };
      $('hClose').onclick = () => { this.screen(Gm().match && !Gm().match.done && Gm().inn ? null : 'menu'); };
      $('mSound').onclick = $('pSound').onclick = () => { A.init(); A.setUser(!A.userOn); this.soundLabels(); G.save.sound = A.userOn; G.SDK.save(G.save); };
      $('sBack').onclick = () => this.screen('menu');
      $('sGo').onclick = () => { A.click(); this.startToss(); };
      $('tH').onclick = () => this.flip('H'); $('tT').onclick = () => this.flip('T');
      $('tBat').onclick = () => this.tossDecision(true); $('tBowl').onclick = () => this.tossDecision(false);
      $('tStart').onclick = () => { this.screen(null); Gm().afterToss(this.userBatsFirst); };
      $('btnPause').onclick = () => this.pause(true);
      $('pResume').onclick = () => this.pause(false);
      $('pCard').onclick = () => { this.renderCard(); this.screen('card'); this.cardBack = 'pause'; };
      $('pQuit').onclick = () => { this.coach(null); this.tut = null; this.tutWait = null; Gm().tutHold = false; this.showReady(false); Gm().paused = false; Gm().clearTimers(); Gm().match = null; this.showHUD(false); Gm().menuScene(); this.screen('menu'); this.refreshStats(); };
      $('btnCard').onclick = () => { Gm().paused = true; this.renderCard(); this.screen('card'); this.cardBack = null; };
      $('cClose').onclick = () => { if (this.cardBack === 'pause') this.screen('pause'); else if (this.cardBack === 'result') this.screen('result'); else { this.screen(null); Gm().paused = false; } };
      $('rCard').onclick = () => { this.renderCard(); this.screen('card'); this.cardBack = 'result'; };
      $('rAgain').onclick = () => { this.startToss(); };
      $('rMenu').onclick = () => { Gm().match = null; Gm().menuScene(); this.screen('menu'); this.refreshStats(); };
      $('btnField').onclick = () => this.openField();
      $('fDone').onclick = () => { this.screen(null); Gm().paused = false; };
      document.querySelectorAll('#fieldPresets button').forEach(b => b.onclick = () => { Gm().setFieldStyle(b.dataset.f); this.drawField(); this.markPreset(); });
      // batting pad
      const tap = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); A.init(); const b = $(id); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 150); fn(); });
      tap('bFront', () => this.proShot('front')); tap('bBack', () => this.proShot('back'));
      tap('bSpecial', () => this.proShot('special')); tap('bLeave', () => this.shot('leave'));
      document.querySelectorAll('#modes button').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); A.click(); this.setMode(b.dataset.mode); }));
      tap('mvL', () => this.moveBat(-1)); tap('mvR', () => this.moveBat(1));
      $('mPractice').onclick = () => { A.init(); A.click(); this.startPractice(); };
      $('pracSkip').onclick = () => { const g = Gm(); if (g.match && g.match.practice) g.nextPracticeStage(); };
      $('pracExit').onclick = () => $('pQuit').onclick();
      $('pdPlay').onclick = () => this.screen('setup'); $('pdAgain').onclick = () => this.startPractice();
      $('pdMenu').onclick = () => { Gm().match = null; Gm().menuScene(); this.screen('menu'); this.refreshStats(); };
      $('ftPrac').onclick = () => this.startPractice(); $('ftSkip').onclick = () => { G.save.practiced = true; G.SDK.save(G.save); this.screen('setup'); };
      this.initJoy();
      $('btnReady').addEventListener('pointerdown', e => { e.preventDefault(); A.init(); Gm().batterReady(); this.tutEvent('ready'); });
      $('coNext').onclick = () => this.tutNext();
      tap('eHit', () => this.easyShot(false)); tap('eLoft', () => this.easyShot(true)); tap('eLeave', () => this.shot('leave'));
      $('mCtrl').onclick = $('pCtrl').onclick = () => { A.click(); G.save.controls = this.ctrlMode() === 'easy' ? 'pro' : 'easy'; G.SDK.save(G.save); this.soundLabels(); };
      const bcv = $('bowlCv');
      bcv.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); A.init(); const r = bcv.getBoundingClientRect(); this.bowlTap((e.clientX - r.left) / r.width * 300, (e.clientY - r.top) / r.height * 260); });
      $('btnRun').addEventListener('pointerdown', e => { e.preventDefault(); this.tutEvent('run'); Gm().startRun(); });
      $('btnDive').addEventListener('pointerdown', e => { e.preventDefault(); Gm().dive(); });
      $('btnSkip').addEventListener('pointerdown', e => { e.preventDefault(); Gm().skipReplay(); });
      $('dpYes').onclick = () => this.drsAnswer(true); $('dpNo').onclick = () => this.drsAnswer(false);
      // canvas aiming
      const cv = $('cv');
      const aim = e => { const r = cv.getBoundingClientRect(); if (Gm().setAimFromScreen(e.clientX - r.left, e.clientY - r.top)) { e.preventDefault(); } };
      cv.addEventListener('pointerdown', e => { A.init(); aim(e); this.aimDrag = true; if (Gm().phase === 'runup') Gm().userLockMeter(); });
      cv.addEventListener('pointermove', e => { if (this.aimDrag) aim(e); });
      window.addEventListener('pointerup', () => { this.aimDrag = false; });
      window.addEventListener('keydown', e => this.key(e));
      this.fieldDrag();
      this.soundLabels();
    },
    soundLabels() {
      $('mSound').textContent = $('pSound').textContent = 'SOUND: ' + (A.userOn ? 'ON' : 'OFF');
      if (G.SDK.inYT) { $('mSound').style.display = $('pSound').style.display = 'none'; A.setUser(true); } // YouTube's own mute controls sound
      const m = this.ctrlMode(); $('mCtrl').textContent = $('pCtrl').textContent = 'CONTROLS: ' + m.toUpperCase();
      $('hud').classList.toggle('easy', m === 'easy'); $('hud').classList.toggle('pro', m === 'pro');
    },
    ctrlMode() { return (G.save && G.save.controls) || 'easy'; },
    easyShot(loft) {
      const g = Gm(); if (!g.userBatting) return;
      if (this.tutWait && this.tutWait.what === 'shot') this.tutEvent('shot');
      g.userEasyShot(loft);
    },
    // ---------------- simple bowling widget: 3 movement arrows + one-way arc meter with a no-ball zone
    bowlOpts() {
      const g = Gm(), list = G.DELIVERIES[g.bowlType] || [], hand = g.hand || 1, sx = this.joyMap().sx;
      const mv = d => (d.turn ? d.turn : (d.swing || 0) * hand); // sideways movement in world x
      const stock = list[0], st = mv(stock);
      const other = list.find(d => Math.abs(mv(d)) > 0.7 && Math.sign(mv(d)) !== Math.sign(st) && d !== stock);
      const straight = list.find(d => Math.abs(mv(d)) < 0.35 && !d.length && d.speed >= 0.95) || list.find(d => d.id === 'normal') || stock;
      let opts;
      if (g.isSpin) opts = [stock, straight, other || stock];
      else { const ins = list.find(d => d.id === 'inswing'), out = list.find(d => d.id === 'outswing'); opts = [ins, list.find(d => d.id === 'normal'), out]; }
      opts = opts.filter(Boolean).map(d => ({ d, side: Math.abs(mv(d)) < 0.35 ? 0 : Math.sign(mv(d)) * sx }));
      opts.sort((a, b) => a.side - b.side);
      const uniq = []; for (const o of opts) if (!uniq.find(u => u.d === o.d)) uniq.push(o);
      return uniq;
    },
    bowlTap(x, y) {
      const g = Gm(); if (!g.userBowling) return;
      if (g.phase === 'runup') { g.userLockMeter(); return; }
      if (g.phase !== 'preBall') return;
      if (y > 140) { this.swLock(!this._swLock); return; } // the swing arrows sweep by themselves: tap to lock (tap again to free)
      if (x < 165 && y < 95) { this.swLock(true, true); g.userBowlPress(); this.tutEvent && 0; }
    },
    swLock(on, quiet) { if (this._swLock === on) return; this._swLock = on; this._swT0 = performance.now(); if (!quiet) A.click(); },
    // while the bowler waits, the highlighted swing arrow sweeps left-right-left until the player locks it
    sweepSwing() {
      const g = Gm();
      if (!g.userBowling || g.phase !== 'preBall') { if (g.phase !== 'runup') this._swLock = false; return; }
      if (this._swLock) return;
      const o = this.bowlOpts(); if (o.length < 2) return;
      const n = o.length, seq = n === 3 ? [0, 1, 2, 1] : [0, 1], step = Math.floor((performance.now() - (this._swT0 || 0)) / 520);
      const i = seq[step % seq.length] ?? 0; if (o[i] && (!g.delivery || g.delivery.id !== o[i].d.id)) g.setDelivery(o[i].d.id);
    },
    drawBowl() {
      const g = Gm(); this.sweepSwing(); if ($('bowlPanel').classList.contains('hidden')) return;
      const cv = $('bowlCv'), c = cv.getContext('2d'); c.clearRect(0, 0, 300, 260);
      const cx = 160, cy = 250, R = 150, a0 = Math.PI, a1 = Math.PI * 1.72, A2 = f => a0 + f * (a1 - a0);
      // arc track
      c.lineCap = 'butt';
      c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 24; c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 18; c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
      c.strokeStyle = 'rgba(80,230,120,0.55)'; c.beginPath(); c.arc(cx, cy, R, A2(0.675), A2(0.905)); c.stroke();
      c.strokeStyle = 'rgba(40,255,120,0.95)'; c.beginPath(); c.arc(cx, cy, R, A2(0.75), A2(0.83)); c.stroke();
      const m = g.meter, f = m ? (m.locked !== null ? m.locked : m.val) : 0;
      if (m) { c.strokeStyle = m.locked !== null ? '#00e1ff' : '#ffd21a'; c.lineWidth = 18; c.beginPath(); c.arc(cx, cy, R, a0, A2(f)); c.stroke(); }
      // no-ball box at the end
      const ex = cx + Math.cos(a1) * R, ey = cy + Math.sin(a1) * R;
      c.save(); c.translate(ex, ey); c.rotate(a1 + Math.PI / 2);
      c.fillStyle = f >= 0.97 ? '#ff2a2a' : '#c0162a'; c.fillRect(-4, -16, 40, 32); c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(-4, -16, 40, 32);
      c.fillStyle = '#fff'; c.font = '900 15px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('NB', 16, 1); c.restore();
      // arrows
      const opts = g.phase === 'preBall' || g.phase === 'runup' ? this.bowlOpts() : [];
      const ox = 158, oy = 228;
      opts.forEach((o, i) => {
        const ang = -Math.PI / 2 + (opts.length === 3 ? (i - 1) : (i ? 1 : -1)) * 0.55, L = 70;
        const sel = g.delivery && g.delivery.id === o.d.id, tx = ox + Math.cos(ang) * L, ty = oy + Math.sin(ang) * L;
        const moving = g.phase === 'preBall' && !this._swLock;
        c.strokeStyle = sel ? (moving ? '#ffd21a' : '#fff') : 'rgba(255,255,255,0.4)'; c.lineWidth = sel ? 8 : 6; c.lineCap = 'round';
        c.beginPath(); c.moveTo(ox + Math.cos(ang) * 14, oy + Math.sin(ang) * 14);
        c.quadraticCurveTo(ox + Math.cos(ang) * 40 + o.side * 10, oy + Math.sin(ang) * 40, tx, ty); c.stroke();
        c.fillStyle = c.strokeStyle; c.beginPath(); const h = 14;
        c.moveTo(tx + Math.cos(ang) * h, ty + Math.sin(ang) * h); c.lineTo(tx + Math.cos(ang + 2.4) * h, ty + Math.sin(ang + 2.4) * h); c.lineTo(tx + Math.cos(ang - 2.4) * h, ty + Math.sin(ang - 2.4) * h); c.fill();
      });
      c.fillStyle = '#fff'; c.font = '900 15px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      if (g.delivery) { c.fillText((this._swLock || g.phase !== 'preBall' ? '\u{1F512} ' : '') + g.delivery.label.toUpperCase(), ox, 256); }
      if (g.phase === 'preBall' && opts.length > 1) {
        c.font = '900 13px system-ui,sans-serif'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.6)';
        const t = this._swLock ? 'SWING LOCKED \u00b7 TAP TO CHANGE' : 'TAP HERE TO LOCK SWING';
        c.strokeText(t, ox, 146); c.fillStyle = this._swLock ? '#7dffb0' : '#ffd21a'; c.fillText(t, ox, 146);
      }
      // bowl / release prompt
      if (g.phase === 'preBall') {
        c.fillStyle = '#ff5a3c'; c.beginPath(); c.roundRect ? c.roundRect(18, 30, 130, 52, 26) : c.rect(18, 30, 130, 52); c.fill();
        c.fillStyle = '#fff'; c.font = '900 22px system-ui,sans-serif'; c.fillText('BOWL ▶', 83, 64);
      } else if (g.phase === 'runup' && m && m.locked === null) {
        c.fillStyle = '#fff'; c.font = '900 16px system-ui,sans-serif'; c.fillText('TAP IN THE GREEN!', 120, 60);
      }
    },
    refreshStats() { const s = G.save || {}; $('mStats').textContent = s.played ? `Matches ${s.played} · Won ${s.won || 0} · Best score ${s.best || 0}` : 'Your first match awaits!'; },
    screen(name) {
      ['menu', 'setup', 'toss', 'bowlerSel', 'fieldEd', 'card', 'pause', 'break', 'result', 'howto', 'pracDone', 'firstTime'].forEach(s => $(s).classList.toggle('hidden', s !== name));
    },
    // ---------------- setup
    buildSetup() {
      const mk = (box, key) => {
        box.innerHTML = '';
        G.TEAMS.forEach(t => {
          const d = document.createElement('button'); d.className = 'team'; d.dataset.id = t.id;
          d.style.background = `linear-gradient(160deg,${t.shirt} 55%,${t.trim})`; d.style.color = '#fff'; d.style.textShadow = '0 1px 3px #000';
          d.innerHTML = `${t.code}<small>${t.name}</small>`;
          d.onclick = () => { A.click(); this.cfg[key] = t.id; if (this.cfg.user === this.cfg.opp) { const o = G.TEAMS.find(x => x.id !== t.id); this.cfg[key === 'user' ? 'opp' : 'user'] = o.id; } this.markSetup(); };
          box.appendChild(d);
        });
      };
      mk($('teamsA'), 'user'); mk($('teamsB'), 'opp');
      const ov = $('oversSel'); ov.innerHTML = '';
      [1, 2, 3, 5, 10, 20].forEach(n => { const b = document.createElement('button'); b.textContent = n + (n === 1 ? ' over' : ' overs'); b.dataset.v = n; b.onclick = () => { this.cfg.overs = n; this.markSetup(); }; ov.appendChild(b); });
      const df = $('diffSel'); df.innerHTML = '';
      ['easy', 'medium', 'hard'].forEach(n => { const b = document.createElement('button'); b.textContent = G.DIFF[n].name.toUpperCase(); b.dataset.v = n; b.onclick = () => { this.cfg.diff = n; this.markSetup(); }; df.appendChild(b); });
      this.markSetup();
    },
    markSetup() {
      document.querySelectorAll('#teamsA .team').forEach(d => { d.classList.toggle('sel', d.dataset.id === this.cfg.user); });
      document.querySelectorAll('#teamsB .team').forEach(d => { d.classList.toggle('sel', d.dataset.id === this.cfg.opp); d.classList.toggle('dis', d.dataset.id === this.cfg.user); });
      document.querySelectorAll('#oversSel button').forEach(b => b.classList.toggle('sel', +b.dataset.v === this.cfg.overs));
      document.querySelectorAll('#diffSel button').forEach(b => b.classList.toggle('sel', b.dataset.v === this.cfg.diff));
    },
    // ---------------- toss
    startToss() {
      Gm().newMatch(this.cfg); Gm().menuScene();
      this.screen('toss'); $('tossCall').classList.remove('hidden'); $('tossDecide').classList.add('hidden'); $('tossGo').classList.add('hidden');
      const u = G.TEAMS.find(t => t.id === this.cfg.user), o = G.TEAMS.find(t => t.id === this.cfg.opp);
      $('tossInfo').textContent = `${u.name} vs ${o.name} — call it!`;
      const c = $('coin'); c.style.transition = 'none'; c.style.transform = 'rotateY(0deg)'; this.coinRot = 0;
    },
    flip(call) {
      A.whoosh(); $('tossCall').classList.add('hidden');
      const res = Math.random() < 0.5 ? 'H' : 'T';
      const c = $('coin'); void c.offsetWidth; c.style.transition = 'transform 2.2s cubic-bezier(.2,.8,.3,1)';
      this.coinRot += 360 * 6 + (res === 'T' ? 180 : 0) - (this.coinRot % 360);
      c.style.transform = `rotateY(${this.coinRot}deg)`;
      $('tossInfo').textContent = 'Spinning...';
      setTimeout(() => {
        const won = res === call;
        const u = G.TEAMS.find(t => t.id === this.cfg.user), o = G.TEAMS.find(t => t.id === this.cfg.opp);
        A.beep(won ? 880 : 330);
        if (won) { $('tossInfo').textContent = `It's ${res === 'H' ? 'HEADS' : 'TAILS'}! ${u.name} won the toss.`; $('tossDecide').classList.remove('hidden'); }
        else {
          const aiBat = Math.random() < 0.5; this.userBatsFirst = !aiBat;
          $('tossInfo').textContent = `It's ${res === 'H' ? 'HEADS' : 'TAILS'}. ${o.name} won the toss and chose to ${aiBat ? 'BAT' : 'BOWL'} first.`;
          $('tossGo').classList.remove('hidden');
        }
      }, 2300);
    },
    tossDecision(bat) { this.userBatsFirst = bat; $('tossDecide').classList.add('hidden'); $('tossInfo').textContent = `You chose to ${bat ? 'BAT' : 'BOWL'} first.`; $('tossGo').classList.remove('hidden'); },
    // ---------------- HUD
    showHUD(on) { $('hud').classList.toggle('hidden', !on); },
    hideTransient() { this._bm = false; this._dv = false; $('bowlPanel').classList.toggle('hidden', !this._bp); ['drsPrompt', 'drsPanel', 'wkCard', 'overSum', 'replayTag', 'btnRun', 'btnDive', 'runCount', 'speed', 'meter', 'btnLock'].forEach(i => $(i).classList.add('hidden')); },
    updateScore() {
      const g = Gm(), m = g.match, inn = g.inn; if (!inn) return;
      const bt = m.teams[inn.batIdx].def, bw = m.teams[inn.bowlIdx].def;
      $('sbTeam').textContent = bt.code; $('sbTeam').style.background = bt.trim;
      $('sbScore').textContent = `${inn.runs}/${inn.wkts}`; $('sbOvers').textContent = m.practice ? `(NETS)` : `(${fmtOv(inn.balls)}/${m.overs})`;
      $('sbFree').classList.toggle('hidden', !inn.freeHit);
      if (inn.target) { const need = inn.target - inn.runs, balls = m.overs * 6 - inn.balls; $('sbTarget').textContent = need > 0 ? `Need ${need} from ${balls} ball${balls === 1 ? '' : 's'}` : 'Target reached!'; }
      else { const rr = inn.balls ? (inn.runs / inn.balls * 6).toFixed(2) : '0.00'; $('sbTarget').textContent = `vs ${bw.code} · RR ${rr}`; }
      const a = inn.bats[inn.atA], b = inn.bats[inn.atB];
      $('sbBat1').textContent = `🏏 ${a.p.name}${a.p.hand < 0 ? ' (L)' : ''}  ${a.runs} (${a.balls})`;
      $('sbBat2').textContent = `   ${b.p.name}  ${b.runs} (${b.balls})`;
      if (inn.bowler >= 0) { const w = inn.bowls[inn.bowler]; $('sbBowl').textContent = `⚾ ${w.p.name} ${w.wk}-${w.runs} (${fmtOv(w.balls)})`; } else $('sbBowl').textContent = '';
      $('sbOver').innerHTML = inn.overLog.map(s => `<span class="${s === '4' ? 'b4' : s === '6' ? 'b6' : s === 'W' ? 'bw' : (s === 'wd' || s === 'nb') ? 'bx' : ''}">${s === '0' ? '•' : s}</span>`).join('');
      $('btnField').classList.toggle('hidden', !g.userBowling);
      $('reviews').textContent = `Reviews — ${bt.code}: ${inn.reviews.bat} · ${bw.code}: ${inn.reviews.bowl}`;
    },
    banner(text, cls, dur) { const el = $('banner'); el.textContent = text; flash(el, cls || 'info', dur || 1.4, 'banner'); },
    toast(text, cls) { const el = $('toast'); el.textContent = text; flash(el, cls || '', 2.0, 'toast'); },
    timing(text, cls) { const el = $('timing'); el.textContent = text; flash(el, cls || 'ok', 1.1, 'timing'); },
    speed(kph, label) { const el = $('speed'); el.innerHTML = `${kph} km/h<small>${label}</small>`; el.classList.remove('hidden'); },
    showBatPad(on, active) {
      $('batPad').classList.toggle('hidden', !on); $('batPad').classList.toggle('wait', on && !active);
      $('leftPad').classList.toggle('hidden', !on); $('leftPad').classList.toggle('wait', on && !active);
      if (!this._tbKeep) $('tbar').classList.add('hidden');
      if (on) this.setMode(Gm().batMode || 'stroke');
    },
    setMode(m) { if (this.tutWait && this.tutWait.what === 'mode' && m === 'stroke') this.tutEvent('mode'); Gm().batMode = m; document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('sel', b.dataset.mode === m)); },
    proShot(foot) {
      const g = Gm(); if (!g.userBatting) return;
      if (this.tutWait && this.tutWait.what === 'shot') this.tutEvent('shot'); // un-freeze first, then swing
      g.userProShot(foot);
    },
    moveBat(screenDir) { const g = Gm(); if (!g.userBatting) return; const M = this.joyMap(); g.moveBatsman(0.15 * screenDir * M.sx); },
    timingBar(r) {
      const m = $('tbMark'); clearTimeout(this._tbT);
      if (r === null) { m.classList.remove('on'); this._tbKeep = false; $('tbar').classList.add('hidden'); return; }
      // r > 0 = early (left), r < 0 = late (right)
      m.style.left = (50 - Math.max(-1, Math.min(1, r)) * 50) + '%'; m.classList.add('on');
      $('tbar').classList.remove('hidden'); this._tbKeep = true;
      this._tbT = setTimeout(() => { this._tbKeep = false; $('tbar').classList.add('hidden'); }, 2200);
    },
    countdown(sec) {
      const el = $('countdown'); clearInterval(this._cdI);
      if (!sec) { el.classList.add('hidden'); return; }
      const g = Gm(), end = g.t + sec;
      const tick = () => { const left = Math.ceil(end - Gm().t); if (left <= 0 || Gm().phase !== 'between') { el.classList.add('hidden'); clearInterval(this._cdI); return; } el.textContent = `Next ball in ${left}`; el.classList.remove('hidden'); };
      tick(); this._cdI = setInterval(tick, 200);
    },
    startPractice() {
      const c = this.cfg, g = Gm();
      g.newMatch({ user: c.user, opp: c.opp, overs: 99, diff: c.diff === 'hard' ? 'medium' : c.diff, practice: true });
      this.tut = { on: true, seen: {} }; this.coach(null);
      this.screen(null); g.startInnings(0);
    },
    practiceTag() {
      const g = Gm(), P = g.match && g.match.practice, el = $('pracTag');
      if (!P || g.match.done) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden');
      $('pracTxt').textContent = `BATTING NETS · BALL ${Math.min(P.n + 1, P.N)}/${P.N}`;
      $('pracSkip').innerHTML = 'FINISH &#9654;';
    },
    practiceDone() { $('pracTag').classList.add('hidden'); this.coach(null); this.tut = null; this.screen('pracDone'); },
    showReady(on) { $('btnReady').classList.toggle('hidden', !on); },
    // ---------------- batting tutorial (practice nets): the coach freezes the game and explains one thing at a time
    coach(text, hl, next) {
      document.querySelectorAll('.co-hl').forEach(e => e.classList.remove('co-hl'));
      if (!text) { $('coach').classList.add('hidden'); this.coachNext = null; return; }
      $('coTxt').innerHTML = text; $('coach').classList.remove('hidden');
      (hl || []).forEach(id => { const el = $(id); if (el) el.classList.add('co-hl'); });
      $('coNext').parentElement.classList.toggle('hidden', !next); this.coachNext = next || null;
    },
    tutNext() { const f = this.coachNext; this.coach(null); if (f) f(); },
    hold(on) { Gm().tutHold = on; },
    // a queue of cards; each card is [text, highlightIds, waitFor] where waitFor is an action name or 'next'
    tutRun(cards, done) {
      const step = () => {
        if (!cards.length) { this.tutWait = null; this.coach(null); this.hold(false); if (done) done(); return; }
        const [txt, hl, wait] = cards.shift();
        if (wait === 'ready' && !Gm().waitReady) { step(); return; }
        this.hold(true);
        this.tutWait = wait === 'next' ? null : { what: wait, then: step };
        this.coach(txt, hl, wait === 'next' ? step : null);
      };
      step();
    },
    tutEvent(what) {
      const T = this.tut, g = Gm(); if (!T || !T.on || !g.match || !g.match.practice) return;
      if (this.tutWait && this.tutWait.what === what) { const f = this.tutWait.then; this.tutWait = null; this.hold(false); f(); return; }
      if (what !== 'preBall') return;
      const n = g.match.practice.n; // balls already faced
      if (n === 0 && !T.seen.intro) {
        T.seen.intro = true;
        if (this.ctrlMode() === 'easy') { this.tutRun([
          ['Welcome to the <b>batting nets</b>! I will stop the game and show you each control. Nothing here counts.', [], 'next'],
          ['<b>1. AIM.</b> Drag the <b>joystick</b> towards where you want the ball to go. The dots inside are <b>fielders</b>: green = <b>GAP</b>, red = fielder in the way. <b>Try it now.</b>', ['joy'], 'aim'],
          ['<b>2. HIT</b> keeps the ball along the ground. <b>LOFT</b> hits it in the air (a fielder can catch it!). Front or back foot is picked for you.', ['eHit', 'eLoft'], 'next'],
          ['Take your time before every ball. When you are set, tap <b>READY</b> and the bowler runs in.', ['btnReady'], 'ready'],
        ]); return; }
        this.tutRun([
          ['Welcome to the <b>batting nets</b>! I will stop the game and show you each control. Nothing here counts.', [], 'next'],
          ['<b>1. AIM.</b> Drag the <b>joystick</b> towards where you want the ball to go on screen. The small <b>radar</b> shows the fielders: green = <b>GAP</b>, red = fielder in the way. <b>Try it now.</b>', ['joy', 'radarWrap'], 'aim'],
          ['Good! <b>2. SHOT TYPE.</b> <b>PUSH</b> = soft, for a quick single. <b>STROKE</b> = hard along the ground. <b>LOFT</b> = in the air (fielders can catch it!). <b>Tap STROKE.</b>', ['modes'], 'mode'],
          ['<b>3. MOVE BATSMAN</b> (optional): shuffle across the crease before the ball, e.g. to reach wide balls.', ['moveBat'], 'next'],
          ['Take your time before every ball. When you are set, tap <b>READY</b> and the bowler runs in.', ['btnReady'], 'ready'],
        ]);
      } else if (n === 2 && !T.seen.solo) {
        T.seen.solo = true;
        this.tutRun([['Now <b>you</b> time it! Press the button <b>just before</b> the ball reaches the bat. The bar at the top shows <b>EARLY / PERFECT / LATE</b>. Early = leg side, late = off side.', ['tbar'], 'next']]);
      } else if (n === 3 && !T.seen.loft) {
        T.seen.loft = true;
        this.tutRun([[this.ctrlMode() === 'easy' ? 'Try a <b>LOFT</b>: aim at a <b>green gap</b>, then tap LOFT. If a fielder is under it, it can be caught!' : 'Try a <b>LOFT</b>: pick LOFT, aim at a <b>green gap</b>, then FRONT FOOT. If a fielder is under it, it can be caught!', this.ctrlMode() === 'easy' ? ['eLoft', 'joy'] : ['modes', 'radarWrap'], 'next']]);
      } else if (n === 4 && !T.seen.back) {
        T.seen.back = true;
        this.tutRun([[this.ctrlMode() === 'easy' ? 'This one will be <b>SHORT</b> (yellow ring far from you). Aim to the leg side for a <b>pull</b> or the off side for a <b>cut</b>, then HIT.' : 'This one will be <b>SHORT</b> (yellow ring far from you). Use <b>BACK FOOT</b>: aim to the leg side for a <b>pull</b>, off side for a <b>cut</b>.', this.ctrlMode() === 'easy' ? ['joy'] : ['bBack', 'joy'], 'next']]);
      } else if (n === 5 && !T.seen.last) {
        T.seen.last = true;
        this.tutRun([[this.ctrlMode() === 'easy' ? 'Last ball! Aim, then HIT or LOFT on time. <b>LEAVE</b> lets a wide one go. (Want more shots? Switch <b>CONTROLS: PRO</b> in the menu.)' : 'Last ball! Use everything: aim, shot type, foot and timing. <b>SPECIAL</b> = sweep, <b>LEAVE</b> = let it go.', this.ctrlMode() === 'easy' ? ['eLeave'] : ['bSpecial', 'bLeave'], 'next']]);
      }
    },
    // called every frame in practice: freezes at the key moments of the first two balls
    tutTick() {
      const T = this.tut, g = Gm(); if (!T || !T.on || !g.match || !g.match.practice || this.tutWait || g.tutHold) return;
      const n = g.match.practice.n, b = g.ball;
      if (n === 0 && g.phase === 'runup' && !T.seen['ring' + n] && g.pendingDel && g.bowler && g.bowler.z < 26) {
        T.seen['ring' + n] = true;
        this.tutRun([[this.ctrlMode() === 'easy' ? 'See the <b>yellow ring</b> on the pitch? That is where the ball will land. Watch it, and hit <b>just before</b> the ball reaches the bat.' : 'See the <b>yellow ring</b> on the pitch? That is where the ball will land. <b>Close to you = full ball → FRONT FOOT.</b> Far from you = short ball → BACK FOOT.', [], 'next']]);
        return;
      }
      if (n < 2 && g.phase === 'delivery' && b && !g.swing && !T.seen['shot' + n]) {
        const at = g.predictAt(b, 1.6, false);
        if (b.t >= at.t - 0.2) {
          T.seen['shot' + n] = true;
          const back = at.p.y > 1.0, easy = this.ctrlMode() === 'easy', id = easy ? 'eHit' : back ? 'bBack' : 'bFront';
          this.tutWaitShot = id;
          this.tutRun([[`<b>NOW!</b> The ball is about to reach you. Tap <b>${easy ? 'HIT' : back ? 'BACK FOOT' : 'FRONT FOOT'}</b>!`, [id], 'shot']]);
        }
        return;
      }
      if (n < 2 && g.phase === 'play' && !T.seen['run' + n] && !g.run.active && g.t - (g.hitTime || 0) > 0.35 && g.aiShouldRun()) {
        T.seen['run' + n] = true;
        this.tutRun([['Nice shot! Now tap <b>RUN</b> (right side) to take a run. A <b>green</b> RUN button means it is safe.', ['btnRun'], 'run']]);
      }
    },
    // ---------------- shot-direction joystick + live field radar
    joyMap() { // world (x,z) -> radar unit coords, matching what the main camera shows
      const g = Gm(), cam = g.cam; let sx = -1, sz = 1;
      if (cam && cam.project) {
        const a = cam.project({ x: -3, y: 0, z: 10 }), b = cam.project({ x: 3, y: 0, z: 10 }), c = cam.project({ x: 0, y: 0, z: 0 }), d = cam.project({ x: 0, y: 0, z: 20 });
        if (a && b) sx = b.x > a.x ? 1 : -1; if (c && d) sz = d.y > c.y ? 1 : -1;
      }
      return { sx, sz, f: (x, z) => ({ u: sx * x / 76, w: sz * (z - 1) / 76 }) };
    },
    screenToAim(u, w) { const g = Gm(), M = this.joyMap(), x = u / M.sx, z = w / M.sz; return Math.round(Math.atan2(-x * (g.hand || 1), z) * 180 / Math.PI); },
    initJoy() {
      const el = $('joy');
      const set = e => {
        const g = Gm(); if (!g.userBatting) return;
        const r = el.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * 2 - 1, w = (e.clientY - r.top) / r.height * 2 - 1;
        if (Math.hypot(u, w) < 0.22) { g.aimDir = null; return; }
        g.aimDir = this.screenToAim(u, w);
        if (this.tutWait && this.tutWait.what === 'aim') setTimeout(() => this.tutEvent('aim'), 600);
      };
      let down = false;
      el.addEventListener('pointerdown', e => { e.preventDefault(); A.init(); down = true; try { el.setPointerCapture(e.pointerId); } catch (_) { } set(e); });
      el.addEventListener('pointermove', e => { if (down) { e.preventDefault(); set(e); } });
      const up = () => { down = false; };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      // keyboard: hold arrow keys (two at once for diagonals)
      this.arrows = {};
      const upd = () => { const A2 = this.arrows, u = (A2.arrowright ? 1 : 0) - (A2.arrowleft ? 1 : 0), w = (A2.arrowdown ? 1 : 0) - (A2.arrowup ? 1 : 0); if (u || w) Gm().aimDir = this.screenToAim(u, w); };
      window.addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (k.startsWith('arrow') && Gm().userBatting) { e.preventDefault(); this.arrows[k] = true; upd(); } });
      window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k.startsWith('arrow')) this.arrows[k] = false; });
    },
    drawJoy() {
      if ($('leftPad').classList.contains('hidden')) return;
      const g = Gm(), aim = g.aimDir, has = aim !== null && aim !== undefined, M = this.joyMap();
      // --- radar
      const cv = $('radarCv'), c = cv.getContext('2d'), W = cv.width, C = W / 2, R = W / 2 - 4;
      const P = (x, z) => { const q = M.f(x, z); return { x: C + q.u * R, y: C + q.w * R }; };
      c.clearRect(0, 0, W, W);
      c.save(); c.beginPath(); c.arc(C, C, R, 0, 6.283); c.clip();
      c.fillStyle = 'rgba(10,40,25,0.78)'; c.fillRect(0, 0, W, W);
      const F = P(0, G.FIELD.FC.z);
      c.strokeStyle = 'rgba(180,255,210,0.8)'; c.lineWidth = 3; c.beginPath(); c.arc(F.x, F.y, G.FIELD.BOUND / 76 * R, 0, 6.283); c.stroke();
      c.strokeStyle = 'rgba(180,255,210,0.35)'; c.lineWidth = 2; c.setLineDash([6, 6]); c.beginPath(); c.arc(F.x, F.y, G.FIELD.CIRCLE / 76 * R, 0, 6.283); c.stroke(); c.setLineDash([]);
      const p0 = P(-1.5, -1), p1 = P(1.5, 21); c.fillStyle = 'rgba(215,192,138,0.85)'; c.fillRect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
      const fl = (g.ents || []).filter(e => e.role === 'f' || e.role === 'keeper' || e.role === 'bowler');
      let blocked = null; const sxw = g.striker ? g.striker.x : 0, S = P(sxw, 1);
      if (has) {
        const d = g.worldDir(aim);
        for (const e of fl) { const rx = e.x - sxw, rz = e.z - 1, along = rx * d.x + rz * d.z; if (along < 4) continue; const perp = Math.abs(rx * d.z - rz * d.x); if (perp < 2.2 + along * 0.13) { if (!blocked || along < blocked.along) blocked = { e, along }; } }
        const d1 = g.worldDir(aim - 9), d2 = g.worldDir(aim + 9), E1 = P(sxw + d1.x * 80, 1 + d1.z * 80), E2 = P(sxw + d2.x * 80, 1 + d2.z * 80);
        c.fillStyle = blocked ? 'rgba(255,60,60,0.5)' : 'rgba(255,255,150,0.5)';
        c.beginPath(); c.moveTo(S.x, S.y); c.lineTo(E1.x, E1.y); c.lineTo(E2.x, E2.y); c.closePath(); c.fill();
      }
      for (const e of fl) { const q = P(e.x, e.z), hot = blocked && blocked.e === e; c.fillStyle = hot ? '#ff4a4a' : e.role === 'keeper' ? '#ffd23c' : '#ffe9a8'; c.beginPath(); c.arc(q.x, q.y, hot ? 10 : 8, 0, 6.283); c.fill(); }
      c.fillStyle = '#4db3ff'; c.beginPath(); c.arc(S.x, S.y, 9, 0, 6.283); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(180,255,210,0.8)'; c.lineWidth = 3; c.beginPath(); c.arc(C, C, R, 0, 6.283); c.stroke();
      const lbl = $('joyLbl'), txt = !has ? 'AUTO AIM' : (blocked ? 'FIELDER · ' : 'GAP! · ') + this.zoneName(aim);
      if (lbl.textContent !== txt) { lbl.textContent = txt; lbl.style.color = !has ? '#fff' : blocked ? '#ff9a9a' : '#9dffb0'; }
      // --- joystick: ring with 8 direction arrows + knob
      const jc = $('joyCv'), j = jc.getContext('2d'), JW = jc.width, JC = JW / 2, JR = JW / 2 - 10;
      j.clearRect(0, 0, JW, JW);
      if (this.ctrlMode() === 'easy') {
        j.save(); j.beginPath(); j.arc(JC, JC, JR, 0, 6.283); j.clip(); j.fillStyle = 'rgba(10,40,25,0.7)'; j.fillRect(0, 0, JW, JW);
        const Q = (x, z) => { const q = M.f(x, z); return { x: JC + q.u * JR, y: JC + q.w * JR }; };
        const SS = Q(sxw, 1);
        if (has) { const d1 = g.worldDir(aim - 9), d2 = g.worldDir(aim + 9), E1 = Q(sxw + d1.x * 80, 1 + d1.z * 80), E2 = Q(sxw + d2.x * 80, 1 + d2.z * 80); j.fillStyle = blocked ? 'rgba(255,60,60,0.45)' : 'rgba(255,255,150,0.45)'; j.beginPath(); j.moveTo(SS.x, SS.y); j.lineTo(E1.x, E1.y); j.lineTo(E2.x, E2.y); j.closePath(); j.fill(); }
        for (const e of fl) { const q = Q(e.x, e.z), hot = blocked && blocked.e === e; j.fillStyle = hot ? '#ff4a4a' : '#ffe9a8'; j.beginPath(); j.arc(q.x, q.y, hot ? 9 : 7, 0, 6.283); j.fill(); }
        j.restore();
      } else { j.fillStyle = 'rgba(0,0,0,0.28)'; j.beginPath(); j.arc(JC, JC, JR, 0, 6.283); j.fill(); }
      j.strokeStyle = 'rgba(255,255,255,0.85)'; j.lineWidth = 5; j.beginPath(); j.arc(JC, JC, JR, 0, 6.283); j.stroke();
      j.strokeStyle = 'rgba(255,255,255,0.4)'; j.lineWidth = 3; j.beginPath(); j.arc(JC, JC, JR * 0.62, 0, 6.283); j.stroke();
      let ka = null;
      if (has) { const d = g.worldDir(aim), q = M.f(d.x, 1 + d.z); ka = Math.atan2(q.w, q.u); }
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 - Math.PI / 2, near = ka !== null && Math.abs(Math.atan2(Math.sin(a - ka), Math.cos(a - ka))) < Math.PI / 8;
        const r0 = JR * 0.8, tip = { x: JC + Math.cos(a) * (r0 + 14), y: JC + Math.sin(a) * (r0 + 14) };
        const l = { x: JC + Math.cos(a - 0.11) * r0, y: JC + Math.sin(a - 0.11) * r0 }, rr = { x: JC + Math.cos(a + 0.11) * r0, y: JC + Math.sin(a + 0.11) * r0 };
        j.fillStyle = near ? (blocked ? '#ff6b6b' : '#7dff98') : 'rgba(255,255,255,0.9)';
        j.beginPath(); j.moveTo(tip.x, tip.y); j.lineTo(l.x, l.y); j.lineTo(rr.x, rr.y); j.closePath(); j.fill();
      }
      let kx = JC, ky = JC; if (ka !== null) { kx = JC + Math.cos(ka) * JR * 0.5; ky = JC + Math.sin(ka) * JR * 0.5; }
      if (this.ctrlMode() === 'easy') { j.globalAlpha = 0.75; }
      const kg = j.createRadialGradient(kx - 12, ky - 12, 4, kx, ky, 46); kg.addColorStop(0, '#ffffff'); kg.addColorStop(1, !has ? '#a7adb8' : blocked ? '#ff9a9a' : '#9dffb0');
      j.fillStyle = 'rgba(0,0,0,0.3)'; j.beginPath(); j.arc(kx + 3, ky + 5, 44, 0, 6.283); j.fill();
      j.fillStyle = kg; j.beginPath(); j.arc(kx, ky, this.ctrlMode() === 'easy' ? 30 : 42, 0, 6.283); j.fill(); j.globalAlpha = 1;
    },
    zoneName(a) {
      const z = [[-180, -150, 'FINE LEG'], [-150, -112, 'SQ. LEG'], [-112, -72, 'SQUARE LEG'], [-72, -38, 'MIDWICKET'], [-38, -12, 'MID-ON'], [-12, 12, 'STRAIGHT'], [12, 38, 'MID-OFF'], [38, 70, 'COVERS'], [70, 108, 'POINT'], [108, 150, 'GULLY / 3RD MAN'], [150, 181, 'THIRD MAN']];
      for (const [lo, hi, n] of z) if (a >= lo && a < hi) return n; return '';
    },
    showDive(on) { if (this._dv === on) return; this._dv = on; $('btnDive').classList.toggle('hidden', !on); },
    showRun(on) { if (!on) this.showDive(false); $('btnRun').classList.toggle('hidden', !on); $('runCount').classList.toggle('hidden', !on); $('runCount').textContent = ''; },
    runHint(safe) { $('btnRun').classList.toggle('safe', !!safe); },
    runCount(n) { $('runCount').textContent = `${n} run${n > 1 ? 's' : ''}`; },
    shot(id, btn) {
      const g = Gm(); if (!g.userBatting) return;
      const s = SHOTS[id]; if (!s) return;
      if (btn) { btn.classList.add('hit'); setTimeout(() => btn.classList.remove('hit'), 150); }
      g.userShot(s.kind, s.dir, s.loft);
    },
    showBowlPanel(on) { this._bp = on; $('bowlPanel').classList.toggle('hidden', !(on || this._bm)); $('bowlHint').style.visibility = on ? 'visible' : 'hidden'; },
    setDeliveries(list, sel) { const g = Gm(), o = this.bowlOpts(); if (!o.find(x => x.d.id === sel) && o.length) g.setDelivery(o[Math.floor(o.length / 2)].d.id); },
    showMeter(on) { this._bm = on; $('bowlPanel').classList.toggle('hidden', !(on || this._bp)); },
    setMeter() { },
    replayTag(on, skippable) { $('replayTag').classList.toggle('hidden', !on); $('btnSkip').classList.toggle('hidden', !skippable); },
    wicketCard(w) { if (!w) return; const el = $('wkCard'); el.innerHTML = `<div class="n">${w.name}</div><div class="h">${w.how}</div><div class="s">${w.runs} <small>(${w.balls})</small></div>`; el.classList.remove('hidden'); Gm().after(2.1, () => el.classList.add('hidden')); },
    overSummary(inn, ov) { const el = $('overSum'); el.innerHTML = `END OF OVER ${ov}<br><b>${inn.overRuns} run${inn.overRuns === 1 ? '' : 's'}</b> · ${inn.runs}/${inn.wkts}`; el.classList.remove('hidden'); Gm().after(1.8, () => el.classList.add('hidden')); },
    // ---------------- bowler selection
    selectBowler(list, cb) {
      const g = Gm(), inn = g.inn, box = $('bowlerList'); box.innerHTML = '';
      list.forEach(i => { const b = inn.bowls[i]; const bt = document.createElement('button'); bt.innerHTML = `<span>${b.p.name}<br><span class="t">${G.BOWL_NAME[b.p.bowl]} · skill ${b.p.bowlSkill}</span></span><span>${fmtOv(b.balls)} ov · ${b.wk}-${b.runs}</span>`; bt.onclick = () => { A.click(); this.screen(null); cb(i); }; box.appendChild(bt); });
      this.screen('bowlerSel');
    },
    // ---------------- field editor
    openField() {
      const g = Gm(); if (!g.userBowling || !g.inn || g.inn.bowler < 0) return;
      g.paused = true; this.screen('fieldEd'); this.markPreset(); this.drawField();
    },
    markPreset() { const g = Gm(); const st = g.inn.fieldStyle[g.bowlKind]; document.querySelectorAll('#fieldPresets button').forEach(b => b.classList.toggle('sel', b.dataset.f === st)); },
    fieldMap() { const cv = $('fieldCv'), W = cv.width, s = (W / 2 - 6) / G.FIELD.BOUND; return { W, s, cx: W / 2, cy: W / 2 + 0 }; },
    toCv(x, z) { const m = this.fieldMap(); return { x: m.cx + x * m.s, y: m.cy - (z - G.FIELD.FC.z) * m.s }; },
    drawField() {
      const g = Gm(), cv = $('fieldCv'), c = cv.getContext('2d'), m = this.fieldMap();
      c.clearRect(0, 0, m.W, m.W);
      c.fillStyle = '#3f9a3c'; c.beginPath(); c.arc(m.cx, m.cy, G.FIELD.BOUND * m.s, 0, 6.29); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.setLineDash([4, 4]); c.beginPath(); c.arc(m.cx, m.cy, G.FIELD.CIRCLE * m.s, 0, 6.29); c.stroke(); c.setLineDash([]);
      const p0 = this.toCv(-1.5, 0), p1 = this.toCv(1.5, 20.12); c.fillStyle = '#cdb27a'; c.fillRect(p0.x, p1.y, p1.x - p0.x, p0.y - p1.y);
      c.font = 'bold 9px system-ui'; c.textAlign = 'center';
      const fl = g.currentField();
      const hand = g.hand || 1;
      c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(hand > 0 ? 'OFF' : 'LEG', 22, m.cy); c.fillText(hand > 0 ? 'LEG' : 'OFF', m.W - 22, m.cy);
      const bt = this.toCv(0.4 * hand, 1); c.fillStyle = '#fff'; c.beginPath(); c.arc(bt.x, bt.y, 4, 0, 6.29); c.fill();
      fl.forEach((f, i) => {
        const w = g.fielderXZ(f), p = this.toCv(w.x, w.z);
        c.fillStyle = i === this.dragI ? '#ffcc00' : g.bwDef.shirt; c.strokeStyle = '#fff'; c.lineWidth = 2;
        c.beginPath(); c.arc(p.x, p.y, 8, 0, 6.29); c.fill(); c.stroke();
        c.fillStyle = '#fff'; c.fillText(f.n, p.x, p.y - 11);
      });
      const kz = g.isSpin ? -0.85 : -12.5, kp = this.toCv(0, kz); c.fillStyle = '#222'; c.beginPath(); c.arc(kp.x, kp.y, 6, 0, 6.29); c.fill(); c.fillStyle = '#fff'; c.fillText('WK', kp.x, kp.y + 16);
    },
    fieldDrag() {
      const cv = $('fieldCv');
      const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
      cv.addEventListener('pointerdown', e => {
        const g = Gm(), p = pos(e); let best = -1, bd = 22;
        g.currentField().forEach((f, i) => { const w = g.fielderXZ(f), q = this.toCv(w.x, w.z); const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = i; } });
        this.dragI = best; if (best >= 0) cv.setPointerCapture(e.pointerId); this.drawField();
      });
      cv.addEventListener('pointermove', e => {
        if (this.dragI === undefined || this.dragI < 0) return;
        const g = Gm(), p = pos(e), m = this.fieldMap();
        let x = (p.x - m.cx) / m.s, z = G.FIELD.FC.z - (p.y - m.cy) / m.s;
        const dc = Math.hypot(x - G.FIELD.FC.x, z - G.FIELD.FC.z); if (dc > G.FIELD.BOUND - 3) { const k = (G.FIELD.BOUND - 3) / dc; x *= k; z = G.FIELD.FC.z + (z - G.FIELD.FC.z) * k; }
        const hand = g.hand || 1, d = Math.max(3, Math.hypot(x, z)), a = Math.atan2(-x * hand, z) * 180 / Math.PI;
        const fl = g.currentField(); fl[this.dragI] = { n: fl[this.dragI].n, a, d };
        g.inn.fieldStyle[g.bowlKind] = 'custom'; this.markPreset();
        g.placeFielders(); this.drawField();
      });
      const up = () => { this.dragI = -1; this.drawField(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    },
    // ---------------- DRS
    drsPrompt(left, sec, cb) {
      const el = $('drsPrompt'); el.classList.remove('hidden'); $('dpLeft').textContent = `${left} review${left === 1 ? '' : 's'} remaining · decide in ${sec}s`;
      this.drsCb = cb; const fill = $('dpFill'); fill.style.transition = 'none'; fill.style.width = '100%'; void fill.offsetWidth; fill.style.transition = `width ${sec}s linear`; fill.style.width = '0%';
      this.drsTok = Math.random();
      const tok = this.drsTok; Gm().after(sec, () => { if (this.drsTok === tok && this.drsCb) this.drsAnswer(false); });
    },
    drsAnswer(yes) { const cb = this.drsCb; this.drsCb = null; this.drsTok = 0; $('drsPrompt').classList.add('hidden'); A.click(); if (cb) cb(yes); },
    drsPanel(d, done) {
      const el = $('drsPanel'), rows = $('drsRows'), fin = $('drsFinal'), ecv = $('edgeCv');
      el.classList.remove('hidden'); rows.innerHTML = ''; fin.textContent = ''; fin.className = '';
      const g = Gm(), after = (t, f) => g.after(t, f);
      const col = s => s === 'IN LINE' || s === 'HITTING' ? (s === 'HITTING' ? 'r' : 'g') : s === 'MISSING' ? 'g' : s.includes('UMPIRE') ? 'y' : 'r';
      const addRow = (k, val, cls) => { const r = document.createElement('div'); r.className = 'drs-row'; r.innerHTML = `<span>${k}</span><span class="${cls}">${val}</span>`; rows.appendChild(r); requestAnimationFrame(() => r.classList.add('show')); A.beep(700); };
      if (d.type === 'lbw') {
        $('drsTitle').textContent = 'BALL TRACKING'; ecv.classList.add('hidden');
        after(1.1, () => addRow('PITCHING', d.pitching, d.pitching === 'IN LINE' ? 'g' : 'r'));
        after(1.9, () => addRow('IMPACT', d.impact, d.impact === 'IN LINE' ? 'g' : d.impact === 'OUTSIDE' ? 'r' : 'y'));
        after(3.9, () => addRow('WICKETS', d.wickets, d.wickets === 'HITTING' ? 'r' : d.wickets === 'MISSING' ? 'g' : 'y'));
        after(5.0, () => {
          let out; if (d.verdict === 'UC') out = d.given; else out = d.verdict === 'OUT';
          fin.textContent = d.verdict === 'UC' ? `UMPIRE'S CALL · ${out ? 'OUT' : 'NOT OUT'}` : out ? 'OUT' : 'NOT OUT'; fin.className = out ? 'out' : 'notout'; A.beep(out ? 300 : 900);
        });
        after(6.4, () => { el.classList.add('hidden'); done(); });
      } else {
        $('drsTitle').textContent = 'EDGE DETECTION'; ecv.classList.remove('hidden');
        const c = ecv.getContext('2d'); const t0 = performance.now(); const spikeAt = 0.55;
        const noise = Array.from({ length: 160 }, () => Math.random());
        const draw = () => {
          const k = Math.min(1, (performance.now() - t0) / 3000);
          c.fillStyle = '#020814'; c.fillRect(0, 0, 320, 90);
          c.strokeStyle = 'rgba(80,160,255,.25)'; c.beginPath(); c.moveTo(0, 45); c.lineTo(320, 45); c.stroke();
          c.strokeStyle = '#4aff9a'; c.lineWidth = 1.5; c.beginPath();
          const n = Math.floor(160 * k);
          for (let i = 0; i < n; i++) {
            const x = i * 2; let a = (noise[i] - 0.5) * 6;
            const dd = Math.abs(i / 160 - spikeAt);
            if (d.edge && dd < 0.04) a = (noise[i] - 0.5) * 80 * (1 - dd / 0.04);
            i ? c.lineTo(x, 45 + a) : c.moveTo(x, 45 + a);
          }
          c.stroke();
          c.strokeStyle = 'rgba(255,255,255,.35)'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(spikeAt * 320, 0); c.lineTo(spikeAt * 320, 90); c.stroke(); c.setLineDash([]);
          if (k < 1 && !$('drsPanel').classList.contains('hidden')) requestAnimationFrame(draw);
        };
        draw();
        after(3.3, () => addRow('BAT EDGE', d.edge ? 'SPIKE DETECTED' : 'NO EDGE', d.edge ? 'r' : 'g'));
        after(4.3, () => { fin.textContent = d.edge ? 'OUT' : 'NOT OUT'; fin.className = d.edge ? 'out' : 'notout'; A.beep(d.edge ? 300 : 900); });
        after(5.6, () => { el.classList.add('hidden'); ecv.classList.add('hidden'); done(); });
      }
    },
    thirdUmpire(out, done) {
      const el = $('drsPanel'), rows = $('drsRows'), fin = $('drsFinal');
      el.classList.remove('hidden'); $('edgeCv').classList.add('hidden'); rows.innerHTML = ''; fin.textContent = ''; fin.className = '';
      $('drsTitle').textContent = 'THIRD UMPIRE · RUN OUT';
      const r = document.createElement('div'); r.className = 'drs-row show'; r.innerHTML = '<span>Checking frame by frame…</span><span class="y">⏱</span>'; rows.appendChild(r);
      Gm().after(3.2, () => { fin.textContent = out ? 'OUT' : 'NOT OUT'; fin.className = out ? 'out' : 'notout'; A.beep(out ? 300 : 900); });
      Gm().after(4.6, () => { el.classList.add('hidden'); done(); });
    },
    // ---------------- pause / cards / results
    pause(on) {
      const g = Gm(); g.paused = on; this.screen(on ? 'pause' : null);
      if (on) A.suspend(); else A.resume();
    },
    renderCard() {
      const m = Gm().match; if (!m) return;
      let h = '';
      m.inns.forEach(inn => {
        const bt = m.teams[inn.batIdx].def;
        h += `<div class="inn-h"><span>${bt.name}</span><span>${inn.runs}/${inn.wkts} (${fmtOv(inn.balls)} ov)</span></div>`;
        h += '<table class="sc"><tr><th>Batter</th><th></th><th class="n">R</th><th class="n">B</th><th class="n">4s</th><th class="n">6s</th><th class="n">SR</th></tr>';
        inn.bats.filter(b => b.batted).forEach(b => { h += `<tr><td>${b.p.name}</td><td class="how">${b.out ? b.how : 'not out'}</td><td class="n"><b>${b.runs}</b></td><td class="n">${b.balls}</td><td class="n">${b.f4}</td><td class="n">${b.f6}</td><td class="n">${b.balls ? (b.runs / b.balls * 100).toFixed(0) : '-'}</td></tr>`; });
        h += `<tr><td>Extras</td><td></td><td class="n">${inn.extras}</td><td colspan="4"></td></tr></table>`;
        h += '<table class="sc"><tr><th>Bowler</th><th class="n">O</th><th class="n">M</th><th class="n">R</th><th class="n">W</th><th class="n">Econ</th></tr>';
        inn.bowls.filter(b => b.balls > 0).forEach(b => { h += `<tr><td>${b.p.name}</td><td class="n">${fmtOv(b.balls)}</td><td class="n">${b.maidens}</td><td class="n">${b.runs}</td><td class="n"><b>${b.wk}</b></td><td class="n">${(b.runs / b.balls * 6).toFixed(1)}</td></tr>`; });
        h += '</table>';
        if (inn.fow.length) h += `<div class="how" style="margin-bottom:10px">FoW: ${inn.fow.join(', ')}</div>`;
      });
      $('cardBody').innerHTML = h || 'No balls bowled yet.';
    },
    inningsBreak(m, go) {
      const i1 = m.inns[0], bt = m.teams[i1.batIdx].def, bw = m.teams[i1.bowlIdx].def;
      const top = i1.bats.filter(b => b.batted).sort((a, b) => b.runs - a.runs).slice(0, 3);
      const topB = i1.bowls.filter(b => b.balls).sort((a, b) => b.wk - a.wk || a.runs - b.runs).slice(0, 3);
      $('breakBody').innerHTML = `<div class="res-big">${bt.name} ${i1.runs}/${i1.wkts}</div><div style="text-align:center;margin-bottom:8px">${bw.name} need <b>${i1.runs + 1}</b> runs from ${m.overs * 6} balls</div>` +
        top.map(b => `<div class="res-line"><span>${b.p.name}</span><span>${b.runs} (${b.balls})</span></div>`).join('') +
        topB.map(b => `<div class="res-line"><span>${b.p.name}</span><span>${b.wk}-${b.runs}</span></div>`).join('');
      $('bGo').textContent = m.inns[0].batIdx === 0 ? 'START BOWLING ▶' : 'START CHASE ▶';
      $('bGo').onclick = () => { this.screen(null); go(); };
      this.screen('break');
    },
    result(m) {
      this.showHUD(false);
      $('resTitle').textContent = m.winner === 0 ? 'VICTORY!' : m.winner === -1 ? 'TIED!' : 'DEFEAT';
      const lines = m.inns.map(i => `<div class="res-line"><span>${m.teams[i.batIdx].def.name}</span><span>${i.runs}/${i.wkts} (${fmtOv(i.balls)})</span></div>`).join('');
      $('resBody').innerHTML = `<div class="res-big">${m.resultText}</div>${lines}<div class="res-line"><span>Player of the Match</span><span>${m.pom || '-'}</span></div>`;
      this.screen('result');
    },
    // ---------------- keyboard
    key(e) {
      const g = Gm(), k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') { if (g.match && g.inn && !g.match.done) this.pause(!g.paused); return; }
      if (g.paused) return;
      if (g.phase === 'drsPrompt' && this.drsCb) { if (k === 'y') this.drsAnswer(true); if (k === 'n') this.drsAnswer(false); return; }
      if (g.userBatting) {
        if (this.coachNext && (k === 'enter' || k === ' ')) { e.preventDefault(); this.tutNext(); return; }
        if (k === 'x' && g.run && g.run.active) { g.dive(); return; }
        if ((k === 'r' || k === 'enter') && !g.waitReady) { this.tutEvent('run'); g.startRun(); return; }
        if (k.startsWith('arrow')) return; // handled by the joystick key listener
        const press = id => { const b = $(id); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 150); };
        if ((k === ' ' || k === 'enter') && g.waitReady) { e.preventDefault(); g.batterReady(); this.tutEvent('ready'); return; }
        if (this.ctrlMode() === 'easy' && (k === ' ' || k === 'j' || k === 'f' || k === 'shift')) { e.preventDefault(); const lo = k === 'f' || k === 'shift'; press(lo ? 'eLoft' : 'eHit'); this.easyShot(lo); return; }
        if (k === ' ' || k === 'j') { e.preventDefault(); press('bFront'); this.proShot('front'); return; }
        if (k === 'k' || k === 'b') { e.preventDefault(); press('bBack'); this.proShot('back'); return; }
        if (k === 'v') { press('bSpecial'); this.proShot('special'); return; }
        if (k === 'l') { press('bLeave'); this.shot('leave'); return; }
        if (k === '1' || k === '2' || k === '3') { this.setMode(['push', 'stroke', 'loft'][+k - 1]); return; }
        if (k === 'a') { this.moveBat(-1); return; } if (k === 'd') { this.moveBat(1); return; }
        if (k === 'c') { Gm().aimDir = null; return; }
      }
      if (g.userBowling) {
        if (k === ' ' || k === 'enter' || k === 'b') { e.preventDefault(); g.userBowlPress(); return; }
        if (g.phase === 'preBall') {
          const o = this.bowlOpts(), oi = ['1', '2', '3'].indexOf(k);
          if (oi >= 0 && o[Math.min(oi, o.length - 1)]) { g.setDelivery(o[Math.min(oi, o.length - 1)].d.id); this.swLock(true); }
          if (k === 's') this.swLock(!this._swLock);
          const step = { arrowleft: [-0.08, 0], arrowright: [0.08, 0], arrowup: [0, 0.4], arrowdown: [0, -0.4] }[k];
          if (step) { e.preventDefault(); g.aim.x = Math.max(-1.6, Math.min(1.6, g.aim.x + step[0])); g.aim.z = Math.max(0.3, Math.min(12, g.aim.z + step[1])); }
        }
      }
      if (k === 'k' && g.replay) g.skipReplay();
    }
  };
})(window.G);
