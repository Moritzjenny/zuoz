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

  // ---------------- the Bärenbrunnen
  const FR = 2.1, RIM = 0.82;
  {
    // an octagonal basin: wall of granite slabs, a rounded rim, a step around its foot
    const oct = (r, h, m, y) => add(new THREE.CylinderGeometry(r, r, h, 8, 1), m, fx, y, fz, Math.PI / 8);
    oct(FR + 0.35, 0.16, stoneDark, fy + 0.05);                           // step
    const wall = new THREE.Mesh(ringOct(FR - 0.22, FR, RIM), stone); wall.position.set(fx, fy + 0.12, fz); wall.castShadow = wall.receiveShadow = true; group.add(wall);
    const rim = new THREE.Mesh(ringOct(FR - 0.26, FR + 0.05, 0.1), stone); rim.position.set(fx, fy + 0.12 + RIM, fz); rim.castShadow = true; group.add(rim);
    oct(FR - 0.2, 0.1, stoneDark, fy + 0.2);                              // floor of the basin
    // the column: a shaft with a base and a capital
    const colH = 2.7;
    add(new THREE.CylinderGeometry(0.42, 0.48, 0.5, 8), stone, fx, fy + 0.45, fz, Math.PI / 8);
    add(new THREE.CylinderGeometry(0.26, 0.31, colH, 16), stone, fx, fy + 0.7 + colH / 2, fz);
    for (let k = 0; k < 3; k++) add(new THREE.TorusGeometry(0.29 - k * 0.01, 0.04, 6, 18), stone, fx, fy + 0.75 + k * 0.06, fz).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.46, 0.3, 0.32, 16), stone, fx, fy + 0.7 + colH + 0.16, fz);
    add(new THREE.BoxGeometry(0.95, 0.12, 0.95), stone, fx, fy + 0.7 + colH + 0.38, fz, Math.PI / 4);
    // the bear: standing on its hind legs, the shield with the Planta paw before it
    const bear = new THREE.Group(); bear.position.set(fx, fy + 0.7 + colH + 0.44, fz); group.add(bear);
    const part = (g, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0) => { const o = new THREE.Mesh(g, bearM); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.x = rx; o.castShadow = true; bear.add(o); return o; };
    const sph = new THREE.SphereGeometry(1, 16, 12);
    part(sph, 0, 0.78, 0, 0.32, 0.5, 0.27);                 // body
    part(sph, 0, 0.45, 0.02, 0.3, 0.3, 0.26);                // belly / hips
    for (const sx of [-1, 1]) {
      part(sph, sx * 0.16, 0.2, 0.04, 0.12, 0.24, 0.13);     // hind legs
      part(sph, sx * 0.16, 0.03, 0.1, 0.1, 0.05, 0.17);      // feet
      part(sph, sx * 0.26, 0.95, 0.14, 0.09, 0.22, 0.09, -0.9);   // fore legs, holding the shield
      part(sph, sx * 0.14, 1.42, -0.02, 0.06, 0.07, 0.04);   // ears
    }
    part(sph, 0, 1.28, 0.04, 0.21, 0.2, 0.2);                // head
    part(sph, 0, 1.24, 0.2, 0.1, 0.09, 0.13);                // snout
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), ironM); nose.position.set(0, 1.26, 0.32); bear.add(nose);
    // the shield
    const sh = new THREE.Shape(); sh.moveTo(-0.24, 0.3); sh.lineTo(0.24, 0.3); sh.lineTo(0.24, 0.02); sh.quadraticCurveTo(0.24, -0.24, 0, -0.32); sh.quadraticCurveTo(-0.24, -0.24, -0.24, 0.02); sh.closePath();
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
    const shield = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#efeae0', roughness: 0.5 })); shield.position.set(0, 0.82, 0.34); shield.castShadow = true; bear.add(shield);
    const paw = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), bearM); paw.scale.set(0.7, 1.1, 1); paw.position.set(0, 0.8, 0.41); bear.add(paw);
    for (let k = -2; k <= 2; k++) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), bearM); c.position.set(k * 0.045, 0.95 - Math.abs(k) * 0.015, 0.411); bear.add(c); }
    bear.rotation.y = Math.atan2(-30 - fx, 33 - fz);          // it looks across to the Chesa Planta
    // two spouts from the column, to east and west, and the water falling from them
    const SP = [];
    for (const a of [0, Math.PI]) {
      const ox = Math.cos(a), oz = Math.sin(a), y = fy + 1.65;
      const pipe = add(new THREE.CylinderGeometry(0.03, 0.035, 0.7, 10), bronze, fx + ox * 0.55, y, fz + oz * 0.55);
      pipe.rotation.z = -ox * (Math.PI / 2 - 0.15);
      add(new THREE.TorusGeometry(0.05, 0.015, 6, 12), bronze, fx + ox * 0.27, y - 0.02, fz).rotation.y = Math.PI / 2;
      SP.push({ x: fx + ox * 0.9, y: y - 0.06, z: fz + oz * 0.9, dx: ox, dz: oz });
    }
    // water: the jets (a parabola), the surface of the basin
    const jetMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uT; varying vec2 vUv; float h(float x){return fract(sin(x*91.7)*437.5);} void main(){ float s = fract(vUv.x * 3.0 - uT * 2.2 + h(floor(vUv.y*6.0))*0.5); float a = 0.35 + 0.4 * smoothstep(0.6, 1.0, s); a *= smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y); gl_FragColor = vec4(vec3(0.82, 0.9, 0.95) * (0.9 + 0.4 * s), a); }',
    });
    const jets = [];
    for (const s of SP) {
      const pts = []; const v0 = 1.1;
      for (let i = 0; i <= 16; i++) { const t = i / 16 * 0.62; pts.push(V3(s.x + s.dx * v0 * t, s.y - 4.9 * t * t, s.z + s.dz * v0 * t)); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const g = new THREE.TubeGeometry(curve, 24, 0.022, 8, false);
      const j = new THREE.Mesh(g, jetMat); group.add(j); jets.push(j);
      s.hit = pts[pts.length - 1];
    }
    const wSurf = new THREE.Mesh(new THREE.CircleGeometry(FR - 0.23, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8), new THREE.MeshStandardMaterial({ color: '#2d4a52', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.86, envMapIntensity: 1.4 }));
    wSurf.position.set(fx, fy + 0.12 + RIM - 0.1, fz); group.add(wSurf);
    // ripples on the surface: rings growing where the jets fall in
    const ripG = new THREE.RingGeometry(0.8, 1, 28).rotateX(-Math.PI / 2), ripples = [];
    for (let i = 0; i < 8; i++) { const r = new THREE.Mesh(ripG, new THREE.MeshBasicMaterial({ color: '#dfeef2', transparent: true, opacity: 0, depthWrite: false })); r.position.copy(SP[i % 2].hit); r.position.y = wSurf.position.y + 0.005; r.userData = { t: i / 8, s: SP[i % 2] }; group.add(r); ripples.push(r); }
    // standing on the rim, bumping into the basin, the column
    SOL.push({ type: 'circle', x: fx, z: fz, r: FR + 0.05, top: fy + 0.12 + RIM + 0.1, rim: FR - 0.3 });
    SOL.push({ type: 'circle', x: fx, z: fz, r: 0.5, top: fy + 3.9 });
    INTER.push({ id: 'fountain', x: fx, z: fz, r: FR + 1.6, label: 'Trinken', icon: '💧', title: 'Bärenbrunnen', info: 'Der Bärenbrunnen in der Mitte des Dorfplatzes. Der aufrecht stehende Bär steht für die Familie Planta, deren Zeichen die Bärentatze war. Das Brunnenwasser heisst auf Romanisch «l\'ova da bügl».' });
    group.userData.fountain = { jets, jetMat, ripples, x: fx, y: fy + 1.2, z: fz, spouts: SP };
  }

  // ---------------- benches around the square, facing the fountain
  {
    const placed = [];
    const free = (x, z, r) => { const p = { x, z }; return !town.collide(p, r, groundH(x, z), groundH(x, z) + 1.5) && placed.every(b => Math.hypot(b.x - x, b.z - z) > 4); };
    for (let k = 0; k < 24 && placed.length < 4; k++) {
      const a = k * 2.399, d = 6.5 + (k % 3) * 1.6, x = fx + Math.cos(a) * d, z = fz + Math.sin(a) * d;
      if (!free(x, z, 1.4)) continue;
      const yaw = Math.atan2(fx - x, fz - z);
      bench(x, z, yaw); placed.push({ x, z });
    }
  }
  function bench(x, z, yaw) {
    const g = new THREE.Group(); g.position.set(x, groundH(x, z), z); g.rotation.y = yaw; group.add(g);
    const b = (w, h, d, px, py, pz, m, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; g.add(o); };
    for (let i = 0; i < 3; i++) b(1.8, 0.04, 0.12, 0, 0.45, -0.14 + i * 0.14, woodM);
    for (let i = 0; i < 2; i++) b(1.8, 0.1, 0.035, 0, 0.62 + i * 0.16, -0.25, woodM, 0.15);
    for (const sx of [-0.75, 0.75]) { b(0.06, 0.44, 0.06, sx, 0.22, 0.12, ironM); b(0.06, 0.85, 0.06, sx, 0.42, -0.22, ironM); b(0.06, 0.04, 0.42, sx, 0.42, -0.04, ironM); }
    const fwd = V3(Math.sin(yaw), 0, Math.cos(yaw));
    SOL.push({ type: 'box', x, z, hx: 0.92, hz: 0.28, yaw, top: g.position.y + 0.47 });
    INTER.push({ id: 'bench', x: x + fwd.x * 0.5, z: z + fwd.z * 0.5, r: 1.6, label: 'Hinsetzen', icon: '🪑', seat: { x: x + fwd.x * 0.02, y: g.position.y + 0.47, z: z + fwd.z * 0.02, yaw } });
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
