// ============================================================
//  The sound of the village, synthesised (no recordings): the fountain splashing on the square,
//  the bells of San Luzi striking the quarters of the real time (and a full peal on request),
//  a light wind, birds in the gardens, cowbells far up the slope, footsteps on gravel and stone,
//  the knock on a door, a gulp of fountain water. Everything placed in space around the listener.
// ============================================================

export function createAudio() {
  let ctx = null, master, wind, started = false;
  const A = { ready: false };
  const noiseBuf = sec => {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  };
  const brownBuf = sec => {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let v = 0; for (let i = 0; i < d.length; i++) { v = (v + (Math.random() * 2 - 1) * 0.02) * 0.998; d[i] = v * 3.5; }
    return b;
  };
  let NOISE, BROWN;
  const panner = (x, y, z, ref = 3, roll = 1.2, max = 400) => {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = max;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    p.connect(master);
    return p;
  };
  const loopNoise = (buf, out) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); s.connect(out); s.start(0, Math.random() * 2); return s; };

  // ---------------- start (needs a touch / click)
  A.start = () => {
    if (started) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); started = true;
    master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    master.connect(comp); comp.connect(ctx.destination);
    NOISE = noiseBuf(3); BROWN = brownBuf(4);
    // wind: brown noise, slowly breathing, a whistle above it now and then
    wind = ctx.createGain(); wind.gain.value = 0.05;
    const wl = ctx.createBiquadFilter(); wl.type = 'lowpass'; wl.frequency.value = 380;
    loopNoise(BROWN, wl); wl.connect(wind); wind.connect(master);
    A.ready = true;
    for (const f of pendingFountains) A.fountain(...f);
    pendingFountains.length = 0;
  };
  A.setMuted = m => { if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.1); };

  // ---------------- the listener follows the camera
  A.listen = (cam, fwd) => {
    if (!ctx) return;
    const L = ctx.listener;
    if (L.positionX) { L.positionX.value = cam.x; L.positionY.value = cam.y; L.positionZ.value = cam.z; L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(cam.x, cam.y, cam.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  };

  // ---------------- a fountain: a bed of splashing (two bands of noise, trembling) and the bubbles of the jets falling in
  const pendingFountains = [], fountains = [];
  A.fountain = (x, y, z) => {
    if (!ctx) { pendingFountains.push([x, y, z]); return; }
    const out = panner(x, y, z, 2.5, 1.3, 300);
    const g = ctx.createGain(); g.gain.value = 0.55; g.connect(out);
    for (const [f, q, k] of [[700, 0.7, 0.5], [2600, 0.9, 0.42], [5200, 1.2, 0.18]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const tr = ctx.createGain(); tr.gain.value = k;
      loopNoise(NOISE, bp); bp.connect(tr); tr.connect(g);
      // the trembling: a slow random wobble of each band
      const lfo = ctx.createBufferSource(); lfo.buffer = BROWN; lfo.loop = true; lfo.playbackRate.value = 0.04 + Math.random() * 0.03;
      const lg = ctx.createGain(); lg.gain.value = k * 0.6; lfo.connect(lg); lg.connect(tr.gain); lfo.start();
    }
    fountains.push({ out, x, y, z, next: 0 });
  };
  function bubble(f) {
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const f0 = 500 + Math.random() * 1600;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (1.6 + Math.random()), t + 0.04);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06 + Math.random() * 0.08, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
    o.connect(g); g.connect(f.out); o.start(t); o.stop(t + 0.06);
  }

  // ---------------- bells: inharmonic partials of a bronze bell, each dying away at its own pace
  let bellAt = null;
  A.bellTower = (x, y, z) => { bellAt = [x, y, z]; };
  const PART = [[0.5, 1, 9], [1, 0.9, 6], [1.183, 0.55, 4.5], [1.506, 0.35, 3.5], [2, 0.45, 3], [2.514, 0.18, 2], [2.662, 0.2, 1.8], [3.011, 0.12, 1.4], [4.166, 0.08, 1]];
  function bell(f0, gain = 0.5, when = 0) {
    if (!ctx || !bellAt) return;
    const t = ctx.currentTime + when, out = panner(bellAt[0], bellAt[1], bellAt[2], 14, 1, 2000);
    const g = ctx.createGain(); g.gain.value = gain; g.connect(out);
    for (const [r, a, d] of PART) {
      const o = ctx.createOscillator(), e = ctx.createGain();
      o.frequency.value = f0 * r * (1 + (Math.random() - 0.5) * 0.002);
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a * 0.25, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + d * 1.3);
      o.connect(e); e.connect(g); o.start(t); o.stop(t + d * 1.3 + 0.1);
    }
    // the clang of the clapper
    const n = ctx.createBufferSource(); n.buffer = NOISE; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f0 * 4; bp.Q.value = 2;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.3, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t, Math.random()); n.stop(t + 0.1);
  }
  const BELLS = [196, 246.9, 293.7];            // G3, B3, D4
  A.strike = (quarters, hours) => {
    let w = 0;
    for (let q = 0; q < quarters; q++) { bell(BELLS[2], 0.55, w); bell(BELLS[1], 0.45, w + 0.9); w += 2.2; }
    w += 1.5;
    for (let h = 0; h < hours; h++) { bell(BELLS[0], 0.75, w); w += 2.4; }
  };
  A.peal = (sec = 26) => {
    // the three bells swinging: each at its own beat
    for (let i = 0; i < 3; i++) { const per = [1.9, 1.55, 1.3][i]; for (let t = i * 0.4; t < sec; t += per * (0.97 + Math.random() * 0.06)) bell(BELLS[i], 0.45 * Math.min(1, t / 3) * Math.min(1, (sec - t) / 4) + 0.05, t); }
  };
  let lastQ = -1;
  function clock(now) {
    const m = now.getMinutes(), q = Math.floor(m / 15);
    const key = now.getHours() * 4 + q;
    if (lastQ === -1) { lastQ = key; return; }
    if (key !== lastQ && now.getSeconds() < 30) { lastQ = key; const h = now.getHours() % 12 || 12; A.strike(q === 0 ? 4 : q, q === 0 ? h : 0); }
  }

  // ---------------- birds: little phrases from the gardens around the listener
  function bird(x, y, z) {
    const out = panner(x, y, z, 6, 1, 200), t0 = ctx.currentTime;
    const kind = Math.random();
    const notes = kind < 0.4 ? 6 + (Math.random() * 6 | 0) : kind < 0.75 ? 3 : 2;
    let t = t0;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      let f0, f1, d;
      if (kind < 0.4) { f0 = 4200 - i * 180 + Math.random() * 200; f1 = f0 * 0.75; d = 0.06; }            // a descending trill (a chaffinch, roughly)
      else if (kind < 0.75) { f0 = 3000 + Math.random() * 400; f1 = f0 * 1.35; d = 0.12; }                 // three rising whistles
      else { f0 = 5200; f1 = 2600; d = 0.18; }                                                              // a black redstart's scratchy call
      o.type = kind >= 0.75 ? 'sawtooth' : 'sine';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(kind >= 0.75 ? 0.02 : 0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + d);
      let node = o;
      if (kind >= 0.75) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4000; bp.Q.value = 1.5; o.connect(bp); node = bp; }
      node.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
      t += d + (kind < 0.4 ? 0.015 : 0.09);
    }
  }
  // ---------------- cowbells far away: a few clanks of a herd grazing
  function cowbells(x, y, z) {
    const out = panner(x, y, z, 40, 1, 3000);
    for (let i = 0; i < 3 + (Math.random() * 6 | 0); i++) {
      const t = ctx.currentTime + i * (0.3 + Math.random() * 0.6), f0 = [520, 610, 735][i % 3] * (0.97 + Math.random() * 0.06);
      for (const [r, a, d] of [[1, 0.5, 0.5], [2.4, 0.3, 0.3], [3.9, 0.2, 0.2], [5.3, 0.1, 0.12]]) {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f0 * r;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * 0.12, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0003, t + d);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
      }
    }
  }

  // ---------------- steps, landing, knocking, drinking
  A.step = (x, y, z, speed, surface = 0) => {
    if (!ctx) return;
    const t = ctx.currentTime, n = ctx.createBufferSource(); n.buffer = NOISE;
    const lp = ctx.createBiquadFilter(); lp.type = surface ? 'bandpass' : 'lowpass'; lp.frequency.value = surface ? 1800 : 1100 + speed * 250; lp.Q.value = 0.8;
    const g = ctx.createGain(), k = Math.min(1, 0.25 + speed * 0.18);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * k, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09 + speed * 0.01);
    const out = panner(x, y, z, 2, 1, 60);
    n.connect(lp); lp.connect(g); g.connect(out); n.start(t, Math.random() * 2); n.stop(t + 0.15);
    // the grains of the gravel
    if (!surface) for (let i = 0; i < 3; i++) { const c = ctx.createBufferSource(); c.buffer = NOISE; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500; const cg = ctx.createGain(); const tt = t + 0.01 + Math.random() * 0.05; cg.gain.setValueAtTime(0.08 * k, tt); cg.gain.exponentialRampToValueAtTime(0.001, tt + 0.012); c.connect(hp); hp.connect(cg); cg.connect(out); c.start(tt, Math.random() * 2); c.stop(tt + 0.02); }
  };
  A.land = (x, y, z, k) => {
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), out = panner(x, y, z, 2, 1, 60);
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.16);
    A.step(x, y, z, 3);
  };
  A.knock = (x, y, z) => {
    if (!ctx) return;
    const out = panner(x, y, z, 3, 1, 80);
    for (let i = 0; i < 3; i++) {
      const t = ctx.currentTime + i * 0.24;
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.06);
      g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.1);
      const n = ctx.createBufferSource(); n.buffer = NOISE; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.2;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.5, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05); n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t, Math.random()); n.stop(t + 0.06);
    }
  };
  A.gulp = (x, y, z) => {
    if (!ctx) return;
    const out = panner(x, y, z, 2, 1, 30);
    for (let i = 0; i < 3; i++) {
      const t = ctx.currentTime + 0.4 + i * 0.55, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(130, t + 0.12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.18);
    }
  };
  A.splash = (x, y, z) => {
    if (!ctx) return;
    const t = ctx.currentTime, n = ctx.createBufferSource(); n.buffer = NOISE;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    const out = panner(x, y, z, 2, 1, 60); n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + 0.55);
  };

  // ---------------- every frame
  let nextBird = 2, nextCow = 12, tt = 0;
  A.update = (dt, listener, now) => {
    if (!ctx || ctx.state !== 'running') return;
    tt += dt;
    for (const f of fountains) {
      const d = Math.hypot(listener.x - f.x, listener.z - f.z);
      if (d < 60) { f.next -= dt; while (f.next < 0) { bubble(f); f.next += 0.02 + Math.random() * 0.06; } }
    }
    wind.gain.value = 0.04 + 0.03 * Math.sin(tt * 0.13) * Math.sin(tt * 0.071) + Math.max(0, listener.y - 1720) * 0.0005;
    nextBird -= dt;
    if (nextBird < 0) { nextBird = 1.5 + Math.random() * 6; const a = Math.random() * 6.28, r = 12 + Math.random() * 40; bird(listener.x + Math.cos(a) * r, listener.y + 4 + Math.random() * 8, listener.z + Math.sin(a) * r); }
    nextCow -= dt;
    if (nextCow < 0) { nextCow = 18 + Math.random() * 30; const a = Math.random() * 6.28; cowbells(listener.x + Math.cos(a) * 600, listener.y + 120, listener.z + Math.sin(a) * 600); }
    clock(now);
  };
  return A;
}
