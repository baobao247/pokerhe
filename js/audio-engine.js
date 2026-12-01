/* ========== RIX HOLD'EM PRO — WEB AUDIO ENGINE (NO AUTOPLAY ERRORS) ========== */
(function (root) {
  'use strict';

  let ctx = null;
  let enabled = true;
  let volume = 0.75;
  let unlocked = false;

  function unlock() {
    unlocked = true;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try { ctx = new AC(); } catch (e) {}
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
  }

  document.addEventListener('pointerdown', unlock, { passive: true });
  document.addEventListener('keydown', unlock, { passive: true });

  function getReadyCtx() {
    if (!enabled || !unlocked) return null; // Prevent synchronous autoplay warnings on page load
    if (!ctx) unlock();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
    return ctx;
  }

  function tone(freq, dur, type, vol, delay) {
    const c = getReadyCtx();
    if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(Math.max(0.002, (vol || 0.15) * volume), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  function playChip() {
    const f = 1220 + Math.random() * 280;
    tone(f, 0.065, 'triangle', 0.16, 0);
    tone(f * 1.45, 0.045, 'sine', 0.08, 0.014);
  }

  function playCard() {
    const c = getReadyCtx();
    if (!c) return;
    try {
      const len = Math.floor(c.sampleRate * 0.045);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
      const src = c.createBufferSource();
      src.buffer = buf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1750;
      const g = c.createGain();
      g.gain.setValueAtTime(0.2 * volume, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.045);
      src.connect(bp).connect(g).connect(c.destination);
      src.start();
    } catch (e) {
      tone(440, 0.08, 'sine', 0.14, 0);
    }
  }

  function playKnock() {
    tone(115, 0.05, 'triangle', 0.22, 0);
    tone(105, 0.05, 'triangle', 0.2, 0.08);
  }

  function playFold() {
    const c = getReadyCtx();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, t0);
    osc.frequency.exponentialRampToValueAtTime(140, t0 + 0.13);
    g.gain.setValueAtTime(0.14 * volume, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
    osc.connect(g).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.15);
  }

  function playWin() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach(function (f, i) {
      tone(f, 0.28, 'sine', 0.17, i * 0.075);
    });
  }

  root.PokerHE = root.PokerHE || {};
  root.PokerHE.Audio = {
    setEnabled: function (v) { enabled = Boolean(v); },
    isEnabled: function () { return enabled; },
    setVolume: function (v) { volume = Math.max(0, Math.min(1, Number(v))); },
    getVolume: function () { return volume; },
    playChip: playChip,
    playCard: playCard,
    playKnock: playKnock,
    playFold: playFold,
    playWin: playWin
  };
})(window);
