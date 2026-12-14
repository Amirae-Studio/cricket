'use strict';
/* Boot + main loop. Follows the Playables lifecycle: firstFrameReady -> load data -> gameReady, honours pause/resume & audio flags */
(function (G) {
  const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    G.Game.cam.resize(W, H);
  }
  G.Game.init(cv);
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  G.save = {};
  G.UI.init();

  let first = true, lastT = performance.now(), wasPausedBySystem = false;
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    if (G.SDK.paused) { lastT = now; requestAnimationFrame(frame); return; } // fully stopped while YouTube has us paused
    try { const n = G.Game.timeScale || 1; for (let i = 0; i < n; i++) G.Game.update(dt); G.Game.render(ctx); G.UI.drawJoy(); G.UI.drawBowl(); }
    catch (e) { console.error(e); }
    if (first) { first = false; G.SDK.firstFrameReady(); boot(); }
    requestAnimationFrame(frame);
  }
  async function boot() {
    G.save = await G.SDK.load() || {};
    if (G.save.sound === false) G.Audio.setUser(false);
    G.Audio.setSystem(G.SDK.isAudioEnabled());
    G.SDK.onAudioEnabledChange(on => G.Audio.setSystem(on));
    G.SDK.onPause(() => {
      if (G.Game.match && G.Game.inn && !G.Game.match.done && !G.Game.paused) { G.UI.pause(true); wasPausedBySystem = true; }
      G.Audio.suspend();
      G.SDK.save(G.save);
    });
    G.SDK.onResume(() => { G.Audio.resume(); });
    G.UI.soundLabels(); G.UI.refreshStats();
    G.SDK.gameReady();
  }
  // stop mobile pull-to-refresh / scroll bounce while dragging controls (only scrollable panels may scroll)
  document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.scroll,.screen')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  // first user gesture unlocks WebAudio (autoplay policy)
  window.addEventListener('pointerdown', () => G.Audio.init(), { once: true });
  window.addEventListener('keydown', () => G.Audio.init(), { once: true });
  // debug hook for automated testing
  window.__WK = G;
  requestAnimationFrame(frame);
})(window.G);
