import * as THREE from './vendor/three.module.min.js';
import { cobblePBR } from './textures.js';

// ============================================================
//  The paving of the village: a carpet of cobbles draped over the ground around the walker,
//  laid where the lanes are - between the houses (close to their walls) and on the whole of the
//  square - and fading out at its edges into the ground of the aerial photo. Full material:
//  albedo, normal, roughness, ambient occlusion; a slow variation on top so that it never repeats.
// ============================================================

export function createPaving({ scene, groundH, town, square, core, mobile }) {
  const tex = cobblePBR(mobile ? 512 : 1024);
  const SIZE = mobile ? 80 : 110, STEP = mobile ? 0.8 : 0.7, N = Math.round(SIZE / STEP);
  const pos = new Float32Array((N + 1) * (N + 1) * 3), uv = new Float32Array((N + 1) * (N + 1) * 2), al = new Float32Array((N + 1) * (N + 1));
  const idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aA', new THREE.BufferAttribute(al, 1));
  g.setIndex(idx);
  const m = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: tex.orm, aoMap: tex.orm, aoMapIntensity: 1.0, roughness: 1, metalness: 0,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA; varying float vA; varying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vA; varying vec2 vXZ;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // large-scale variation: dirt, wear along the middle of the lanes, damp patches
        float big = vn(vXZ * 0.23) * 0.6 + vn(vXZ * 0.71) * 0.4;
        diffuseColor.rgb *= mix(0.82, 1.12, big);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 0.92, 0.86), smoothstep(0.55, 0.8, vn(vXZ * 0.09 + 7.0)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - 0.18 * smoothstep(0.6, 0.85, vn(vXZ * 0.13 + 3.0)), 0.2, 1.0);`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float edge = vA + (vn(vXZ * 1.7) - 0.5) * 0.35 + (vn(vXZ * 0.4) - 0.5) * 0.3;
        gl_FragColor.a *= smoothstep(0.3, 0.6, edge);`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true; mesh.renderOrder = 1; mesh.frustumCulled = false;
  scene.add(mesh);
  const at = { x: 1e9, z: 1e9 };
  function rebuild(cx, cz) {
    cx = Math.round(cx / STEP) * STEP; cz = Math.round(cz / STEP) * STEP; at.x = cx; at.z = cz;
    const x0 = cx - SIZE / 2, z0 = cz - SIZE / 2;
    for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) {
      const x = x0 + i * STEP, z = z0 + j * STEP;
      pos[k * 3] = x; pos[k * 3 + 1] = groundH(x, z) + 0.04; pos[k * 3 + 2] = z;
      uv[k * 2] = x / tex.tile; uv[k * 2 + 1] = z / tex.tile;
      const dc = Math.hypot(x - core[0], z - core[1]);
      let a = 0;
      if (dc < core[2]) {
        const dw = town.wallDist(x, z, 10);
        a = Math.min(1, Math.max(0, (9.5 - dw) / 3)) * Math.min(1, (core[2] - dc) / 40);
      }
      const ds = Math.hypot(x - square[0], z - square[1]);
      a = Math.max(a, Math.min(1, (square[2] - ds) / 6));
      // fade at the border of the carpet
      const eb = Math.min(x - x0, x0 + SIZE - x, z - z0, z0 + SIZE - z);
      al[k] = a * Math.min(1, eb / 8);
    }
    g.attributes.position.needsUpdate = true; g.attributes.uv.needsUpdate = true; g.attributes.aA.needsUpdate = true;
    g.computeVertexNormals(); g.computeBoundingSphere();
  }
  return {
    update(p) { if (Math.hypot(p.x - at.x, p.z - at.z) > SIZE * 0.18) rebuild(p.x, p.z); },
    refresh() { at.x = 1e9; },
  };
}
