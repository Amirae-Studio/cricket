'use strict';
/* Platform layer: YouTube Playables SDK bridge (with local fallback) + synthesized audio */
window.G = window.G || {};
(function (G) {
  const yt = (typeof window.ytgame !== 'undefined' && window.ytgame) ? window.ytgame : null;
  let inYT = false;
  try { inYT = !!(yt && yt.IN_PLAYABLES_ENV); } catch (e) { inYT = false; }
  const KEY = 'willowkings27';
  const safe = (fn) => { try { const r = fn(); if (r && r.catch) r.catch(() => {}); return r; } catch (e) { return undefined; } };

  G.SDK = {
    inYT,
    firstFrameReady() { if (inYT) safe(() => yt.game.firstFrameReady()); },
    gameReady() { if (inYT) safe(() => yt.game.gameReady()); },
    paused: false,
    // inside YouTube only the SDK's pause/resume may be used; the Page Visibility API is a local fallback
    onPause(cb) {
      const f = () => { G.SDK.paused = true; cb(); };
      if (inYT) safe(() => yt.system.onPause(f));
      else document.addEventListener('visibilitychange', () => { if (document.hidden) f(); });
    },
    onResume(cb) {
      const f = () => { G.SDK.paused = false; cb(); };
      if (inYT) safe(() => yt.system.onResume(f));
      else document.addEventListener('visibilitychange', () => { if (!document.hidden) f(); });
    },
    isAudioEnabled() { if (inYT) { const r = safe(() => yt.system.isAudioEnabled()); return r !== false; } return true; },
    onAudioEnabledChange(cb) { if (inYT) safe(() => yt.system.onAudioEnabledChange(cb)); },
    loaded: false, pending: null,
    async load() {
      let out = {};
      try {
        let s = null;
        if (inYT) s = await yt.game.loadData(); else s = localStorage.getItem(KEY);
        out = s ? JSON.parse(s) : {};
      } catch (e) { out = {}; }
      this.loaded = true;
      if (this.pending) { const p = this.pending; this.pending = null; this.save(Object.assign(out, p)); }
      return out;
    },
    save(obj) {
      if (!this.loaded) { this.pending = Object.assign(this.pending || {}, obj); return; } // YouTube rejects saveData before loadData
      const s = JSON.stringify(obj);
      if (inYT) safe(() => yt.game.saveData(s));
      else { try { localStorage.setItem(KEY, s); } catch (e) { } }
    },
    sendScore(v) { if (inYT) safe(() => yt.engagement.sendScore({ value: Math.max(0, Math.round(v)) })); }
  };

  // ---------- Audio (all synthesized: no asset downloads) ----------
  const A = G.Audio = {
    ctx: null, master: null, userOn: true, sysOn: true, crowdGain: null, noise: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC();
      this.master = c.createGain(); this.master.connect(c.destination);
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      // crowd ambience bed
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
      this.crowdGain = c.createGain(); this.crowdGain.gain.value = 0.035;
      src.connect(bp); bp.connect(this.crowdGain); this.crowdGain.connect(this.master); src.start();
      this.apply();
    },
    apply() { if (this.master) this.master.gain.value = (this.userOn && this.sysOn) ? 0.7 : 0; },
    setUser(on) { this.userOn = on; this.apply(); },
    setSystem(on) { this.sysOn = on; this.apply(); },
    suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); },
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
    _env(node, t, a, peak, dur) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); node.connect(g); g.connect(this.master); return g; },
    _noise(dur, freq, q, peak, type = 'bandpass', attack = 0.003) {
      if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
      const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      s.connect(f); this._env(f, t, attack, peak, dur); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    },
    _tone(freq, dur, peak, type = 'sine', slide = 0) {
      if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
      this._env(o, t, 0.004, peak, dur); o.start(t); o.stop(t + dur + 0.05);
    },
    bat(power = 1) { this._noise(0.09, 1800, 1.2, 0.9 * power); this._tone(520, 0.12, 0.35 * power, 'triangle', 0.6); },
    edge() { this._noise(0.05, 3200, 3, 0.4); },
    pad() { this._noise(0.08, 400, 1, 0.5); },
    bounce() { this._noise(0.05, 700, 1.5, 0.25); },
    stumps() { this._noise(0.12, 2600, 2, 0.6); this._tone(1400, 0.15, 0.15, 'square', 0.5); },
    catchBall() { this._noise(0.06, 500, 1, 0.45); },
    cheer(level = 1) { this._noise(1.6 + level, 1100, 0.5, 0.25 * level, 'bandpass', 0.12); this._noise(1.4 + level, 2400, 0.7, 0.12 * level, 'bandpass', 0.15); },
    groan() { this._noise(1.0, 380, 0.8, 0.18, 'bandpass', 0.1); },
    click() { this._tone(880, 0.05, 0.12, 'square'); },
    whoosh() { this._noise(0.25, 1200, 0.8, 0.12, 'bandpass', 0.05); },
    beep(f = 660) { this._tone(f, 0.18, 0.15, 'sine'); }
  };
})(window.G);
