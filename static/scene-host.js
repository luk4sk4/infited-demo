// El escenario donde corre la escena de cada día: luces, cámara, etiquetas y las piezas de `kit`.
// Vive en un marco aislado; con la página solo habla por postMessage.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { RoundedBoxGeometry } from './vendor/jsm/geometries/RoundedBoxGeometry.js';
import { backdrop, finish, softboxes } from './studio.js';

const colors = { bg: '#0F3D33', shell: '#FFB68A', cream: '#FFF1E4', moss: '#2E6B57', mint: '#8FC7A4', sand: '#F2D9A0', ember: '#FF7A45', ink: '#08241E' };
const check = new URLSearchParams(location.search).has('check');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
window.sceneState = 'loading';
window.sceneErrors = [];
const tell = (message) => parent !== window && parent.postMessage({ infited: true, ...message }, '*');
function fail(error) {
  const text = `${error?.name ?? 'Error'}: ${error?.message ?? error}`;
  if (window.sceneErrors.length < 6 && !window.sceneErrors.includes(text)) window.sceneErrors.push(text);
  if (window.sceneState === 'loading') window.sceneState = text;
  tell({ type: 'error', text });
}
addEventListener('error', (e) => fail(e.error ?? e.message));
addEventListener('unhandledrejection', (e) => fail(e.reason));

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: check, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.CustomToneMapping; // el de studio.js
renderer.toneMappingExposure = 1.02;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = backdrop();
scene.environment = softboxes(renderer);
scene.environmentIntensity = 0.62;
// Las escenas piensan en un objetivo de 38°; se rueda con uno más largo, de foto de producto, y desde más lejos.
const LENS = 28, BACK = Math.tan((19 * Math.PI) / 180) / Math.tan((LENS * Math.PI) / 360);
const camera = new THREE.PerspectiveCamera(LENS, 1, 0.5, 160);
camera.position.set(0, 4, 14);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, enableZoom: false, minDistance: 3, maxDistance: 60, maxPolarAngle: 1.62 });
let held = 0; // si el lector gira la cámara, se le deja hasta el siguiente momento
controls.addEventListener('start', () => { held = 1; });
const key = new THREE.DirectionalLight('#FFE9D6', 2.7);
key.position.set(6, 15, 6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 42 });
Object.assign(key.shadow, { bias: -0.0005, normalBias: 0.02, radius: 7, blurSamples: 16 });
const rim = new THREE.DirectionalLight('#A9DCC0', 1.5);
rim.position.set(-9, 6, -9);
scene.add(key, rim, new THREE.HemisphereLight('#FFF1E4', '#123F34', 0.35));
const image = finish(renderer, scene, camera);

// --- kit ------------------------------------------------------------------------------------
const V = (p) => (p?.isVector3 ? p : new THREE.Vector3(...p));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (p) => { const x = clamp(p); return x * x * x * (x * (x * 6 - 15) + 10); };
const labels = [];
// Acabados: lo que hace que una pieza parezca de algo.
const FINISH = {
  satin: { roughness: 0.46, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.38 },
  gloss: { roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 },
  matte: { roughness: 0.92, metalness: 0, clearcoat: 0 },
  metal: { roughness: 0.27, metalness: 1, clearcoat: 0 },
  rubber: { roughness: 0.78, metalness: 0, clearcoat: 0.08, clearcoatRoughness: 0.7 },
};
function mat(color, { opacity = 1, emissive = 0, rough, metal, finish: look = 'satin', flat = false, double = false } = {}) {
  const base = { ...(FINISH[look] ?? FINISH.satin) };
  if (rough !== undefined) base.roughness = rough;
  if (metal !== undefined) base.metalness = metal;
  return new THREE.MeshPhysicalMaterial({
    ...base, color, flatShading: flat, side: double ? THREE.DoubleSide : THREE.FrontSide,
    emissive: new THREE.Color(color).multiplyScalar(emissive * 1.4), transparent: opacity < 1, opacity, depthWrite: opacity > 0.6,
  });
}
function mesh(geometry, color, opts) {
  const m = new THREE.Mesh(geometry, color?.isMaterial ? color : mat(color, opts));
  m.castShadow = !(opts?.opacity < 0.6);
  m.receiveShadow = true;
  return m;
}
// Un disco o un eje con las aristas matadas: el brillo del bisel es lo que lo hace parecer fabricado.
function turned(r, h, bevel = Math.min(0.06, r * 0.2, h * 0.25)) {
  const y = h / 2, b = bevel, at = (x, v) => new THREE.Vector2(x, v), profile = [at(0, -y), at(r - b, -y)];
  for (let i = 1; i < 5; i++) profile.push(at(r - b + b * Math.sin((i * Math.PI) / 10), -y + b - b * Math.cos((i * Math.PI) / 10)));
  profile.push(at(r, -y + b), at(r, y - b));
  for (let i = 1; i < 5; i++) profile.push(at(r - b + b * Math.cos((i * Math.PI) / 10), y - b + b * Math.sin((i * Math.PI) / 10)));
  profile.push(at(r - b, y), at(0, y));
  return crisp(new THREE.LatheGeometry(profile, 72));
}
// Normales suaves en las curvas y vivas en las aristas de más de 40°.
function crisp(geometry, angle = 0.7) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position, n = p.count, seen = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), face = [], limit = Math.cos(angle);
  const id = (i) => `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`;
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    const f = b.clone().cross(c), area = f.length();
    face.push({ unit: area > 1e-12 ? f.clone().divideScalar(area) : null, f });
    for (let k = 0; k < 3; k++) { const at = id(i + k); seen.has(at) ? seen.get(at).push(i / 3) : seen.set(at, [i / 3]); }
  }
  const normal = new Float32Array(n * 3), sum = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const own = face[(i / 3) | 0];
    sum.set(0, 0, 0);
    if (own.unit) for (const j of seen.get(id(i))) if (face[j].unit?.dot(own.unit) > limit) sum.add(face[j].f);
    sum.normalize().toArray(normal, i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return g;
}
// Una placa recortada (contorno en XY, grosor en Z, centrada) con bisel y agujeros.
function plate(shape, depth, bevel = Math.min(0.05, depth * 0.2)) {
  return crisp(new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, depth - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 36 }).translate(0, 0, bevel - depth / 2));
}
const hole = (x, y, r) => new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true);
function grid(nu, nv) {
  const g = new THREE.BufferGeometry(), index = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array((nu + 1) * (nv + 1) * 3), 3));
  return g.setIndex(index);
}
const curve = (points) => new THREE.CatmullRomCurve3(points.map((p) => V(p).clone()));
const kit = {
  add: (o) => { scene.add(o); return o; },
  remove: (o) => scene.remove(o),
  mat, mesh, clamp, lerp, ease,
  ramp: (p, a, b) => ease((p - a) / Math.max(1e-6, b - a)),
  rng: (seed = 1) => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; },
  box: (w, h, d, c, o) => mesh(new RoundedBoxGeometry(w, h, d, 5, o?.round ?? Math.min(0.09, Math.min(w, h, d) * 0.22)), c, o),
  sphere: (r, c, o) => mesh(new THREE.SphereGeometry(r, 64, 48), c, o),
  cylinder: (r, h, c, o) => mesh(turned(r, h, o?.round), c, o),
  cone: (r, h, c, o) => mesh(new THREE.ConeGeometry(r, h, 64), c, o),
  ring: (r, t, c, o) => mesh(new THREE.TorusGeometry(r, t, 24, 128), c, o),
  tube(points, r, c, o) {
    const make = (ps) => new THREE.TubeGeometry(curve(ps), Math.min(320, Math.max(24, ps.length * 4)), r, 16);
    const m = mesh(make(points), c, o);
    m.setPoints = (ps) => { m.geometry.dispose(); m.geometry = make(ps); };
    return m;
  },
  // --- piezas de máquina: eje de giro siempre en Z, en el origen
  disc: (r, h, c, o) => mesh(turned(r, h, o?.round).rotateX(Math.PI / 2), c, o),
  link(length, r0, r1, depth, c, o = {}) { // una barra entre dos ejes, de (0,0) a (length,0)
    const k = clamp((r0 - r1) / length, -0.99, 0.99), a = Math.acos(k), s = new THREE.Shape();
    s.absarc(0, 0, r0, a, Math.PI * 2 - a, false);
    s.absarc(length, 0, r1, -a, a, false);
    s.closePath();
    const { pin = Math.min(r0, r1) * 0.42 } = o;
    if (pin) s.holes.push(hole(0, 0, pin), hole(length, 0, pin));
    if (o.window && length > (r0 + r1) * 1.5) { // aligerada por el centro
      const h = Math.min(r0, r1) * 0.42, x0 = r0 * 1.25 + h, x1 = length - r1 * 1.25 - h;
      if (x1 > x0) s.holes.push(new THREE.Path().absarc(x0, 0, h, -Math.PI / 2, Math.PI / 2, true).absarc(x1, 0, h, Math.PI / 2, -Math.PI / 2, true));
    }
    return mesh(plate(s, depth), c, o);
  },
  gear(r, teeth, depth, c, o = {}) {
    const s = new THREE.Shape(), m = (2 * r) / teeth, ri = r - 1.2 * m, ro = r + m;
    for (let i = 0; i < teeth; i++) [[ri, -0.27], [r, -0.25], [ro, -0.13], [ro, 0.13], [r, 0.25], [ri, 0.27]].forEach(([q, u], j) => {
      const a = ((i + u) * 2 * Math.PI) / teeth;
      s[i || j ? 'lineTo' : 'moveTo'](q * Math.cos(a), q * Math.sin(a));
    });
    s.closePath();
    s.holes.push(hole(0, 0, o.pin ?? r * 0.2));
    if (r > 0.7) for (let i = 0; i < 5; i++) s.holes.push(hole(r * 0.55 * Math.cos(i * 1.2566), r * 0.55 * Math.sin(i * 1.2566), r * 0.15));
    return mesh(plate(s, depth, Math.min(0.03, m * 0.2)), c, o);
  },
  pulley(r, depth, c, o) { // con su garganta: el hilo va a radio r
    const y = depth / 2, f = Math.min(depth * 0.3, r * 0.3), at = (x, v) => new THREE.Vector2(x, v);
    const profile = [at(0, -y), at(r + f * 0.8, -y), at(r + f, -y + f * 0.2), at(r + f, -y + f * 0.45), at(r, -y * 0.3), at(r, y * 0.3), at(r + f, y - f * 0.45), at(r + f, y - f * 0.2), at(r + f * 0.8, y), at(0, y)];
    return mesh(crisp(new THREE.LatheGeometry(profile, 72)).rotateX(Math.PI / 2), c, o);
  },
  bolt(r, c = '#D9DEDA', o) { // cabeza hexagonal
    const s = new THREE.Shape();
    for (let i = 0; i < 6; i++) s[i ? 'lineTo' : 'moveTo'](r * Math.cos(i * 1.0472), r * Math.sin(i * 1.0472));
    s.closePath();
    return mesh(plate(s, r * 0.7, r * 0.12), c, { finish: 'metal', ...o });
  },
  extrude(points, depth, c, o) { return mesh(plate(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), depth, o?.round), c, o); },
  spring(r, wire, turns, c = '#D9DEDA', o) { // muelle de verdad: .set(a, b) lo estira sin deformar el alambre
    const nu = Math.round(turns * 22), nv = 10, g = grid(nu, nv), m = mesh(g, c, { finish: 'metal', ...o });
    const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(0.123, 0.31, 1).normalize();
    m.frustumCulled = false;
    m.set = (from, to) => {
      const a = V(from), b = V(to), length = Math.max(1e-3, z.copy(b).sub(a).length()), pos = g.attributes.position, nor = g.attributes.normal;
      z.divideScalar(length);
      x.copy(side).cross(z).normalize();
      y.copy(z).cross(x);
      for (let i = 0; i <= nu; i++) {
        const s = i / nu, t = s * turns * 2 * Math.PI, end = Math.min(1, s * turns * 2, (1 - s) * turns * 2), cs = Math.cos(t), sn = Math.sin(t);
        n.copy(x).multiplyScalar(cs).addScaledVector(y, sn);
        d.copy(x).multiplyScalar(-sn).addScaledVector(y, cs).multiplyScalar(r * turns * 2 * Math.PI).addScaledVector(z, length).normalize();
        w.copy(d).cross(n);
        q.copy(a).addScaledVector(z, length * s).addScaledVector(n, r * (0.25 + 0.75 * end));
        for (let j = 0; j <= nv; j++) {
          const u = (j / nv) * 2 * Math.PI, cu = Math.cos(u), su = Math.sin(u), k = i * (nv + 1) + j, nx = n.x * cu + w.x * su, ny = n.y * cu + w.y * su, nz = n.z * cu + w.z * su;
          nor.setXYZ(k, nx, ny, nz);
          pos.setXYZ(k, q.x + nx * wire, q.y + ny * wire, q.z + nz * wire);
        }
      }
      pos.needsUpdate = nor.needsUpdate = true;
      return m;
    };
    return m.set([0, 0, 0], [0, 1, 0]);
  },
  line(points, c, opacity = 1) {
    const l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity }));
    l.frustumCulled = false;
    l.setPoints = (ps) => {
      const at = l.geometry.attributes.position;
      if (!at || at.count !== ps.length) { l.geometry.dispose(); l.geometry = new THREE.BufferGeometry().setFromPoints(ps.map(V)); return; }
      ps.forEach((p, i) => { const v = V(p); at.setXYZ(i, v.x, v.y, v.z); });
      at.needsUpdate = true;
    };
    l.setDraw = (k) => l.geometry.setDrawRange(0, Math.round(clamp(k) * l.geometry.attributes.position.count));
    l.setPoints(points);
    return l;
  },
  arrow(c, r = 0.05) {
    const g = new THREE.Group();
    const body = mesh(new THREE.CylinderGeometry(r, r, 1, 24), c), head = mesh(new THREE.ConeGeometry(r * 2.7, r * 6.5, 40), c);
    g.add(body, head);
    const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
    g.set = (from, to) => {
      const a = V(from), b = V(to), length = dir.copy(b).sub(a).length();
      body.visible = head.visible = length > 0.05;
      if (length <= 0.05) return g;
      const tip = Math.min(r * 7, length * 0.6);
      g.position.copy(a);
      g.quaternion.setFromUnitVectors(up, dir.normalize());
      body.scale.y = Math.max(1e-3, length - tip);
      body.position.y = (length - tip) / 2;
      head.scale.setScalar(tip / (r * 7));
      head.position.y = length - tip / 2;
      return g;
    };
    return g;
  },
  label(text, { color = colors.cream, size = 17, lead } = {}) {
    const box = document.getElementById('labels'), el = document.createElement('span'), wire = document.createElement('i');
    el.textContent = text;
    el.style.color = wire.style.color = color;
    el.style.fontSize = `${clamp(size, 14, 26)}px`;
    box.append(wire, el);
    const l = { el, wire, lead, pos: new THREE.Vector3(), alpha: 1,
      at(p, to) { l.pos.copy(V(p)); if (to) l.lead = to; return l; }, set(s) { if (el.textContent !== String(s)) { el.textContent = s; l.w = 0; } return l; },
      show(a = 1) { l.alpha = clamp(Number(a)); return l; } };
    labels.push(l);
    return l;
  },
  surface(fn, { size = 10, seg = 80, color = colors.mint, opts } = {}) {
    const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    const m = mesh(g, color, { double: true, ...opts });
    m.refresh = (f = fn) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, f(p.getX(i), p.getZ(i)));
      p.needsUpdate = true;
      g.computeVertexNormals();
      return m;
    };
    return m.refresh();
  },
  dots(n, size = 0.1, color = colors.sand) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
      .setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, sizeAttenuation: true }));
    m.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (length(gl_PointCoord - .5) > .5) discard;'); };
    m.frustumCulled = false;
    const v = new THREE.Vector3(), c = new THREE.Color();
    m.each = (f) => {
      for (let i = 0; i < n; i++) { c.set(color); f(i, v, c); g.attributes.position.setXYZ(i, v.x, v.y, v.z); g.attributes.color.setXYZ(i, c.r, c.g, c.b); }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
      return m;
    };
    return m.each((i, p) => p.set(0, 0, 0));
  },
  instances(geometry, n, color, opts) {
    const m = new THREE.InstancedMesh(geometry, color?.isMaterial ? color : mat(color, opts), n), o = new THREE.Object3D();
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.each = (f) => { for (let i = 0; i < n; i++) { f(i, o); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; return m; };
    return m.each((i, x) => x.position.set(0, 0, 0));
  },
  floor(y = 0, size = 40) { // un ciclorama: se funde con el fondo, sin horizonte
    const m = mesh(new THREE.CircleGeometry(size * 0.75, 128).rotateX(-Math.PI / 2), '#104538', { finish: 'matte' });
    m.material.transparent = true;
    m.material.specularIntensity = 0;
    m.material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;').replace('#include <color_fragment>', `#include <color_fragment>
        float far = length(vFloor), dotted = length(fract(vFloor) - .5), soft = max(length(fwidth(vFloor)), 1e-4);
        dotted = (1. - smoothstep(.018, .018 + soft, dotted)) * (1. - smoothstep(4., 11., far)) * min(1., .05 / soft);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .46, .36), dotted * .45);
        diffuseColor.a *= 1. - smoothstep(4.5, ${(size * 0.42).toFixed(1)}, far);`);
    };
    m.castShadow = false;
    m.userData.treatAsOpaque = true;
    m.position.y = y;
    scene.add(m);
    return m;
  },
  fade(o, a) {
    o.visible = a > 0.004;
    o.traverse((c) => {
      for (const m of [c.material].flat()) {
        if (!m) continue;
        m.userData.full ??= m.opacity;
        const full = m.userData.full * clamp(a), clear = full < 0.999;
        if (m.transparent !== clear && !c.userData.treatAsOpaque && !m.isPointsMaterial && !m.isLineBasicMaterial) { m.transparent = clear; m.needsUpdate = true; }
        m.opacity = full;
        if (m.isMeshStandardMaterial) m.depthWrite = full > 0.6;
      }
    });
    return o;
  },
};

// --- marcha ---------------------------------------------------------------------------------
let made, params = {}, beat = 0, p = 0, t = 0, last = 0, width = 1, height = 1, broken = 0, move = 1, seen = true;
const from = { pos: new THREE.Vector3(), look: new THREE.Vector3() }, to = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
const wide = () => Math.max(1, 1.25 / (width / height)); // en vertical, la cámara se aleja
function aim(index) {
  const b = made.beats[clamp(index, 0, made.beats.length - 1)];
  to.look.copy(V(b.look ?? [0, 0, 0]));
  to.pos.copy(V(b.camera)).sub(to.look).multiplyScalar(wide() * BACK).add(to.look);
}
function go(index, cut = false) {
  beat = clamp(index, 0, made.beats.length - 1);
  held = 0;
  from.pos.copy(camera.position);
  from.look.copy(controls.target);
  aim(beat);
  move = cut || calm.matches ? 1 : 0;
}
const flat = new THREE.Vector3();
function place() {
  // En ancho, la esquina de los subtítulos cuenta como ocupada: lo que caiga ahí sube.
  const taken = width > height ? [{ x: 0, y: height - 305, w: 580, h: 305, up: true }] : [];
  for (const l of labels) {
    flat.copy(l.pos).project(camera);
    const shown = l.alpha > 0.02 && flat.z < 1 && Math.abs(flat.x) < 1.1 && Math.abs(flat.y) < 1.1;
    l.el.style.opacity = l.wire.style.opacity = shown ? l.alpha : 0;
    if (!shown) continue;
    l.w ||= l.el.offsetWidth;
    l.h ||= l.el.offsetHeight;
    const px = (flat.x * 0.5 + 0.5) * width, py = (-flat.y * 0.5 + 0.5) * height, small = width < 600 ? 0.6 : 1;
    const [dx, dy] = l.lead ?? [0, 0], cx = px + dx * small + (dx ? Math.sign(dx) * l.w / 2 : 0), cy = py + dy * small;
    const x = clamp(cx - l.w / 2, 8, Math.max(8, width - l.w - 8));
    let y = clamp(cy - l.h / 2, 8, Math.max(8, height - l.h - 8));
    for (let n = 0; n < 6; n++) {
      const hit = taken.find((o) => x < o.x + o.w + 6 && o.x < x + l.w + 6 && y < o.y + o.h + 4 && o.y < y + l.h + 4);
      if (!hit) break;
      y = dy < 0 || hit.up ? hit.y - l.h - 5 : hit.y + hit.h + 5;
    }
    taken.push({ x, y, w: l.w, h: l.h });
    l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    // La guía sale del punto señalado y muere en el borde de la etiqueta.
    const ex = clamp(px, x, x + l.w), ey = clamp(py, y, y + l.h), length = Math.hypot(ex - px, ey - py);
    l.wire.style.display = length > 12 ? '' : 'none';
    l.wire.style.width = `${length.toFixed(1)}px`;
    l.wire.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) rotate(${Math.atan2(ey - py, ex - px).toFixed(4)}rad)`;
  }
}
const drift = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function draw(dt) {
  if (move < 1) move = Math.min(1, move + dt / 1.6);
  if (!held && (move < 1 || !controls.moved)) {
    const k = ease(move);
    camera.position.lerpVectors(from.pos, to.pos, k);
    controls.target.lerpVectors(from.look, to.look, k);
    // Un vaivén mínimo: con la cámara clavada, el volumen no se lee.
    if (!check && !calm.matches) camera.position.copy(drift.copy(camera.position).sub(controls.target).applyAxisAngle(UP, Math.sin(t * 0.32) * 0.045)).add(controls.target);
  }
  controls.update();
  try {
    made.update({ t, dt, beat, p, params });
    broken = 0;
  } catch (error) {
    fail(error);
    if (++broken > 5) renderer.setAnimationLoop(null);
  }
  image.render();
  place();
}
function resize() {
  width = innerWidth || 1;
  height = innerHeight || 1;
  image.size(width, height);
  camera.aspect = width / height;
  // En ancho, los subtítulos ocupan la esquina de abajo a la izquierda: la escena se corre hacia el hueco libre.
  if (width > height) camera.setViewOffset(width, height, -width * 0.12, height * 0.09, width, height);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  if (made) { aim(beat); if (!held) { from.pos.copy(to.pos); from.look.copy(to.look); move = 1; } }
}
addEventListener('message', ({ source, data }) => {
  if (source !== parent || !made || !data) return;
  if (data.type === 'beat' && data.beat !== beat) go(data.beat);
  if (typeof data.p === 'number') p = clamp(data.p);
  if (data.type === 'param' && data.id in params) params[data.id] = Number(data.value);
  if (data.type === 'visible') {
    seen = data.value;
    last = 0;
    renderer.setAnimationLoop(seen ? frame : null);
  }
});
function frame(now) {
  const real = last ? (now - last) / 1000 : 0, dt = Math.min(0.05, real);
  last = now;
  t += dt;
  image.pace(real);
  draw(dt);
}
// Para las pruebas: poner la escena en un instante exacto y medir cuánto se ve.
window.seek = (index, progress) => {
  go(index, true);
  p = progress;
  t = index * 8 + progress * 8;
  for (let i = 0; i < 3; i++) draw(1 / 60);
  const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let ink = 0, total = 0; // el fondo es un degradado suave: cuenta lo que cambia de golpe entre puntos vecinos
  for (let y = 6; y < h - 6; y += 6) for (let x = 6; x < w - 6; x += 6) {
    const i = (y * w + x) * 4, j = i - 24, k = i - w * 24, d = (o) => Math.abs(px[i] - px[o]) + Math.abs(px[i + 1] - px[o + 1]) + Math.abs(px[i + 2] - px[o + 2]);
    total++;
    if (d(j) > 30 || d(k) > 30) ink++;
  }
  return ink / total;
};

try {
  const module = await import(document.body.dataset.code);
  await document.fonts.load('600 16px Figtree').catch(() => {});
  made = module.default({ THREE, kit, colors });
  if (!made?.beats?.length || typeof made.update !== 'function') throw new Error('build() must return beats and update().');
  made.params = (made.params ?? []).slice(0, 3);
  params = Object.fromEntries(made.params.map((x) => [x.id, x.value]));
  resize();
  addEventListener('resize', resize);
  go(0, true);
  draw(0);
  if (!check) renderer.setAnimationLoop(frame);
  window.sceneInfo = { beats: made.beats.length, params: made.params };
  window.sceneState = 'ready';
  tell({ type: 'ready', params: made.params, note: String(made.note ?? '') });
} catch (error) {
  fail(error);
}
