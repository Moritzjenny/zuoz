import * as THREE from './vendor/three.module.min.js';
import * as TX from './textures.js';

// ============================================================
//  The things on the square: the Bärenbrunnen (a granite basin, the column with its spouts and the
//  standing bear with the Planta arms), benches, wall lanterns over doors, a cobbled square.
//  Each registers what one can stand on or bump into, and where one can interact.
// ============================================================

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function buildProps({ scene, groundH, town, fountainAt, sunDir }) {
  const group = new THREE.Group(); scene.add(group);
  const granite = TX.granite();
  const stone = new THREE.MeshStandardMaterial({ map: granite, color: '#d8d6d0', roughness: 0.75 });
  const stoneDark = new THREE.MeshStandardMaterial({ map: granite, color: '#a9a7a0', roughness: 0.8 });
  const bronze = new THREE.MeshStandardMaterial({ color: '#8a6a3a', roughness: 0.35, metalness: 0.9 });
  const bearM = new THREE.MeshStandardMaterial({ color: '#2a211b', roughness: 0.55, metalness: 0.15 });
  const woodM = new THREE.MeshStandardMaterial({ map: TX.wood(), color: '#9a7350', roughness: 0.8 });
  const ironM = new THREE.MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.5, metalness: 0.7 });
  const add = (g, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; group.add(o); return o; };
  const SOL = town.SOLIDS, INTER = [];

  const [fx, fz] = fountainAt;
  const fy = groundH(fx, fz);

  // ---------------- the Bärenbrunnen (as on the photographs of the Plaz): a long octagonal basin of pale smooth stone,
  // at its west end a square pillar with a carved shield and a capital, on it the stone bear standing upright with its
  // paws raised, grey with orange lichen; one pipe from the pillar into the basin; round-topped stone posts around it
  const AX = fountainAt[2] ?? 0.44;                     // the basin's long axis (towards the Crusch Alva)
  const ax = Math.cos(AX), az = Math.sin(AX);           // along the axis (x, z)
  const yawB = Math.atan2(ax, az);                      // a group's +z along the axis
  const LEN = 5.0, WID = 2.6, CH = 0.62, RIMH = 0.74;
  const fountain = new THREE.Group(); fountain.position.set(fx, fy, fz); fountain.rotation.y = yawB; group.add(fountain);
  const pale = new THREE.MeshStandardMaterial({ map: granite, color: '#e2e0da', roughness: 0.6 });
  const put = (g, m, x, y, z, cast = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; fountain.add(o); return o; };
  // the outline in the group's frame: x across (width), z along (length)
  const oct = (hw, hl, c) => [[-hw + c, -hl], [hw - c, -hl], [hw, -hl + c], [hw, hl - c], [hw - c, hl], [-hw + c, hl], [-hw, hl - c], [-hw, -hl + c]];
  {
    const sh = new THREE.Shape(oct(WID / 2, LEN / 2, CH).map(([x, z]) => new THREE.Vector2(x, z)));
    sh.holes.push(new THREE.Path(oct(WID / 2 - 0.2, LEN / 2 - 0.2, CH * 0.8).map(([x, z]) => new THREE.Vector2(x, z)).reverse()));
    const g = new THREE.ExtrudeGeometry(sh, { depth: RIMH, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 1 });
    g.rotateX(Math.PI / 2); g.translate(0, RIMH, 0);
    const P = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, (P.getX(i) + P.getZ(i)) * 0.5, P.getY(i) * 0.5);
    put(g, pale, 0, 0, 0);
    const fl = new THREE.Shape(oct(WID / 2 - 0.19, LEN / 2 - 0.19, CH * 0.8).map(([x, z]) => new THREE.Vector2(x, z)));
    const fg = new THREE.ShapeGeometry(fl); fg.rotateX(Math.PI / 2);
    put(fg, stoneDark, 0, 0.12, 0, false).material = new THREE.MeshStandardMaterial({ color: '#59625a', roughness: 0.8, side: THREE.DoubleSide });
    // the water: dark, clear, reflecting the sky
    const wg = new THREE.ShapeGeometry(fl); wg.rotateX(Math.PI / 2);
    const w = put(wg, new THREE.MeshStandardMaterial({ color: '#33483f', roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.82, envMapIntensity: 1.5, side: THREE.DoubleSide }), 0, RIMH - 0.12, 0, false);
    fountain.userData.water = w;
  }
  // the pillar at the west end, standing in the rim
  const PZ = -LEN / 2 + 0.25, PH = 2.25;
  put(new THREE.BoxGeometry(0.72, 0.3, 0.72), pale, 0, 0.15, PZ);
  put(new THREE.BoxGeometry(0.56, PH, 0.56), pale, 0, PH / 2 + 0.2, PZ);
  // the shield carved on its outer face (to the west), a little proud of the stone
  {
    const sh = new THREE.Shape(); sh.moveTo(-0.2, 0.25); sh.lineTo(0.2, 0.25); sh.lineTo(0.2, 0.0); sh.quadraticCurveTo(0.2, -0.2, 0, -0.28); sh.quadraticCurveTo(-0.2, -0.2, -0.2, 0.0); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
    const m = put(g, pale, 0, 1.55, PZ - 0.29); m.rotation.y = Math.PI;
    const paw = put(new THREE.CircleGeometry(0.08, 12), new THREE.MeshStandardMaterial({ color: '#b9b6ae', roughness: 0.7 }), 0, 1.53, PZ - 0.335, false); paw.rotation.y = Math.PI; paw.scale.set(0.8, 1.1, 1);
  }
  // the capital: a carved band, a wider slab
  put(new THREE.BoxGeometry(0.64, 0.16, 0.64), pale, 0, PH + 0.28, PZ);
  put(new THREE.BoxGeometry(0.74, 0.12, 0.74), pale, 0, PH + 0.42, PZ);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, o = put(new THREE.BoxGeometry(0.5, 0.06, 0.02), stoneDark, Math.sin(a) * 0.325, PH + 0.28, PZ + Math.cos(a) * 0.325); o.rotation.y = a; }
  // the bear: grey stone with orange lichen, upright, paws raised to its head, looking along the basin (east)
  {
    const bear = new THREE.Group(); bear.position.set(0, PH + 0.48, PZ); fountain.add(bear);
    const col = new THREE.Color(), base = new THREE.Color('#8e8b84'), lich = new THREE.Color('#b5843f');
    const stoneBear = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const part = (g, x, y, z, sx, sy, sz, rx = 0, rz = 0) => {
      g = g.clone(); g.scale(sx, sy, sz); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z);
      const P = g.attributes.position, C = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) { const n = Math.sin(P.getX(i) * 31 + P.getY(i) * 17) * Math.sin(P.getZ(i) * 23 + P.getY(i) * 11); col.copy(base).lerp(lich, n > 0.45 ? 0.75 : n > 0.2 ? 0.25 : 0).multiplyScalar(0.9 + 0.2 * Math.sin(P.getY(i) * 40)); C.set([col.r, col.g, col.b], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(C, 3));
      const o = new THREE.Mesh(g, stoneBear); o.castShadow = o.receiveShadow = true; bear.add(o); return o;
    };
    const sph = new THREE.SphereGeometry(1, 18, 14);
    part(sph, 0, 0.62, 0, 0.26, 0.42, 0.22);                    // trunk
    part(sph, 0, 0.3, 0.02, 0.25, 0.26, 0.22);                  // belly and hips
    for (const sx of [-1, 1]) {
      part(sph, sx * 0.13, 0.14, 0.03, 0.1, 0.17, 0.11);        // hind legs
      part(sph, sx * 0.13, 0.03, 0.08, 0.08, 0.04, 0.13);       // feet
      part(sph, sx * 0.2, 0.9, 0.08, 0.08, 0.22, 0.08, -0.25, sx * 0.35);   // fore legs raised
      part(sph, sx * 0.24, 1.12, 0.12, 0.075, 0.07, 0.08);      // paws up by the head
      part(sph, sx * 0.1, 1.27, -0.02, 0.045, 0.05, 0.03);      // ears
    }
    part(sph, 0, 1.13, 0.04, 0.16, 0.15, 0.15);                 // head
    part(sph, 0, 1.09, 0.17, 0.075, 0.07, 0.1);                 // snout
  }
  // the pipe from the pillar and its jet into the basin
  const SP = [];
  {
    const y = 1.05;
    const pipe = put(new THREE.CylinderGeometry(0.022, 0.028, 0.42, 10), bronze, 0, y, PZ + 0.45); pipe.rotation.x = Math.PI / 2 - 0.12;
    const wp = new THREE.Vector3(0, y - 0.03, PZ + 0.66).applyMatrix4(fountain.matrixWorld.compose(fountain.position, fountain.quaternion, fountain.scale));
    SP.push({ x: wp.x, y: wp.y, z: wp.z, dx: ax, dz: az });
  }
  const jetMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uT; varying vec2 vUv; float h(float x){return fract(sin(x*91.7)*437.5);} void main(){ float s = fract(vUv.x * 3.0 - uT * 2.2 + h(floor(vUv.y*6.0))*0.5); float a = 0.4 + 0.4 * smoothstep(0.6, 1.0, s); a *= smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y); gl_FragColor = vec4(vec3(0.82, 0.9, 0.95) * (0.9 + 0.4 * s), a); }',
  });
  const jets = [];
  for (const sp0 of SP) {
    const pts = [], v0 = 0.75, drop = sp0.y - (fy + RIMH - 0.12);
    const tEnd = Math.sqrt(2 * drop / 9.81);
    for (let i = 0; i <= 14; i++) { const t = i / 14 * tEnd; pts.push(V3(sp0.x + sp0.dx * v0 * t, sp0.y - 4.9 * t * t, sp0.z + sp0.dz * v0 * t)); }
    const j = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.018, 8, false), jetMat); group.add(j); jets.push(j);
    sp0.hit = pts[pts.length - 1];
  }
  const ripG = new THREE.RingGeometry(0.8, 1, 28).rotateX(-Math.PI / 2), ripples = [];
  for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(ripG, new THREE.MeshBasicMaterial({ color: '#dfeef2', transparent: true, opacity: 0, depthWrite: false })); r.position.copy(SP[0].hit); r.position.y = fy + RIMH - 0.115; r.userData = { t: i / 5 }; group.add(r); ripples.push(r); }
  // stone posts around the fountain
  for (const [sx, sz] of [[-2.1, -3.4], [2.1, -3.4], [-2.2, 3.3], [2.2, 3.3]]) {
    const x = fx + ax * sz + az * sx, z = fz + az * sz - ax * sx, g = groundH(x, z);
    const post = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.42, 4, 10), pale); post.position.set(x, g + 0.38, z); post.castShadow = post.receiveShadow = true; group.add(post);
    SOL.push({ type: 'circle', x, z, r: 0.2, top: g + 0.76 });
  }
  // what one bumps into and stands on: the basin (its rim), the water inside, the pillar
  SOL.push({ type: 'basin', x: fx, z: fz, ax, az, hw: WID / 2, hl: LEN / 2, rim: 0.2, top: fy + RIMH, floor: fy + 0.12 });
  SOL.push({ type: 'box', x: fx + ax * PZ, z: fz + az * PZ, hx: 0.38, hz: 0.38, yaw: yawB, top: fy + PH + 2 });
  INTER.push({ id: 'fountain', x: fx + ax * 0.6, z: fz + az * 0.6, r: 3.4, label: 'Trinken', icon: '💧', title: 'Bärenbrunnen', spout: SP[0], info: 'Der Bärenbrunnen in der Mitte des Dorfplatzes. Der aufrecht stehende Steinbär auf dem Brunnenstock steht für die Familie Planta, deren Zeichen die Bärentatze war. Das Brunnenwasser heisst auf Romanisch «l\'ova da bügl».' });
  group.userData.fountain = { jets, jetMat, ripples, x: fx, y: fy + 1.0, z: fz, spouts: SP };

  // ---------------- the log troughs full of flowers, and plain benches, along the houses of the square
  const placed = [{ x: fx, z: fz, r: 4.8 }];
  const nearestWall = (x, z) => { let best = null, bd = 1e9; for (const sg of town.segs) { const ex = sg.x2 - sg.x1, ez = sg.z2 - sg.z1, L2 = ex * ex + ez * ez; if (L2 < 1) continue; let t = ((x - sg.x1) * ex + (z - sg.z1) * ez) / L2; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(x - sg.x1 - ex * t, z - sg.z1 - ez * t); if (d < bd && sg.y0 < groundH(x, z) + 1) { bd = d; best = { d, ex: ex / Math.sqrt(L2), ez: ez / Math.sqrt(L2) }; } } return best; };
  const doorNear = (x, z) => town.DOORS.some(d => Math.hypot(d.p.x - x, d.p.z - z) < 2.8);
  const flowerCols = [[0.85, 0.2, 0.5], [0.9, 0.1, 0.15], [0.95, 0.95, 0.95], [0.6, 0.25, 0.75], [0.95, 0.45, 0.6]];
  const fm = new THREE.MeshLambertMaterial({ vertexColors: true });
  function trough(x, z, yaw) {
    const g = new THREE.Group(), gy = groundH(x, z); g.position.set(x, gy, z); g.rotation.y = yaw; group.add(g);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 2.5, 16, 1), woodM); log.rotation.z = Math.PI / 2; log.position.y = 0.52; log.castShadow = log.receiveShadow = true; g.add(log);
    for (const sx of [-0.85, 0.85]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.9, 10), woodM); st.rotation.x = Math.PI / 2; st.position.set(sx, 0.16, 0); st.castShadow = true; g.add(st); }
    const soil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.36), new THREE.MeshLambertMaterial({ color: '#3a2a1c' })); soil.position.y = 0.8; g.add(soil);
    // a cushion of petunias and geraniums
    const pos = [], col = [], blob = new THREE.IcosahedronGeometry(1, 0), bp = blob.attributes.position;
    for (let i = 0; i < 70; i++) {
      const px = (Math.random() - 0.5) * 2.1, pz = (Math.random() - 0.5) * 0.45, py = 0.86 + Math.random() * 0.18, r = 0.05 + Math.random() * 0.05;
      const leaf = Math.random() < 0.35, c = leaf ? [0.1, 0.3, 0.08] : flowerCols[Math.floor(Math.random() * flowerCols.length)];
      for (let k = 0; k < bp.count; k++) { pos.push(px + bp.getX(k) * r, py + bp.getY(k) * r * 0.8, pz + bp.getZ(k) * r); col.push(...c); }
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); fg.computeVertexNormals();
    const fl = new THREE.Mesh(fg, fm); fl.castShadow = true; g.add(fl);
    SOL.push({ type: 'box', x, z, hx: 1.25, hz: 0.33, yaw, top: gy + 0.82 });
  }
  function bench(x, z, yaw) {
    const g = new THREE.Group(), gy = groundH(x, z); g.position.set(x, gy, z); g.rotation.y = yaw; group.add(g);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.38), woodM); seat.position.y = 0.45; seat.castShadow = seat.receiveShadow = true; g.add(seat);
    for (const sx of [-0.7, 0.7]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.42, 10), woodM); l.position.set(sx, 0.2, 0); l.castShadow = true; g.add(l); }
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.26, 0.06), woodM); back.position.set(0, 0.75, -0.19); back.rotation.x = 0.12; back.castShadow = true; g.add(back);
    for (const sx of [-0.8, 0.8]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.45, 0.06), woodM); p.position.set(sx, 0.62, -0.19); g.add(p); }
    const fwd = V3(Math.sin(yaw), 0, Math.cos(yaw));
    SOL.push({ type: 'box', x, z, hx: 0.95, hz: 0.22, yaw, top: gy + 0.49 });
    INTER.push({ id: 'bench', x: x + fwd.x * 0.5, z: z + fwd.z * 0.5, r: 1.6, label: 'Hinsetzen', icon: '🪑', seat: { x: x + fwd.x * 0.02, y: gy + 0.49, z: z + fwd.z * 0.02, yaw } });
  }
  {
    let nT = 0, nB = 0;
    for (let k = 0; k < 400 && (nT < 9 || nB < 4); k++) {
      const a = k * 2.399963, r = 8 + (k * 7.31 % 1) * 26, x = fx + Math.cos(a) * r, z = fz + Math.sin(a) * r;
      const w = nearestWall(x, z);
      if (!w || w.d < 1.3 || w.d > 2.4 || doorNear(x, z)) continue;
      if (town.collide({ x, z }, 1.35, groundH(x, z), groundH(x, z) + 1.5)) continue;
      if (placed.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 2.2)) continue;
      // along the wall, the front away from it
      let yaw = Math.atan2(w.ez, -w.ex);                        // local x along the wall
      const nx = -w.ez, nz = w.ex;                              // a normal of the wall
      const towards = (fx - x) * Math.sin(yaw) + (fz - z) * Math.cos(yaw);
      if (towards < 0) yaw += Math.PI;
      if (nB < 4 && k % 3 === 0) { bench(x, z, yaw); nB++; } else if (nT < 9) { trough(x, z, yaw); nT++; } else continue;
      placed.push({ x, z, r: 1.4 }); void nx; void nz;
    }
  }

  // ---------------- wall lanterns over some doors
  const lampGlass = new THREE.MeshStandardMaterial({ color: '#f3e3b8', emissive: '#ffcf80', emissiveIntensity: 0.25, roughness: 0.3 });
  town.DOORS.forEach((d, i) => {
    if (i % 3 && !d.church) return;
    const yaw = Math.atan2(d.n.x, d.n.z), p = d.p.clone().addScaledVector(d.n, -0.6 + 0.32), y = d.p.y + (d.church ? 3.9 : 3.05);
    const lx = p.x + Math.cos(yaw) * 0.0, lz = p.z;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.42), ironM); arm.position.set(lx - d.n.x * 0.12, y + 0.3, lz - d.n.z * 0.12); arm.rotation.y = yaw; arm.castShadow = true; group.add(arm);
    const box = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.3, 6), lampGlass); box.position.set(lx + d.n.x * 0.06, y + 0.12, lz + d.n.z * 0.06); group.add(box);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.12, 6), ironM); cap.position.set(box.position.x, y + 0.33, box.position.z); cap.castShadow = true; group.add(cap);
  });

  // ---------------- doors: one can knock (the church door: ring the bells)
  for (const d of town.DOORS) INTER.push({ id: d.church ? 'church' : 'door', x: d.p.x + d.n.x * 0.3, z: d.p.z + d.n.z * 0.3, r: 1.4, label: d.church ? 'Glocken läuten' : 'Anklopfen', icon: d.church ? '🔔' : '✊', door: d });
  // ---------------- landmarks: the story of the house
  for (const l of town.LANDMARKS) if (l.info) {
    let r = 0; for (const v of l.m.V) r = Math.max(r, Math.hypot(v.x, v.z));
    INTER.push({ id: 'info', x: l.x, z: l.z, r: r + 3.5, label: 'Info', icon: 'ℹ️', title: l.name, info: l.info, landmark: true });
  }

  const _cnt = { t: 0 };
  function update(dt, time) {
    const f = group.userData.fountain;
    f.jetMat.uniforms.uT.value = time;
    for (const r of f.ripples) {
      r.userData.t = (r.userData.t + dt * 0.7) % 1;
      const t = r.userData.t; r.scale.setScalar(0.05 + t * 0.55); r.material.opacity = 0.35 * (1 - t);
    }
  }
  return { group, INTER, update, fountain: group.userData.fountain };
}

// an octagonal ring wall (inner, outer radius, height), open at top and bottom faces covered
function ringOct(ri, ro, h) {
  const shape = new THREE.Shape(), hole = new THREE.Path();
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; (k ? shape.lineTo.bind(shape) : shape.moveTo.bind(shape))(Math.cos(a) * ro, Math.sin(a) * ro); }
  for (let k = 7; k >= 0; k--) { const a = (k + 0.5) / 8 * Math.PI * 2; (k === 7 ? hole.moveTo.bind(hole) : hole.lineTo.bind(hole))(Math.cos(a) * ri, Math.sin(a) * ri); }
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  // uv: world-ish metres
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 0.5, p.getY(i) * 0.5);
  return g;
}
