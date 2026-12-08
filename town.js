import * as THREE from './vendor/three.module.min.js';
import { fetchBin } from './terrain.js';
import * as TX from './textures.js';

// ============================================================
//  Zuoz, close up. Every building stands in its true shape (swissBUILDINGS3D 2.0, baked by the Eden
//  tools into models.bin: walls plane by plane, roof planes in their colour on the aerial photo).
//  Here the walls get what you see when you walk past them: real openings cut into the wall, the
//  deep funnel-shaped reveals of the old Engadin houses, the round-arched gate on the street side,
//  window frames and panes, shutters, flower boxes, sgraffito (surrounds, corner blocks, the frieze
//  under the eaves), coats of arms; the roofs get thickness, eaves with boards beneath and chimneys.
//  The church tower carries a clock that shows the time. The walls are also what you bump into.
// ============================================================

const ST = { rule: 0, engadin: 1, patrician: 2, hotel: 3, modern: 4, barn: 5, shed: 6, church: 7, tower: 8, chapel: 9, stone: 10, hall: 11, villa: 12, keep: 13 };
const KIND = { house: 0, open: 1, church: 2, tower: 3, chapel: 4, wall: 5, other: 6 };
const lin = v => Math.pow(v / 255, 2.2);
const hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// the named houses (from Eden's tools/houses.py, matched on the aerial photo and the inventory of cultural property)
export const NAMED = [
  { name: 'San Luzi', at: [17, 44], kind: 2, info: 'Die Dorfkirche San Luzi: romanischer Kern um 1200, im 16. Jh. spätgotisch umgebaut. Die farbigen Glasfenster im Chor schuf Augusto Giacometti.' },
  { name: 'Turm San Luzi', at: [23.2, 41.5], kind: 3, info: 'Der Kirchturm von San Luzi mit seiner schlanken Nadelspitze – das Wahrzeichen von Zuoz. Die Uhr zeigt die echte Zeit.' },
  { name: 'Crusch Alva', at: [-9, 65], info: 'Crusch Alva («Weisses Kreuz»): das ehemalige Rechtswirtshaus, in dem Richter und Ratsherren des Oberengadins tagten. Die Fassade trägt ihre Wappen.' },
  { name: 'Chesa Planta', at: [-30, 33], info: 'Chesa Planta: das Doppelhaus der Familie von Planta, der mächtigsten Familie des Oberengadins. Ihr Zeichen: die Bärentatze.' },
  { name: 'Tuor Planta', at: [-2.9, 26.1], info: 'Der Planta-Turm (Tuor): ein Wohnturm aus dem 13. Jh., Stammsitz der Planta. 1903 erhöht, mit Zinnenkranz und Zeltdach; an der Nordseite die Wappen der Drei Bünde.' },
  { name: 'Plaz 8', at: [-63.9, 2.1] }, { name: 'Plaz 6/7', at: [-93.9, 21.2] }, { name: 'Plaz 4/5', at: [-74, 62] }, { name: 'Plaz 1-3', at: [-40, 73] },
  { name: 'Chasa Pult', at: [-20.8, -79.9], info: 'Chasa Pult an der Dorfstrasse: orangerot verputzt, eines der ältesten Häuser oberhalb des Platzes.' },
  { name: 'Santa Chatrigna', at: [56, -115.9], kind: 4, info: 'Santa Chatrigna: gotische Kirche oberhalb des Dorfes.' },
  { name: 'San Bastiaun', at: [-51.3, 297.5], kind: 4, info: 'San Bastiaun: die spätromanische Kapelle am unteren Dorfende, ockergelb, mit rundbogiger Tür.' },
  { name: 'Lyceum Alpinum', at: [12, -288], info: 'Das Lyceum Alpinum: das international bekannte Internat auf der Terrasse über dem Dorf (gegründet 1904).' },
];

// ---------------------------------------------------------------- 2D polygon helpers (convex pieces)
function clip(poly, a, b, c) {                      // keep a*x + b*y + c >= 0
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const dp = a * p[0] + b * p[1] + c, dq = a * q[0] + b * q[1] + c;
    if (dp >= 0) out.push(p);
    if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
const area2 = P => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
const bbox = P => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };
// the parts of convex polygon P that lie outside convex (CCW) hole H
function subtract(P, H, hb) {
  const pb = bbox(P);
  if (pb[2] <= hb[0] || pb[0] >= hb[2] || pb[3] <= hb[1] || pb[1] >= hb[3]) return [P];
  const out = []; let rest = P;
  for (let i = 0; i < H.length && rest.length >= 3; i++) {
    const p = H[i], q = H[(i + 1) % H.length], ex = q[0] - p[0], ey = q[1] - p[1];
    const a = -ey, b = ex, c = ey * p[0] - ex * p[1];
    const piece = clip(rest, -a, -b, -c);
    if (piece.length >= 3 && Math.abs(area2(piece)) > 1e-4) out.push(piece);
    rest = clip(rest, a, b, c);
  }
  return out;
}
const inTri = (x, y, t) => {
  const [a, b, c] = t;
  const d1 = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]), d2 = (c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0]), d3 = (a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0]);
  return (d1 >= -1e-6 && d2 >= -1e-6 && d3 >= -1e-6) || (d1 <= 1e-6 && d2 <= 1e-6 && d3 <= 1e-6);
};
const shrinkPoly = (q, e) => { let cx = 0, cy = 0; for (const p of q) { cx += p[0]; cy += p[1]; } cx /= q.length; cy /= q.length; return q.map(p => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1; return [p[0] - dx / l * e, p[1] - dy / l * e]; }); };
// the outline of an opening: a rectangle, with a round arch on top (CCW)
function shape(x0, x1, y0, y1, arch, seg = 8) {
  if (!arch) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const r = (x1 - x0) / 2, cx = (x0 + x1) / 2, sy = y1 - r, P = [[x0, y0], [x1, y0]];
  for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI; P.push([cx + Math.cos(a) * r, sy + Math.sin(a) * r]); }
  return P;
}

// ---------------------------------------------------------------- geometry accumulation per material
class Acc {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.b = []; }
  tri(a, b, c, n, ua, ub, uc, col, base = 0) {
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) { this.n.push(n.x, n.y, n.z); this.c.push(col[0], col[1], col[2]); this.b.push(base); }
    this.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  }
  quad(a, b, c, d, n, ua, ub, uc, ud, col, base) { this.tri(a, b, c, n, ua, ub, uc, col, base); this.tri(a, c, d, n, ua, uc, ud, col, base); }
  geo() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aBase', new THREE.Float32BufferAttribute(this.b, 1));
    g.computeBoundingSphere();
    return g;
  }
}
const _n = V3(), _e1 = V3(), _e2 = V3();
const triNormal = (a, b, c) => _n.subVectors(b, a).cross(_e2.subVectors(c, a)).normalize().clone();

// a box (centre, half sizes, yaw) into an accumulator
function box(acc, cx, cy, cz, hx, hy, hz, yaw, col, uvk = 1, base = -1e4, skip = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (x, y, z) => V3(cx + x * c + z * s, cy + y, cz - x * s + z * c);
  const faces = [[[1, 0, 0], hz, hy, hx], [[-1, 0, 0], hz, hy, hx], [[0, 1, 0], hx, hz, hy], [[0, -1, 0], hx, hz, hy], [[0, 0, 1], hx, hy, hz], [[0, 0, -1], hx, hy, hz]];
  for (let fi = 0; fi < 6; fi++) {
    if (skip >> fi & 1) continue;
    const [d, a, b, o] = faces[fi];
    const n = V3(d[0], d[1], d[2]);
    let u, v;
    if (d[0]) { u = V3(0, 0, -d[0]); v = V3(0, 1, 0); } else if (d[1]) { u = V3(1, 0, 0); v = V3(0, 0, -d[1]); } else { u = V3(d[2], 0, 0); v = V3(0, 1, 0); }
    const pt = (i, j) => P(n.x * o + u.x * a * i + v.x * b * j, n.y * o + u.y * a * i + v.y * b * j, n.z * o + u.z * a * i + v.z * b * j);
    const nw = V3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
    acc.quad(pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1), nw, [0, 0], [2 * a * uvk, 0], [2 * a * uvk, 2 * b * uvk], [0, 2 * b * uvk], col, base);
  }
}

// ---------------------------------------------------------------- materials
function wallMaterial(tex, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normal, normalScale: new THREE.Vector2(0.6, 0.6), vertexColors: true, roughness: 0.93, metalness: 0, ...opts });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBase; varying float vH; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vH = vWP.y - aBase;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying vec3 vWP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        if (vH > -1000.0) {
          // the plinth: grey rough plaster up to knee height; splashes of dirt above it; streaks under the eaves
          float pl = smoothstep(0.72, 0.66, vH);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.41, 0.39) * (0.8 + 0.4 * texture2D(map, vMapUv * 1.7).g), pl);
          diffuseColor.rgb *= mix(0.80, 1.0, smoothstep(0.0, 1.8, vH));
          float st = texture2D(map, vec2(vWP.x * 0.31 + vWP.z * 0.29, vWP.y * 0.02)).r;
          diffuseColor.rgb *= 1.0 - 0.06 * smoothstep(0.85, 0.95, st);
        }`);
  };
  m.customProgramCacheKey = () => 'zuoz-wall' + (opts.side || 0);
  return m;
}

export async function buildTown({ scene, T, groundH, renderer, base, center, radius = 520, nearR = 150 }) {
  const raw = await fetchBin(base + 'models.bin');
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const NX = T.NX, NY = T.NY, S15 = T.S15;
  let o = 4 + 4 * dv.getUint32(0, true);
  const cnt = []; for (let k = 0; k < NX * NY; k++) { cnt.push(dv.getUint16(o, true)); o += 2; }
  const M = [];
  for (let k = 0; k < NX * NY; k++) for (let q = 0; q < cnt[k]; q++) {
    const m = { x: T.CX0 + (k % NX + dv.getUint16(o, true) / 65536) * S15, z: T.CZ0 + (((k / NX) | 0) + dv.getUint16(o + 2, true) / 65536) * S15, y0: dv.getUint16(o + 4, true) / 10,
      kind: dv.getUint8(o + 6), style: dv.getUint8(o + 7), wall: [dv.getUint8(o + 8), dv.getUint8(o + 9), dv.getUint8(o + 10)], age: dv.getUint8(o + 11), front: dv.getUint8(o + 12), flags: dv.getUint8(o + 13), roofs: [], walls: [], boxes: [] };
    const nv = dv.getUint16(o + 14, true), nr = dv.getUint8(o + 16), nw = dv.getUint8(o + 17), nb = dv.getUint8(o + 18), wide = nv > 256;
    o += 19;
    m.V = []; for (let i = 0; i < nv; i++, o += 6) m.V.push(V3(dv.getInt16(o, true) * 0.02, dv.getInt16(o + 2, true) * 0.02, dv.getInt16(o + 4, true) * 0.02));
    const idx = n => { const a = []; for (let i = 0; i < n; i++) { a.push(wide ? dv.getUint16(o, true) : dv.getUint8(o)); o += wide ? 2 : 1; } return a; };
    for (let i = 0; i < nr; i++) { const c = [dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2)], nt = dv.getUint16(o + 3, true); o += 5; m.roofs.push({ c, t: idx(nt * 3) }); }
    for (let i = 0; i < nw; i++) { const nt = dv.getUint16(o, true); o += 2; m.walls.push(idx(nt * 3)); }
    for (let i = 0; i < nb; i++, o += 11) m.boxes.push({ x: dv.getInt16(o, true) * 0.05, z: dv.getInt16(o + 2, true) * 0.05, hx: dv.getUint16(o + 4, true) * 0.05, hz: dv.getUint16(o + 6, true) * 0.05, th: dv.getUint8(o + 8) / 256 * Math.PI, top: dv.getUint16(o + 9, true) * 0.05 });
    M.push(m);
  }

  // ---------------- textures & materials
  const plasterT = TX.plaster(), slabT = TX.roofSlabs(), sheetT = TX.roofSheet(), woodT = TX.wood(), graniteT = TX.granite();
  const sgT = TX.sgraffito(), quoinT = TX.quoins(), friezeT = TX.frieze();
  const MAT = {
    wall: wallMaterial(plasterT),
    roofSlab: new THREE.MeshStandardMaterial({ map: slabT.map, normalMap: slabT.normal, vertexColors: true, roughness: 0.9 }),
    roofSheet: new THREE.MeshStandardMaterial({ map: sheetT.map, normalMap: sheetT.normal, vertexColors: true, roughness: 0.55, metalness: 0.35 }),
    wood: new THREE.MeshStandardMaterial({ map: woodT, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.05, metalness: 0.0, envMapIntensity: 1.6 }),
    stone: new THREE.MeshStandardMaterial({ map: graniteT, vertexColors: true, roughness: 0.8 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.8 }),
    flower: new THREE.MeshLambertMaterial({ vertexColors: true }),
    sg: new THREE.MeshStandardMaterial({ map: sgT, vertexColors: true, roughness: 0.95, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    quoin: new THREE.MeshStandardMaterial({ map: quoinT, vertexColors: true, roughness: 0.95, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    frieze: new THREE.MeshStandardMaterial({ map: friezeT, vertexColors: true, roughness: 0.95, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  MAT.wallWood = wallMaterial({ map: woodT, normal: null }, { normalMap: null });
  MAT.wallWood.customProgramCacheKey = () => 'zuoz-wall-wood';

  // ---------------- chunks (64 m) of merged geometry
  const CH = 64, chunks = new Map();
  const chunk = (x, z) => { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); let c = chunks.get(k); if (!c) { c = {}; chunks.set(k, c); } return c; };
  const acc = (c, name, L = 'b') => { const k = name + '|' + L; return c[k] || (c[k] = new Acc()); };

  // ---------------- collision: wall segments on a grid
  const SEG = [], GRID = new Map(), GC = 8;
  function addSeg(x1, z1, x2, z2, y0, y1) {
    const s = { x1, z1, x2, z2, y0, y1 }; SEG.push(s);
    const i0 = Math.floor(Math.min(x1, x2) / GC) - 1, i1 = Math.floor(Math.max(x1, x2) / GC) + 1, j0 = Math.floor(Math.min(z1, z2) / GC) - 1, j1 = Math.floor(Math.max(z1, z2) / GC) + 1;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + ',' + j; let a = GRID.get(k); if (!a) GRID.set(k, a = []); a.push(s); }
  }
  // solid things one can stand on or bump into: boxes (with a top) and circles
  const SOLIDS = [];
  const DOORS = [];
  let curFrame = [0.3, 0.2, 0.13], curShutter = [0.16, 0.3, 0.2];
  const frameColFor = () => curFrame, shutterFor = () => curShutter;

  // ---------------- what each building is
  const named = new Map();
  for (const nd of NAMED) {
    let best = null, bd = 1e9;
    for (const m of M) {
      if (nd.kind !== undefined && m.kind !== nd.kind) continue;
      const d = Math.hypot(m.x - nd.at[0], m.z - nd.at[1]);
      if (d < bd) { bd = d; best = m; }
    }
    if (best && bd < 25) { named.set(best, nd); best.name = nd.name; }
  }

  const CLOCKS = [], LANDMARKS = [];
  const near = m => Math.hypot(m.x - center[0], m.z - center[1]) < radius;
  let nWin = 0;

  for (const m of M) {
    const detail = near(m);
    const R = (k) => hash(m.x * 0.37 + k * 1.7, m.z * 0.29 - k * 0.3);
    const C = chunk(m.x, m.z);
    const O = V3(m.x, m.y0, m.z);
    const W = m.V.map(v => v.clone().add(O));        // world positions
    const yTop = Math.max(...W.map(p => p.y));
    // footprint size
    let fx0 = 1e9, fx1 = -1e9, fz0 = 1e9, fz1 = -1e9; for (const p of W) { fx0 = Math.min(fx0, p.x); fx1 = Math.max(fx1, p.x); fz0 = Math.min(fz0, p.z); fz1 = Math.max(fz1, p.z); }
    const small = (fx1 - fx0) * (fz1 - fz0) < 40 || yTop - m.y0 < 3.2;
    // what it is
    const style = m.style;
    const church = m.kind === KIND.church || style === ST.church, tower = m.kind === KIND.tower || style === ST.tower, chapel = m.kind === KIND.chapel || style === ST.chapel;
    const keep = style === ST.keep, hotel = style === ST.hotel || style === ST.villa, hall = style === ST.hall;
    const old = !church && !tower && !chapel && !hall && (style === ST.engadin || style === ST.patrician || keep || (style === ST.rule && m.age <= 1));
    const modern = style === ST.modern || (style === ST.rule && m.age >= 4);
    const barn = style === ST.barn || style === ST.shed || (small && !church && !tower && !chapel);
    const woodClad = barn && m.age >= 2 || (modern && R(1) < 0.35);
    // the colour of the plaster
    let wc = m.wall;
    if (!wc[0] && !wc[1] && !wc[2]) {
      const r = R(2);
      const PAL = old ? ['#f3efe5', '#f1ece0', '#eee8da', '#f4f1ea', '#ece3cf', '#e9dcc0', '#eadfd0', '#dfe2dc'] : modern ? ['#efeeea', '#e6e3dc', '#d9d6cf', '#ece8de'] : ['#f2eee4', '#efe3c8', '#e8d2b4', '#e3e6e2', '#f0ebe0', '#e9d9c4', '#dde3e4'];
      const h = PAL[Math.floor(r * PAL.length)].slice(1);
      wc = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const wallCol = woodClad ? [0.55, 0.43, 0.32] : [lin(wc[0]) * 1.08, lin(wc[1]) * 1.08, lin(wc[2]) * 1.08];
    const baseY = m.y0;
    const frameCol = old ? (R(3) < 0.5 ? [0.30, 0.20, 0.13] : [0.85, 0.84, 0.80]) : modern ? (R(3) < 0.5 ? [0.18, 0.18, 0.19] : [0.5, 0.36, 0.24]) : [0.88, 0.87, 0.84];
    const shutterCol = [[0.16, 0.30, 0.2], [0.33, 0.33, 0.33], [0.36, 0.14, 0.1], [0.12, 0.22, 0.32]][Math.floor(R(4) * 4)];
    const hasShutters = !old && !church && !tower && !chapel && !hall && !barn && (hotel || (!modern && R(5) < 0.7) || (modern && R(5) < 0.25));
    const sgKind = old ? (R(6) < 0.25 ? -1 : Math.floor(R(7) * 3)) : (!modern && R(6) < 0.3 ? 0 : -1);
    const quoined = (old || (style === ST.patrician)) && R(8) < 0.8 && !barn;
    curFrame = frameCol; curShutter = shutterCol;

    // ---------------- walls
    const frontIdx = m.front < 255 ? m.front : -1;
    let longest = -1, longL = 0;
    const planes = m.walls.map((tri, wi) => {
      const a = W[tri[0]], b = W[tri[1]], c = W[tri[2]];
      const n = triNormal(a, b, c); n.y = 0; n.normalize();
      const r = V3(n.z, 0, -n.x), d = a.dot(n);
      const T2 = [];
      for (let i = 0; i < tri.length; i += 3) {
        let t = [0, 1, 2].map(k => { const p = W[tri[i + k]]; return [p.dot(r), p.y]; });
        if (area2(t) < 0) t = [t[0], t[2], t[1]];
        if (Math.abs(area2(t)) > 1e-4) T2.push(t);
      }
      const bb = bbox(T2.flat());
      if (bb[2] - bb[0] > longL && bb[1] < baseY + 1.5) { longL = bb[2] - bb[0]; longest = wi; }
      return { n, r, d, T2, bb };
    });
    const door = frontIdx >= 0 ? frontIdx : (old || hotel || modern) ? longest : -1;
    const P3 = (pl, s, y, dd = 0) => V3(pl.r.x * s + pl.n.x * (pl.d + dd), y, pl.r.z * s + pl.n.z * (pl.d + dd));

    planes.forEach((pl, wi) => {
      const { n, r, T2, bb } = pl;
      const L = bb[2] - bb[0];
      const inside = (s, y) => { for (const t of T2) if (inTri(s, y, t)) return true; return false; };
      const rectIn = (x0, x1, y0, y1, mg) => {
        for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) if (!inside(x0 - mg + (x1 - x0 + 2 * mg) * fx, y0 - mg + (y1 - y0 + 2 * mg) * fy)) return false;
        return true;
      };
      const ground = s => groundH(r.x * s + n.x * pl.d, r.z * s + n.z * pl.d);
      // collision: the foot of the wall
      if (bb[1] < baseY + 2.5 && L > 0.3) { const p1 = P3(pl, bb[0], 0), p2 = P3(pl, bb[2], 0); addSeg(p1.x, p1.z, p2.x, p2.z, bb[1], bb[3]); }

      const holes = [];           // { outer, inner, depth, kind, ... }
      if (detail && L > 1.2 && m.kind !== KIND.wall) {
        const add = (x0, x1, y0, y1, o) => {
          const fs = o.fs || 0, ft = o.ft || 0, fb = o.fb || 0;
          const outer = shape(x0 - fs, x1 + fs, y0 - fb, y1 + ft, o.arch, 10);
          const inner = shape(x0, x1, y0, y1, o.arch, 10);
          holes.push({ x0, x1, y0, y1, outer, inner, ob: bbox(outer), ...o });
        };
        const clear = (x0, x1, y0, y1) => holes.every(h => x1 < h.ob[0] - 0.35 || x0 > h.ob[2] + 0.35 || y1 < h.ob[1] - 0.3 || y0 > h.ob[3] + 0.3);
        // the entrance on the street side
        if (wi === door && !church && !tower && m.kind === KIND.house && L > 3) {
          const gate = old && !barn && L > 6;
          const w = gate ? 2.1 + R(10) * 0.4 : barn ? 2.4 : 1.15, h = gate ? 2.9 : barn ? 2.6 : 2.25;
          for (const f of [0.5, 0.35, 0.65, 0.25, 0.75]) {
            const s = bb[0] + L * f + (R(11) - 0.5) * L * 0.08, gl = Math.max(bb[1] + 0.02, ground(s) + 0.02);
            if (rectIn(s - w / 2, s + w / 2, gl + 0.15, gl + h, 0.25) || rectIn(s - w / 2, s + w / 2, gl + 0.6, gl + h, 0.25) && inside(s, gl + 0.05)) {
              add(s - w / 2, s + w / 2, gl, gl + h, { kind: 'door', arch: gate, depth: gate ? 0.55 : 0.3, fs: gate ? 0.12 : 0.02, ft: gate ? 0.06 : 0.02, gate });
              break;
            }
          }
        }
        // the windows, storey by storey
        if (church || chapel) {
          // tall round-arched windows high in the side walls
          const w = church ? 1.1 : 0.6, h = church ? 3.6 : 1.5, nW = Math.max(1, Math.floor((L - 2) / (church ? 4.5 : 3.2)));
          for (let i = 0; i < nW; i++) {
            const s = bb[0] + (i + 0.5) / nW * L, y0 = baseY + (church ? 3.2 : 2.1);
            if (rectIn(s - w / 2, s + w / 2, y0, y0 + h, 0.4) && clear(s - w / 2, s + w / 2, y0, y0 + h)) add(s - w / 2, s + w / 2, y0, y0 + h, { kind: 'win', arch: true, depth: 0.7, fs: 0.25, ft: 0.15, fb: 0.4, stained: church });
          }
          // the church door
          if (wi === door || (door < 0 && wi === longest)) {
            const s = (bb[0] + bb[2]) / 2, gl = Math.max(bb[1], ground(s)) + 0.02;
            if (clear(s - 0.9, s + 0.9, gl, gl + 3.2) && rectIn(s - 0.9, s + 0.9, gl + 0.3, gl + 3.2, 0.2)) add(s - 0.9, s + 0.9, gl, gl + 3.2, { kind: 'door', arch: true, depth: 0.8, fs: 0.15, ft: 0.1, gate: true, church: true });
          }
        } else if (tower) {
          // the belfry: two arched openings on every side, high up; the clock below them
          const top = Math.max(...T2.flat().map(p => p[1]));
          if (L > 2.5 && L < 9 && top - baseY > 14) {
            const yb = top - 4.6;
            for (const f of [0.3, 0.7]) { const s = bb[0] + L * f; if (rectIn(s - 0.42, s + 0.42, yb, yb + 2.4, 0.15)) add(s - 0.42, s + 0.42, yb, yb + 2.4, { kind: 'belfry', arch: true, depth: 0.5 }); }
            const cy = yb - 1.9, cs = (bb[0] + bb[2]) / 2;
            if (inside(cs, cy)) CLOCKS.push({ p: P3(pl, cs, cy, 0.06), n: n.clone(), r: r.clone(), size: Math.min(1.1, L * 0.2) });
          }
        } else if (m.kind === KIND.house || m.kind === KIND.other) {
          const H = old ? 2.65 : hotel ? 3.1 : 2.85;
          const top = bb[3];
          for (let k = 0; ; k++) {
            const fl = baseY + k * H + (old ? 0.15 : 0.1);
            if (fl + 1.6 > top) break;
            let w, h, sill, gap, depth, fs = 0, ft = 0, fb = 0;
            if (barn) { w = 0.5; h = 0.5; sill = 1.5; gap = 4.2; depth = 0.12; }
            else if (old) {
              const tiny = k === 0;
              w = tiny ? 0.45 : 0.72 + R(20 + k) * 0.22; h = tiny ? 0.5 : 0.9 + R(21 + k) * 0.2; sill = tiny ? 1.45 : 0.95; gap = tiny ? 3.4 : 2.5 + R(22 + k) * 0.6; depth = tiny ? 0.5 : 0.62;
              fs = tiny ? 0.12 : 0.3; ft = tiny ? 0.1 : 0.22; fb = tiny ? 0.15 : 0.42;
            } else if (modern) { w = 1.2 + R(23) * 0.5; h = 1.45; sill = 0.8; gap = 3.0; depth = 0.2; }
            else if (hall) { w = 2.6; h = 1.6; sill = 1.6; gap = 3.4; depth = 0.18; }
            else { w = 0.95; h = 1.45; sill = 0.88; gap = 2.55; depth = 0.26; fs = 0.03; ft = 0.02; fb = 0.04; }
            const nW = Math.floor((L - 0.8) / gap);
            for (let i = 0; i < nW; i++) {
              let s = bb[0] + (L - (nW - 1) * gap) / 2 + i * gap;
              if (old) s += (R(30 + i * 7 + k * 13) - 0.5) * 0.7;
              const y0 = fl + sill + (old ? (R(31 + i * 3 + k) - 0.5) * 0.2 : 0);
              // not below the ground (the walls run into the slope), not into the roof
              const g0 = Math.max(ground(s - w / 2 - fs), ground(s + w / 2 + fs));
              if (y0 - fb < g0 + 0.35) continue;
              if (!rectIn(s - w / 2, s + w / 2, y0, y0 + h, old ? 0.45 : 0.3) || !clear(s - w / 2, s + w / 2, y0, y0 + h)) continue;
              if (old && R(32 + i * 5 + k * 3) < 0.12) continue;           // the old houses: irregular, a bay left blind now and then
              add(s - w / 2, s + w / 2, y0, y0 + h, { kind: 'win', depth, fs, ft, fb, storey: k, grille: old && k === 0, shutters: hasShutters && !barn && k > 0 || (hasShutters && k === 0 && y0 - g0 > 0.6), sgk: sgKind, flowers: !barn && !modern && k >= 1 && k <= 2 && R(33 + i + k * 11) < (old ? 0.3 : 0.18), curtain: R(34 + i * 2 + k) });
            }
          }
          // a coat of arms over the door / on the front, for the houses that have them
          if ((m.flags & 1 || named.get(m)?.name === 'Chesa Planta') && wi === door) {
            const nA = m.flags & 1 ? 4 : 1, sz = 0.85, y = baseY + 2.9 + 1.3, s0 = (bb[0] + bb[2]) / 2 - (nA - 1) / 2 * 1.2;
            for (let i = 0; i < nA; i++) { const s = s0 + i * 1.2; if (inside(s, y) && clear(s - sz / 2, s + sz / 2, y - sz / 2, y + sz / 2)) decalQuad(C, pl, s - sz / 2, s + sz / 2, y - sz / 2, y + sz / 2, 'arms', i % 3); }
          }
        }
        if (keep && n.z < -0.6) { const s = (bb[0] + bb[2]) / 2, y = bb[3] - 5; if (inside(s, y)) decalQuad(C, pl, s - 0.9, s + 0.9, y - 0.9, y + 0.9, 'arms', 1); }
        // a sundial on a southern gable now and then
        if (old && n.z > 0.6 && L > 7 && R(40 + wi) < 0.35) {
          const s = (bb[0] + bb[2]) / 2, y = bb[3] - 3.2;
          if (inside(s - 0.8, y - 0.8) && inside(s + 0.8, y + 0.8) && holes.every(h => Math.abs((h.x0 + h.x1) / 2 - s) > 1.6 || Math.abs((h.y0 + h.y1) / 2 - y) > 1.8)) decalQuad(C, pl, s - 0.8, s + 0.8, y - 0.8, y + 0.8, 'sundial', 0);
        }
      }
      nWin += holes.length;

      // ---- the wall itself, holes cut out (close by); far away the plain wall with the openings painted on
      const wallLayer = holes.length ? 'n' : 'b';
      if (holes.length) {
        const fa = acc(C, woodClad ? 'wallWood' : 'wall', 'f');
        for (const t of T2) fa.tri(P3(pl, t[0][0], t[0][1]), P3(pl, t[1][0], t[1][1]), P3(pl, t[2][0], t[2][1]), n, [t[0][0] * 0.5, t[0][1] * 0.5], [t[1][0] * 0.5, t[1][1] * 0.5], [t[2][0] * 0.5, t[2][1] * 0.5], wallCol, baseY);
        for (const h of holes) {
          const isDoor = h.kind === 'door', g = acc(C, isDoor ? 'wood' : 'glass', 'f');
          fan(g, pl, h.outer, 0.006, isDoor ? [0.35, 0.24, 0.15] : [0.025, 0.03, 0.035]);
        }
      }
      let polys = T2.map(t => t.map(p => [p[0], p[1]]));
      for (const h of holes) { const nxt = []; for (const P of polys) for (const q of subtract(P, h.outer, h.ob)) nxt.push(q); polys = nxt; }
      const k = 0.5;
      const wAcc = acc(C, woodClad ? 'wallWood' : 'wall', wallLayer);
      for (const P of polys) {
        if (P.length < 3) continue;
        const p0 = P3(pl, P[0][0], P[0][1]);
        for (let i = 1; i < P.length - 1; i++) {
          wAcc.tri(p0, P3(pl, P[i][0], P[i][1]), P3(pl, P[i + 1][0], P[i + 1][1]), n, [P[0][0] * k, P[0][1] * k], [P[i][0] * k, P[i][1] * k], [P[i + 1][0] * k, P[i + 1][1] * k], wallCol, baseY);
        }
      }
      // ---- each opening: the reveal, the frame, the pane or the door
      for (const h of holes) opening(C, pl, h, wallCol, baseY);

      // ---- sgraffito: corner blocks at the two ends, the frieze under the eaves
      if (detail && quoined && L > 2.5 && !woodClad) {
        for (const [s, dir] of [[bb[0], 1], [bb[2], -1]]) {
          let y0 = 1e9, y1 = -1e9;
          for (let y = bb[1]; y <= bb[3]; y += 0.25) if (inside(s + dir * 0.25, y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
          if (y1 - y0 > 2) {
            const g = Math.max(y0, ground(s) + 0.7);
            const a = P3(pl, s, g, 0.012), b = P3(pl, s + dir * 0.55, g, 0.012), c = P3(pl, s + dir * 0.55, y1 - 0.1, 0.012), d = P3(pl, s, y1 - 0.1, 0.012);
            const q = acc(C, 'quoin'), v0 = g / 1.6, v1 = (y1 - 0.1) / 1.6;
            if (dir > 0) q.quad(a, b, c, d, n, [0, v0], [1, v0], [1, v1], [0, v1], [1, 1, 1], -1e4);
            else q.quad(b, a, d, c, n, [1, v0], [0, v0], [0, v1], [1, v1], [1, 1, 1], -1e4);
          }
        }
      }
      if (detail && (old || style === ST.patrician) && sgKind >= 0 && L > 3 && !woodClad) {
        // the top of the wall: where it is level, the frieze runs under it
        const tops = [];
        for (let s = bb[0] + 0.4; s < bb[2] - 0.4; s += 0.5) { let t = -1e9; for (let y = bb[3]; y > bb[1]; y -= 0.1) if (inside(s, y)) { t = y; break; } tops.push(t); }
        const tmin = Math.min(...tops), tmax = Math.max(...tops);
        if (tops.length > 3 && tmax - tmin < 0.25 && tmin - bb[1] > 3) {
          const y1 = tmin - 0.12, y0 = y1 - 0.5, s0 = bb[0] + 0.3, s1 = bb[2] - 0.3;
          acc(C, 'frieze').quad(P3(pl, s0, y0, 0.012), P3(pl, s1, y0, 0.012), P3(pl, s1, y1, 0.012), P3(pl, s0, y1, 0.012), n, [s0 / 2, 0], [s1 / 2, 0], [s1 / 2, 1], [s0 / 2, 1], [1, 1, 1], -1e4);
        }
      }
    });

    // ---------------- roofs: slabs or sheet, thickness, boards beneath, the edge
    const slab = old ? true : m.age <= 2 ? R(50) < 0.5 : false;
    const roofAcc = acc(C, slab ? 'roofSlab' : 'roofSheet');
    const edges = new Map();
    const TH = 0.16;
    for (const rf of m.roofs) {
      const t = rf.t;
      if (t.length < 3) continue;
      const a = W[t[0]], b = W[t[1]], c = W[t[2]];
      const n = triNormal(a, b, c);
      if (n.y < 0) n.negate();
      const dd = V3(n.x * n.y, n.y * n.y - 1, n.z * n.y); if (dd.lengthSq() < 1e-6) dd.set(0, 0, 1); dd.normalize();
      const cd = V3().crossVectors(n, dd).normalize();
      // the photo's colour of the roof, against the mean of the texture
      const lum = (rf.c[0] * 0.3 + rf.c[1] * 0.59 + rf.c[2] * 0.11);
      const k = slab ? 2.2 : 1.6, cc = [Math.min(1.3, lin(rf.c[0]) * k), Math.min(1.3, lin(rf.c[1]) * k), Math.min(1.3, lin(rf.c[2]) * k)];
      if (lum < 40) { cc[0] *= 1.2; cc[1] *= 1.2; cc[2] *= 1.2; }
      const uv = p => [p.dot(cd) / 4, -p.dot(dd) / 4];
      const under = acc(C, 'wood');
      for (let i = 0; i < t.length; i += 3) {
        const p = [W[t[i]], W[t[i + 1]], W[t[i + 2]]];
        let nn = triNormal(p[0], p[1], p[2]);
        let q = p;
        if (nn.y < 0) { q = [p[0], p[2], p[1]]; nn.negate(); }
        roofAcc.tri(q[0], q[1], q[2], nn, uv(q[0]), uv(q[1]), uv(q[2]), cc, -1e4);
        // the boards beneath the roof: the same triangle, a little lower, turned down
        const off = nn.clone().multiplyScalar(-TH);
        const u0 = q[0].clone().add(off), u1 = q[1].clone().add(off), u2 = q[2].clone().add(off);
        if (detail) under.tri(u0, u2, u1, nn.clone().negate(), uv(q[0]), uv(q[2]), uv(q[1]), [0.42, 0.33, 0.25], -1e4);
        for (let e = 0; e < 3; e++) { const i0 = t[i + e], i1 = t[i + (e + 1) % 3], key = Math.min(i0, i1) + '_' + Math.max(i0, i1); edges.set(key, edges.has(key) ? null : [i0, i1, nn]); }
      }
    }
    // the edge of the roof: a board of its thickness where only one roof triangle meets the edge
    if (detail) {
      const ed = acc(C, 'wood');
      let cx = 0, cz = 0; for (const p of W) { cx += p.x; cz += p.z; } cx /= W.length; cz /= W.length;
      for (const v of edges.values()) {
        if (!v) continue;
        const [i0, i1, nn] = v, a = W[i0], b = W[i1], off = nn.clone().multiplyScalar(-TH - 0.04);
        const a2 = a.clone().add(off), b2 = b.clone().add(off);
        const en = V3().subVectors(b, a).cross(off).normalize();
        if (en.x * ((a.x + b.x) / 2 - cx) + en.z * ((a.z + b.z) / 2 - cz) < 0) en.negate();
        const L = a.distanceTo(b);
        ed.quad(a, b, b2, a2, en, [0, 0], [L / 2, 0], [L / 2, 0.1], [0, 0.1], [0.36, 0.27, 0.2], -1e4);
      }
    }
    // a chimney on the old houses: a chunky whitewashed stack on the ridge with a little slab roof
    if (detail && (old || (!modern && R(60) < 0.4)) && !barn && m.kind === KIND.house && m.roofs.length) {
      let top = W[0]; for (const p of W) if (p.y > top.y) top = p;
      let cx = 0, cz = 0; for (const p of W) { cx += p.x; cz += p.z; } cx /= W.length; cz /= W.length;
      const f = 0.25 + R(61) * 0.3, x = top.x + (cx - top.x) * f, z = top.z + (cz - top.z) * f;
      const hy = old ? 0.85 : 0.6, w = old ? 0.55 : 0.35;
      box(acc(C, 'wall'), x, top.y + 0.2, z, w, hy, w * 0.8, Math.atan2(cx - top.x, cz - top.z), wallCol, 0.5);
      box(acc(C, 'roofSlab'), x, top.y + 0.2 + hy + 0.08, z, w + 0.12, 0.05, w * 0.8 + 0.12, Math.atan2(cx - top.x, cz - top.z), [0.55, 0.55, 0.55], 0.3);
    }
    // an open roof on posts: the posts
    if (m.kind === KIND.open) {
      for (const bx of m.boxes) {
        const c = Math.cos(bx.th), s = Math.sin(bx.th);
        for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const px = m.x + bx.x + (i * (bx.hx - 0.2)) * c - (j * (bx.hz - 0.2)) * s, pz = m.z + bx.z + (i * (bx.hx - 0.2)) * s + (j * (bx.hz - 0.2)) * c;
          const g = groundH(px, pz), h = m.y0 + bx.top * 0.85 - g;
          if (h > 0.5) { box(acc(C, 'wood'), px, g + h / 2, pz, 0.1, h / 2, 0.1, bx.th, [0.4, 0.3, 0.22]); SOLIDS.push({ type: 'circle', x: px, z: pz, r: 0.15, top: g + h }); }
        }
      }
    }
    if (m.name) LANDMARKS.push({ m, name: m.name, info: named.get(m).info, x: m.x, z: m.z, y: m.y0, top: yTop });
  }

  // ---------------- one opening: reveal, frame and pane / doors
  function opening(C, pl, h, wallCol, baseY) {
    const { n, r } = pl;
    const O = h.outer, I = h.inner, D = h.depth;
    const rv = acc(C, 'wall', 'n');
    const cx = (h.x0 + h.x1) / 2, cy = (h.y0 + h.y1) / 2;
    // the reveal: quads from the outline in the wall to the inner outline at depth D
    for (let i = 0; i < O.length; i++) {
      const j = (i + 1) % O.length;
      const a = P3(pl, O[i][0], O[i][1]), b = P3(pl, O[j][0], O[j][1]), c = P3(pl, I[j][0], I[j][1], -D), d = P3(pl, I[i][0], I[i][1], -D);
      const nn = triNormal(a, b, c);
      if (!isFinite(nn.x)) continue;
      // facing into the opening
      const mid = V3().addVectors(a, c).multiplyScalar(0.5), ax = P3(pl, cx, cy, -D / 2);
      const toAx = ax.sub(mid);
      const L = Math.hypot(O[j][0] - O[i][0], O[j][1] - O[i][1]);
      if (nn.dot(toAx) < 0) rv.quad(a, d, c, b, nn.negate(), [0, 0], [0, D], [L * 0.5, D], [L * 0.5, 0], wallCol, h.kind === 'door' ? -1e4 : baseY);
      else rv.quad(a, b, c, d, nn, [0, 0], [L * 0.5, 0], [L * 0.5, D], [0, D], wallCol, h.kind === 'door' ? -1e4 : baseY);
    }
    const back = -D;
    if (h.kind === 'belfry') {
      // dark inside, louvre boards
      const g = acc(C, 'glass', 'n');
      fan(g, pl, I, back - 0.4, [0.0, 0.0, 0.0]);
      const w = acc(C, 'wood', 'n');
      for (let y = h.y0 + 0.15; y < h.y1 - 0.5; y += 0.28) {
        const a = P3(pl, h.x0, y, back + 0.05), b = P3(pl, h.x1, y, back + 0.05), c = P3(pl, h.x1, y + 0.2, back + 0.25), d = P3(pl, h.x0, y + 0.2, back + 0.25);
        w.quad(a, b, c, d, triNormal(a, b, c), [0, 0], [1, 0], [1, 0.2], [0, 0.2], [0.33, 0.25, 0.19], -1e4);
      }
      return;
    }
    if (h.kind === 'door') {
      // the doors: boards, set back in the reveal; a gate gets two leaves with a diagonal pattern, a little door in one
      const w = acc(C, 'wood', 'n');
      const dc = h.church ? [0.38, 0.24, 0.14] : h.gate ? [0.45, 0.3, 0.18] : [[0.42, 0.28, 0.17], [0.2, 0.28, 0.24], [0.5, 0.36, 0.22]][Math.floor(hash(cx, cy) * 3)];
      fan(w, pl, I, back, dc, 0.5);
      const mid = (h.x0 + h.x1) / 2;
      // frame and the line between the leaves
      for (const [s0, s1] of [[h.x0, h.x0 + 0.08], [h.x1 - 0.08, h.x1], ...(h.gate ? [[mid - 0.03, mid + 0.03]] : [])]) {
        const top = h.arch ? h.y1 - (h.x1 - h.x0) / 2 : h.y1;
        box(w, P3(pl, (s0 + s1) / 2, 0, back + 0.04).x, (h.y0 + top) / 2, P3(pl, (s0 + s1) / 2, 0, back + 0.04).z, (s1 - s0) / 2, (top - h.y0) / 2, 0.04, Math.atan2(n.x, n.z), dc.map(v => v * 0.7), 1, -1e4, 32);
      }
      // panels: rails across
      for (const fy of [0.25, 0.55]) { const y = h.y0 + (h.y1 - h.y0) * fy, p = P3(pl, mid, y, back + 0.03); box(w, p.x, y, p.z, (h.x1 - h.x0) / 2 - 0.05, 0.05, 0.03, Math.atan2(n.x, n.z), dc.map(v => v * 0.8), 1, -1e4, 44); }
      // the handle
      const hp = P3(pl, h.gate ? mid + 0.18 : h.x1 - 0.18, h.y0 + 1.05, back + 0.07);
      box(acc(C, 'metal', 'n'), hp.x, hp.y, hp.z, 0.08, 0.02, 0.03, Math.atan2(n.x, n.z), [0.2, 0.2, 0.2]);
      // threshold stone
      const st = P3(pl, mid, 0, 0.15);
      box(acc(C, 'stone', 'n'), st.x, h.y0 - 0.1, st.z, (h.x1 - h.x0) / 2 + 0.15, 0.12, 0.3, Math.atan2(n.x, n.z), [0.9, 0.9, 0.9], 1);
      if (h.gate && !h.church) decalQuad(C, pl, mid - (h.x1 - h.x0 + 0.24) / 2 / 0.64, mid + (h.x1 - h.x0 + 0.24) / 2 / 0.64, h.y0, h.y0 + (h.y1 - h.y0 + 0.06) / 0.84, 'gate', 0);
      DOORS.push({ p: P3(pl, mid, h.y0, 0.6), n: n.clone(), church: h.church, gate: h.gate });
      return;
    }
    // a window: frame, mullions, the pane (curtains behind some)
    const fw = 0.065;
    const inner2 = shape(h.x0 + fw, h.x1 - fw, h.y0 + fw, h.y1 - fw, h.arch, 10);
    const fc = h.stained ? [0.15, 0.15, 0.16] : frameColFor(h);
    const fr = acc(C, 'wood', 'n');
    // the frame: a ring in front of the pane
    for (let i = 0; i < I.length; i++) {
      const j = (i + 1) % I.length;
      const a = P3(pl, I[i][0], I[i][1], back + 0.07), b = P3(pl, I[j][0], I[j][1], back + 0.07), c = P3(pl, inner2[j][0], inner2[j][1], back + 0.07), d = P3(pl, inner2[i][0], inner2[i][1], back + 0.07);
      fr.quad(a, b, c, d, n, [0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], fc, -1e4);
      const e = P3(pl, inner2[i][0], inner2[i][1], back), f = P3(pl, inner2[j][0], inner2[j][1], back);
      fr.quad(d, c, f, e, triNormal(d, c, f), [0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], fc.map(v => v * 0.8), -1e4);
    }
    // the pane: dark glass, curtains behind some, the stained glass of the church
    const curtain = h.curtain < 0.3 ? [0.55, 0.53, 0.5] : h.curtain < 0.4 ? [0.5, 0.42, 0.33] : [0.03, 0.035, 0.04];
    if (h.stained) stainedGlass(C, pl, inner2, back);
    else fan(acc(C, 'glass', 'n'), pl, inner2, back, curtain);
    // mullions
    const w = h.x1 - h.x0, ht = h.y1 - h.y0;
    if (!h.stained && w > 0.55) {
      const mid = P3(pl, (h.x0 + h.x1) / 2, 0, back + 0.04), yb = (h.y0 + h.y1) / 2;
      box(fr, mid.x, h.arch ? h.y0 + (ht - w / 2) / 2 : yb, mid.z, 0.03, (h.arch ? ht - w / 2 : ht) / 2 - fw, 0.03, Math.atan2(n.x, n.z), fc, 1, -1e4, 44);
      const rows = ht > 1.2 ? [0.62] : [0.55];
      if (h.storey !== undefined && ht > 0.8) for (const fy of rows) { const y = h.y0 + ht * fy; box(fr, mid.x, y, mid.z, w / 2 - fw, 0.025, 0.025, Math.atan2(n.x, n.z), fc, 1, -1e4, 44); }
    }
    // an iron grille before the little windows of the ground floor
    if (h.grille) {
      const mt = acc(C, 'metal', 'n');
      for (let i = 1; i < 4; i++) { const s = h.x0 + (h.x1 - h.x0) * i / 4, p = P3(pl, s, 0, back + 0.2); box(mt, p.x, (h.y0 + h.y1) / 2, p.z, 0.012, ht / 2, 0.012, Math.atan2(n.x, n.z), [0.12, 0.12, 0.12], 1, -1e4, 44); }
      for (let i = 1; i < 3; i++) { const y = h.y0 + ht * i / 3, p = P3(pl, (h.x0 + h.x1) / 2, 0, back + 0.2); box(mt, p.x, y, p.z, w / 2, 0.012, 0.012, Math.atan2(n.x, n.z), [0.12, 0.12, 0.12], 1, -1e4, 44); }
    }
    // sill: a sloped stone in the funnel of the old houses is the reveal itself; the others get a sheet sill
    if (!h.fb || h.fb < 0.1) { const p = P3(pl, (h.x0 + h.x1) / 2, 0, 0.05); box(acc(C, 'metal', 'n'), p.x, h.y0 - 0.03, p.z, w / 2 + 0.06, 0.02, 0.09, Math.atan2(n.x, n.z), [0.45, 0.45, 0.45]); }
    // shutters, opened back against the wall
    if (h.shutters) {
      const sw = w / 2 + 0.03, sc = shutterFor(h);
      for (const sgn of [-1, 1]) {
        const s = sgn < 0 ? h.x0 - h.fs - sw / 2 - 0.02 : h.x1 + h.fs + sw / 2 + 0.02, p = P3(pl, s, 0, 0.03);
        box(acc(C, 'wood', 'n'), p.x, (h.y0 + h.y1) / 2, p.z, sw / 2, ht / 2 + 0.02, 0.022, Math.atan2(n.x, n.z), sc, 1, -1e4, 32);
        // two rails across (the louvres are in the texture of the wood)
        for (const fy of [0.25, 0.75]) { const q = P3(pl, s, 0, 0.05); box(acc(C, 'wood', 'n'), q.x, h.y0 + ht * fy, q.z, sw / 2, 0.03, 0.012, Math.atan2(n.x, n.z), sc.map(v => v * 0.75), 1, -1e4, 44); }
      }
    }
    // a box of geraniums under the window
    if (h.flowers) flowerBox(C, pl, h);
    // the scratched surround
    if (h.sgk >= 0 && h.storey >= 1) {
      const ox0 = h.x0 - (h.fs || 0), ox1 = h.x1 + (h.fs || 0), oy0 = h.y0 - (h.fb || 0), oy1 = h.y1 + (h.ft || 0);
      const QW = (ox1 - ox0) / 0.64, QH = (oy1 - oy0) / 0.592;
      decalQuad(C, pl, ox0 - 0.18 * QW, ox1 + 0.18 * QW, oy0 - 0.108 * QH, oy1 + 0.3 * QH, 'surround', h.sgk);
    }
  }

  // a convex outline filled (fan) at a depth
  function fan(a, pl, P, dd, col, uvk = 1) {
    const p0 = P3(pl, P[0][0], P[0][1], dd);
    for (let i = 1; i < P.length - 1; i++) a.tri(p0, P3(pl, P[i][0], P[i][1], dd), P3(pl, P[i + 1][0], P[i + 1][1], dd), pl.n, [P[0][0] * uvk, P[0][1] * uvk], [P[i][0] * uvk, P[i][1] * uvk], [P[i + 1][0] * uvk, P[i + 1][1] * uvk], col, -1e4);
  }
  function P3(pl, s, y, dd = 0) { return V3(pl.r.x * s + pl.n.x * (pl.d + dd), y, pl.r.z * s + pl.n.z * (pl.d + dd)); }
  // Giacometti's windows: small panes of colour in lead
  function stainedGlass(C, pl, P, dd) {
    const g = acc(C, 'stained', 'n');
    const [x0, y0, x1, y1] = bbox(P);
    const nx = 5, ny = 14, PAL = [[0.7, 0.12, 0.1], [0.1, 0.25, 0.7], [0.85, 0.6, 0.1], [0.15, 0.5, 0.2], [0.5, 0.15, 0.5], [0.9, 0.85, 0.6]];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a0 = x0 + (x1 - x0) * i / nx, a1 = x0 + (x1 - x0) * (i + 1) / nx, b0 = y0 + (y1 - y0) * j / ny, b1 = y0 + (y1 - y0) * (j + 1) / ny;
      let q = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
      for (let e = 0; e < P.length; e++) { const p = P[e], qq = P[(e + 1) % P.length]; q = clip(q, -(qq[1] - p[1]), qq[0] - p[0], (qq[1] - p[1]) * p[0] - (qq[0] - p[0]) * p[1]); if (q.length < 3) break; }
      if (q.length < 3) continue;
      const c = PAL[Math.floor(hash(i * 3.1 + j * 0.7, j) * PAL.length)];
      const sh = shrinkPoly(q, 0.012);
      fan(g, pl, sh, dd, c);
    }
    fan(acc(C, 'glass', 'n'), pl, P, dd - 0.005, [0.02, 0.02, 0.02]);
  }

  function flowerBox(C, pl, h) {
    const w = acc(C, 'wood', 'n'), f = acc(C, 'flower', 'n'), yaw = Math.atan2(pl.n.x, pl.n.z);
    const y = h.y0 - (h.fb || 0) - 0.08, s = (h.x0 + h.x1) / 2, bw = (h.x1 - h.x0) / 2 + (h.fs || 0) + 0.1;
    const p = P3(pl, s, 0, 0.14);
    box(w, p.x, y, p.z, bw, 0.1, 0.11, yaw, [0.4, 0.27, 0.16]);
    const cols = [[0.75, 0.04, 0.05], [0.85, 0.1, 0.12], [0.8, 0.12, 0.35], [0.85, 0.35, 0.45]];
    const col = cols[Math.floor(hash(s, y) * cols.length)];
    for (let i = 0; i < bw * 6; i++) {
      const ss = s - bw + (i + 0.5) / (bw * 6) * 2 * bw, q = P3(pl, ss, 0, 0.14 + (hash(i, s) - 0.5) * 0.12), yy = y + 0.14 + hash(s, i) * 0.12;
      box(f, q.x, yy, q.z, 0.09, 0.07, 0.08, hash(i, y) * 3, hash(i, 3) < 0.45 ? [0.06, 0.2, 0.04] : col, 1, -1e4, 8);
      if (hash(i, 7) < 0.4) { const q2 = P3(pl, ss, 0, 0.26); box(f, q2.x, yy - 0.2, q2.z, 0.06, 0.12, 0.04, 0, [0.07, 0.22, 0.05], 1, -1e4, 44); }
    }
  }
  // decal quad in a wall: kind 'surround' (k = 0..2), 'gate', 'sundial', 'arms' (k = 0 Planta, 1 three leagues, 2 Zuoz)
  function decalQuad(C, pl, s0, s1, y0, y1, kind, k) {
    const cell = kind === 'surround' ? [k, 0] : kind === 'gate' ? [3, 0] : kind === 'sundial' ? [0, 1] : [1 + k, 1];
    const u0 = cell[0] / 4, u1 = (cell[0] + 1) / 4, v1 = 1 - cell[1] / 2, v0 = 1 - (cell[1] + 1) / 2;
    const dd = 0.012 + (kind === 'arms' || kind === 'sundial' ? 0.004 : 0);
    acc(C, 'sg').quad(P3(pl, s0, y0, dd), P3(pl, s1, y0, dd), P3(pl, s1, y1, dd), P3(pl, s0, y1, dd), pl.n, [u0, v0], [u1, v0], [u1, v1], [u0, v1], [1, 1, 1], -1e4);
  }


  // ---------------- meshes
  const group = new THREE.Group();
  const castOf = { wall: true, wallWood: true, roofSlab: true, roofSheet: true, wood: true, stone: true };
  MAT.stained = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
  const CHUNKS = [];
  for (const [key, c] of chunks) {
    const [ci, cj] = key.split(',').map(Number), ck = { x: (ci + 0.5) * CH, z: (cj + 0.5) * CH, n: [], f: [], near: null };
    for (const k in c) {
      const [name, L] = k.split('|');
      const g = c[k].geo(); if (!g) continue;
      const mesh = new THREE.Mesh(g, MAT[name]);
      mesh.castShadow = !!castOf[name]; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      if (L === 'n') { ck.n.push(mesh); mesh.visible = false; } else if (L === 'f') ck.f.push(mesh);
      group.add(mesh);
    }
    CHUNKS.push(ck);
  }
  // close by the houses in detail, further away the plain ones
  const NEAR = nearR;
  function lod(cam) {
    for (const ck of CHUNKS) {
      const d = Math.hypot(Math.max(0, Math.abs(cam.x - ck.x) - CH / 2), Math.max(0, Math.abs(cam.z - ck.z) - CH / 2));
      const near = ck.near ? d < NEAR + 20 : d < NEAR;
      if (near === ck.near) continue;
      ck.near = near;
      for (const m of ck.n) m.visible = near;
      for (const m of ck.f) m.visible = !near;
    }
  }
  scene.add(group);

  // ---------------- clocks: a dial and two hands on every face of the tower
  const clockTex = TX.clockFace(), hands = [];
  for (const ck of CLOCKS) {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(ck.size, 40), new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.6 }));
    dial.position.copy(ck.p); dial.lookAt(ck.p.clone().add(ck.n));
    const mk = (len, w) => { const g = new THREE.BoxGeometry(w, len, 0.03); g.translate(0, len / 2 - 0.08, 0.03); const h = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#1a1712', roughness: 0.5, metalness: 0.4 })); dial.add(h); return h; };
    hands.push({ h: mk(ck.size * 0.55, 0.07), m: mk(ck.size * 0.82, 0.045) });
    dial.castShadow = false; scene.add(dial);
  }
  function setClock(date) {
    const mi = date.getMinutes() + date.getSeconds() / 60, hr = (date.getHours() % 12) + mi / 60;
    for (const h of hands) { h.h.rotation.z = -hr / 12 * Math.PI * 2; h.m.rotation.z = -mi / 60 * Math.PI * 2; }
  }

  // ---------------- collision queries
  const _q = [];
  function segsNear(x, z) {
    _q.length = 0;
    const a = GRID.get(Math.floor(x / GC) + ',' + Math.floor(z / GC));
    if (a) for (const s of a) _q.push(s);
    return _q;
  }
  // push a circle (x, z, radius) out of the walls whose height range the body (y0 .. y1) overlaps
  function collide(pos, rad, y0, y1) {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const s of segsNear(pos.x, pos.z)) {
        if (y1 < s.y0 || y0 > s.y1 - 0.05) continue;
        const ex = s.x2 - s.x1, ez = s.z2 - s.z1, L2 = ex * ex + ez * ez;
        let t = L2 > 0 ? ((pos.x - s.x1) * ex + (pos.z - s.z1) * ez) / L2 : 0; t = Math.max(0, Math.min(1, t));
        const px = s.x1 + ex * t, pz = s.z1 + ez * t, dx = pos.x - px, dz = pos.z - pz, d = Math.hypot(dx, dz);
        if (d < rad && d > 1e-6) { pos.x = px + dx / d * rad; pos.z = pz + dz / d * rad; moved = hit = true; }
        else if (d <= 1e-6) { const l = Math.sqrt(L2) || 1; pos.x += -ez / l * rad; pos.z += ex / l * rad; moved = hit = true; }
      }
      if (!moved) break;
    }
    return hit;
  }
  // distance to the nearest wall foot (up to r)
  function wallDist(x, z, r) {
    let best = r;
    const i0 = Math.floor((x - r) / GC), i1 = Math.floor((x + r) / GC), j0 = Math.floor((z - r) / GC), j1 = Math.floor((z + r) / GC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = GRID.get(i + ',' + j); if (!a) continue;
      for (const s of a) {
        const ex = s.x2 - s.x1, ez = s.z2 - s.z1, L2 = ex * ex + ez * ez;
        let t = L2 > 0 ? ((x - s.x1) * ex + (z - s.z1) * ez) / L2 : 0; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(x - s.x1 - ex * t, z - s.z1 - ez * t); if (d < best) best = d;
      }
    }
    return best;
  }
  // does the line from a to b (at height range) cross a wall? -> fraction (1: free)
  function rayWalls(ax, ay, az, bx, by, bz) {
    let best = 1;
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 4) + 1;
    const seen = new Set();
    for (let i = 0; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps;
      for (const s of segsNear(x, z)) {
        if (seen.has(s)) continue; seen.add(s);
        const dx = bx - ax, dz = bz - az, ex = s.x2 - s.x1, ez = s.z2 - s.z1, den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((s.x1 - ax) * ez - (s.z1 - az) * ex) / den, u = ((s.x1 - ax) * dz - (s.z1 - az) * dx) / den;
        if (t > 0 && t < best && u >= 0 && u <= 1) { const y = ay + (by - ay) * t; if (y > s.y0 && y < s.y1) best = t; }
      }
    }
    return best;
  }

  return { group, lod, wallDist, collide, rayWalls, SOLIDS, LANDMARKS, DOORS, setClock, stats: { solids: M.length, windows: nWin, segs: SEG.length }, MAT };
}
