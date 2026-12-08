import * as THREE from './vendor/three.module.min.js';
import { loadTerrain } from './terrain.js';
import { buildForest } from './forest.js';
import { createPost } from './post.js';
import { buildTown } from './town.js';
import { buildProps } from './props.js';
import { createHero } from './hero.js';
import { createAudio } from './audio.js';
import { createPaving } from './paving.js';

// ============================================================
//  Zuoz · Dorfkern – a walk through the village. Third person, on foot: walk, run, jump, sit on a
//  bench, drink at the Bärenbrunnen, knock on doors, ring the bells of San Luzi. The village is
//  the real one (swisstopo: elevation, aerial photos, swissBUILDINGS3D); the sound is made live.
// ============================================================

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const MOBILE = matchMedia('(pointer: coarse)').matches;
const BASE = 'data/zuoz/';
// the square: the open middle of the Plaz (where the houses stand furthest apart), the Bärenbrunnen in it
const FOUNTAIN = [-60, 43, 0.436];        // x, z, the direction of the basin's long axis (to the Crusch Alva)

// ---------------- renderer, scene, light
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const post = createPost(renderer);
let DPR = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 1.75);

const scene = new THREE.Scene();
const FOG = new THREE.Color('#c3d6e8');
scene.fog = new THREE.FogExp2(FOG, 0.000055);
scene.background = FOG;
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 60000);
scene.add(camera);
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); post.setSize(w, h, DPR);
  camera.aspect = w / h; camera.fov = w < h ? 72 : 58; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

const SUN_DIR = new THREE.Vector3(170, 340, 230).normalize();       // as on the aerial photos: high, in the south-south-east
const hemi = new THREE.HemisphereLight('#c4d8f0', '#a89a80', 1.75); scene.add(hemi);      // (the light thrown back by the bright square and the facades)
const sun = new THREE.DirectionalLight('#fff1da', 3.0);
sun.castShadow = true;
const SH_R = 38;
sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -SH_R, right: SH_R, top: SH_R, bottom: -SH_R, near: 1, far: 600 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// the sky: gradient, the sun and drifting clouds (as in Eden)
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uTop: { value: new THREE.Color('#2e6cc4') }, uHor: { value: FOG.clone() }, uSun: { value: SUN_DIR.clone() }, uSunCol: { value: new THREE.Color('#fff2d8') }, uTime: { value: 0 } },
  vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
  fragmentShader: `
    uniform vec3 uTop, uHor, uSun, uSunCol; uniform float uTime; varying vec3 vDir;
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += vn(p) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
    void main() {
      vec3 d = normalize(vDir);
      float t = clamp(d.y, 0.0, 1.0);
      vec3 col = mix(uHor, uTop, pow(t, 0.45));
      float sd = max(dot(d, uSun), 0.0);
      col += uSunCol * (pow(sd, 8.0) * 0.35 + pow(sd, 64.0) * 0.6);
      col += uSunCol * smoothstep(0.9993, 0.9997, sd) * 18.0;
      if (d.y > 0.0) {
        vec2 cp = d.xz / (d.y + 0.08) * 1.6 + vec2(uTime * 0.004, uTime * 0.002);
        float c = fbm(cp);
        float cov = smoothstep(0.5, 0.8, c) * smoothstep(0.0, 0.12, d.y);
        float shade = 0.82 + 0.3 * fbm(cp * 2.0 + 3.0) + pow(sd, 6.0) * 0.4;
        col = mix(col, vec3(1.0, 0.99, 0.97) * shade * 1.15, cov * 0.9);
      }
      col = mix(col, uHor * 0.92, smoothstep(0.08, -0.05, d.y));
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 16), skyMat);
sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
// reflections for glass, water and metal: the sky, prefiltered
let ENV = null;
{
  const pm = new THREE.PMREMGenerator(renderer), s2 = new THREE.Scene();
  const sk = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat); s2.add(sk);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4a4c42' })); ground.position.y = -3; s2.add(ground);
  ENV = pm.fromScene(s2, 0.02).texture;
}

// ---------------- loading
const loadEl = $('loadmsg'), barEl = $('loadbar');
const progress = (p, msg) => { barEl.style.width = Math.round(p * 100) + '%'; if (msg) loadEl.textContent = msg; };
const until = (fn, ms = 40) => new Promise(res => { const tick = () => (fn() ? res() : setTimeout(tick, ms)); tick(); });

const T = await loadTerrain({ scene, renderer, base: BASE, onProgress: p => progress(p * 0.4, 'Gelände & Luftbilder …') });
T.setSky(SUN_DIR, new THREE.Color('#fff0d6'), new THREE.Color('#2c6ac6'), FOG);
T.setShade(0.5, 0.62);
const groundH = T.heightAt;
{ let n = 0; await until(() => { n++; progress(Math.min(0.55, 0.4 + n * 0.004), 'Höhenmodell des Dorfes …'); return T.requestAround(FOUNTAIN[0], FOUNTAIN[1], 1100); }); }

progress(0.6, 'Häuser bauen …');
await new Promise(r => setTimeout(r, 30));
const town = await buildTown({ scene, T, groundH, renderer, base: BASE, center: FOUNTAIN, radius: 650, nearR: MOBILE ? 110 : 150 });
for (const k of ['glass', 'metal']) { town.MAT[k].envMap = ENV; town.MAT[k].needsUpdate = true; }
progress(0.8, 'Brunnen, Bänke, Laternen …');
const props = buildProps({ scene, groundH, town, fountainAt: FOUNTAIN, sunDir: SUN_DIR });
props.group.traverse(o => { if (o.material && (o.material.metalness > 0.5 || o.material.roughness < 0.1)) { o.material.envMap = ENV; o.material.needsUpdate = true; } });
const forest = buildForest({ scene, sunDir: SUN_DIR }, T, { treeLine: 2380, leafy: 0.06 });
forest.setRange(MOBILE ? 900 : 1400, MOBILE ? 140 : 200, MOBILE ? 90 : 150);
T.setDetail(MOBILE ? 0.5 : 0.4, 20, 1.0);
const INTER = props.INTER;
const paving = createPaving({ scene, groundH, town, square: [FOUNTAIN[0] - 2, FOUNTAIN[1] - 4, 29], core: [FOUNTAIN[0] + 20, FOUNTAIN[1] - 10, 260], mobile: MOBILE });

// ---------------- the walker
progress(0.88, 'Figur modellieren …');
await new Promise(r => setTimeout(r, 30));
const hero = createHero();
scene.add(hero.group);
const P = { pos: new THREE.Vector3(FOUNTAIN[0] + 4.5, 0, FOUNTAIN[1] + 5.5), vel: new THREE.Vector3(), yaw: 0, grounded: true, vy: 0, jumpT: 0, sit: null, drinkT: 0, waveT: 0, crouch: 0, coyote: 0, lastStep: 0, fallFrom: 0 };
P.pos.y = groundH(P.pos.x, P.pos.z);
P.yaw = Math.atan2(FOUNTAIN[0] - P.pos.x, FOUNTAIN[1] - P.pos.z) + 0.6;
const RAD = 0.3;
// the camera orbits the walker
const CAM = { yaw: P.yaw + Math.PI, pitch: 0.22, dist: 4.6, want: 4.6, lastInput: -10, cur: 4.6 };

const audio = createAudio();
const tower = town.LANDMARKS.find(l => l.name === 'Turm San Luzi');
audio.bellTower(tower ? tower.x : 23, tower ? tower.top - 6 : 1760, tower ? tower.z : 41);
audio.fountain(props.fountain.x, props.fountain.y, props.fountain.z);

// ---------------- input: keys, mouse, touch (a stick on the left, looking on the right)
const keys = new Set();
const input = { mx: 0, mz: 0, run: false, jump: false, lookDX: 0, lookDY: 0 };
addEventListener('keydown', e => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'Enter') doInteract();
  if (e.code === 'KeyQ') wave();
  if (e.code === 'KeyM') toggleSound();
  if (e.code === 'Escape') closeCard();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, look = { id: null, x: 0, y: 0 };
const stickEl = $('stick'), knobEl = $('knob');
canvas.addEventListener('pointerdown', e => {
  audio.start();
  if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.45 && stick.id === null) {
    stick.id = e.pointerId; stick.x0 = stick.x = e.clientX; stick.y0 = stick.y = e.clientY;
    stickEl.style.left = (e.clientX - 60) + 'px'; stickEl.style.top = (e.clientY - 60) + 'px'; stickEl.classList.add('on');
  } else if (look.id === null) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; }
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) { stick.x = e.clientX; stick.y = e.clientY; const dx = clamp(stick.x - stick.x0, -55, 55), dy = clamp(stick.y - stick.y0, -55, 55); knobEl.style.transform = `translate(${dx}px, ${dy}px)`; }
  else if (e.pointerId === look.id) { input.lookDX += e.clientX - look.x; input.lookDY += e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; }
});
const up = e => {
  if (e.pointerId === stick.id) { stick.id = null; stickEl.classList.remove('on'); knobEl.style.transform = ''; }
  if (e.pointerId === look.id) look.id = null;
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { CAM.want = clamp(CAM.want * (1 + Math.sign(e.deltaY) * 0.12), 1.8, 14); e.preventDefault(); }, { passive: false });
// two fingers on the right: pinch to zoom
let pinch = null;
canvas.addEventListener('touchstart', e => { const r = [...e.touches].filter(t => t.clientX > window.innerWidth * 0.45); if (r.length === 2) pinch = Math.hypot(r[0].clientX - r[1].clientX, r[0].clientY - r[1].clientY); }, { passive: true });
canvas.addEventListener('touchmove', e => { const r = [...e.touches].filter(t => t.clientX > window.innerWidth * 0.45); if (r.length === 2 && pinch) { const d = Math.hypot(r[0].clientX - r[1].clientX, r[0].clientY - r[1].clientY); CAM.want = clamp(CAM.want * pinch / d, 1.8, 14); pinch = d; } }, { passive: true });
const btn = (id, fn) => { const b = $(id); b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); audio.start(); fn(); }); };
btn('jumpBtn', () => { input.jump = true; });
btn('actBtn', () => doInteract());
btn('runBtn', () => { input.runToggle = !input.runToggle; $('runBtn').classList.toggle('on', input.runToggle); });
btn('waveBtn', () => wave());
btn('soundBtn', () => toggleSound());
btn('helpBtn', () => showCard('So geht\'s', MOBILE ? 'Links: Daumen ziehen zum Gehen (weit = rennen, oder 🏃 antippen). Rechts: wischen zum Umschauen, zwei Finger zum Zoomen. ⤒ springt. Die runde Taste erscheint, wo es etwas zu tun gibt: am Brunnen trinken, auf Bänken sitzen, an Türen klopfen, bei der Kirche die Glocken läuten, an den Sehenswürdigkeiten Infos lesen.' : 'WASD / Pfeile: gehen · Shift: rennen · Leertaste: springen · Maus ziehen: umschauen · Mausrad: Zoom · E: Aktion (trinken, sitzen, anklopfen, Glocken, Infos) · Q: winken · M: Ton'));
let muted = false;
function toggleSound() { muted = !muted; audio.setMuted(muted); $('soundBtn').textContent = muted ? '🔇' : '🔊'; }
function wave() { P.waveT = 2.2; }
$('card').addEventListener('pointerdown', e => { e.stopPropagation(); closeCard(); });
function showCard(title, text) { $('cardT').textContent = title; $('cardX').textContent = text; $('card').classList.add('on'); }
function closeCard() { $('card').classList.remove('on'); }
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); toastT = 3.2; }


// ---------------- the photo comparison (?vergleich): a photo of the real place over the picture, to line them up
const CMP = { on: params.has('vergleich'), eye: false, fov: 0, shot: false };
if (CMP.on) {
  $('cmp').classList.add('on');
  const img = $('cmpImg');
  $('cmpFile').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; img.src = URL.createObjectURL(f); img.style.display = 'block'; });
  $('cmpOp').addEventListener('input', e => { img.style.opacity = e.target.value / 100; $('cmpOv').textContent = e.target.value; });
  $('cmpFov').addEventListener('input', e => { CMP.fov = +e.target.value; $('cmpFv').textContent = e.target.value; });
  $('cmpEye').addEventListener('click', () => { CMP.eye = !CMP.eye; $('cmpEye').textContent = CMP.eye ? 'Hinter der Figur' : 'Augenhöhe'; });
  $('cmpHide').addEventListener('click', () => { img.style.display = img.style.display === 'none' ? 'block' : 'none'; });
  $('cmpShot').addEventListener('click', () => { CMP.shot = true; });
  for (const el of $('cmp').querySelectorAll('input,button')) el.addEventListener('pointerdown', e => e.stopPropagation());
}

// ---------------- interaction
let curInter = null;
const seenInfo = new Set();
function findInter() {
  let best = null, bs = 1e9;
  for (const it of INTER) {
    const d = Math.hypot(P.pos.x - it.x, P.pos.z - it.z);
    if (d > it.r) continue;
    // facing it counts (except for info): what is in front of the walker comes first
    const a = Math.abs(wrap(Math.atan2(it.x - P.pos.x, it.z - P.pos.z) - P.yaw));
    const s = (it.landmark ? 2 + d / it.r : d / it.r) + (it.landmark ? 0 : a * 0.15);
    if (s < bs) { bs = s; best = it; }
  }
  return best;
}
function doInteract() {
  const it = curInter;
  if (P.sit) { standUp(); return; }
  if (!it || !P.grounded) return;
  if (it.id === 'fountain') {
    const sp = it.spout || it; P.yaw = Math.atan2(sp.x - P.pos.x, sp.z - P.pos.z); P.drinkT = 2.6;
    audio.gulp(P.pos.x, P.pos.y + 1.5, P.pos.z);
    if (!seenInfo.has('fountain')) { seenInfo.add('fountain'); setTimeout(() => showCard(it.title, it.info), 2700); } else toast('Frisches Brunnenwasser 💧');
  } else if (it.id === 'bench') {
    P.sit = it.seat; P.vel.set(0, 0, 0);
  } else if (it.id === 'door') {
    P.yaw = Math.atan2(-it.door.n.x, -it.door.n.z); P.waveT = 0.9; P.knock = 0.9;
    audio.knock(it.door.p.x, it.door.p.y + 1.3, it.door.p.z);
    const msg = ['Niemand zu Hause.', 'Bun di! … aber niemand öffnet.', 'Drinnen bellt ein Hund. 🐕', 'Hinter der Tür: Schritte … dann Stille.', 'Allegra! Die Tür bleibt zu.'];
    setTimeout(() => toast(msg[Math.floor(Math.random() * msg.length)]), 900);
  } else if (it.id === 'church') {
    audio.peal(28); toast('🔔 Die Glocken von San Luzi läuten');
  } else if (it.id === 'info') {
    showCard(it.title, it.info);
  }
}
function standUp() { if (!P.sit) return; const s = P.sit; P.pos.x = s.x + Math.sin(s.yaw) * 0.6; P.pos.z = s.z + Math.cos(s.yaw) * 0.6; P.pos.y = groundH(P.pos.x, P.pos.z); P.sit = null; }

// ---------------- physics
const _v = new THREE.Vector3();
function solidsAt(x, z, rad, feet, allowStep) {
  // ground from the solids under (x, z), pushing out of those one cannot step onto
  let g = -1e9;
  basinIn = false;
  for (const s of town.SOLIDS) {
    if (s.type === 'basin') {
      const dx = x - s.x, dz = z - s.z, lx = dx * s.az - dz * s.ax, lz = dx * s.ax + dz * s.az;
      const ox = Math.abs(lx) - s.hw, oz = Math.abs(lz) - s.hl;
      if (ox > rad || oz > rad) continue;
      const ix = Math.abs(lx) - (s.hw - s.rim), iz = Math.abs(lz) - (s.hl - s.rim);
      if (ix < 0 && iz < 0 && feet < s.top - 0.05) {
        // in the water: the floor of the basin; its walls hold one in
        g = Math.max(g, s.floor); basinIn = true;
        if (feet < s.top - 0.3) {
          let nlx = Math.max(-(s.hw - s.rim - rad), Math.min(s.hw - s.rim - rad, lx)), nlz = Math.max(-(s.hl - s.rim - rad), Math.min(s.hl - s.rim - rad, lz));
          P.pos.x = s.x + nlx * s.az + nlz * s.ax; P.pos.z = s.z - nlx * s.ax + nlz * s.az;
        }
        continue;
      }
      if (feet >= s.top - (allowStep ? 0.05 : 0.05) && ox < 0.05 && oz < 0.05) { g = Math.max(g, s.top); continue; }
      if (feet < s.top) {
        // pushed out of the basin's outline
        let nlx = lx, nlz = lz;
        if (ox > oz) nlx = Math.sign(lx) * (s.hw + rad); else nlz = Math.sign(lz) * (s.hl + rad);
        P.pos.x = s.x + nlx * s.az + nlz * s.ax; P.pos.z = s.z - nlx * s.ax + nlz * s.az;
      }
      continue;
    }
    if (s.type === 'circle') {
      const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
      if (d > s.r + rad + 0.05) continue;
      if (s.rim && d < s.rim) {                                  // inside the basin: the water, knee deep
        const floor = s.top - 0.85;
        g = Math.max(g, floor);
        if (feet < s.top - 0.3 && d > s.rim - rad) { const k = (s.rim - rad) / d; P.pos.x = s.x + dx * k; P.pos.z = s.z + dz * k; }
        continue;
      }
      if (feet >= s.top - (allowStep ? 0.42 : 0.05) && d < s.r + rad * 0.3) g = Math.max(g, s.top);
      else if (d < s.r + rad && feet < s.top) { const k = (s.r + rad) / Math.max(d, 1e-4); P.pos.x = s.x + dx * k; P.pos.z = s.z + dz * k; }
    } else {
      const c = Math.cos(s.yaw), sn = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z;
      const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
      const qx = clamp(lx, -s.hx, s.hx), qz = clamp(lz, -s.hz, s.hz), ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
      if (d > rad) continue;
      if (feet >= s.top - (allowStep ? 0.42 : 0.05) && d < rad * 0.3) g = Math.max(g, s.top);
      else if (feet < s.top) {
        let nx, nz, pen;
        if (d > 1e-4) { nx = ex / d; nz = ez / d; pen = rad - d; }
        else { const px = s.hx - Math.abs(lx), pz = s.hz - Math.abs(lz); if (px < pz) { nx = Math.sign(lx); nz = 0; pen = px + rad; } else { nx = 0; nz = Math.sign(lz); pen = pz + rad; } }
        const wx = nx * c + nz * sn, wz = -nx * sn + nz * c;
        P.pos.x += wx * pen; P.pos.z += wz * pen;
      }
    }
  }
  return g;
}
let wasGrounded = true, landK = 0, inWater = false, basinIn = false;
function step(dt, time) {
  // what the player asks for
  let mx = 0, mz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  let mag = Math.hypot(mx, mz);
  let run = keys.has('ShiftLeft') || keys.has('ShiftRight') || input.runToggle;
  if (stick.id !== null) {
    const dx = (stick.x - stick.x0) / 55, dy = (stick.y - stick.y0) / 55, m = Math.min(1.25, Math.hypot(dx, dy));
    if (m > 0.12) { mx = dx; mz = -dy; mag = Math.min(1, m); run = run || m > 0.95; }
  }
  if (mag > 0 && keys.size) { mx /= Math.max(1, Math.hypot(mx, mz)); mz /= Math.max(1, Math.hypot(mx, mz)); mag = 1; }
  // seated: moving stands up
  if (P.sit) { if (mag > 0.3 || input.jump) { standUp(); input.jump = false; } else { P.pos.set(P.sit.x, P.sit.y, P.sit.z); P.yaw = P.sit.yaw; P.vel.set(0, 0, 0); return; } }
  if (P.drinkT > 0) { P.drinkT -= dt; mag = 0; }
  // the wish, turned with the camera: forward is away from the camera
  const cy = CAM.yaw + Math.PI;
  const wx = Math.sin(cy) * mz - Math.cos(cy) * mx, wz = Math.cos(cy) * mz + Math.sin(cy) * mx;
  const speed = (run ? 5.2 : 1.65) * Math.min(1, mag) * (inWater ? 0.5 : 1);
  const tvx = mag > 0.05 ? wx / Math.max(1e-6, Math.hypot(wx, wz)) * speed : 0, tvz = mag > 0.05 ? wz / Math.max(1e-6, Math.hypot(wx, wz)) * speed : 0;
  const acc = P.grounded ? (mag > 0.05 ? 9 : 14) : 2.2;
  P.vel.x += (tvx - P.vel.x) * (1 - Math.exp(-acc * dt));
  P.vel.z += (tvz - P.vel.z) * (1 - Math.exp(-acc * dt));
  // turning towards where one goes
  const hs = Math.hypot(P.vel.x, P.vel.z);
  let turn = 0;
  if (hs > 0.25 && mag > 0.05) { const want = Math.atan2(tvx, tvz), d = wrap(want - P.yaw); turn = d; P.yaw += d * (1 - Math.exp(-(run ? 9 : 11) * dt)); }
  P.turnRate = turn;
  // jump: a short crouch, then off (a little grace after walking off an edge)
  P.coyote = P.grounded ? 0.12 : P.coyote - dt;
  if (input.jump && (P.grounded || P.coyote > 0) && P.jumpT <= 0 && P.drinkT <= 0) { P.jumpT = 0.09; P.crouch = 1; }
  input.jump = false;
  if (P.jumpT > 0) { P.jumpT -= dt; if (P.jumpT <= 0) { P.vel.y = 4.3 + hs * 0.12; P.grounded = false; P.coyote = 0; P.crouch = 0; P.fallFrom = P.pos.y; } }
  // gravity, move
  if (!P.grounded) P.vel.y -= 9.81 * dt;
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.pos.y += P.vel.y * dt;
  // walls of the houses
  town.collide(P.pos, RAD, P.pos.y + 0.35, P.pos.y + 1.75);
  // trees
  forest.forNear(P.pos.x, P.pos.z, ob => { if (P.pos.y > ob.top) return; const dx = P.pos.x - ob.x, dz = P.pos.z - ob.z, d = Math.hypot(dx, dz), r = Math.max(0.25, ob.r * 0.5) + RAD; if (d < r && d > 1e-4) { P.pos.x = ob.x + dx / d * r; P.pos.z = ob.z + dz / d * r; } });
  // the ground: the terrain or what stands on it
  const gT = groundH(P.pos.x, P.pos.z);
  const gS = solidsAt(P.pos.x, P.pos.z, RAD, P.pos.y, P.grounded);
  const g = Math.max(gT, gS);
  inWater = basinIn;
  if (P.pos.y <= g + 0.02 && P.vel.y <= 0.01) {
    if (!wasGrounded) { const k = clamp((P.fallFrom - g) / 2 + Math.abs(P.vel.y) / 6, 0.2, 1.2); P.landed = k; audio.land(P.pos.x, P.pos.y, P.pos.z, k); if (inWater) audio.splash(P.pos.x, P.pos.y + 0.6, P.pos.z); }
    // stairs up: smooth; down: keep to the ground while walking
    P.pos.y = P.grounded && g - P.pos.y < 0.45 ? lerp(P.pos.y, g, 1 - Math.exp(-25 * dt)) : g;
    if (Math.abs(P.pos.y - g) < 0.02) P.pos.y = g;
    P.vel.y = 0; P.grounded = true;
  } else if (P.grounded && P.pos.y - g < 0.45 && P.vel.y <= 0) {
    P.pos.y = lerp(P.pos.y, g, 1 - Math.exp(-30 * dt)); if (Math.abs(P.pos.y - g) < 0.01) P.pos.y = g;    // walking down the slope
  } else {
    if (P.grounded) P.fallFrom = P.pos.y;
    P.grounded = false;
  }
  wasGrounded = P.grounded;
}

// ---------------- camera
const _tgt = new THREE.Vector3(), _cp = new THREE.Vector3(), _fwd = new THREE.Vector3();
function updateCamera(dt, time) {
  const k = MOBILE ? 0.006 : 0.0045;
  if (input.lookDX || input.lookDY) { CAM.yaw -= input.lookDX * k; CAM.pitch = clamp(CAM.pitch + input.lookDY * k, -0.55, 1.25); CAM.lastInput = time; }
  input.lookDX = input.lookDY = 0;
  // follow behind the walker when nobody is turning the camera
  const hs = Math.hypot(P.vel.x, P.vel.z);
  if (time - CAM.lastInput > 1.6 && hs > 0.6 && !P.sit) CAM.yaw += wrap(P.yaw + Math.PI - CAM.yaw) * (1 - Math.exp(-0.9 * dt)) * Math.min(1, hs / 3);
  const headY = P.sit ? 1.15 : 1.55;
  _tgt.set(hero.group.position.x, hero.group.position.y + headY, hero.group.position.z);
  CAM.dist = lerp(CAM.dist, CAM.want, 1 - Math.exp(-6 * dt));
  const cp = Math.cos(CAM.pitch), dx = Math.sin(CAM.yaw) * cp, dy = Math.sin(CAM.pitch), dz = Math.cos(CAM.yaw) * cp;
  let d = CAM.dist;
  // walls between the walker and the camera bring the camera in
  const f = town.rayWalls(_tgt.x, _tgt.y, _tgt.z, _tgt.x + dx * (d + 0.4), _tgt.y + dy * (d + 0.4), _tgt.z + dz * (d + 0.4));
  if (f < 1) d = Math.max(0.5, (d + 0.4) * f - 0.35);
  CAM.cur = d < CAM.cur ? d : lerp(CAM.cur, d, 1 - Math.exp(-3 * dt));
  _cp.set(_tgt.x + dx * CAM.cur, _tgt.y + dy * CAM.cur, _tgt.z + dz * CAM.cur);
  const gy = groundH(_cp.x, _cp.z) + 0.35; if (_cp.y < gy) _cp.y = gy;
  camera.position.copy(_cp);
  camera.lookAt(_tgt.x, _tgt.y - 0.15 + Math.min(0, CAM.pitch) * 0.4, _tgt.z);
  // the walker fades when the camera is in its head
  const near = camera.position.distanceTo(_tgt);
  hero.group.visible = near > 0.45;
}

// ---------------- HUD: the place, the time
const placeEl = $('place'), timeEl = $('clock');
function placeName() {
  let best = 'Zuoz', bd = 1e9;
  if (Math.hypot(P.pos.x - FOUNTAIN[0], P.pos.z - FOUNTAIN[1]) < 22) return 'Plaz · Bärenbrunnen';
  for (const l of town.LANDMARKS) { const d = Math.hypot(P.pos.x - l.x, P.pos.z - l.z); if (d < bd && d < 35) { bd = d; best = l.name; } }
  return best;
}

// ---------------- quality: the resolution follows the frame time
let ftAvg = 16, qT = 0;
function adapt(dt) {
  ftAvg = lerp(ftAvg, dt * 1000, 0.05); qT += dt;
  if (qT < 2.5) return;
  const max = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 1.75);
  if (ftAvg > 26 && DPR > 0.6) { DPR = Math.max(0.6, DPR - 0.15); post.setSize(window.innerWidth, window.innerHeight, DPR); qT = 0; }
  else if (ftAvg < 15 && DPR < max) { DPR = Math.min(max, DPR + 0.1); post.setSize(window.innerWidth, window.innerHeight, DPR); qT = 0; }
}

// ---------------- the loop
let last = performance.now(), time = 0, clockT = 0, lastPhase = 0;
const startEl = $('start');
progress(0.95, 'Fast bereit …');
// let the ground under the first view sharpen a moment
{ updateCamera(0.016, 0); const t0 = performance.now(); await until(() => { T.update(camera, P.pos); return (T.pending === 0 && T.fineLoading === 0) || performance.now() - t0 > 5000; }, 10); }
progress(1, 'Bereit');
$('loading').classList.add('done');
startEl.classList.add('on');
startEl.addEventListener('pointerdown', e => { e.stopPropagation(); audio.start(); startEl.classList.remove('on'); $('hud').classList.add('on'); setTimeout(() => toast('Willkommen auf der Plaz in Zuoz'), 300); });

function frame() {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
  // fixed small steps for the walking
  const n = Math.ceil(dt / 0.0167);
  for (let i = 0; i < n; i++) step(dt / n, time);
  // the walker's figure
  hero.group.position.copy(P.pos);
  hero.group.rotation.y = P.yaw;
  if (P.waveT > 0) P.waveT -= dt;
  if (P.knock > 0) P.knock -= dt;
  P.crouch = Math.max(0, P.crouch - dt * 6);
  const hs = Math.hypot(P.vel.x, P.vel.z);
  hero.pose(dt, { speed: hs, grounded: P.grounded || P.jumpT > 0, vy: P.vel.y, sit: !!P.sit, drink: P.drinkT > 0.3, wave: P.waveT > 0, crouch: P.jumpT > 0 ? 1 : 0, knock: P.knock > 0, landed: P.landed, turnRate: P.turnRate });
  P.landed = 0;
  // footsteps when a foot comes down
  const ph = hero.S.phase;
  if (P.grounded && hs > 0.4 && Math.floor(ph / Math.PI) !== Math.floor(lastPhase / Math.PI)) audio.step(P.pos.x, P.pos.y + 0.1, P.pos.z, hs, Math.hypot(P.pos.x - FOUNTAIN[0], P.pos.z - FOUNTAIN[1]) < 24 ? 1 : 0);
  lastPhase = ph;
  updateCamera(dt, time);
  if (CMP.on) {
    if (CMP.fov) { camera.fov = CMP.fov; camera.updateProjectionMatrix(); }
    if (CMP.eye) { const cp = Math.cos(CAM.pitch); camera.position.set(P.pos.x, P.pos.y + 1.62, P.pos.z); camera.lookAt(P.pos.x - Math.sin(CAM.yaw) * cp, P.pos.y + 1.62 - Math.sin(CAM.pitch), P.pos.z - Math.cos(CAM.yaw) * cp); hero.group.visible = false; }
    $('cmpPos').textContent = `x ${P.pos.x.toFixed(1)}  z ${P.pos.z.toFixed(1)}  Blick ${((-CAM.yaw * 180 / Math.PI) % 360 + 360) % 360 | 0}° (0 = Nord)`;
  }
  if (window.__camFix) { camera.position.fromArray(window.__camFix.p); camera.lookAt(...window.__camFix.l); }
  // the world around the eye
  T.update(camera, P.pos);
  forest.update(camera.position);
  town.lod(camera.position);
  paving.update(P.pos);
  T.setTime(time); skyMat.uniforms.uTime.value = time;
  sky.position.copy(camera.position);
  props.update(dt, time);
  // sun and its shadow follow the walker (snapped to the shadow map's texels: no shimmer)
  const tex = SH_R * 2 / sun.shadow.mapSize.x;
  const sx = Math.round(P.pos.x / tex) * tex, sz = Math.round(P.pos.z / tex) * tex;
  sun.target.position.set(sx, P.pos.y, sz); sun.position.set(sx + SUN_DIR.x * 200, P.pos.y + SUN_DIR.y * 200, sz + SUN_DIR.z * 200);
  // interaction offered
  curInter = P.sit ? { label: 'Aufstehen', icon: '⤴' } : findInter();
  const act = $('actBtn');
  if (curInter) { act.classList.add('on'); act.innerHTML = `<span>${curInter.icon}</span><small>${curInter.label}</small>`; } else act.classList.remove('on');
  // sound
  camera.getWorldDirection(_fwd);
  audio.listen(camera.position, _fwd);
  const date = new Date();
  audio.update(dt, camera.position, date);
  clockT -= dt;
  if (clockT <= 0) { clockT = 1; town.setClock(date); timeEl.textContent = date.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' }); placeEl.textContent = placeName(); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
  adapt(dt);
  post.render(scene, camera, { blur: 0, time, exposure: 1.0 });
  if (CMP.shot) { CMP.shot = false; const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = `zuoz-${P.pos.x.toFixed(0)}_${P.pos.z.toFixed(0)}.png`; a.click(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (params.has('debug')) window.__z = { P, CAM, town, props, T, camera, scene, renderer, hero, audio, setPos: (x, z, yaw) => { P.pos.set(x, groundH(x, z), z); if (yaw !== undefined) { P.yaw = yaw; CAM.yaw = yaw + Math.PI; } }, input, keys };
