// La concha del mes: un nautilo cortado por la mitad, con una cámara por nota.
// Misma espiral logarítmica que el logo (b = 0,172, quince cámaras por vuelta).
import * as THREE from 'three';
import { softboxes } from './studio.js';

const B = 0.172, STEP = (2 * Math.PI) / 15, BORN = 7; // un nautilo nace con unas siete cámaras
const OPEN = 2.6; // la cámara abierta, donde vive el animal, ocupa más que las cerradas
const R = (a) => Math.exp(B * a);
const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 4;
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };

// Un punto del tubo: `a` ángulo de crecimiento, `f` 0 (pared de fuera) a π (de dentro) por el fondo, `k` 0-1 del centro a la pared.
function point(a, f, k = 1, out = new THREE.Vector3()) {
  const across = (1 - k * Math.cos(f)) / 2, turn = a - 0.3 * Math.sin(Math.PI * across);
  const outer = R(turn), inner = R(turn - 2 * Math.PI), h = (outer - inner) / 2, r = (outer + inner) / 2 + h * k * Math.cos(f);
  return out.set(r * Math.cos(turn), r * Math.sin(turn), -h * 1.15 * k * Math.sin(f));
}
function grid(nu, nv, at) {
  const position = new Float32Array((nu + 1) * (nv + 1) * 3), index = [], v = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) at(i / nu, j / nv, v).toArray(position, (i * (nv + 1) + j) * 3);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
// El fondo de cada cámara, más oscuro: ahí es donde la luz no llega.
function deep(geometry, nu, nv, dark) {
  const tone = new Float32Array((nu + 1) * (nv + 1) * 3), c = new THREE.Color();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const pit = Math.sin((Math.PI * j) / nv) ** 1.5, near = Math.max(0, 1 - Math.min(i, nu - i) / (nu * 0.3));
    c.setRGB(1, 1, 1).lerp(new THREE.Color('#8A3A1C'), dark * pit * (0.45 + 0.55 * near)).toArray(tone, (i * (nv + 1) + j) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(tone, 3));
  return geometry;
}
const wall = (a, b, dark = 0) => {
  const n = Math.max(8, Math.round((b - a) / 0.05)), g = grid(n, 26, (u, v, o) => point(a + (b - a) * u, Math.PI * v, 1, o));
  return dark ? deep(g, n, 26, dark) : g;
};
const septum = (a) => grid(10, 22, (u, v, o) => point(a, Math.PI * v, u, o));
// El canto de la pared, lo que dibuja el logo.
const rim = (path, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), path.length * 3, r, 8);
const edge = (a, r) => rim(Array.from({ length: 15 }, (_, i) => point(a, i < 7.5 ? 0 : Math.PI, Math.abs(1 - i / 7))), r);
const along = (a, b, f, r) => { const n = Math.max(11, Math.ceil((b - a) / 0.09)); return rim(Array.from({ length: n + 1 }, (_, i) => point(a + ((b - a) * i) / n, f)), r); };

export function createShell(box, { notes, current, calm, onPick }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = THREE.CustomToneMapping; // el de studio.js
  renderer.toneMappingExposure = 0.94;
  box.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100), shell = new THREE.Group(), tilt = new THREE.Group();
  tilt.add(shell);
  scene.environment = softboxes(renderer);
  scene.environmentIntensity = 0.75;
  scene.add(tilt, new THREE.HemisphereLight('#FFF1E4', '#1B5A4B', 0.7));
  const sun = new THREE.DirectionalLight('#FFF1E4', 2.6), back = new THREE.DirectionalLight('#FF9A62', 2.2);
  sun.position.set(-3, 4, 6);
  back.position.set(5, -3, -4);
  scene.add(sun, back);
  const glow = new THREE.PointLight('#FFD9B8', 0, 0, 1.4);
  shell.add(glow);

  const paint = (color, extra) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.18, vertexColors: Boolean(extra?.shaded), side: THREE.DoubleSide, iridescence: 0.5, iridescenceIOR: 1.5, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420, sheen: 0.4, sheenColor: new THREE.Color('#FFF1E4'), ...Object.fromEntries(Object.entries(extra ?? {}).filter(([k]) => k !== 'shaded')) });
  const bone = paint('#FFF1E4', { iridescence: 0.1 }), first = BORN * STEP, picks = [];
  shell.add(new THREE.Mesh(wall(-4.2 * Math.PI, 0), paint('#D97F4C')));
  for (let a = -4.2 * Math.PI; a < 0; a += STEP) shell.add(new THREE.Mesh(edge(a, 0.012 * R(a)), bone));
  const closed = Math.max(0, notes.length - 1);
  const addWall = (from, to, r) => { for (const f of [0, Math.PI]) shell.add(new THREE.Mesh(along(from, to, f, r), bone)); };
  function chamber(a, note) {
    const mesh = new THREE.Mesh(wall(a, a + STEP, 0.75), paint(note ? '#FFA36E' : '#E08A56', { shaded: true }));
    mesh.userData.note = note;
    shell.add(mesh, new THREE.Mesh(septum(a), paint('#EE8F58')), new THREE.Mesh(edge(a, 0.013 * R(a)), bone));
    addWall(a, a + STEP, 0.013 * R(a));
    if (note) picks.push(mesh);
  }
  addWall(-4.2 * Math.PI, 0, 0.004);
  for (let k = 0; k < BORN; k++) chamber(k * STEP);
  for (let k = 0; k < closed; k++) chamber(first + k * STEP, notes[k]);

  // La última cámara crece delante de ti.
  const start = first + closed * STEP, end = start + OPEN * STEP;
  const mouth = new THREE.Group(), living = paint('#FFF1E4', { emissive: '#FFB68A', emissiveIntensity: 0.12, iridescence: 0.9 });
  shell.add(mouth, new THREE.Mesh(septum(start), paint('#EE8F58')), new THREE.Mesh(edge(start, 0.013 * R(start)), bone));
  function grow(k) {
    const to = start + Math.max(0.02, k) * (end - start), r = 0.013 * R(start);
    mouth.traverse((o) => o.geometry?.dispose());
    mouth.clear();
    const open = new THREE.Mesh(wall(start, to), living);
    open.userData.note = notes.at(-1);
    mouth.add(open, new THREE.Mesh(along(start, to, 0, r), bone), new THREE.Mesh(along(start, to, Math.PI, r), bone),
      new THREE.Mesh(rim(Array.from({ length: 15 }, (_, i) => point(to, (Math.PI * i) / 14)), r), bone));
    picks[closed] = open;
    // Se normaliza el tamaño y se gira para que la boca quede siempre arriba a la derecha: la concha parece rodar al crecer.
    shell.scale.setScalar(1 / R(to));
    shell.rotation.z = 0.42 - to;
    glow.position.copy(point((start + to) / 2, Math.PI / 2, 0.2)).setZ(R(to) * 0.35);
    glow.intensity = 0.5 * k;
  }

  let frame, last, clock = 0, born = calm ? 1 : 0, inside = 0, going = false, arrived, hover, seen = true;
  const aim = { x: 0, y: 0 }, ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const center = new THREE.Vector3(), target = new THREE.Vector3(), eye = new THREE.Vector3();
  function size() {
    const { clientWidth: w, clientHeight: h } = box;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw(0);
  }
  function draw(dt) {
    clock += dt;
    if (born < 1 || dt === 0) { born = Math.min(1, born + dt / 2.2); grow(ease(born)); }
    if (going) inside = Math.min(1, inside + dt / 1.5);
    const k = smooth(inside), sway = calm ? 0 : 1;
    tilt.rotation.y += ((aim.x * 0.32 + Math.sin(clock * 0.35) * 0.09) * sway * (1 - k) - tilt.rotation.y) * Math.min(1, dt * 4 || 1);
    tilt.rotation.x += ((aim.y * 0.22 + Math.sin(clock * 0.27) * 0.05) * sway * (1 - k) - tilt.rotation.x) * Math.min(1, dt * 4 || 1);
    tilt.updateMatrixWorld(true);
    const far = 3.75 * Math.max(1, 1.12 / camera.aspect);
    point((start + end) / 2, Math.PI / 2, 0.75, center).applyMatrix4(shell.matrixWorld);
    target.set(0.13, 0.05, 0).lerp(center, k);
    eye.set(0.13, 0.05, far).lerp(center.setZ(center.z + 0.04), k);
    camera.position.copy(eye);
    camera.lookAt(target.x, target.y, target.z - 0.2 * k);
    if (born === 1) glow.intensity = 0.5 + (calm ? 0 : Math.sin(clock * 1.6) * 0.12) + k;
    renderer.render(scene, camera);
    if (inside === 1 && arrived) { arrived(); arrived = null; }
  }
  function loop(now) {
    frame = seen ? requestAnimationFrame(loop) : 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.001;
    last = now;
    draw(dt);
  }
  function under(event) {
    const b = renderer.domElement.getBoundingClientRect();
    mouse.set(((event.clientX - b.left) / b.width) * 2 - 1, 1 - ((event.clientY - b.top) / b.height) * 2);
    ray.setFromCamera(mouse, camera);
    return ray.intersectObjects(picks.filter(Boolean))[0]?.object;
  }
  function mark(note) {
    if (hover?.userData.note === note) return;
    if (hover) hover.material.emissive.set(hover.material === living ? '#FFB68A' : '#000'), hover.material.emissiveIntensity = hover.material === living ? 0.12 : 1;
    hover = note && picks.find((m) => m?.userData.note === note);
    if (hover) hover.material.emissive.set('#FF7A45'), hover.material.emissiveIntensity = 0.35;
  }
  addEventListener('pointermove', (e) => {
    aim.x = (e.clientX / innerWidth) * 2 - 1;
    aim.y = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });
  renderer.domElement.addEventListener('pointermove', (e) => { const m = under(e); mark(m?.userData.note); box.style.cursor = m ? 'pointer' : ''; onPick(m?.userData.note, false); });
  renderer.domElement.addEventListener('pointerleave', () => { mark(); onPick(undefined, false); });
  renderer.domElement.addEventListener('click', (e) => { const m = under(e); if (m?.userData.note) onPick(m.userData.note, true); });
  new ResizeObserver(size).observe(box);
  size();
  if (current && current !== notes.at(-1)) mark(current);
  frame = requestAnimationFrame(loop);
  return {
    mark,
    enter: () => new Promise((done) => { if (calm) return done(); arrived = done; born = Math.max(born, 0.999); going = true; }),
    leave() { going = false; inside = 0; },
    visible(value) { if (value === seen) return; seen = value; last = 0; if (seen && !frame) frame = requestAnimationFrame(loop); },
  };
}
