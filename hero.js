import * as THREE from './vendor/three.module.min.js';

// ============================================================
//  The walker, built from scratch as one continuous body: a 1.78 m man in everyday clothes
//  (straight jeans, a rust-red softshell jacket with stand-up collar, a knitted beanie over short
//  brown hair, white sneakers).
//
//  The shape is a signed distance field - ellipsoids and round cones for every part of the body,
//  smoothly blended into each other - turned into a mesh at start (surface nets), its vertices
//  pulled onto the surface and shaded with normals from the field. Creases (armpits, the
//  collar, between the legs, the stacked hems of the jeans) get their ambient occlusion from the
//  field too. The body is one skinned mesh on a skeleton: every vertex is weighted to the bones of
//  the parts it lies closest to, so knees, hips, elbows and shoulders bend smoothly. Head, hands
//  and shoes are made the same way at a finer grid (a face with nose, lips, ears, eye sockets;
//  fingers and a thumb) and ride on their bones.
//
//  Animated by hand: breathing and shifting the weight when standing, walk and run cycles driven
//  by the distance covered (heel strike, rolling over the foot, push-off; the pelvis dropping and
//  turning; the arms against the legs), lean into turns and starts, a jump with crouch and
//  landing, sitting, drinking at the fountain, waving, knocking.
//  Frame: +z = forward, +y = up, origin between the soles.
// ============================================================

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// ---------------------------------------------------------------- distance field primitives
function smin(a, b, k) { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
function sdEll(x, y, z, r) {
  const k0 = Math.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2), k1 = Math.sqrt((x / (r[0] * r[0])) ** 2 + (y / (r[1] * r[1])) ** 2 + (z / (r[2] * r[2])) ** 2);
  return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(r[0], r[1], r[2]);
}
// a round cone between two spheres (after Inigo Quilez)
function sdCone(px, py, pz, a, b, r1, r2) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const ax = px - a[0], ay = py - a[1], az = pz - a[2], y = ax * bx + ay * by + az * bz, z = y - l2;
  const qx = ax * l2 - bx * y, qy = ay * l2 - by * y, qz = az * l2 - bz * y, x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
function sdRBox(x, y, z, h, r) {
  const qx = Math.abs(x) - h[0] + r, qy = Math.abs(y) - h[1] + r, qz = Math.abs(z) - h[2] + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
// a primitive in the frame of a bone (or of a part): { t: 'ell' | 'cone' | 'box', ..., k: blend, mat, sub, clip(x,y,z), disp(x,y,z), paint(x,y,z, world) }
function prim(o) {
  o.k = o.k ?? 0.02;
  let lo, hi;
  if (o.t === 'ell') { lo = o.c.map((v, i) => v - o.r[i]); hi = o.c.map((v, i) => v + o.r[i]); }
  else if (o.t === 'cone') { const m = Math.max(o.r1, o.r2); lo = o.a.map((v, i) => Math.min(v, o.b[i]) - m); hi = o.a.map((v, i) => Math.max(v, o.b[i]) + m); }
  else { lo = o.c.map((v, i) => v - o.h[i]); hi = o.c.map((v, i) => v + o.h[i]); }
  o.lo = lo; o.hi = hi;
  o.local = (x, y, z) => {
    let d = o.t === 'ell' ? sdEll(x - o.c[0], y - o.c[1], z - o.c[2], o.r) : o.t === 'cone' ? sdCone(x, y, z, o.a, o.b, o.r1, o.r2) : sdRBox(x - o.c[0], y - o.c[1], z - o.c[2], o.h, o.r || 0.005);
    if (o.disp) d += o.disp(x, y, z);
    if (o.clip) d = Math.max(d, o.clip(x, y, z));
    return d;
  };
  return o;
}
// the field of a set of primitives, each in its own frame (a matrix: world -> local), culled by their world boxes
function field(prims) {
  for (const p of prims) {
    const e = p.inv ? p.inv.elements : null;
    p.ev = e ? (x, y, z) => p.local(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]) : p.local;
    const m = p.world, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], v = new THREE.Vector3();
    for (let c = 0; c < 8; c++) {
      v.set(c & 1 ? p.hi[0] : p.lo[0], c & 2 ? p.hi[1] : p.lo[1], c & 4 ? p.hi[2] : p.lo[2]);
      if (m) v.applyMatrix4(m);
      for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v.getComponent(i)); hi[i] = Math.max(hi[i], v.getComponent(i)); }
    }
    p.wlo = lo.map(v => v - 0.01); p.whi = hi.map(v => v + 0.01);
  }
  const adds = prims.filter(p => !p.sub), subs = prims.filter(p => p.sub);
  const box = (p, x, y, z) => Math.hypot(Math.max(p.wlo[0] - x, 0, x - p.whi[0]), Math.max(p.wlo[1] - y, 0, y - p.whi[1]), Math.max(p.wlo[2] - z, 0, z - p.whi[2]));
  const f = (x, y, z) => {
    let d = 1e9;
    for (const p of adds) { if (box(p, x, y, z) - p.k > d) continue; d = smin(d, p.ev(x, y, z), p.k); }
    for (const p of subs) { if (box(p, x, y, z) > p.k) continue; d = -smin(-d, p.ev(x, y, z), p.k); }
    return d;
  };
  f.nearest = (x, y, z) => { let b = null, bd = 1e9; for (const p of adds) { if (box(p, x, y, z) > bd) continue; const d = p.ev(x, y, z); if (d < bd) { bd = d; b = p; } } return b; };
  f.adds = adds;
  return f;
}

// ---------------------------------------------------------------- surface nets: the zero surface of a field on a grid
function polygonize(f, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const V = new Float32Array(nx * ny * nz);
  // narrow band: a coarse grid (every 3rd node) first; the fine nodes are only computed near the surface
  const S3 = 3, cx = Math.ceil(nx / S3) + 1, cy = Math.ceil(ny / S3) + 1, cz = Math.ceil(nz / S3) + 1, CG = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) CG[i + cx * (j + cy * k)] = f(lo[0] + i * S3 * h, lo[1] + j * S3 * h, lo[2] + k * S3 * h);
  const band = h * S3 * 1.3;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = CG[Math.round(i / S3) + cx * (Math.round(j / S3) + cy * Math.round(k / S3))];
    V[i + nx * (j + ny * k)] = Math.abs(c) > band ? c : f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  }
  const cid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1), pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { const v = V[(i + (c & 1)) + nx * ((j + ((c >> 1) & 1)) + ny * (k + (c >> 2)))]; cv[c] = v; if (v < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    cid[i + (nx - 1) * (j + (ny - 1) * k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
  }
  const C = (i, j, k) => cid[i + (nx - 1) * (j + (ny - 1) * k)], idx = [];
  const quad = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = V[i + nx * (j + ny * k)] < 0, b = V[i + 1 + nx * (j + ny * k)] < 0; if (a === b) continue;
    quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k));
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = V[i + nx * (j + ny * k)] < 0, b = V[i + nx * (j + 1 + ny * k)] < 0; if (a === b) continue;
    quad(C(i - 1, j, k - 1), C(i - 1, j, k), C(i, j, k), C(i, j, k - 1));
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = V[i + nx * (j + ny * k)] < 0, b = V[i + nx * (j + ny * (k + 1))] < 0; if (a === b) continue;
    quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k));
  }
  // pull the vertices onto the surface, normals from the field
  const nor = new Float32Array(pos.length), e = h * 0.35;
  for (let v = 0; v < pos.length; v += 3) {
    for (let it = 0; it < 2; it++) {
      const x = pos[v], y = pos[v + 1], z = pos[v + 2];
      const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), dd = f(x + e, y + e, z + e), d = (a + b + c + dd) / 4;
      let gx = a - b - c + dd, gy = -a - b + c + dd, gz = -a + b - c + dd;
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (it === 0) { const s = clamp(d, -h, h); pos[v] -= gx * s; pos[v + 1] -= gy * s; pos[v + 2] -= gz * s; }
      else { nor[v] = gx; nor[v + 1] = gy; nor[v + 2] = gz; }
    }
  }
  // winding by the normals
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * (nor[a] + nor[b] + nor[c]) + cy * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + cz * (nor[a + 2] + nor[b + 2] + nor[c + 2]) < 0) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  }
  return { pos, nor, idx };
}

// ---------------------------------------------------------------- colours of the clothes and the skin
const COL = {
  jeans: '#2b4366', jacket: '#9c3e2b', dark: '#2a2624', zip: '#1c1a19', skin: '#c58b6d', stubble: '#a8775e', lips: '#a35b52', hair: '#36241a',
  knit: '#2d4555', shoe: '#e6e3dc', sole: '#bca98c', lace: '#f2f0ea', stripe: '#2b4f7c', stitch: '#a07a43',
};
const GROUP = { jeans: 0, jacket: 0, dark: 0, zip: 0, hair: 0, knit: 0, lace: 0, stripe: 0, stitch: 0, skin: 1, stubble: 1, lips: 1, shoe: 2, sole: 2 };
const lin = new THREE.Color();
function smoothNoise(x, y, z) { return Math.sin(x * 1.7 + Math.sin(y * 2.3) * 1.3) * Math.sin(y * 1.9 + Math.sin(z * 2.1)) * Math.sin(z * 2.2 + Math.sin(x * 1.6)); }

// colour each vertex: its part, the paint of that part, a little variation, the occlusion of its crease
function shade(mesh, f, aoStep) {
  const { pos, nor } = mesh, n = pos.length / 3, col = new Float32Array(n * 3), grp = new Uint8Array(n);
  const w = new THREE.Vector3();
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const p = f.nearest(x, y, z);
    let m = p ? p.mat : 'skin';
    if (p && p.paint) {
      let lx = x, ly = y, lz = z;
      if (p.inv) { w.set(x, y, z).applyMatrix4(p.inv); lx = w.x; ly = w.y; lz = w.z; }
      m = p.paint(lx, ly, lz, { x, y, z }) || m;
    }
    let o = 0;
    for (let i = 1; i <= 4; i++) { const s = aoStep * i; o += (s - f(x + nor[v * 3] * s, y + nor[v * 3 + 1] * s, z + nor[v * 3 + 2] * s)) / (1 << i); }
    const ao = clamp(1 - o / aoStep * 0.9, 0.38, 1);
    lin.set(COL[m]);
    const vari = m === 'jeans' ? 0.9 + 0.2 * (0.5 + 0.5 * smoothNoise(x * 40, y * 40, z * 40)) : m === 'skin' ? 0.97 + 0.06 * (0.5 + 0.5 * smoothNoise(x * 60, y * 60, z * 60)) : 0.95 + 0.1 * (0.5 + 0.5 * smoothNoise(x * 50, y * 50, z * 50));
    col[v * 3] = lin.r * ao * vari; col[v * 3 + 1] = lin.g * ao * vari; col[v * 3 + 2] = lin.b * ao * vari;
    grp[v] = GROUP[m];
  }
  return { col, grp };
}
// a geometry with groups by material (fabric, skin, shoe)
function geometry(mesh, sh, extra) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(mesh.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(sh.col, 3));
  if (extra) for (const k in extra) g.setAttribute(k, extra[k]);
  const buckets = [[], [], []];
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const a = mesh.idx[t], b = mesh.idx[t + 1], c = mesh.idx[t + 2];
    const gi = sh.grp[a] === sh.grp[b] || sh.grp[a] === sh.grp[c] ? sh.grp[a] : sh.grp[b];
    buckets[gi].push(a, b, c);
  }
  const all = []; let s = 0;
  buckets.forEach((b, i) => { if (b.length) { g.addGroup(s, b.length, i); s += b.length; for (const v of b) all.push(v); } });
  g.setIndex(all);
  return g;
}

export function createHero() {
  const t0 = performance.now();
  const MATS = [
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
    new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.52, sheen: 0.25, sheenColor: new THREE.Color('#ffc9a8'), sheenRoughness: 0.6 }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
  ];

  // ---------------- the skeleton (rest pose: the arms a little out from the body, so that they do not grow into it)
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const bone = (parent, x, y, z) => { const b = new THREE.Bone(); b.position.set(x, y, z); parent.add(b); return b; };
  const hips = bone(body, 0, 0.96, 0), spine = bone(hips, 0, 0.08, 0), chest = bone(spine, 0, 0.2, 0), neck = bone(chest, 0, 0.25, -0.012), head = bone(neck, 0, 0.095, 0.014);
  const A_POSE = 0.42;
  const arm = sx => { const up = bone(chest, sx * 0.18, 0.19, -0.012), el = bone(up, 0, -0.29, 0), wr = bone(el, 0, -0.265, 0); up.rotation.z = sx * A_POSE; return { up, el, wr }; };
  const L = arm(1), R = arm(-1);
  const leg = sx => { const th = bone(hips, sx * 0.095, -0.03, 0), kn = bone(th, 0, -0.43, 0), an = bone(kn, 0, -0.42, 0); return { th, kn, an }; };
  const LL = leg(1), RL = leg(-1);
  const bones = [hips, spine, chest, neck, head, L.up, L.el, L.wr, R.up, R.el, R.wr, LL.th, LL.kn, LL.an, RL.th, RL.kn, RL.an];
  root.updateMatrixWorld(true);

  // ---------------- the body: torso, arms, legs (skinned)
  const P = [];
  const on = (b, o) => { o.bone = b; o.world = b.matrixWorld.clone(); o.inv = b.matrixWorld.clone().invert(); P.push(prim(o)); };
  on(hips, { t: 'ell', c: [0, 0.0, -0.005], r: [0.162, 0.11, 0.112], mat: 'jeans', k: 0.04 });
  for (const sx of [-1, 1]) on(hips, { t: 'ell', c: [sx * 0.07, -0.05, -0.045], r: [0.082, 0.085, 0.072], mat: 'jeans', k: 0.04 });
  // the jacket: belly, a slightly flared hem with a dark band, the chest, shoulders, the stand-up collar; a zip down the front
  const jacketPaint = (x, y, z, w) => (Math.abs(w.x) < 0.006 && w.z > 0.05 && w.y > 1.0) ? 'zip' : w.y < 1.015 ? 'dark' : w.y > 1.565 ? 'dark' : null;
  on(spine, { t: 'ell', c: [0, 0.1, 0.012], r: [0.155, 0.15, 0.117], mat: 'jacket', k: 0.05, paint: jacketPaint });
  on(spine, { t: 'ell', c: [0, -0.005, 0.004], r: [0.165, 0.052, 0.123], mat: 'jacket', k: 0.03, paint: jacketPaint });
  on(chest, { t: 'ell', c: [0, 0.08, 0.008], r: [0.168, 0.16, 0.118], mat: 'jacket', k: 0.05, paint: jacketPaint, disp: (x, y, z) => 0.0015 * Math.sin(y * 70 + x * 9) * (z > 0 ? 1 : 0.5) });
  on(chest, { t: 'ell', c: [0, 0.165, -0.008], r: [0.15, 0.085, 0.105], mat: 'jacket', k: 0.04, paint: jacketPaint });
  for (const sx of [-1, 1]) on(chest, { t: 'cone', a: [0, 0.215, -0.016], b: [sx * 0.15, 0.172, -0.015], r1: 0.062, r2: 0.05, mat: 'jacket', k: 0.04, paint: jacketPaint });
  on(chest, { t: 'cone', a: [0, 0.215, -0.012], b: [0, 0.282, -0.01], r1: 0.068, r2: 0.061, mat: 'jacket', k: 0.025, paint: jacketPaint });
  on(neck, { t: 'cone', a: [0, -0.02, 0], b: [0, 0.13, 0.012], r1: 0.054, r2: 0.05, mat: 'skin', k: 0.015 });
  // arms in the sleeves, a dark cuff at the wrist; creases at the elbow
  for (const A of [L, R]) {
    on(A.up, { t: 'ell', c: [0, -0.01, 0], r: [0.057, 0.064, 0.061], mat: 'jacket', k: 0.035 });
    on(A.up, { t: 'cone', a: [0, -0.01, 0], b: [0, -0.29, 0.004], r1: 0.054, r2: 0.046, mat: 'jacket', k: 0.03, disp: (x, y) => y < -0.2 ? 0.0022 * Math.sin(y * 120 + x * 30) : 0 });
    on(A.el, { t: 'cone', a: [0, 0.01, 0.004], b: [0, -0.24, 0], r1: 0.047, r2: 0.041, mat: 'jacket', k: 0.025, disp: (x, y) => y > -0.07 ? 0.0018 * Math.sin(y * 140 + x * 40) : 0 });
    on(A.el, { t: 'cone', a: [0, -0.225, 0], b: [0, -0.268, 0], r1: 0.0445, r2: 0.043, mat: 'dark', k: 0.006 });
  }
  // legs in straight jeans: thigh, knee, calf; the hem stacks a little over the shoe; the side seam in a gold thread
  for (const [G, sx] of [[LL, 1], [RL, -1]]) {
    const seam = (x, y, z) => (x * sx > 0.04 && Math.abs(z) < 0.0055) ? 'stitch' : null;
    on(G.th, { t: 'cone', a: [0, 0.02, 0], b: [0.003, -0.43, 0.008], r1: 0.088, r2: 0.06, mat: 'jeans', k: 0.04, paint: seam });
    on(G.th, { t: 'ell', c: [0, -0.15, 0.012], r: [0.08, 0.17, 0.084], mat: 'jeans', k: 0.04, paint: seam });
    on(G.kn, { t: 'ell', c: [0, 0, 0.01], r: [0.058, 0.06, 0.058], mat: 'jeans', k: 0.03, paint: seam });
    on(G.kn, { t: 'cone', a: [0, 0, 0.004], b: [0, -0.35, -0.006], r1: 0.058, r2: 0.056, mat: 'jeans', k: 0.03, paint: seam });
    on(G.kn, { t: 'ell', c: [0, -0.13, -0.02], r: [0.056, 0.11, 0.058], mat: 'jeans', k: 0.03, paint: seam });
    on(G.kn, { t: 'cone', a: [0, -0.33, -0.006], b: [0, -0.4, -0.01], r1: 0.057, r2: 0.061, mat: 'jeans', k: 0.02, paint: seam, disp: (x, y, z) => y < -0.27 ? 0.0028 * Math.sin(y * 130 + Math.atan2(x, z) * 2) : 0 });
  }
  const FB = field(P);
  const bodyMesh = polygonize(FB, [-0.5, 0.03, -0.18], [0.5, 1.67, 0.18], 0.0105);
  const bodyShade = shade(bodyMesh, FB, 0.012);
  // skin weights: the bones of the nearest parts, but only neighbouring bones (no thigh sticking to the other thigh)
  const nV = bodyMesh.pos.length / 3, si = new Uint16Array(nV * 4), sw = new Float32Array(nV * 4);
  const bi = new Map(bones.map((b, i) => [b, i]));
  const near = (a, b) => a === b || a.parent === b || b.parent === a;
  const ds = new Float32Array(FB.adds.length);
  for (let v = 0; v < nV; v++) {
    const x = bodyMesh.pos[v * 3], y = bodyMesh.pos[v * 3 + 1], z = bodyMesh.pos[v * 3 + 2];
    let best = null, bd = 1e9;
    FB.adds.forEach((p, i) => { const d = p.ev(x, y, z); ds[i] = d; if (d < bd) { bd = d; best = p; } });
    const acc = new Map();
    FB.adds.forEach((p, i) => { if (!near(p.bone, best.bone)) return; const w = Math.exp(-(ds[i] - bd) / 0.018); acc.set(p.bone, (acc.get(p.bone) || 0) + w); });
    const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((q, e) => q + e[1], 0);
    top.forEach(([b, w], k) => { si[v * 4 + k] = bi.get(b); sw[v * 4 + k] = w / s; });
  }
  const bg = geometry(bodyMesh, bodyShade, { skinIndex: new THREE.Uint16BufferAttribute(si, 4), skinWeight: new THREE.Float32BufferAttribute(sw, 4) });
  const skinned = new THREE.SkinnedMesh(bg, MATS);
  skinned.castShadow = skinned.receiveShadow = true; skinned.frustumCulled = false;
  body.add(skinned);
  skinned.bind(new THREE.Skeleton(bones));

  // ---------------- the head (on the head bone): skull, face, nose, lips, ears, eye sockets; hair at the back; the beanie
  const H = [], onH = o => H.push(prim(o));
  const skinPaint = (x, y, z) => {
    for (const sx of [-1, 1]) if (((x - sx * 0.034) / 0.021) ** 2 + ((y - 0.099) / 0.0058) ** 2 < 1 && z > 0.07) return 'hair';
    if (y < 0.045 && z > 0.02 && Math.abs(x) < 0.07 && !(y > 0.0 && y < 0.03 && Math.abs(x) < 0.024 && z > 0.085)) return 'stubble';
    return null;
  };
  onH({ t: 'ell', c: [0, 0.088, -0.008], r: [0.077, 0.098, 0.096], mat: 'skin', k: 0.02, paint: skinPaint });
  onH({ t: 'ell', c: [0, 0.07, 0.03], r: [0.067, 0.085, 0.072], mat: 'skin', k: 0.02, paint: skinPaint });
  for (const sx of [-1, 1]) onH({ t: 'ell', c: [sx * 0.04, 0.05, 0.058], r: [0.03, 0.024, 0.03], mat: 'skin', k: 0.015, paint: skinPaint });
  onH({ t: 'ell', c: [0, 0.016, 0.03], r: [0.058, 0.043, 0.066], mat: 'skin', k: 0.02, paint: skinPaint });
  onH({ t: 'ell', c: [0, -0.004, 0.072], r: [0.022, 0.02, 0.018], mat: 'skin', k: 0.012, paint: skinPaint });
  onH({ t: 'cone', a: [0, -0.1, -0.012], b: [0, 0.03, -0.01], r1: 0.053, r2: 0.052, mat: 'skin', k: 0.02 });
  onH({ t: 'cone', a: [0, 0.088, 0.093], b: [0, 0.05, 0.114], r1: 0.0085, r2: 0.0125, mat: 'skin', k: 0.006 });
  onH({ t: 'ell', c: [0, 0.046, 0.113], r: [0.0135, 0.012, 0.013], mat: 'skin', k: 0.004 });
  for (const sx of [-1, 1]) onH({ t: 'ell', c: [sx * 0.0125, 0.043, 0.104], r: [0.0085, 0.0075, 0.008], mat: 'skin', k: 0.004 });
  onH({ t: 'cone', a: [-0.044, 0.094, 0.085], b: [0.044, 0.094, 0.085], r1: 0.011, r2: 0.011, mat: 'skin', k: 0.012, paint: skinPaint });
  for (const sx of [-1, 1]) onH({ t: 'ell', c: [sx * 0.033, 0.075, 0.097], r: [0.018, 0.013, 0.014], sub: true, k: 0.008 });
  onH({ t: 'ell', c: [0, 0.022, 0.095], r: [0.019, 0.0055, 0.009], mat: 'lips', k: 0.004 });
  onH({ t: 'ell', c: [0, 0.012, 0.093], r: [0.017, 0.0065, 0.01], mat: 'lips', k: 0.004 });
  for (const sx of [-1, 1]) {
    onH({ t: 'ell', c: [sx * 0.078, 0.064, -0.006], r: [0.011, 0.03, 0.02], mat: 'skin', k: 0.006 });
    onH({ t: 'ell', c: [sx * 0.087, 0.063, -0.002], r: [0.006, 0.019, 0.012], sub: true, k: 0.003 });
  }
  onH({ t: 'ell', c: [0, 0.092, -0.014], r: [0.081, 0.1, 0.099], mat: 'hair', k: 0.004, clip: (x, y, z) => Math.max(z - 0.025, 0.036 - y), disp: (x, y) => 0.0008 * Math.sin(y * 300 + x * 90) });
  onH({ t: 'ell', c: [0, 0.115, -0.011], r: [0.087, 0.098, 0.104], mat: 'knit', k: 0.004, clip: (x, y) => 0.104 - y, disp: (x, y, z) => 0.0011 * Math.sin(Math.atan2(x, z + 0.011) * 48) });
  onH({ t: 'ell', c: [0, 0.112, -0.011], r: [0.092, 0.1, 0.109], mat: 'knit', k: 0.003, clip: (x, y) => Math.max(0.096 - y, y - 0.138), disp: (x, y, z) => 0.0014 * Math.sin(Math.atan2(x, z + 0.011) * 60) });
  const FH = field(H);
  const headMesh = polygonize(FH, [-0.105, -0.1, -0.125], [0.105, 0.225, 0.135], 0.0046);
  const headM = new THREE.Mesh(geometry(headMesh, shade(headMesh, FH, 0.005)), MATS); headM.castShadow = headM.receiveShadow = true; head.add(headM);
  const eyeW = new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.15 }), iris = new THREE.MeshStandardMaterial({ color: '#4a6474', roughness: 0.12 }), pup = new THREE.MeshStandardMaterial({ color: '#060606', roughness: 0.1 });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 16, 12), eyeW); e.position.set(sx * 0.033, 0.074, 0.086); head.add(e);
    const ir = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 12, 8), iris); ir.scale.set(1, 1, 0.35); ir.position.set(sx * 0.033, 0.0735, 0.0958); head.add(ir);
    const pp = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 8, 6), pup); pp.scale.set(1, 1, 0.3); pp.position.set(sx * 0.033, 0.0735, 0.0978); head.add(pp);
    // the lids: the upper one covers the top third of the eye, the lower one its rim
    const lidM = MATS[1];
    const up = new THREE.Mesh(new THREE.SphereGeometry(0.0113, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.36), lidM); up.position.copy(e.position); up.rotation.x = 0.55; head.add(up);
    const lo2 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 6, 0, Math.PI * 2, Math.PI * 0.74, Math.PI * 0.26), lidM); lo2.position.copy(e.position); lo2.rotation.x = -0.35; head.add(lo2);
    for (const m of [up, lo2]) { const g = m.geometry, c = new Float32Array(g.attributes.position.count * 3); lin.set(COL.skin); for (let i = 0; i < c.length; i += 3) { c[i] = lin.r * 0.85; c[i + 1] = lin.g * 0.85; c[i + 2] = lin.b * 0.85; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  }

  // ---------------- hands (on the wrist bones): palm, four fingers a little curled, the thumb
  const handMesh = sx => {
    const Hn = [], on2 = o => Hn.push(prim(o));
    const X = x => x * sx;
    on2({ t: 'cone', a: [0, 0.035, 0], b: [0, -0.015, 0], r1: 0.024, r2: 0.026, mat: 'skin', k: 0.01 });
    on2({ t: 'ell', c: [X(0.002), -0.055, 0], r: [0.02, 0.048, 0.042], mat: 'skin', k: 0.012 });
    for (const [z, Lf] of [[0.026, 0.075], [0.009, 0.083], [-0.009, 0.078], [-0.026, 0.062]]) {
      const b = [0, -0.092, z], m = [X(-0.008), -0.092 - Lf * 0.5, z * 1.02], t = [X(-0.022), -0.092 - Lf * 0.92, z * 1.04], r = Lf < 0.07 ? 0.0082 : 0.0092;
      on2({ t: 'cone', a: b, b: m, r1: r, r2: r * 0.92, mat: 'skin', k: 0.004 });
      on2({ t: 'cone', a: m, b: t, r1: r * 0.92, r2: r * 0.76, mat: 'skin', k: 0.003 });
    }
    on2({ t: 'cone', a: [X(-0.006), -0.03, 0.03], b: [X(-0.016), -0.058, 0.048], r1: 0.012, r2: 0.0105, mat: 'skin', k: 0.006 });
    on2({ t: 'cone', a: [X(-0.016), -0.058, 0.048], b: [X(-0.022), -0.08, 0.052], r1: 0.0105, r2: 0.0085, mat: 'skin', k: 0.003 });
    const FHd = field(Hn), mm = polygonize(FHd, [-0.045, -0.19, -0.045], [0.045, 0.04, 0.07], 0.0033);
    const m = new THREE.Mesh(geometry(mm, shade(mm, FHd, 0.004)), MATS); m.castShadow = m.receiveShadow = true;
    return m;
  };
  L.wr.add(handMesh(1)); R.wr.add(handMesh(-1));

  // ---------------- sneakers (on the ankle bones): sole, upper, toe cap, collar; laces and a side stripe
  const shoeMesh = () => {
    const S2 = [], on3 = o => S2.push(prim(o));
    const paint = (x, y, z) => y < -0.054 ? 'sole' : (Math.abs(x) < 0.017 && y > -0.025 && z > -0.005 && z < 0.1) ? ((Math.round(z * 90) % 2) ? 'lace' : 'shoe') : (Math.abs(x) > 0.033 && Math.abs((z - 0.03) * 0.5 + (y + 0.03)) < 0.007) ? 'stripe' : null;
    on3({ t: 'box', c: [0, -0.066, 0.045], h: [0.045, 0.012, 0.128], r: 0.01, mat: 'sole', k: 0.006, paint });
    on3({ t: 'cone', a: [0, -0.034, -0.05], b: [0, -0.046, 0.115], r1: 0.046, r2: 0.039, mat: 'shoe', k: 0.012, paint, clip: (x, y) => -0.07 - y });
    on3({ t: 'ell', c: [0, -0.047, 0.138], r: [0.042, 0.03, 0.045], mat: 'shoe', k: 0.012, paint });
    on3({ t: 'cone', a: [0, -0.03, -0.032], b: [0, 0.03, -0.022], r1: 0.05, r2: 0.046, mat: 'shoe', k: 0.012, paint });
    const FS = field(S2), mm = polygonize(FS, [-0.06, -0.085, -0.11], [0.06, 0.085, 0.2], 0.0045);
    const m = new THREE.Mesh(geometry(mm, shade(mm, FS, 0.006)), MATS); m.castShadow = m.receiveShadow = true;
    return m;
  };
  LL.an.add(shoeMesh()); RL.an.add(shoeMesh());
  console.log('hero built in', Math.round(performance.now() - t0), 'ms; body vertices', nV, 'head', headMesh.pos.length / 3);

  // ---------------------------------------------------------------- animation
  const S = { phase: 0, walk: 0, run: 0, air: 0, crouch: 0, land: 0, sit: 0, drink: 0, wave: 0, t: 0, lean: 0, acc: 0, lastSpeed: 0, shift: 0 };
  function pose(dt, st) {
    S.t += dt;
    const spd = st.speed;
    S.walk = damp(S.walk, st.grounded ? clamp(spd / 1.1, 0, 1) : 0, 9, dt);
    S.run = damp(S.run, st.grounded ? clamp((spd - 2.1) / 2.3, 0, 1) : 0, 6, dt);
    S.air = damp(S.air, st.grounded ? 0 : 1, 14, dt);
    S.sit = damp(S.sit, st.sit ? 1 : 0, 5, dt);
    S.drink = damp(S.drink, st.drink ? 1 : 0, 4, dt);
    S.wave = damp(S.wave, st.wave ? 1 : 0, 6, dt);
    S.crouch = damp(S.crouch, st.crouch || 0, 18, dt);
    S.land = Math.max(0, S.land - dt * 3.2);
    if (st.landed) S.land = Math.min(1, 0.3 + st.landed * 0.2);
    S.lean = damp(S.lean, clamp(st.turnRate || 0, -2.5, 2.5) * clamp(spd / 3, 0, 1), 5, dt);
    S.acc = damp(S.acc, clamp((spd - S.lastSpeed) / Math.max(dt, 1e-3) / 8, -1, 1), 4, dt); S.lastSpeed = spd;
    const stride = lerp(1.42, 2.6, S.run);
    if (st.grounded) S.phase += spd * dt / stride * Math.PI * 2;
    const p = S.phase, w = S.walk * (1 - S.sit), r = S.run;
    const legPose = (lg, ph) => {
      const c = ((ph % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
      const hip = Math.cos(c * Math.PI * 2) * lerp(0.4, 0.72, r) + lerp(0.04, 0.12, r);
      const sw0 = lerp(0.6, 0.4, r), swing = clamp((c - sw0) / (1 - sw0), 0, 1);
      const knee = Math.sin(clamp(c / 0.25, 0, 1) * Math.PI) * lerp(0.15, 0.45, r) + Math.sin(swing * Math.PI) * lerp(1.05, 1.8, r);
      const push = clamp((c - (sw0 - 0.17)) / 0.17, 0, 1);
      const ank = c < 0.08 ? -0.22 * (1 - c / 0.08) : c < sw0 - 0.17 ? 0 : c < sw0 ? 0.5 * Math.sin(push * Math.PI * 0.5) : -0.15 * Math.sin(swing * Math.PI);
      lg.th.rotation.set(lerp(0, -hip, w), 0, 0);
      lg.kn.rotation.set(lerp(0.03, knee, w), 0, 0);
      lg.an.rotation.set(lerp(0.0, ank, w), 0, 0);
    };
    legPose(LL, p); legPose(RL, p + Math.PI);
    S.shift = damp(S.shift, Math.sin(S.t * 0.23) > 0.2 ? 1 : Math.sin(S.t * 0.23) < -0.6 ? -1 : 0, 1.5, dt);
    const idle = (1 - w) * (1 - S.sit) * (1 - S.air);
    hips.rotation.set(0, -Math.sin(p) * lerp(0.1, 0.16, r) * w, Math.cos(p) * 0.05 * w + S.shift * 0.035 * idle);
    hips.position.x = Math.cos(p) * 0.016 * w + S.shift * 0.022 * idle;
    let by = (Math.cos(p * 2) * lerp(0.016, 0.04, r) - lerp(0.012, 0.06, r)) * w;
    if (idle > 0) { LL.kn.rotation.x += Math.max(0, -S.shift) * 0.1 * idle; RL.kn.rotation.x += Math.max(0, S.shift) * 0.1 * idle; LL.th.rotation.z = -S.shift * 0.03 * idle; RL.th.rotation.z = -S.shift * 0.03 * idle; }
    const breath = Math.sin(S.t * (1.5 + r * 2.4)) * (0.012 + r * 0.012);
    spine.rotation.set(lerp(0.02, 0.18, r) * w + S.acc * 0.1 + 0.01, Math.sin(p) * lerp(0.14, 0.22, r) * w, 0);
    chest.rotation.set(-breath * 0.8, 0, 0);
    body.rotation.z = -S.lean * lerp(0.03, 0.09, r);
    neck.rotation.set(-spine.rotation.x * 0.6 + 0.02, -spine.rotation.y * 0.5 - hips.rotation.y * 0.3, -hips.rotation.z * 0.5);
    head.rotation.set(-spine.rotation.x * 0.25, -spine.rotation.y * 0.4 + (Math.sin(S.t * 0.29) * 0.42 + Math.sin(S.t * 0.71) * 0.1) * idle, 0);
    const armA = lerp(0.36, 0.9, r) * w;
    for (const [A, side, ph] of [[L, 1, p], [R, -1, p + Math.PI]]) {
      A.up.rotation.set(Math.cos(ph + Math.PI) * armA - 0.03 * w, 0, side * (0.08 + 0.05 * r + 0.025 * idle * Math.sin(S.t * 1.5)));
      A.el.rotation.set(-(lerp(0.2, 1.5, r) * w + 0.12 * (1 - w)) - Math.max(0, -Math.cos(ph + Math.PI)) * 0.25 * w, 0, 0);
      A.wr.rotation.set(-0.06 - 0.2 * r * w, 0, 0);
    }
    if (S.air > 0.01) {
      const a = S.air, up = clamp((st.vy || 0) / 4, -1, 1);
      LL.th.rotation.x = lerp(LL.th.rotation.x, -0.75 - up * 0.2, a); LL.kn.rotation.x = lerp(LL.kn.rotation.x, 1.25, a); LL.an.rotation.x = lerp(LL.an.rotation.x, 0.25, a);
      RL.th.rotation.x = lerp(RL.th.rotation.x, -0.05 + up * 0.25, a); RL.kn.rotation.x = lerp(RL.kn.rotation.x, 0.55, a); RL.an.rotation.x = lerp(RL.an.rotation.x, 0.35, a);
      L.up.rotation.x = lerp(L.up.rotation.x, -0.55, a); R.up.rotation.x = lerp(R.up.rotation.x, 0.3, a);
      L.up.rotation.z = lerp(L.up.rotation.z, 0.6, a); R.up.rotation.z = lerp(R.up.rotation.z, -0.6, a);
      L.el.rotation.x = lerp(L.el.rotation.x, -0.7, a); R.el.rotation.x = lerp(R.el.rotation.x, -0.5, a);
      spine.rotation.x = lerp(spine.rotation.x, 0.1 - up * 0.08, a);
    }
    const sq = Math.max(S.crouch, S.land * S.land * 1.4);
    if (sq > 0.01) {
      for (const lg of [LL, RL]) { lg.th.rotation.x -= 0.95 * sq; lg.kn.rotation.x += 1.75 * sq; lg.an.rotation.x -= 0.75 * sq; }
      spine.rotation.x += 0.42 * sq; neck.rotation.x -= 0.3 * sq; by -= 0.34 * sq;
      L.up.rotation.x += 0.45 * sq; R.up.rotation.x += 0.45 * sq;
    }
    if (S.sit > 0.01) {
      const a = S.sit;
      for (const lg of [LL, RL]) { lg.th.rotation.x = lerp(lg.th.rotation.x, -1.52, a); lg.kn.rotation.x = lerp(lg.kn.rotation.x, 1.5, a); lg.an.rotation.x = lerp(lg.an.rotation.x, 0.02, a); }
      LL.th.rotation.z = lerp(LL.th.rotation.z, 0.1, a); RL.th.rotation.z = lerp(RL.th.rotation.z, -0.1, a);
      spine.rotation.x = lerp(spine.rotation.x, -0.06, a);
      L.up.rotation.x = lerp(L.up.rotation.x, -0.5, a); R.up.rotation.x = lerp(R.up.rotation.x, -0.5, a);
      L.el.rotation.x = lerp(L.el.rotation.x, -0.95, a); R.el.rotation.x = lerp(R.el.rotation.x, -0.95, a);
      L.up.rotation.z = lerp(L.up.rotation.z, 0.14, a); R.up.rotation.z = lerp(R.up.rotation.z, -0.14, a);
      by = lerp(by, -0.49, a);
    }
    if (S.drink > 0.01) {
      const a = S.drink;
      spine.rotation.x = lerp(spine.rotation.x, 0.7, a); chest.rotation.x = lerp(chest.rotation.x, 0.25, a); neck.rotation.x = lerp(neck.rotation.x, -0.45, a);
      R.up.rotation.x = lerp(R.up.rotation.x, -1.25, a); R.el.rotation.x = lerp(R.el.rotation.x, -1.5, a);
      L.up.rotation.x = lerp(L.up.rotation.x, -0.2, a); L.el.rotation.x = lerp(L.el.rotation.x, -0.3, a);
      for (const lg of [LL, RL]) { lg.th.rotation.x = lerp(lg.th.rotation.x, -0.3, a); lg.kn.rotation.x = lerp(lg.kn.rotation.x, 0.4, a); }
      by = lerp(by, -0.07, a);
    }
    if (S.wave > 0.01) {
      const a = S.wave;
      if (st.knock) { R.up.rotation.x = lerp(R.up.rotation.x, -1.35, a); R.up.rotation.z = lerp(R.up.rotation.z, -0.1, a); R.el.rotation.x = lerp(R.el.rotation.x, -1.1 + Math.max(0, Math.sin(S.t * 13)) * 0.5, a); }
      else { R.up.rotation.x = lerp(R.up.rotation.x, -0.25, a); R.up.rotation.z = lerp(R.up.rotation.z, -2.55, a); R.el.rotation.x = lerp(R.el.rotation.x, -0.25, a); R.el.rotation.z = Math.sin(S.t * 9) * 0.45 * a; }
      head.rotation.y = lerp(head.rotation.y, 0, a);
    }
    body.position.y = by;
    hips.position.z = S.sit > 0.01 ? lerp(0, -0.1, S.sit) : 0;
  }
  pose(0, { speed: 0, grounded: true });
  return { group: root, pose, S, height: 1.78 };
}
