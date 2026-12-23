// El plató: luz de estudio con reflejos, fondo sin horizonte, sombras de contacto y acabado de imagen.
import * as THREE from 'three';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from './vendor/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from './vendor/jsm/postprocessing/ShaderPass.js';
import { N8AOPass } from './vendor/N8AO.js';

// Como el «neutral» de Khronos (los colores de la marca salen tal cual y solo se comprimen los brillos),
// pero sin su recorte de negros, que volvía azulados los verdes oscuros.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < .72) return color;
    float d = .28, next = 1. - d * d / (peak + d - .72);
    color *= next / peak;
    return mix(color, vec3(next), 1. - 1. / (.12 * (peak - next) + 1.));
  }`);

// Paneles de luz alrededor de la escena, como en una foto de producto: solo se ven en los reflejos.
export function softboxes(renderer) {
  const room = new THREE.Scene(), shape = new THREE.PlaneGeometry(1, 1);
  room.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#2B6152').multiplyScalar(0.75), side: THREE.BackSide })));
  const panel = (color, power, at, w, h) => {
    const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.scale.set(w, h, 1);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel('#FFF4E8', 9, [7, 13, 7], 12, 8);
  panel('#FFE3C8', 5, [-13, 5, 6], 3, 14);
  panel('#BFE6D2', 5, [9, 4, -13], 14, 4);
  panel('#FFF1E4', 2.2, [0, 3, 17], 9, 2.5);
  panel('#0B2C25', 1, [0, -12, 0], 26, 26);
  const made = new THREE.PMREMGenerator(renderer), texture = made.fromScene(room, 0.025).texture;
  made.dispose();
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return texture;
}

// Degradado en coma flotante: suave, sin escalones.
export function backdrop(center = '#1E5A4A', edge = '#0B2F27') {
  const n = 96, data = new Float32Array(n * n * 4), a = new THREE.Color(center), b = new THREE.Color(edge), c = new THREE.Color();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot((x / (n - 1) - 0.56) * 1.25, (y / (n - 1) - 0.5) * 1.05), k = Math.min(1, d / 0.82);
    c.lerpColors(a, b, k * k * (3 - 2 * k)).toArray(data, (y * n + x) * 4);
    data[(y * n + x) * 4 + 3] = 1;
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const grain = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() { gl_FragColor = texture2D(tDiffuse, vUv); gl_FragColor.rgb += (h(gl_FragCoord.xy) - .5) * .012; }`,
};

export function finish(renderer, scene, camera) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const ao = new N8AOPass(scene, camera, 1, 1);
  Object.assign(ao.configuration, { aoRadius: 1.1, distanceFalloff: 0.8, intensity: 2.6, gammaCorrection: false, aoSamples: 16, denoiseSamples: 8, denoiseRadius: 10 });
  ao.configuration.color = new THREE.Color('#04201A');
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.5, 1.7), smaa = new SMAAPass();
  for (const pass of [ao, bloom, new OutputPass(), smaa, new ShaderPass(grain)]) composer.addPass(pass);
  // Si el equipo no llega a ~45 fps, se baja un escalón: primero nitidez, luego sombras de contacto y brillo.
  let level = 0, sum = 0, count = 0, ratio = 1, w = 1, h = 1;
  const steps = [() => { ratio = Math.min(ratio, 1.25); }, () => { ao.configuration.halfRes = true; bloom.enabled = false; }, () => { ratio = Math.min(ratio, 1); ao.configuration.aoSamples = 8; }];
  const fit = () => { renderer.setPixelRatio(ratio); renderer.setSize(w, h); composer.setPixelRatio(ratio); composer.setSize(w, h); };
  return {
    render: () => composer.render(),
    size(width, height) { w = width; h = height; ratio = Math.min(devicePixelRatio, level ? 1.25 : 2); fit(); },
    pace(dt) {
      if (!dt || dt > 0.2) return;
      sum += dt;
      if (++count < 50) return;
      if (sum / count > 0.0225 && level < steps.length) { steps[level++](); fit(); }
      sum = count = 0;
    },
  };
}
