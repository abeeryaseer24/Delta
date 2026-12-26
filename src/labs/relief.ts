import * as T from 'three';
import type { Kit } from '../lab/kit';
/** Land and water in one surface. Four numbers a cell: ground height, water depth, plants (0 to 1) and a shade that each page uses in its own way. */
export function relief(k: Kit, o: { w: number; h: number; W: number; D: number; sand?: number; grass?: number; water?: number; deep?: number; /** Depth, in units, at which water looks deepest. */ full?: number; /** How `shade` colours the water, as GLSL using c, a and q. */ tint?: string; flip?: boolean; dirt?: number }) {
  const { w, h } = o, data = new Float32Array(w * h * 4), tx = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType); tx.magFilter = tx.minFilter = T.LinearFilter; if (o.flip) tx.flipY = false;
  const c = (v: number) => ({ value: new T.Color(v) }), uni = { m: { value: tx }, px: { value: new T.Vector2(1 / w, 1 / h) }, cell: { value: new T.Vector2(o.W / w, o.D / h) }, sand: c(o.sand ?? 0xcbb68a), grass: c(o.grass ?? 0x5f8038), water: c(o.water ?? 0x8f8a62), deep: c(o.deep ?? 0x2f5a62), full: { value: o.full ?? 0.3 }, sun: { value: k.st.sun.position.clone().sub(k.st.sun.target.position).normalize() }, time: { value: 0 }, sky: { value: new T.Color(0xbcd3e2) } };
  const g = new T.PlaneGeometry(o.W, o.D, w - 1, h - 1).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const a = i % w, b = Math.floor(i / w); uv.setXY(i, (a + 0.5) / w, ((o.flip ? h - 1 - b : b) + 0.5) / h); }
  const m = new T.ShaderMaterial({ uniforms: uni, vertexShader: 'uniform sampler2D m; varying vec2 u; varying vec3 p; void main(){ u = uv; vec4 t = texture2D(m, uv); vec3 q = position; q.y += t.r + max(t.g, 0.0); p = (modelMatrix * vec4(q, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
    fragmentShader: `uniform sampler2D m; uniform vec2 px, cell; uniform vec3 sand, grass, water, deep, sun, sky; uniform float full, time; varying vec2 u; varying vec3 p;
float h1(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
void main(){ vec4 t = texture2D(m, u); vec2 e = px; float s = ${o.flip ? '-1.0' : '1.0'};
 vec3 g = normalize(vec3((texture2D(m, u - vec2(e.x, 0)).r - texture2D(m, u + vec2(e.x, 0)).r) / (2.0 * cell.x), 1.0, s * (texture2D(m, u - vec2(0, e.y)).r - texture2D(m, u + vec2(0, e.y)).r) / (2.0 * cell.y)));
 float f = n(p.xz * 9.0) * 0.6 + n(p.xz * 37.0) * 0.4, big = n(p.xz * 1.7); g = normalize(g + vec3(n(p.xz * 23.0) - 0.5, 0.0, n(p.xz * 23.0 + 9.0) - 0.5) * 0.35);
 vec3 land = mix(sand * (0.82 + 0.3 * f), grass * (0.62 + 0.45 * f + 0.25 * big), smoothstep(0.15, 0.75, t.b + (f - 0.5) * 0.4)); land *= 0.38 + 0.75 * max(0.0, dot(g, sun)); float edge = smoothstep(-0.02, 0.0, t.g); land = mix(land, land * 0.62, edge);
 vec3 v = normalize(cameraPosition - p); vec2 r = p.xz * 5.0; vec3 wn = normalize(vec3(n(r + time * 0.8) + n(r * 2.3 - time) - 1.0, 5.5, n(r + 31.0 + time * 0.7) + n(r * 2.1 + 17.0 - time * 1.1) - 1.0)); float a = t.a, q = clamp(t.g / full, 0.0, 1.0); vec3 c = mix(water, deep, q); ${o.tint ?? ''}
 float fr = 0.04 + 0.7 * pow(1.0 - max(0.0, dot(wn, v)), 4.0); c = c * (0.55 + 0.5 * sun.y) + (sky - c) * fr * 0.75 + pow(max(0.0, dot(reflect(-sun, wn), v)), 90.0) * 0.5; float al = smoothstep(0.0, 0.035, t.g) * (0.72 + 0.28 * q); gl_FragColor = vec4(mix(land, c, al), 1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }` });
  const mesh = k.mesh(g, m); mesh.castShadow = mesh.receiveShadow = false; mesh.frustumCulled = false; k.anim.push(t => { uni.time.value = t; });
  // Cut sides of the block, so that it reads as a piece of ground
  const rim = (o.dirt ?? 1.2) > 0 ? k.box(o.W, o.dirt ?? 1.2, o.D, new T.MeshStandardMaterial({ color: 0x7d6647, roughness: 1 }), 0, 0, 0) : null; if (rim) rim.receiveShadow = false;
  return { data, uni, mesh, rim, flush: () => { tx.needsUpdate = true; }, at: (x: number, z: number) => { const i = Math.max(0, Math.min(w - 1, Math.floor((x / o.W + 0.5) * w))), j0 = Math.max(0, Math.min(h - 1, Math.floor((z / o.D + 0.5) * h))), j = o.flip ? h - 1 - j0 : j0; return { i, j, y: data[(j * w + i) * 4] + Math.max(0, data[(j * w + i) * 4 + 1]) }; } };
}
