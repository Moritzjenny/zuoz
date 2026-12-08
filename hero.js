import * as THREE from './vendor/three.module.min.js';

// ============================================================
//  The walker: a 1.78 m man in everyday clothes - straight-cut jeans, a rust-red softshell jacket
//  with a stand-up collar, a knitted beanie over brown hair, a small day pack, sneakers. Lofted
//  from cross-sections (as the pilot in Eden) on a skeleton of joints, the joints bridged by
//  spheres so that knees and elbows bend without gaps; fabric textures with relief (denim twill,
//  softshell, knit), seams and pockets; a face with eyes, brows, nose, lips and ears; hands with
//  fingers that close when running.
//  Animated by hand: breathing and shifting the weight when standing, walk and run cycles driven
//  by the distance covered (heel strike, rolling over the foot, push-off; pelvis swing; arms
//  against the legs), lean into turns and starts, a jump with crouch and landing, sitting,
//  drinking at the fountain, waving, knocking.
//  Frame: +z = forward, +y = up, origin between the soles.
// ============================================================

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

// a lofted limb along -y. sections: [t (0..1 along the length), rx, rzFront, rzBack, oz (offset forward), n (superellipse, 2 = ellipse)]
function limb(len, secs, seg = 16, vk = 1) {
  secs = secs.map(([t, rx, rf, rb = rf, oz = 0, n = 2]) => [t, rx, rf, rb, oz, n]);
  const rows = [];
  for (let i = 0; i < secs.length - 1; i++) for (let s = 0; s < 4; s++) {
    const t = s / 4, g = k => secs[Math.max(0, Math.min(secs.length - 1, k))];
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2), r = [];
    for (let c = 0; c < 6; c++) r.push(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t));
    rows.push(r);
  }
  rows.push(secs[secs.length - 1]);
  const pos = [], uv = [], idx = [];
  for (const [t, rx, rf, rb, oz, n] of rows) for (let k = 0; k <= seg; k++) {
    const a = k / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / Math.max(1.5, n);
    pos.push(sp(c, e) * rx, -t * len, sp(s, e) * (s > 0 ? rf : rb) + oz);
    uv.push(k / seg * vk * 2, t * len * vk * 4);
  }
  const W = seg + 1, N = rows.length;
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < seg; k++) { const a = i * W + k, b = a + 1; idx.push(a, a + W, b, b, a + W, b + W); }
  const c0 = pos.length / 3; pos.push(0, 0, rows[0][4], 0, -len * rows[N - 1][0], rows[N - 1][4]); uv.push(0, 0, 0, 0);
  for (let k = 0; k < seg; k++) { idx.push(c0, k, k + 1); idx.push(c0 + 1, (N - 1) * W + k + 1, (N - 1) * W + k); }
  // outward winding check
  { const A = idx[0] * 3, B = idx[1] * 3, C = idx[2] * 3;
    const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2], vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
    const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
    if (nx * pos[A] + nz * (pos[A + 2] - rows[0][4]) < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const upward = g => g.rotateZ(Math.PI).rotateY(Math.PI);          // a limb built downwards, turned to grow up

// ---------- fabrics: colour + relief, drawn into canvases
function fabric(N, paint, bump, k = 2) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); paint(g, N);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 4;
  const H = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = bump(x, y);
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N]) * k, dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * k, l = 1 / Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    d[i] = (-dx * l * 0.5 + 0.5) * 255; d[i + 1] = (dy * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  const nm = new THREE.DataTexture(d, N, N); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.magFilter = THREE.LinearFilter; nm.minFilter = THREE.LinearMipmapLinearFilter; nm.generateMipmaps = true; nm.needsUpdate = true;
  return { map, nm };
}

export function createHero() {
  const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
  // denim: diagonal twill, light threads
  const denim = fabric(256, (g, N) => {
    g.fillStyle = '#344f78'; g.fillRect(0, 0, N, N);
    for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) { const on = ((x + y) >> 1) % 4 < 2; g.fillStyle = on ? 'rgba(200,215,235,0.16)' : 'rgba(10,15,40,0.18)'; g.fillRect(x, y, 2, 2); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.08})`; g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 6, 1); }
  }, (x, y) => (((x + y) >> 1) % 4 < 2 ? 1 : 0) * 0.5, 1.5);
  // softshell: fine matte texture
  const shell = fabric(128, (g, N) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, N, N); for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.05})`; g.fillRect(rnd() * N, rnd() * N, 1, 1); } }, () => rnd() * 0.3, 1.2);
  // knit: vertical ribs
  const knit = fabric(128, (g, N) => { g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); for (let x = 0; x < N; x += 8) { g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x, 0, 2, N); } for (let y = 0; y < N; y += 4) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, N, 1); } }, (x, y) => Math.sin(x / 8 * Math.PI * 2) * 0.5 + Math.sin(y / 4 * Math.PI * 2) * 0.15, 3);
  const skinT = fabric(64, (g, N) => { g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(150,60,40,${rnd() * 0.05})`; g.fillRect(rnd() * N, rnd() * N, 2, 2); } }, () => rnd() * 0.15, 0.5);
  const M = {
    jeans: new THREE.MeshStandardMaterial({ map: denim.map, normalMap: denim.nm, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.92 }),
    jacket: new THREE.MeshStandardMaterial({ map: shell.map, normalMap: shell.nm, normalScale: new THREE.Vector2(0.3, 0.3), color: '#a9442c', roughness: 0.62 }),
    trim: new THREE.MeshStandardMaterial({ color: '#2b2726', roughness: 0.7 }),
    skin: new THREE.MeshPhysicalMaterial({ map: skinT.map, normalMap: skinT.nm, color: '#d6a084', roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color('#ffccaa') }),
    lips: new THREE.MeshStandardMaterial({ color: '#a8625a', roughness: 0.5 }),
    hair: new THREE.MeshStandardMaterial({ color: '#3b2618', roughness: 0.85 }),
    beanie: new THREE.MeshStandardMaterial({ map: knit.map, normalMap: knit.nm, color: '#c9a64a', roughness: 0.95 }),
    eyeW: new THREE.MeshStandardMaterial({ color: '#f2eee8', roughness: 0.2 }),
    iris: new THREE.MeshStandardMaterial({ color: '#3d5a6a', roughness: 0.15 }),
    pupil: new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.1 }),
    shoe: new THREE.MeshStandardMaterial({ color: '#e9e7e1', roughness: 0.6 }),
    stripe: new THREE.MeshStandardMaterial({ color: '#2a4d7a', roughness: 0.5 }),
    sole: new THREE.MeshStandardMaterial({ color: '#c8b8a0', roughness: 0.9 }),
    lace: new THREE.MeshStandardMaterial({ color: '#f5f3ee', roughness: 0.8 }),
    metal: new THREE.MeshStandardMaterial({ color: '#888c90', roughness: 0.3, metalness: 0.9 }),
    pack: new THREE.MeshStandardMaterial({ map: shell.map, normalMap: shell.nm, color: '#3e4a36', roughness: 0.75 }),
    leather: new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.6 }),
  };
  const mesh = (g, m) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; return x; };
  const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };
  const ball = (parent, r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const b = mesh(new THREE.SphereGeometry(r, 16, 12), m); b.position.set(x, y, z); b.scale.set(sx, sy, sz); parent.add(b); return b; };

  const root = new THREE.Group();
  const body = joint(root, 0, 0, 0);
  const hips = joint(body, 0, 0.96, 0);
  // ---- pelvis: the seat of the jeans, the belt, back pockets
  hips.add(mesh(limb(0.2, [[-0.42, 0.155, 0.1, 0.11, 0], [0, 0.17, 0.11, 0.125, -0.005], [0.5, 0.18, 0.115, 0.135, -0.012], [0.85, 0.16, 0.1, 0.12, -0.01], [1, 0.11, 0.08, 0.09, 0]], 20), M.jeans));
  { const b = mesh(new THREE.TorusGeometry(1, 0.11, 6, 30), M.leather); b.rotation.x = Math.PI / 2; b.scale.set(0.158, 0.115, 0.17); b.position.set(0, 0.075, -0.006); hips.add(b);
    const buckle = mesh(new THREE.BoxGeometry(0.045, 0.032, 0.01), M.metal); buckle.position.set(0, 0.075, 0.113); hips.add(buckle);
    for (const sx of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(0.1, 0.11, 0.008), M.jeans); p.position.set(sx * 0.075, -0.0, -0.132); p.rotation.y = sx * 0.25; p.rotation.x = 0.08; hips.add(p); } }
  // ---- torso: the jacket - waist, chest, broad shoulders
  const spine = joint(hips, 0, 0.08, 0);
  const chest = joint(spine, 0, 0.2, 0);
  spine.add(mesh(upward(limb(0.22, [[0, 0.165, 0.112, 0.12, 0.005], [0.5, 0.168, 0.115, 0.122, 0.006], [1, 0.175, 0.12, 0.125, 0.008]], 22)), M.jacket));
  chest.add(mesh(upward(limb(0.33, [[0, 0.172, 0.12, 0.125, 0.008], [0.35, 0.182, 0.13, 0.13, 0.01], [0.66, 0.186, 0.122, 0.128, 0.0], [0.86, 0.175, 0.1, 0.11, -0.01], [0.97, 0.11, 0.068, 0.078, -0.012], [1, 0.065, 0.055, 0.06, -0.01]], 22)), M.jacket));
  { const hem = mesh(new THREE.TorusGeometry(1, 0.1, 6, 30), M.trim); hem.rotation.x = Math.PI / 2; hem.scale.set(0.168, 0.12, 0.124); hem.position.set(0, -0.005, 0.0); spine.add(hem); }
  { const zip = mesh(new THREE.BoxGeometry(0.014, 0.55, 0.008), M.trim); zip.position.set(0, 0.27, 0.124); spine.add(zip);
    const pull = mesh(new THREE.BoxGeometry(0.012, 0.03, 0.006), M.metal); pull.position.set(0, 0.5, 0.128); spine.add(pull); }
  { const pk = mesh(new THREE.BoxGeometry(0.1, 0.004, 0.006), M.trim); pk.position.set(0.085, 0.37, 0.13); pk.rotation.z = -0.25; spine.add(pk);
    for (const sx of [-1, 1]) { const hp = mesh(new THREE.BoxGeometry(0.004, 0.12, 0.006), M.trim); hp.position.set(sx * 0.13, 0.08, 0.108); hp.rotation.y = sx * 0.5; spine.add(hp); } }
  { const cm = M.jacket.clone(); cm.side = THREE.DoubleSide;
    const col = mesh(new THREE.CylinderGeometry(0.078, 0.092, 0.085, 22, 1, true), cm); col.position.set(0, 0.545, -0.008); spine.add(col);
    const rim = mesh(new THREE.TorusGeometry(0.079, 0.006, 5, 22), M.trim); rim.rotation.x = Math.PI / 2; rim.position.set(0, 0.588, -0.008); spine.add(rim); }
  // the day pack
  { const pk = mesh(limb(0.36, [[0, 0.12, 0.05, 0.05, 0, 3], [0.15, 0.135, 0.065, 0.065, 0, 3.5], [0.85, 0.135, 0.07, 0.07, 0, 3.5], [1, 0.12, 0.05, 0.05, 0, 3]], 18), M.pack);
    pk.position.set(0, 0.53, -0.2); spine.add(pk);
    const lid = mesh(new THREE.BoxGeometry(0.25, 0.035, 0.13), M.trim); lid.position.set(0, 0.52, -0.2); lid.rotation.x = 0.1; spine.add(lid);
    const zp = mesh(new THREE.BoxGeometry(0.2, 0.006, 0.004), M.trim); zp.position.set(0, 0.36, -0.272); spine.add(zp);
    for (const sx of [-1, 1]) { const st = mesh(new THREE.BoxGeometry(0.04, 0.012, 0.3), M.trim); st.position.set(sx * 0.11, 0.535, -0.04); st.rotation.x = 0.12; spine.add(st);
      const st2 = mesh(new THREE.BoxGeometry(0.04, 0.32, 0.012), M.trim); st2.position.set(sx * 0.115, 0.38, 0.122); st2.rotation.x = -0.05; spine.add(st2); } }
  // ---- neck & head
  const neck = joint(spine, 0, 0.52, -0.008);
  { const nk = mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.12, 14), M.skin); nk.position.set(0, 0.04, 0); neck.add(nk); }
  const head = joint(neck, 0, 0.065, 0.012);
  {
    // the skull and face as one loft along y: chin, jaw, mouth, cheekbones, brow, crown
    const face = mesh(upward(limb(0.235, [[0, 0.03, 0.03, 0.02, 0.05], [0.07, 0.055, 0.06, 0.04, 0.045], [0.2, 0.068, 0.085, 0.07, 0.02], [0.36, 0.075, 0.098, 0.09, 0.01], [0.55, 0.079, 0.1, 0.1, 0.005], [0.72, 0.082, 0.095, 0.105, 0.0], [0.88, 0.072, 0.08, 0.095, -0.005], [1, 0.02, 0.02, 0.03, -0.01]], 24)), M.skin);
    face.position.set(0, -0.025, 0); head.add(face);
    const nose = mesh(upward(limb(0.06, [[0, 0.012, 0.012, 0.005, 0.0], [0.5, 0.013, 0.018, 0.006, 0.006], [0.85, 0.019, 0.026, 0.008, 0.012], [1, 0.014, 0.014, 0.006, 0.012]], 10)), M.skin);
    nose.rotation.x = Math.PI; nose.position.set(0, 0.135, 0.09); head.add(nose);
    for (const sx of [-1, 1]) {
      ball(head, 0.0135, M.eyeW, sx * 0.034, 0.118, 0.083);
      ball(head, 0.0068, M.iris, sx * 0.034, 0.118, 0.0955); ball(head, 0.0034, M.pupil, sx * 0.034, 0.118, 0.0985);
      const lid = mesh(new THREE.SphereGeometry(0.0145, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), M.skin); lid.position.set(sx * 0.034, 0.119, 0.083); lid.rotation.x = 0.5; head.add(lid);
      const brow = mesh(new THREE.CapsuleGeometry(0.0055, 0.032, 3, 6), M.hair); brow.rotation.z = Math.PI / 2 - sx * 0.16; brow.position.set(sx * 0.037, 0.143, 0.094); head.add(brow);
      const ear = mesh(new THREE.TorusGeometry(0.016, 0.0065, 6, 12), M.skin); ear.scale.set(0.8, 1.35, 1); ear.rotation.y = sx * 1.25; ear.position.set(sx * 0.079, 0.105, -0.008); head.add(ear);
      ball(head, 0.012, M.skin, sx * 0.077, 0.105, -0.008, 0.5, 1.1, 0.9);
      ball(head, 0.024, M.skin, sx * 0.045, 0.087, 0.058, 1, 0.75, 0.6);
    }
    const ul = mesh(new THREE.CapsuleGeometry(0.0065, 0.03, 3, 8), M.lips); ul.rotation.z = Math.PI / 2; ul.position.set(0, 0.068, 0.093); head.add(ul);
    const ll = mesh(new THREE.CapsuleGeometry(0.0075, 0.026, 3, 8), M.lips); ll.rotation.z = Math.PI / 2; ll.position.set(0, 0.058, 0.09); head.add(ll);
    const beard = mesh(new THREE.SphereGeometry(0.083, 20, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.3), new THREE.MeshStandardMaterial({ color: '#8f6650', roughness: 0.9, transparent: true, opacity: 0.35 }));
    beard.position.set(0, 0.075, 0.012); beard.scale.set(0.96, 1, 1.12); head.add(beard);
    const hair = mesh(new THREE.SphereGeometry(0.098, 22, 14, Math.PI * 0.75, Math.PI * 1.5, Math.PI * 0.18, Math.PI * 0.5), M.hair);
    hair.position.set(0, 0.135, -0.004); hair.scale.set(0.96, 1.05, 1.08); head.add(hair);
    for (const sx of [-1, 1]) { const sb = mesh(new THREE.BoxGeometry(0.008, 0.035, 0.018), M.hair); sb.position.set(sx * 0.077, 0.125, 0.03); head.add(sb); }
    const bean = mesh(new THREE.SphereGeometry(0.104, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), M.beanie); bean.position.set(0, 0.155, -0.006); bean.scale.set(0.97, 1.12, 1.08); bean.rotation.x = -0.12; head.add(bean);
    const cuff = mesh(new THREE.CylinderGeometry(0.103, 0.104, 0.045, 26, 1, true), M.beanie); cuff.position.set(0, 0.162, -0.0); cuff.rotation.x = -0.12; cuff.scale.set(0.98, 1, 1.1); head.add(cuff);
    const lab = mesh(new THREE.BoxGeometry(0.03, 0.016, 0.004), M.trim); lab.position.set(0, 0.165, 0.113); lab.rotation.x = -0.12; head.add(lab);
  }
  // ---- arms
  const arm = sx => {
    const sh = joint(chest, sx * 0.172, 0.255, -0.01);
    ball(sh, 0.062, M.jacket, 0, 0, 0);
    const up = joint(sh, 0, 0, 0);
    up.add(mesh(limb(0.29, [[0, 0.064, 0.066], [0.3, 0.06, 0.062], [0.7, 0.054, 0.056], [1, 0.05, 0.05]], 16), M.jacket));
    const el = joint(up, 0, -0.29, 0);
    ball(el, 0.05, M.jacket);
    el.add(mesh(limb(0.26, [[0, 0.05, 0.05], [0.35, 0.05, 0.048], [0.85, 0.043, 0.04], [1, 0.045, 0.042]], 16), M.jacket));
    const cf = mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.035, 14), M.trim); cf.position.y = -0.255; el.add(cf);
    const wr = joint(el, 0, -0.27, 0);
    wr.add(mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.04, 10), M.skin));
    const palm = mesh(limb(0.085, [[0, 0.028, 0.014], [0.4, 0.04, 0.016], [1, 0.038, 0.013]], 12), M.skin); palm.position.y = -0.01; wr.add(palm);
    const fingers = [];
    for (let f = 0; f < 4; f++) {
      const base = joint(wr, (f - 1.5) * 0.018 * -sx, -0.093, 0.0);
      const l = [0.045, 0.05, 0.048, 0.038][f];
      base.add(mesh(limb(l * 0.55, [[0, 0.0085, 0.008], [1, 0.0078, 0.0075]], 8), M.skin));
      const mid = joint(base, 0, -l * 0.55, 0);
      mid.add(mesh(limb(l * 0.45, [[0, 0.0078, 0.0075], [0.85, 0.007, 0.0065], [1, 0.004, 0.004]], 8), M.skin));
      fingers.push({ base, mid });
    }
    const th = joint(wr, sx * 0.022, -0.035, 0.012);
    th.add(mesh(limb(0.05, [[0, 0.011, 0.01], [1, 0.008, 0.008]], 8), M.skin));
    wr.rotation.y = sx * 0.25;
    return { sh, up, el, wr, fingers, th };
  };
  const L = arm(1), R = arm(-1);
  // ---- legs
  const leg = sx => {
    const th = joint(hips, sx * 0.095, 0.0, 0);
    ball(th, 0.09, M.jeans, 0, -0.01, 0);
    th.add(mesh(limb(0.45, [[0, 0.092, 0.095, 0.1], [0.3, 0.085, 0.088, 0.088], [0.75, 0.068, 0.07, 0.068], [1, 0.062, 0.064, 0.062]], 18, 1), M.jeans));
    const seam = mesh(new THREE.BoxGeometry(0.004, 0.43, 0.006), new THREE.MeshStandardMaterial({ color: '#8b6a3a', roughness: 0.8 })); seam.position.set(sx * 0.088, -0.22, 0.0); seam.rotation.z = -sx * 0.06; th.add(seam);
    const kn = joint(th, 0, -0.45, 0);
    ball(kn, 0.063, M.jeans, 0, 0, 0.004);
    kn.add(mesh(limb(0.42, [[0, 0.063, 0.066, 0.062], [0.25, 0.062, 0.062, 0.066], [0.7, 0.06, 0.06, 0.06], [0.92, 0.064, 0.066, 0.066], [1, 0.066, 0.068, 0.068]], 18, 1), M.jeans));
    const hem = mesh(new THREE.TorusGeometry(0.064, 0.007, 5, 18), M.jeans); hem.rotation.x = Math.PI / 2; hem.position.y = -0.42; kn.add(hem);
    const an = joint(kn, 0, -0.44, 0);
    const foot = joint(an, 0, -0.035, 0.0);
    const upper = mesh(limb(0.27, [[0, 0.04, 0.034, 0.034, 0, 2.4], [0.2, 0.046, 0.042, 0.04, 0, 2.6], [0.6, 0.05, 0.035, 0.03, -0.005, 2.8], [0.88, 0.044, 0.025, 0.022, -0.012, 2.4], [1, 0.02, 0.012, 0.01, -0.015, 2]], 16), M.shoe);
    upper.rotation.x = -Math.PI / 2; upper.position.set(0, -0.01, -0.07); foot.add(upper);
    const sole = mesh(new THREE.BoxGeometry(0.098, 0.026, 0.27), M.sole); sole.position.set(0, -0.031, 0.065); foot.add(sole);
    const toe = mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.026, 16, 1, false, 0, Math.PI), M.sole); toe.rotation.set(0, -Math.PI / 2, 0); toe.position.set(0, -0.031, 0.2); toe.scale.set(1, 1, 0.8); foot.add(toe);
    const heel = mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.026, 16, 1, false, 0, Math.PI), M.sole); heel.rotation.set(0, Math.PI / 2, 0); heel.position.set(0, -0.031, -0.07); heel.scale.set(1, 1, 0.8); foot.add(heel);
    for (let k = 0; k < 4; k++) { const la = mesh(new THREE.BoxGeometry(0.05, 0.006, 0.008), M.lace); la.position.set(0, 0.03 - k * 0.007, 0.05 + k * 0.025); la.rotation.x = 0.35; foot.add(la); }
    for (const s2 of [-1, 1]) { const st = mesh(new THREE.BoxGeometry(0.004, 0.012, 0.1), M.stripe); st.position.set(s2 * 0.05, -0.008, 0.07); st.rotation.x = -0.25; foot.add(st); }
    return { th, kn, an, foot };
  };
  const LL = leg(1), RL = leg(-1);

  // ---------------- animation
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
    // ---- legs: hip, knee, ankle per leg over one cycle (0: heel strike of that leg)
    const legPose = (lg, ph) => {
      const c = ((ph % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
      const hip = Math.cos(c * Math.PI * 2) * lerp(0.4, 0.72, r) + lerp(0.04, 0.12, r);
      const sw0 = lerp(0.6, 0.4, r), swing = clamp((c - sw0) / (1 - sw0), 0, 1);
      const knee = Math.sin(clamp(c / 0.25, 0, 1) * Math.PI) * lerp(0.15, 0.45, r) + Math.sin(swing * Math.PI) * lerp(1.05, 1.8, r);
      const push = clamp((c - (sw0 - 0.17)) / 0.17, 0, 1);
      const ank = c < 0.08 ? -0.22 * (1 - c / 0.08) : c < sw0 - 0.17 ? 0 : c < sw0 ? 0.5 * Math.sin(push * Math.PI * 0.5) : -0.15 * Math.sin(swing * Math.PI);
      lg.th.rotation.x = lerp(0, -hip, w);
      lg.kn.rotation.x = lerp(0.04, knee, w);
      lg.foot.rotation.x = lerp(0.0, ank, w);
    };
    legPose(LL, p); legPose(RL, p + Math.PI);
    S.shift = damp(S.shift, Math.sin(S.t * 0.23) > 0.2 ? 1 : Math.sin(S.t * 0.23) < -0.6 ? -1 : 0, 1.5, dt);
    const idle = (1 - w) * (1 - S.sit) * (1 - S.air);
    // ---- the pelvis drops on the swing side and turns with the legs; the body bobs twice per stride
    hips.rotation.z = Math.cos(p) * 0.05 * w + S.shift * 0.04 * idle;
    hips.rotation.y = -Math.sin(p) * lerp(0.1, 0.16, r) * w;
    hips.position.x = Math.cos(p) * 0.018 * w + S.shift * 0.025 * idle;
    let by = (Math.cos(p * 2) * lerp(0.018, 0.04, r) - lerp(0.012, 0.06, r)) * w;
    if (idle > 0) { LL.kn.rotation.x += Math.max(0, -S.shift) * 0.12 * idle; RL.kn.rotation.x += Math.max(0, S.shift) * 0.12 * idle; }
    // ---- the trunk: counter-rotation, lean into a run, into acceleration and the turn; breathing
    const breath = Math.sin(S.t * (1.6 + r * 2.4)) * (0.012 + r * 0.01);
    spine.rotation.x = lerp(0.03, 0.2, r) * w + S.acc * 0.12 + 0.01;
    spine.rotation.y = Math.sin(p) * lerp(0.14, 0.22, r) * w;
    chest.rotation.x = -breath * 0.6;
    chest.scale.set(1 + breath * 0.15, 1, 1 + breath * 0.25);
    body.rotation.z = -S.lean * lerp(0.03, 0.09, r);
    // the head steadies itself, looks about when standing
    neck.rotation.x = -spine.rotation.x * 0.8 + 0.02;
    neck.rotation.y = -spine.rotation.y * 0.9 - hips.rotation.y * 0.5 + (Math.sin(S.t * 0.29) * 0.4 + Math.sin(S.t * 0.71) * 0.1) * idle;
    neck.rotation.z = -hips.rotation.z * 0.6;
    // ---- arms swing against the legs; in a run bent at the elbow, fists half closed
    const armA = lerp(0.36, 0.9, r) * w;
    for (const [A, side, ph] of [[L, 1, p], [R, -1, p + Math.PI]]) {
      A.up.rotation.x = Math.cos(ph + Math.PI) * armA - 0.02 * w;
      A.up.rotation.z = side * (0.07 + 0.05 * r) + side * 0.03 * idle * Math.sin(S.t * 1.6);
      A.el.rotation.x = -(lerp(0.22, 1.5, r) * w + 0.14 * (1 - w)) - Math.max(0, -Math.cos(ph + Math.PI)) * 0.25 * w;
      A.el.rotation.z = 0;
      A.wr.rotation.x = -0.05;
      const curl = lerp(0.35, 1.25, r * w) + 0.1;
      for (const f of A.fingers) { f.base.rotation.x = -curl * 0.8; f.mid.rotation.x = -curl; }
      A.th.rotation.x = -0.5 - curl * 0.3;
    }
    // ---- in the air
    if (S.air > 0.01) {
      const a = S.air, up = clamp((st.vy || 0) / 4, -1, 1);
      LL.th.rotation.x = lerp(LL.th.rotation.x, -0.75 - up * 0.2, a); LL.kn.rotation.x = lerp(LL.kn.rotation.x, 1.25, a); LL.foot.rotation.x = lerp(LL.foot.rotation.x, 0.25, a);
      RL.th.rotation.x = lerp(RL.th.rotation.x, -0.05 + up * 0.25, a); RL.kn.rotation.x = lerp(RL.kn.rotation.x, 0.55, a); RL.foot.rotation.x = lerp(RL.foot.rotation.x, 0.35, a);
      L.up.rotation.x = lerp(L.up.rotation.x, -0.55, a); R.up.rotation.x = lerp(R.up.rotation.x, 0.3, a);
      L.up.rotation.z = lerp(L.up.rotation.z, 0.55, a); R.up.rotation.z = lerp(R.up.rotation.z, -0.55, a);
      L.el.rotation.x = lerp(L.el.rotation.x, -0.7, a); R.el.rotation.x = lerp(R.el.rotation.x, -0.5, a);
      spine.rotation.x = lerp(spine.rotation.x, 0.1 - up * 0.08, a);
    }
    // ---- crouch before a jump / the landing
    const sq = Math.max(S.crouch, S.land * S.land * 1.4);
    if (sq > 0.01) {
      for (const lg of [LL, RL]) { lg.th.rotation.x -= 0.95 * sq; lg.kn.rotation.x += 1.75 * sq; lg.foot.rotation.x -= 0.75 * sq; }
      spine.rotation.x += 0.42 * sq; neck.rotation.x -= 0.3 * sq; by -= 0.34 * sq;
      L.up.rotation.x += 0.45 * sq; R.up.rotation.x += 0.45 * sq;
    }
    // ---- sitting
    if (S.sit > 0.01) {
      const a = S.sit;
      for (const lg of [LL, RL]) { lg.th.rotation.x = lerp(lg.th.rotation.x, -1.52, a); lg.kn.rotation.x = lerp(lg.kn.rotation.x, 1.5, a); lg.foot.rotation.x = lerp(lg.foot.rotation.x, 0.02, a); }
      LL.th.rotation.z = lerp(0, 0.1, a); RL.th.rotation.z = lerp(0, -0.1, a);
      spine.rotation.x = lerp(spine.rotation.x, -0.06, a); neck.rotation.x = lerp(neck.rotation.x, 0.05, a);
      L.up.rotation.x = lerp(L.up.rotation.x, -0.5, a); R.up.rotation.x = lerp(R.up.rotation.x, -0.5, a);
      L.el.rotation.x = lerp(L.el.rotation.x, -0.95, a); R.el.rotation.x = lerp(R.el.rotation.x, -0.95, a);
      L.up.rotation.z = lerp(L.up.rotation.z, 0.12, a); R.up.rotation.z = lerp(R.up.rotation.z, -0.12, a);
      by = lerp(by, -0.49, a);
    } else { LL.th.rotation.z = 0; RL.th.rotation.z = 0; }
    // ---- drinking
    if (S.drink > 0.01) {
      const a = S.drink;
      spine.rotation.x = lerp(spine.rotation.x, 0.7, a); chest.rotation.x = lerp(chest.rotation.x, 0.25, a); neck.rotation.x = lerp(neck.rotation.x, -0.55, a);
      R.up.rotation.x = lerp(R.up.rotation.x, -1.25, a); R.el.rotation.x = lerp(R.el.rotation.x, -1.5, a);
      L.up.rotation.x = lerp(L.up.rotation.x, -0.2, a); L.el.rotation.x = lerp(L.el.rotation.x, -0.3, a);
      for (const lg of [LL, RL]) { lg.th.rotation.x = lerp(lg.th.rotation.x, -0.3, a); lg.kn.rotation.x = lerp(lg.kn.rotation.x, 0.4, a); }
      by = lerp(by, -0.07, a);
    }
    // ---- waving, knocking
    if (S.wave > 0.01) {
      const a = S.wave;
      if (st.knock) { R.up.rotation.x = lerp(R.up.rotation.x, -1.35, a); R.up.rotation.z = lerp(R.up.rotation.z, -0.1, a); R.el.rotation.x = lerp(R.el.rotation.x, -1.1 + Math.max(0, Math.sin(S.t * 13)) * 0.5, a); }
      else { R.up.rotation.x = lerp(R.up.rotation.x, -0.25, a); R.up.rotation.z = lerp(R.up.rotation.z, -2.55, a); R.el.rotation.x = lerp(R.el.rotation.x, -0.25, a); R.el.rotation.z = Math.sin(S.t * 9) * 0.45 * a; for (const f of R.fingers) { f.base.rotation.x = lerp(f.base.rotation.x, 0, a); f.mid.rotation.x = lerp(f.mid.rotation.x, 0, a); } }
      neck.rotation.y = lerp(neck.rotation.y, 0, a);
    }
    body.position.y = by;
    hips.position.z = S.sit > 0.01 ? lerp(0, -0.1, S.sit) : 0;
  }
  return { group: root, pose, S, height: 1.78 };
}
