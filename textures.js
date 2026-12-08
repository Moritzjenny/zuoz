import * as THREE from './vendor/three.module.min.js';

// ============================================================
//  Painted textures for the close-up village: lime plaster (and its relief), stone slab and sheet
//  roofs, larch boards, granite, cobbles, and the sgraffito of the Engadin houses (window
//  surrounds, corner blocks, the frieze under the eaves, the round-arched gate, coats of arms).
//  All drawn into canvases at start, no downloads.
// ============================================================

let seed = 12345;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };

// value noise that tiles (period p cells)
function tileNoise(N, octaves, base, s0) {
  const out = new Float32Array(N * N);
  const h = (x, y, s) => { let v = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  for (let o = 0, p = base, a = 1; o < octaves; o++, p *= 2, a *= 0.55) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x * p / N, fy = y * p / N, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a0 = h(ix % p, iy % p, s0 + o), b0 = h((ix + 1) % p, iy % p, s0 + o), c0 = h(ix % p, (iy + 1) % p, s0 + o), d0 = h((ix + 1) % p, (iy + 1) % p, s0 + o);
      out[y * N + x] += (a0 + (b0 - a0) * tx + (c0 - a0) * ty + (a0 - b0 - c0 + d0) * tx * ty) * a;
    }
  }
  let mn = 1e9, mx = -1e9; for (const v of out) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mn) / (mx - mn);
  return out;
}

// a height field -> normal map (tiling)
function normalFrom(H, N, k) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N]) * k, dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * k;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    d[i] = (-dx * l * 0.5 + 0.5) * 255; d[i + 1] = (dy * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  return finish(t, false);
}
function finish(t, srgb = true, aniso = 8) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
const fromCanvas = (c, srgb = true) => finish(new THREE.CanvasTexture(c), srgb);

// ---------------- lime plaster: 2 m square, hand-trowelled, a little stained ----------------
export function plaster() {
  const N = 512;
  const big = tileNoise(N, 5, 4, 3), fine = tileNoise(N, 3, 64, 17), trowel = tileNoise(N, 4, 8, 29);
  const [c, g] = canvas(N); const im = g.createImageData(N, N);
  const H = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const v = 0.9 + (big[i] - 0.5) * 0.1 + (fine[i] - 0.5) * 0.09 + (trowel[i] - 0.5) * 0.05;
    im.data[i * 4] = v * 255; im.data[i * 4 + 1] = v * 252; im.data[i * 4 + 2] = v * 246; im.data[i * 4 + 3] = 255;
    H[i] = fine[i] * 0.6 + trowel[i] * 1.6 + big[i] * 0.4;
  }
  g.putImageData(im, 0, 0);
  return { map: fromCanvas(c), normal: normalFrom(H, N, 2.2) };
}

// ---------------- roof: courses of stone slabs (piodas), 4 m square, to be tinted by the photo's colour ----------------
export function roofSlabs() {
  const N = 512, [c, g] = canvas(N);
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, N, N);
  const H = new Float32Array(N * N);
  const rows = 11, rh = N / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 60;
    while (x < N) {
      const w = 34 + rnd() * 46, v = 125 + rnd() * 70, y0 = r * rh;
      g.fillStyle = `rgb(${v},${v * (0.97 + rnd() * 0.04)},${v * (0.95 + rnd() * 0.06)})`;
      g.beginPath(); g.moveTo(x, y0); g.lineTo(x + w, y0); g.lineTo(x + w - 3 + rnd() * 6, y0 + rh + 4); g.lineTo(x + 2 - rnd() * 4, y0 + rh + 4); g.closePath(); g.fill();
      for (let k = 0; k < 18; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '40,40,40' : '255,255,255'},${rnd() * 0.12})`; g.fillRect(x + rnd() * w, y0 + rnd() * rh, 2 + rnd() * 6, 1 + rnd() * 3); }
      // lichen
      if (rnd() < 0.35) { g.fillStyle = `rgba(${150 + rnd() * 40},${150 + rnd() * 40},${90},0.35)`; g.beginPath(); g.arc(x + rnd() * w, y0 + rnd() * rh, 2 + rnd() * 6, 0, 6.3); g.fill(); }
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x + w - 1, y0, 2, rh);
      x += w;
    }
    // the shade under the edge of the course above
    const gr = g.createLinearGradient(0, r * rh, 0, r * rh + 9); gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, r * rh, N, 9);
  }
  const d = g.getImageData(0, 0, N, N).data;
  for (let i = 0; i < N * N; i++) H[i] = d[i * 4] / 255;
  return { map: fromCanvas(c), normal: normalFrom(H, N, 3.5) };
}
// standing-seam sheet (copper / zinc / painted), 4 m square
export function roofSheet() {
  const N = 256, [c, g] = canvas(N);
  g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, N, N);
  for (let x = 0; x < N; x += 32) {
    const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, '#8e8e8e'); gr.addColorStop(0.08, '#c4c4c4'); gr.addColorStop(0.14, '#a4a4a4'); gr.addColorStop(1, '#a0a0a0');
    g.fillStyle = gr; g.fillRect(x, 0, 32, N);
  }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.05})`; g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 3, 4 + rnd() * 30); }
  const H = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = (x % 32) < 3 ? 1 : 0;
  return { map: fromCanvas(c), normal: normalFrom(H, N, 1.5) };
}

// ---------------- larch / spruce boards, weathered (2 m square) ----------------
export function wood() {
  const N = 256, [c, g] = canvas(N);
  for (let x = 0; x < N; x += 32) {
    const v = 0.85 + rnd() * 0.3; g.fillStyle = `rgb(${200 * v | 0},${188 * v | 0},${172 * v | 0})`; g.fillRect(x, 0, 32, N);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(60,40,25,${0.05 + rnd() * 0.12})`; g.fillRect(x + rnd() * 30, rnd() * N, 1, 20 + rnd() * 120); }
    g.fillStyle = 'rgba(30,18,10,0.6)'; g.fillRect(x + 31, 0, 1, N);
    if (rnd() < 0.5) { g.fillStyle = 'rgba(50,30,15,0.5)'; g.beginPath(); g.ellipse(x + 8 + rnd() * 16, rnd() * N, 2.5, 4, 0, 0, 6.3); g.fill(); }
  }
  return fromCanvas(c);
}

// ---------------- granite (fountain, steps, plinths) ----------------
export function granite() {
  const N = 256, [c, g] = canvas(N); const im = g.createImageData(N, N);
  const n = tileNoise(N, 3, 16, 51);
  for (let i = 0; i < N * N; i++) {
    const r = rnd(), base = 0.62 + (n[i] - 0.5) * 0.18;
    let v = base; if (r < 0.08) v *= 0.45; else if (r < 0.14) v *= 1.25;
    im.data[i * 4] = v * 230; im.data[i * 4 + 1] = v * 226; im.data[i * 4 + 2] = v * 220; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return fromCanvas(c);
}

// ---------------- cobbles of the square (2 m square): rounded river stones in a fan pattern ----------------
export function cobbles() {
  const N = 512, [c, g] = canvas(N);
  g.fillStyle = '#5a5650'; g.fillRect(0, 0, N, N);
  const H = new Float32Array(N * N);
  const stones = [];
  for (let row = 0; row < 26; row++) for (let i = 0; i < 26; i++) {
    const x = (i + (row % 2) * 0.5) * N / 26 + (rnd() - 0.5) * 6, y = row * N / 26 + (rnd() - 0.5) * 6;
    stones.push([x, y, 7 + rnd() * 3.5, 6 + rnd() * 3, rnd() * 3.14]);
  }
  for (const [x, y, rx, ry, a] of stones) for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
    const v = 120 + rnd() * 90, tint = rnd();
    const gr = g.createRadialGradient(x + ox - 2, y + oy - 2, 1, x + ox, y + oy, rx);
    gr.addColorStop(0, `rgb(${v + 20},${v + 18 - tint * 10},${v + 14 - tint * 20})`); gr.addColorStop(1, `rgb(${v * 0.6},${v * 0.58},${v * 0.55})`);
    g.fillStyle = gr; g.beginPath(); g.ellipse(x + ox, y + oy, rx, ry, a, 0, 6.3); g.fill();
  }
  const d = g.getImageData(0, 0, N, N).data;
  for (let i = 0; i < N * N; i++) H[i] = d[i * 4 + 1] / 255;
  return { map: fromCanvas(c), normal: normalFrom(H, N, 4) };
}

// ---------------- sgraffito: lines scratched through the white lime to the grey coat below ----------------
const SG = 'rgba(105,100,92,1)', SG2 = 'rgba(150,145,135,1)', LIME = 'rgba(244,240,230,1)';
// surrounds of a window: the quad is the window's opening + a border; the middle stays transparent.
// kind 0: a plain band with corner squares; 1: + a gable above with a rosette; 2: + scrolls and tendrils
export function sgraffito() {
  const S = 512, [c, g] = canvas(S * 4, S * 2);
  const border = 0.18;       // the opening takes the middle 1 - 2 * border (u) / v below
  const surround = (ox, oy, kind) => {
    g.save(); g.translate(ox, oy);
    const x0 = S * border, x1 = S * (1 - border), y0 = S * 0.3, y1 = S * (1 - border * 0.6);
    g.strokeStyle = SG; g.lineWidth = 9;
    g.strokeRect(x0 - 26, y0 - 26, x1 - x0 + 52, y1 - y0 + 52);
    g.lineWidth = 4; g.strokeRect(x0 - 50, y0 - 50, x1 - x0 + 100, y1 - y0 + 100);
    // grey ground between the two lines with white dots: the classic band
    g.fillStyle = SG2;
    for (let t = 0; t < 1; t += 0.06) {
      for (const [px, py] of [[x0 - 38 + (x1 - x0 + 76) * t, y0 - 38], [x0 - 38 + (x1 - x0 + 76) * t, y1 + 38], [x0 - 38, y0 - 38 + (y1 - y0 + 76) * t], [x1 + 38, y0 - 38 + (y1 - y0 + 76) * t]]) { g.beginPath(); g.arc(px, py, 5, 0, 6.3); g.fill(); }
    }
    for (const [cx, cy] of [[x0 - 38, y0 - 38], [x1 + 38, y0 - 38], [x0 - 38, y1 + 38], [x1 + 38, y1 + 38]]) { g.fillStyle = SG; g.fillRect(cx - 17, cy - 17, 34, 34); g.fillStyle = LIME; g.fillRect(cx - 7, cy - 7, 14, 14); }
    if (kind >= 1) {
      // a flat gable over the window, a rosette in it
      g.fillStyle = SG; g.beginPath(); g.moveTo(x0 - 60, y0 - 58); g.lineTo(S / 2, y0 - 135); g.lineTo(x1 + 60, y0 - 58); g.closePath(); g.fill();
      g.fillStyle = LIME; g.beginPath(); g.moveTo(x0 - 32, y0 - 66); g.lineTo(S / 2, y0 - 118); g.lineTo(x1 + 32, y0 - 66); g.closePath(); g.fill();
      g.strokeStyle = SG; g.lineWidth = 4;
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.beginPath(); g.ellipse(S / 2 + Math.cos(a) * 11, y0 - 84 + Math.sin(a) * 11, 10, 4, a, 0, 6.3); g.stroke(); }
    }
    if (kind >= 2) {
      // tendrils from the lower corners and a pendant under the sill
      g.strokeStyle = SG; g.lineWidth = 5;
      for (const sgn of [-1, 1]) {
        const bx = sgn < 0 ? x0 - 50 : x1 + 50;
        g.beginPath(); g.moveTo(bx, y1 + 10);
        g.bezierCurveTo(bx + sgn * 40, y1 + 20, bx + sgn * 40, y1 - 60, bx + sgn * 12, y1 - 70); g.stroke();
        g.beginPath(); g.arc(bx + sgn * 14, y1 - 56, 12, 0, 6.3); g.stroke();
        for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(bx + sgn * (26 + k * 4), y1 - 10 - k * 22, 9, 4, sgn * 0.6, 0, 6.3); g.fillStyle = SG; g.fill(); }
      }
      g.fillStyle = SG; g.beginPath(); g.moveTo(S / 2 - 40, y1 + 52); g.quadraticCurveTo(S / 2, y1 + 120, S / 2 + 40, y1 + 52); g.closePath(); g.fill();
      g.fillStyle = LIME; g.beginPath(); g.arc(S / 2, y1 + 72, 9, 0, 6.3); g.fill();
    }
    // the opening itself: transparent
    g.clearRect(x0, y0, x1 - x0, y1 - y0);
    g.restore();
  };
  surround(0, 0, 0); surround(S, 0, 1); surround(S * 2, 0, 2);
  // the gate: a band around a round arch (cell 3)
  {
    g.save(); g.translate(S * 3, 0);
    const cx = S / 2, w = S * 0.64, top = S * 0.16, r = w / 2;
    for (const [d, lw, col] of [[34, 10, SG], [58, 5, SG], [80, 3, SG2]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(cx - r - d, S); g.lineTo(cx - r - d, top + r); g.arc(cx, top + r, r + d, Math.PI, 0); g.lineTo(cx + r + d, S); g.stroke(); }
    // voussoirs: rays between the two lines of the arch
    g.strokeStyle = SG; g.lineWidth = 4;
    for (let k = 0; k <= 12; k++) { const a = Math.PI + k * Math.PI / 12; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r + 34), top + r + Math.sin(a) * (r + 34)); g.lineTo(cx + Math.cos(a) * (r + 58), top + r + Math.sin(a) * (r + 58)); g.stroke(); }
    // keystone
    g.fillStyle = SG; g.beginPath(); g.moveTo(cx - 20, top - 70); g.lineTo(cx + 20, top - 70); g.lineTo(cx + 12, top - 28); g.lineTo(cx - 12, top - 28); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(cx - r, S); g.lineTo(cx - r, top + r); g.arc(cx, top + r, r, Math.PI, 0); g.lineTo(cx + r, S); g.closePath();
    g.save(); g.clip(); g.clearRect(0, 0, S, S); g.restore();
    g.restore();
  }
  // a sundial (cell 4, second row): the face, hour lines, a motto band
  {
    g.save(); g.translate(0, S);
    g.fillStyle = 'rgba(236,228,206,1)'; g.fillRect(40, 40, S - 80, S - 80);
    g.strokeStyle = 'rgba(120,70,40,1)'; g.lineWidth = 8; g.strokeRect(40, 40, S - 80, S - 80);
    g.lineWidth = 3; g.strokeRect(62, 62, S - 124, S - 124);
    g.strokeStyle = 'rgba(70,60,55,1)'; g.lineWidth = 3;
    for (let h = -6; h <= 6; h++) { const a = Math.PI / 2 + h * 0.23; g.beginPath(); g.moveTo(S / 2, 120); g.lineTo(S / 2 + Math.cos(a) * 300, 120 + Math.sin(a) * 300); g.stroke(); }
    g.fillStyle = 'rgba(236,228,206,1)'; g.fillRect(70, 380, S - 140, 60);
    g.fillStyle = 'rgba(160,50,40,1)'; g.font = 'bold 34px serif'; g.textAlign = 'center'; g.fillText('L\'URA PASSA', S / 2, 422);
    g.fillStyle = 'rgba(200,150,40,1)'; g.beginPath(); g.arc(S / 2, 120, 26, 0, 6.3); g.fill();
    g.strokeStyle = 'rgba(200,150,40,1)'; g.lineWidth = 3; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; g.beginPath(); g.moveTo(S / 2 + Math.cos(a) * 30, 120 + Math.sin(a) * 30); g.lineTo(S / 2 + Math.cos(a) * 44, 120 + Math.sin(a) * 44); g.stroke(); }
    g.restore();
  }
  // coats of arms (cells 5 - 7): the bear of the Planta, the three leagues, the cross of Zuoz
  const shield = (ox, oy, paint) => {
    g.save(); g.translate(ox, oy);
    const path = () => { g.beginPath(); g.moveTo(96, 70); g.lineTo(416, 70); g.lineTo(416, 260); g.quadraticCurveTo(416, 420, 256, 470); g.quadraticCurveTo(96, 420, 96, 260); g.closePath(); };
    g.save(); path(); g.clip(); paint(); g.restore();
    path(); g.strokeStyle = 'rgba(70,55,35,1)'; g.lineWidth = 10; g.stroke();
    g.restore();
  };
  shield(S, S, () => {             // Planta: a black bear's paw on white
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#1b1a1a'; g.save(); g.translate(256, 270); g.rotate(-0.5);
    g.beginPath(); g.ellipse(0, 40, 62, 110, 0, 0, 6.3); g.fill();
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(k * 26, -70 - Math.abs(k) * -6, 15, 26, k * 0.2, 0, 6.3); g.fill(); g.fillStyle = '#e8e2d0'; g.beginPath(); g.moveTo(k * 26 - 5, -92); g.lineTo(k * 26, -118); g.lineTo(k * 26 + 5, -92); g.fill(); g.fillStyle = '#1b1a1a'; }
    g.restore();
  });
  shield(S * 2, S, () => {         // the three leagues, quartered
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#2e2e30'; g.fillRect(96, 70, 160, 200);                     // grey league: black and white halves
    g.fillStyle = '#c9a227'; g.fillRect(256, 70, 160, 200);                    // ten jurisdictions: a cross on gold
    g.fillStyle = '#1d4f9c'; g.fillRect(320, 70, 32, 200); g.fillRect(256, 150, 160, 36);
    g.fillStyle = '#f4f1e8'; g.fillRect(96, 270, 320, 220);                    // league of God's house: the ibex
    g.fillStyle = '#1b1a1a'; g.beginPath(); g.ellipse(256, 380, 70, 34, 0, 0, 6.3); g.fill();
    g.fillRect(200, 395, 12, 60); g.fillRect(300, 395, 12, 60); g.fillRect(230, 395, 12, 55); g.fillRect(276, 395, 12, 55);
    g.beginPath(); g.ellipse(326, 336, 22, 16, -0.4, 0, 6.3); g.fill();
    g.lineWidth = 9; g.strokeStyle = '#1b1a1a'; g.beginPath(); g.moveTo(330, 324); g.quadraticCurveTo(300, 270, 250, 300); g.stroke();
  });
  shield(S * 3, S, () => {         // red, crown, crozier and sword (after the arms of Zuoz)
    g.fillStyle = '#b32a2a'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#e6c14a';
    g.beginPath(); g.moveTo(186, 190); g.lineTo(206, 130); g.lineTo(236, 170); g.lineTo(256, 120); g.lineTo(276, 170); g.lineTo(306, 130); g.lineTo(326, 190); g.closePath(); g.fill();
    g.fillRect(244, 200, 24, 230);
    g.lineWidth = 16; g.strokeStyle = '#e6c14a'; g.beginPath(); g.arc(256, 205, 38, Math.PI, Math.PI * 2.2); g.stroke();
    g.fillStyle = '#e8e8ea'; g.fillRect(170, 230, 16, 210); g.fillRect(150, 260, 56, 14);
  });
  return fromCanvas(c);
}
// the corner blocks: long and short in turn, 0.5 m wide strip, 1 m per texture height (repeats up the corner)
export function quoins() {
  const [c, g] = canvas(128, 256);
  for (let k = 0; k < 4; k++) {
    const y = k * 64, w = k % 2 ? 78 : 124;
    g.fillStyle = SG2; g.fillRect(0, y + 4, w, 56);
    g.fillStyle = SG; g.fillRect(0, y + 4, w, 5); g.fillRect(w - 5, y + 4, 5, 56); g.fillRect(0, y + 55, w, 5);
    g.fillStyle = 'rgba(244,240,230,1)'; g.beginPath(); g.moveTo(10, y + 16); g.lineTo(w - 14, y + 16); g.lineTo(10, y + 48); g.closePath(); g.fill();
  }
  const t = fromCanvas(c); t.wrapS = THREE.ClampToEdgeWrapping; return t;
}
// the frieze under the eaves: running scrolls (Laufender Hund) between bands, 2 m per repeat, 0.6 m high
export function frieze() {
  const [c, g] = canvas(512, 160);
  g.fillStyle = SG; g.fillRect(0, 6, 512, 10); g.fillRect(0, 144, 512, 10);
  g.fillStyle = SG2; g.fillRect(0, 24, 512, 4); g.fillRect(0, 132, 512, 4);
  g.strokeStyle = SG; g.lineWidth = 9;
  for (let x = 0; x < 512; x += 128) {
    g.beginPath(); g.moveTo(x, 110);
    g.bezierCurveTo(x + 40, 110, x + 60, 40, x + 64, 60);
    g.arc(x + 80, 70, 16, Math.PI, Math.PI * 2.9);
    g.stroke();
    g.beginPath(); g.moveTo(x + 64, 110); g.lineTo(x + 128, 110); g.stroke();
    g.fillStyle = SG; g.beginPath(); g.arc(x + 112, 54, 8, 0, 6.3); g.fill();
  }
  const t = fromCanvas(c); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// the clock face of a church tower: white dial, black numerals, a gilt ring
export function clockFace() {
  const N = 512, [c, g] = canvas(N);
  g.fillStyle = '#2a2a2c'; g.fillRect(0, 0, N, N);
  g.fillStyle = '#c9a54a'; g.beginPath(); g.arc(256, 256, 250, 0, 6.3); g.fill();
  g.fillStyle = '#f2efe6'; g.beginPath(); g.arc(256, 256, 226, 0, 6.3); g.fill();
  g.fillStyle = '#1a1a1a'; g.font = 'bold 52px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let h = 0; h < 12; h++) { const a = h / 12 * Math.PI * 2; g.save(); g.translate(256 + Math.sin(a) * 180, 256 - Math.cos(a) * 180); g.rotate(a); g.fillText(R[h], 0, 0); g.restore(); }
  for (let m = 0; m < 60; m++) { const a = m / 60 * Math.PI * 2; g.fillRect(256 + Math.sin(a) * 214 - 2, 256 - Math.cos(a) * 214 - 2, 4, 4); }
  return fromCanvas(c);
}
// a painted name board (POIs), text on a plank
export function signTexture(text) {
  const [c, g] = canvas(512, 128);
  g.fillStyle = '#5b3d25'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#3a2615'; g.lineWidth = 10; g.strokeRect(5, 5, 502, 118);
  g.fillStyle = '#f1e7cf'; g.font = 'bold 56px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 68);
  return fromCanvas(c);
}

// ---------------- cobbles, full material set: river stones laid in arcs (Bogenpflaster), 2.4 m square.
// albedo (sRGB), normal, and an ORM map (r: ambient occlusion in the joints, g: roughness - worn tops smoother
// than the sandy joints, b: 0). Stones are elliptical domes along the arcs; the joints are sand, dirt and a little moss.
export function cobblePBR(N = 1024) {
  const TILE = 2.4, PXM = N / TILE;
  const ROWS = Math.round(TILE / 0.095), RH = N / ROWS, ARC = N / 2, SAG = RH * 0.6;
  let sd = 991; const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const stones = [];
  for (let row = 0; row < ROWS; row++) {
    let x = r() * 30;
    while (x < N) {
      const w = (0.07 + r() * 0.05) * PXM;
      const cx = x + w / 2, u = ((cx % ARC) / ARC) * 2 - 1;
      const cy = row * RH + SAG * u * u + (r() - 0.5) * 3;
      const ang = Math.atan(2 * SAG * u / ARC * 2) * 0.9 + (r() - 0.5) * 0.25;
      const pal = r();
      const base = pal < 0.55 ? [0.6, 0.6, 0.59] : pal < 0.78 ? [0.55, 0.57, 0.6] : pal < 0.9 ? [0.62, 0.58, 0.53] : pal < 0.96 ? [0.48, 0.49, 0.5] : [0.75, 0.74, 0.71];
      const v = 0.78 + r() * 0.3;
      stones.push({ cx, cy: (cy + N) % N, rx: w / 2 * (0.86 + r() * 0.1), ry: RH / 2 * (0.82 + r() * 0.14), c: Math.cos(ang), s: Math.sin(ang), col: base.map(k => k * v), h: 0.7 + r() * 0.5, rough: 0.5 + r() * 0.25, sp: r() * 1000 });
      x += w * (0.98 + r() * 0.08);
    }
  }
  const B = 64, NB = N / B, bins = Array.from({ length: NB * NB }, () => []);
  for (const st of stones) bins[Math.floor(st.cy / B) % NB * NB + Math.floor(st.cx / B) % NB].push(st);
  const H = new Float32Array(N * N), ID = new Int32Array(N * N).fill(-1), D = new Float32Array(N * N);
  const idx = new Map(stones.map((s, i) => [s, i]));
  const n1 = tileNoise(N, 4, 16, 77), n2 = tileNoise(N, 3, 96, 91);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const bx = Math.floor(x / B), by = Math.floor(y / B);
    let best = 0, bi = -1, bd = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const bin = bins[((by + j + NB) % NB) * NB + (bx + i + NB) % NB];
      for (const st of bin) {
        let dx = x - st.cx, dy = y - st.cy;
        if (dx > N / 2) dx -= N; else if (dx < -N / 2) dx += N;
        if (dy > N / 2) dy -= N; else if (dy < -N / 2) dy += N;
        const lx = (dx * st.c + dy * st.s) / st.rx, ly = (-dx * st.s + dy * st.c) / st.ry;
        const d = Math.pow(Math.pow(Math.abs(lx), 2.6) + Math.pow(Math.abs(ly), 2.6), 1 / 2.6);
        if (d < 1) { const h = Math.sqrt(1 - d * d) * st.h; if (h > best) { best = h; bi = idx.get(st); bd = d; } }
      }
    }
    const k = y * N + x;
    H[k] = best + (n2[k] - 0.5) * 0.06 * (best > 0 ? 1 : 0.5); ID[k] = bi; D[k] = bd;
  }
  // blur the height a little: the joints are filled, not cut
  const Hs = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += H[((y + j + N) % N) * N + (x + i + N) % N];
    Hs[y * N + x] = s / 9;
  }
  const [ca, ga] = canvas(N), ia = ga.createImageData(N, N);
  const [co, go] = canvas(N), io = go.createImageData(N, N);
  for (let k = 0; k < N * N; k++) {
    const id = ID[k], h = Hs[k];
    let c, rough;
    if (id >= 0) {
      const st = stones[id];
      const speck = (n2[k] - 0.5) * 0.18 + (Math.random() - 0.5) * 0.06;
      const edge = Math.min(1, (1 - D[k]) * 4);
      c = st.col.map(v => v * (1 + speck) * (0.7 + 0.3 * edge));
      rough = st.rough - 0.12 * (1 - D[k]) + (n1[k] - 0.5) * 0.1;
    } else {
      const m = n1[k];
      c = m > 0.8 ? [0.28, 0.3, 0.2] : [0.36 + m * 0.08, 0.35 + m * 0.07, 0.32 + m * 0.05];
      rough = 0.97;
    }
    const ao = 0.45 + 0.55 * Math.min(1, h * 2.2);
    ia.data[k * 4] = Math.min(255, Math.pow(c[0], 1 / 2.2) * 255); ia.data[k * 4 + 1] = Math.min(255, Math.pow(c[1], 1 / 2.2) * 255); ia.data[k * 4 + 2] = Math.min(255, Math.pow(c[2], 1 / 2.2) * 255); ia.data[k * 4 + 3] = 255;
    io.data[k * 4] = ao * 255; io.data[k * 4 + 1] = Math.max(0, Math.min(1, rough)) * 255; io.data[k * 4 + 2] = 0; io.data[k * 4 + 3] = 255;
  }
  ga.putImageData(ia, 0, 0); go.putImageData(io, 0, 0);
  const t = { map: fromCanvas(ca), normal: normalFrom(Hs, N, 7), orm: fromCanvas(co, false), tile: TILE };
  return t;
}

// ---------------- shutters (4 cells side by side): green with the painted white sun-star of the Engadin houses,
// red, blue-grey, brown - louvred lower half, panel above
export function shutterAtlas() {
  const W = 128, H = 256, [c, g] = canvas(W * 4, H);
  const cols = [['#3f6b48', '#2c5034'], ['#a8322a', '#7c2219'], ['#5a6f84', '#43566a'], ['#6a4a30', '#4c3420']];
  cols.forEach(([a, b], i) => {
    const x0 = i * W;
    g.fillStyle = a; g.fillRect(x0, 0, W, H);
    g.strokeStyle = b; g.lineWidth = 8; g.strokeRect(x0 + 4, 4, W - 8, H - 8);
    // louvres in the lower half
    for (let y = H * 0.55; y < H - 12; y += 9) { g.fillStyle = b; g.fillRect(x0 + 12, y, W - 24, 4); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x0 + 12, y + 4, W - 24, 2); }
    g.strokeStyle = b; g.lineWidth = 4; g.strokeRect(x0 + 14, 16, W - 28, H * 0.5 - 22);
    if (i === 0) {
      // the white star / rhomb in the panel
      const cx = x0 + W / 2, cy = H * 0.27;
      g.fillStyle = '#efece4'; g.beginPath(); g.moveTo(cx, cy - 40); g.lineTo(cx + 34, cy); g.lineTo(cx, cy + 40); g.lineTo(cx - 34, cy); g.closePath(); g.fill();
      g.fillStyle = a; g.beginPath(); g.moveTo(cx, cy - 27); g.lineTo(cx + 22, cy); g.lineTo(cx, cy + 27); g.lineTo(cx - 22, cy); g.closePath(); g.fill();
      g.strokeStyle = '#efece4'; g.lineWidth = 4;
      for (let k = 0; k < 8; k++) { const an = k * Math.PI / 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(an) * 18, cy + Math.sin(an) * 18); g.stroke(); }
      g.fillStyle = '#efece4'; g.beginPath(); g.arc(cx, cy, 5, 0, 6.3); g.fill();
    }
  });
  const t = fromCanvas(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// ---------------- a row of coats of arms (16 shields, 4 x 4): the families and communes of the Upper Engadine, painted
export function armsAtlas() {
  const S = 256, [c, g] = canvas(S * 4, S * 4);
  const T = ['#b32a2a', '#1d4f9c', '#e6c14a', '#f2efe6', '#1b1a1a', '#2e7a3c'];
  let s = 31; const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let k = 0; k < 16; k++) {
    const ox = (k % 4) * S, oy = Math.floor(k / 4) * S;
    g.save(); g.translate(ox, oy);
    const path = () => { g.beginPath(); g.moveTo(40, 28); g.lineTo(216, 28); g.lineTo(216, 128); g.quadraticCurveTo(216, 210, 128, 236); g.quadraticCurveTo(40, 210, 40, 128); g.closePath(); };
    g.save(); path(); g.clip();
    const a = T[Math.floor(r() * 6)], b = T[(Math.floor(r() * 5) + 1 + T.indexOf(a)) % 6];
    g.fillStyle = a; g.fillRect(0, 0, S, S); g.fillStyle = b;
    const kind = k % 6;
    if (kind === 0) g.fillRect(128, 0, 128, S);                                    // per pale
    else if (kind === 1) g.fillRect(0, 128, S, 128);                               // per fess
    else if (kind === 2) { g.fillRect(108, 0, 40, S); g.fillRect(0, 100, S, 40); } // a cross
    else if (kind === 3) { g.beginPath(); g.moveTo(0, 0); g.lineTo(S, S); g.lineTo(S, S - 60); g.lineTo(60, 0); g.fill(); }   // a bend
    else if (kind === 4) { for (const [x, y] of [[90, 80], [166, 80], [128, 160]]) { g.beginPath(); for (let i = 0; i < 10; i++) { const an = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? 12 : 28; g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); } g.fill(); } }  // stars
    else { g.beginPath(); g.ellipse(128, 120, 46, 62, 0, 0, 6.3); g.fill(); g.fillStyle = a; g.fillRect(118, 70, 20, 100); }  // a charge
    g.restore();
    path(); g.strokeStyle = '#3a2c1c'; g.lineWidth = 9; g.stroke();
    g.restore();
  }
  const t = fromCanvas(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// ---------------- painted lettering on a facade
export function letterTex(text, color = '#5a2a1c') {
  const [c, g] = canvas(1024, 128);
  g.fillStyle = color; g.font = 'bold 84px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 68);
  const t = fromCanvas(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
