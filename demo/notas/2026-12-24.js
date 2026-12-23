export default function build({ THREE, kit, colors }) {
  const C = colors, PI = Math.PI, TAU = 2 * PI, R = kit.ramp, lerp = kit.lerp, STEEL = '#D9DEDA', LN = Math.LN10;
  const put = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  const grp = (...k) => { const g = new THREE.Group(); k.forEach(o => g.add(o)); return kit.add(g); };
  kit.add(kit.floor(0, 40));
  const RR = 0.065, A = 0.6 + RR, PIT = 0.18, Y0 = 0.9, XB = 3.95, DT = 0.8, NT = 21, RISE = 0.08;
  const PX = 2.4, PZ = -2.8, AP = 0.135, PP = 0.08, PY = 0.55, SX = 0.6, RT = 0.35, CX = -3.6, CZ = -2.4;
  const v = Array.from({ length: 10 }, () => new THREE.Vector3()), Z = new THREE.Vector3();
  const seg = (out, a, b, st) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / st)); for (let k = 1; k <= n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n), lerp(a[2], b[2], k / n)]); };
  const hel = (s, a, pit, y0) => [a * Math.cos(PI / 2 + s), y0 + pit * s / TAU, a * Math.sin(PI / 2 + s)];
  const tg = s => [-Math.sin(PI / 2 + s), 0, Math.cos(PI / 2 + s)];
  function wrap(th, a, pit, y0, inP, outLen, o, rise) {
    const pts = [inP.slice()], e = hel(th, a, pit, y0), t = tg(th);
    seg(pts, inP, hel(0, a, pit, y0), 0.25);
    if (th > 0.02) { const n = Math.ceil(th / 0.12); for (let k = 1; k <= n; k++) pts.push(hel(th * k / n, a, pit, y0)); }
    const end = [e[0] + t[0] * outLen, e[1] + rise * outLen, e[2] + t[2] * outLen];
    seg(pts, pts[pts.length - 1], end, 0.25);
    return { pts: pts.map(q => [q[0] + o[0], q[1], q[2] + o[2]]), e, t, end };
  }
  const prof = [[0.001, 0.2], [0.98, 0.2], [0.98, 0.32], [0.64, 0.32], [0.6, 0.42], [0.6, 2.0], [0.68, 2.08], [0.84, 2.16], [0.86, 2.28], [0.72, 2.37], [0.001, 2.39]].map(([r, y]) => new THREE.Vector2(r, y));
  const post = kit.mesh(new THREE.LatheGeometry(prof, 64), C.moss, { finish: 'gloss' });
  const cap = put(kit.cylinder(0.45, 0.06, STEEL, { finish: 'metal' }), 0, 2.4, 0);
  const dock = grp(put(kit.cylinder(1.4, 0.2, C.ink, { finish: 'metal', rough: 0.5 }), 0, 0.1, 0), post, cap,
    ...[0, 1, 2, 3, 4, 5].map(i => { const b = kit.bolt(0.07), a = i * PI / 3 + 0.3; b.rotation.x = -PI / 2; return put(b, 0.82 * Math.cos(a), 0.32, 0.82 * Math.sin(a)); }));
  const eye = kit.bolt(0.1); eye.rotation.y = -PI / 2;
  const mastBar = put(kit.box(0.05, 0.05, 0.6, STEEL, { finish: 'metal' }), 5.1, 3.1, A);
  const hull = grp(put(kit.extrude([[4.3, 0.5], [7.3, 0.5], [7.65, 0.95], [7.75, 2.3], [3.5, 2.3], [3.72, 1.55], [4.0, 0.9]], 1.3, C.cream, { finish: 'gloss' }), 0, 0, A),
    put(kit.box(4.3, 0.1, 1.42, C.moss, { finish: 'satin' }), 5.63, 2.35, A),
    put(kit.box(1.5, 0.62, 1.0, C.mint, { finish: 'gloss' }), 6.3, 2.71, A), put(kit.box(1.3, 0.14, 1.04, C.ink, { finish: 'gloss' }), 6.3, 2.8, A),
    put(kit.box(1.7, 0.07, 1.16, C.moss, { finish: 'satin' }), 6.3, 3.055, A),
    put(kit.cylinder(0.17, 0.55, C.sand, { finish: 'gloss' }), 6.65, 3.36, A), put(kit.cylinder(0.18, 0.1, C.moss, { finish: 'satin' }), 6.65, 3.5, A),
    put(kit.cylinder(0.035, 0.9, STEEL, { finish: 'metal' }), 5.1, 2.85, A), mastBar,
    put(kit.box(3.68, 0.08, 1.36, C.moss, { finish: 'satin' }), 5.8, 1.2, A),
    ...[4.7, 5.3, 5.9, 6.5].map(x => put(kit.disc(0.1, 0.08, C.ink, { finish: 'metal' }), x, 1.75, A + 0.67)),
    ...[4.9, 6.8].map(x => { const c = kit.extrude([[-0.85, 0], [0.85, 0], [0.68, 0.5], [-0.68, 0.5]], 0.34, C.moss, { finish: 'satin' }); c.rotation.y = PI / 2; return put(c, x, 0, A); }),
    put(eye, 4.0, Y0, A));
  const rope = kit.add(kit.tube([[0, 1, 0], [1, 1, 0]], RR, C.shell, { finish: 'satin' }));
  const tA = Array.from({ length: NT }, () => kit.add(kit.arrow(C.sand, 0.03)));
  const tV = tA.map(() => [new THREE.Vector3(), new THREE.Vector3()]);
  const handPost = grp(put(kit.cylinder(0.28, 0.08, C.ink, { finish: 'rubber' }), 0, 0.04, 0), put(kit.cylinder(0.06, 2.0, STEEL, { finish: 'metal' }), 0, 1.08, 0));
  const collar = kit.add(kit.cylinder(0.1, 0.14, C.sand, { finish: 'gloss' }));
  const spr = kit.add(kit.spring(0.08, 0.018, 9, C.mint, { finish: 'metal' }));
  const aLoad = kit.add(kit.arrow(C.ember, 0.08)), aHand = kit.add(kit.arrow(C.mint, 0.05));
  const slice = kit.add(kit.tube([[0, 0, 0], [1, 0, 0]], RR + 0.016, C.ember, { emissive: 0.3 }));
  const wm = kit.mesh(new THREE.CircleGeometry(A, 16, -DT / 2, DT), C.sand, { double: true, opacity: 0.8 }); wm.rotation.x = -PI / 2;
  const wedge = grp(wm), rad = [0, 1].map(() => kit.add(kit.line([[0, 0, 0], [1, 0, 0]], C.sand, 1)));
  const aT = kit.add(kit.arrow(C.cream, 0.055)), aT2 = kit.add(kit.arrow(C.cream, 0.06)), aN = kit.add(kit.arrow(C.mint, 0.055)), aFr = kit.add(kit.arrow(C.sand, 0.045));
  const chart = grp(put(kit.box(3.6, 0.12, 0.9, C.ink, { finish: 'metal', rough: 0.5 }), 0, 0.06, 0), put(kit.box(3.6, 2.6, 0.06, C.moss, { finish: 'matte' }), 0, 1.42, -0.4));
  chart.position.set(CX, 0, CZ);
  const grid = [1, 2, 3, 4, 5, 6, 7].map(() => { const l = kit.line([[-1.75, 0, -0.36], [1.75, 0, -0.36]], C.mint, 0.5); chart.add(l); return l; });
  const TT = [0.5, 1, 2, 3, 5];
  const bars = TT.map(n => { const b = kit.box(0.24, 1, 0.24, C.mint, { finish: 'gloss', round: 0.03 }); chart.add(b); b.position.x = -1.5 + n * SX; return b; });
  const rod = kit.cylinder(0.035, 1, C.ember, { finish: 'gloss', emissive: 0.3, round: 0.01 }); chart.add(rod);
  const pencil = grp(put(kit.cylinder(0.7, 0.14, C.ink, { finish: 'metal', rough: 0.5 }), 0, 0.07, 0), put(kit.cylinder(0.22, 0.12, STEEL, { finish: 'metal' }), 0, 0.2, 0),
    put(kit.cylinder(0.1, 1.3, C.sand, { finish: 'gloss' }), 0, 0.79, 0), put(kit.cone(0.1, 0.2, C.cream, { finish: 'matte' }), 0, 1.54, 0));
  pencil.position.set(PX, 0, PZ);
  const prope = kit.add(kit.tube([[0, 1, 0], [1, 1, 0]], 0.035, C.shell, { finish: 'satin' }));
  const pA = kit.add(kit.arrow(C.ember, 0.05)), pH = kit.add(kit.arrow(C.mint, 0.04));
  function route(x0) {
    const q = [[x0, 0.6, 0]], go = (x, y) => seg(q, q[q.length - 1], [x, y, 0], 0.15);
    const arc = (cx, cy, a0, a1) => { for (let k = 1; k <= 8; k++) { const a = lerp(a0, a1, k / 8); go(cx + RT * Math.cos(a), cy + RT * Math.sin(a)); } };
    go(-0.35, 0.6); arc(-0.35, 0.6 + RT, -PI / 2, 0); go(0, 2.2); arc(RT, 2.2, PI, PI / 2); go(1.45, 2.2 + RT); arc(1.45, 2.2, PI / 2, 0);
    return q;
  }
  const rig = grp(put(kit.box(6.4, 0.2, 1.8, C.ink, { finish: 'metal', rough: 0.5 }), 0.35, 0.1, 0),
    put(kit.box(1.0, 0.8, 0.7, C.moss, { finish: 'gloss' }), -2.2, 0.6, -0.45), put(kit.disc(0.06, 0.2, STEEL, { finish: 'metal' }), -2.2, 0.44, -0.06),
    put(kit.pulley(0.16, 0.12, C.cream), -2.2, 0.44, 0), put(kit.box(0.14, 0.55, 0.32, C.moss, { finish: 'gloss' }), -1.6, 0.475, 0),
    put(kit.box(0.5, 2.5, 0.4, C.moss, { finish: 'gloss' }), 0.25, 1.45, -0.28), put(kit.box(2.3, 0.3, 0.7, C.moss, { finish: 'gloss' }), 1.1, 2.85, -0.13),
    ...[-0.19, 0.19].map(z => { const k = kit.link(0.4, 0.1, 0.1, 0.05, STEEL, { finish: 'metal' }); k.rotation.z = -PI / 2; return put(k, 2.05, 2.85, z); }));
  const sheathG = new THREE.Group(), pulG = new THREE.Group(); rig.add(sheathG, pulG);
  sheathG.add(kit.tube(route(-1.6), 0.07, C.mint, { finish: 'satin' }), put(kit.cylinder(0.095, 0.12, STEEL, { finish: 'metal' }), 1.8, 2.16, 0),
    put(kit.box(0.24, 0.1, 0.17, C.cream, { finish: 'gloss' }), 0, 1.6, -0.01), put(kit.box(0.1, 0.2, 0.17, C.cream, { finish: 'gloss' }), 0.9, 2.61, -0.01));
  [[-0.35, 0.95], [RT, 2.2], [1.45, 2.2]].forEach(([x, y]) => pulG.add(put(kit.pulley(RT, 0.14, C.cream), x, y, 0), put(kit.disc(0.05, 0.22, STEEL, { finish: 'metal' }), x, y, -0.03), put(kit.bolt(0.06), x, y, 0.09)));
  [[0.25, 0.95, PI], [1.45, 2.8, -PI / 2]].forEach(([x, y, r]) => { const b = kit.link(0.6, 0.09, 0.09, 0.06, STEEL, { finish: 'metal' }); b.rotation.z = r; pulG.add(put(b, x, y, -0.12)); });
  const LF = [0.75, 0.6, 0.45], PZS = [0.12, 0.065, 0.12];
  const ph = LF.map((l, i) => {
    const g = new THREE.Group();
    [-PZS[i], PZS[i]].forEach(z => g.add(put(kit.link(l, 0.13, 0.11, 0.05, C.shell, { finish: 'satin', window: true, pin: 0.05 }), 0, 0, z)));
    g.add(put(kit.box(l - 0.3, 0.08, 0.22, C.mint, { finish: 'rubber' }), l / 2, -0.17, 0), put(kit.disc(0.05, i ? 0.3 : 0.44, STEEL, { finish: 'metal' }), 0, 0, 0));
    if (i === 2) g.add(put(kit.disc(0.11, 0.24, C.mint, { finish: 'rubber' }), l, 0, 0));
    rig.add(g); return g;
  });
  const tendon = kit.tube([[0, 0, 0], [1, 0, 0]], 0.03, C.shell, { finish: 'satin' }); rig.add(tendon);
  const fA = [0, 1, 2, 3].map(() => kit.add(kit.arrow(C.cream, 0.05)));
  const fb = [C.cream, C.sand, C.sand, C.ember].map((c, i) => { const b = kit.box(0.22, 1, 0.22, c, { finish: 'gloss', emissive: i === 3 ? 0.3 : 0 }); rig.add(b); b.position.set(2.45 + i * 0.3, 0, 0.5); return b; });
  const all = [], lab = (s, c = C.cream) => { const l = kit.label(s, { color: c }); all.push(l); return l; };
  const txt = (l, s) => { if (l._s !== s) { l._s = s; l.set(s); } };
  const lLoad = lab('barco', C.ember), lHand = lab('mano', C.mint), lFac = lab('factor'), lT = lab('T'), lTd = lab('T + dT');
  const lN = lab('empuje del poste', C.mint), lFr = lab('rozamiento', C.sand), lDth = lab('dθ', C.sand), lCur = lab('vueltas', C.ember), lLog = lab('escala logarítmica', C.mint);
  const lPen = lab('lápiz', C.sand), lBol = lab('bolardo'), lMu = lab('μ'), lServo = lab('servo'), lDedo = lab('dedo', C.ember), lMode = lab('vaina', C.mint);
  const dots3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sig = x => { if (x < 1000) return String(Math.round(x)); const e = Math.pow(10, Math.floor(Math.log10(x)) - 2); return dots3(Math.round(Math.round(x / e) * e)); };
  const fm = x => x.toFixed(x < 0.05 ? 3 : 2).replace('.', ','), fmtF = f => f < 10 ? f.toFixed(2).replace('.', ',') : f < 100 ? f.toFixed(1).replace('.', ',') : sig(f);
  const vt = x => { const r = Math.round(x * 100) / 100; return `${String(r).replace('.', ',')} ${r === 1 ? 'vuelta' : 'vueltas'}`; };
  const lenF = f => Math.min(2.3, 0.35 + 0.55 * Math.log10(f));
  let rk = '', sk = '', pk = '', fk = '', tipP = [1.3, 1.4, 0];

  return {
    note: 'Real: ecuación del cabrestante, carga = mano · e^(μθ), y pérdida e^(−μθ) en la vaina, calculadas en cada fotograma. Simplificado: cuerda sin rigidez, flechas en escala logarítmica, poleas con μ ≈ 0,015.',
    params: [
      { id: 'n', label: 'Vueltas de cuerda', min: 0, max: 5, value: 3, step: 0.05, unit: '' },
      { id: 'mu', label: 'Rozamiento μ', min: 0.05, max: 0.5, value: 0.25, step: 0.01, unit: '' }
    ],
    beats: [
      { camera: [4.4, 3.8, 13.2], look: [2.7, 1.9, 0] },
      { camera: [-2.6, 7.2, 6.6], look: [-0.2, 1.2, 0.4] },
      { camera: [-3.2, 4.2, 10.6], look: [-1.4, 1.4, -1.0] },
      { camera: [-2.2, 4.6, 9.6], look: [1.1, 1.1, -1.0] },
      { camera: [2.4, 3.3, 10.2], look: [0.6, 1.5, 0] }
    ],
    update({ beat, p, params }) {
      const n = beat === 2 ? params.n * R(p, 0.05, 0.85) : params.n;
      const mu = beat === 3 ? lerp(params.mu, Math.min(0.6, params.mu + 0.2), R(p, 0.55, 0.9)) : params.mu;
      const th = n * TAU, fac = Math.exp(mu * th), bol = beat < 4 ? 1 : 0, F = fmtF(fac), HX = beat === 0 ? 0 : 7;
      all.forEach(l => l.show(0));
      const S = (l, s, pos, off) => { txt(l, s); l.at(pos, off); l.show(1); };
      const hide = arr => arr.forEach(a => a.set(Z, Z));
      [dock, hull, rope, handPost, collar, spr].forEach(o => kit.fade(o, bol));
      hull.position.x = HX;
      if (beat === 1) { kit.fade(post, 0.35); kit.fade(cap, 0.35); }
      const W = wrap(th, A, PIT, Y0, [XB + HX, Y0, A], 1.45, [0, 0, 0], RISE), key = th.toFixed(4) + '|' + HX;
      if (key !== rk) { rk = key; rope.setPoints(W.pts); }
      const showT = bol && (beat === 0 || beat === 2);
      tA.forEach((ar, i) => {
        const s = i * PI / 2;
        if (!showT || s > th + 1e-4) { ar.set(Z, Z); return; }
        const f = PI / 2 + s, rr = A + RR + 0.07, y = Y0 + PIT * s / TAU, u = th > 0 ? 1 - s / th : 0;
        let L = Math.min(0.9, 0.14 + 0.2 * mu * (th - s) / LN);
        if (beat === 0) L *= R(p, 0.08 + 0.45 * u, 0.2 + 0.45 * u);
        const bx = rr * Math.cos(f), bz = rr * Math.sin(f), tx = -Math.sin(f), tz = Math.cos(f);
        ar.set(tV[i][0].set(bx, y, bz), tV[i][1].set(bx - tx * L, y, bz - tz * L));
      });
      const { e, t } = W, P = d => [e[0] + t[0] * d, e[1] + RISE * d, e[2] + t[2] * d], pp = P(2.07);
      handPost.position.set(pp[0], 0, pp[2]); collar.position.set(pp[0], pp[1], pp[2]); spr.set(P(1.45), P(1.97));
      if (beat === 0 || beat === 2 || beat === 3) {
        const L = lenF(fac), h = P(0.9);
        aLoad.set(v[0].set(1, Y0 + 0.45, A), v[1].set(1 + L, Y0 + 0.45, A));
        aHand.set(v[2].set(h[0], h[1] + 0.35, h[2]), v[3].set(h[0] + t[0] * 0.4, h[1] + 0.35, h[2] + t[2] * 0.4));
        if (beat !== 3) { S(lLoad, `barco: ${sig(100 * fac)} N`, v[1].toArray(), [30, -50]); S(lHand, 'mano: 100 N', v[3].toArray(), [-40, -50]); }
        else S(lMu, `μ = ${fm(mu)}`, [1 + L * 0.5, Y0 + 0.45, A], [30, 60]);
      } else hide([aLoad, aHand]);
      if (beat === 0) S(lFac, `${vt(n)}: ×${F}`, [0, 2.43, 0], [-60, -60]);
      [slice, wedge, ...rad].forEach(o => kit.fade(o, beat === 1 ? 1 : 0));
      if (beat === 1) {
        const base = 1.97 - PI / 2;
        let sc = base + TAU * Math.max(0, Math.floor((th - DT / 2 - 0.05 - base) / TAU));
        if (sc + DT / 2 > th - 0.05 || sc - DT / 2 < 0) sc = Math.max(th / 2, DT / 2);
        const sck = sc.toFixed(4);
        if (sck !== sk) { sk = sck; const q = []; for (let k = 0; k <= 10; k++) q.push(hel(sc - DT / 2 + DT * k / 10, A, PIT, Y0)); slice.setPoints(q); }
        const a = hel(sc - DT / 2, A, PIT, Y0), b = hel(sc + DT / 2, A, PIT, Y0), m = hel(sc, A, PIT, Y0);
        const ta = tg(sc - DT / 2), tb = tg(sc + DT / 2), tm = tg(sc), f = PI / 2 + sc, r = [Math.cos(f), 0, Math.sin(f)];
        wedge.position.y = m[1]; wedge.rotation.y = -f;
        rad[0].setPoints([[0, a[1], 0], a]); rad[1].setPoints([[0, b[1], 0], b]);
        const LT = 1.1, LTd = LT * Math.exp(mu * DT), LNn = LT * DT, LFr = mu * LNn;
        aT2.set(v[0].set(...a), v[1].set(a[0] - ta[0] * LTd, a[1], a[2] - ta[2] * LTd));
        aT.set(v[2].set(...b), v[3].set(b[0] + tb[0] * LT, b[1], b[2] + tb[2] * LT));
        const o0 = RR + 0.04;
        aN.set(v[4].set(m[0] + r[0] * o0, m[1], m[2] + r[2] * o0), v[5].set(m[0] + r[0] * (o0 + LNn), m[1], m[2] + r[2] * (o0 + LNn)));
        const fx = m[0] + r[0] * (RR + 0.14), fz = m[2] + r[2] * (RR + 0.14);
        aFr.set(v[6].set(fx + tm[0] * 0.1, m[1], fz + tm[2] * 0.1), v[7].set(fx + tm[0] * (0.1 + LFr), m[1], fz + tm[2] * (0.1 + LFr)));
        S(lTd, 'T + dT', v[1].toArray(), [50, -50]); S(lT, 'T', v[3].toArray(), [-50, -45]);
        S(lN, 'empuje del poste', v[5].toArray(), [60, 45]); S(lFr, 'rozamiento', v[7].toArray(), [-60, 50]);
        S(lDth, 'dθ', [m[0] * 0.5, m[1], m[2] * 0.5], [30, -70]);
      } else hide([aT, aT2, aN, aFr]);
      kit.fade(chart, beat === 2 ? 1 : 0);
      if (beat === 2) {
        const HSd = 2.3 / Math.max(2, mu * 5 * TAU / LN), lg = k => HSd * mu * k * TAU / LN;
        grid.forEach((l, k) => { const y = HSd * (k + 1); l.position.y = 0.12 + y; kit.fade(l, y <= 2.5 ? 0.5 : 0); });
        TT.forEach((k, i) => { const h = Math.max(0.03, lg(k)); bars[i].scale.y = h; bars[i].position.y = 0.12 + h / 2; kit.fade(bars[i], n >= k - 1e-3 ? 1 : 0.25); });
        const dx = n * SX, dy = lg(n), L = Math.hypot(dx, dy);
        rod.visible = L > 0.02; rod.position.set(-1.5 + dx / 2, 0.12 + dy / 2, 0.3); rod.rotation.z = -Math.atan2(dx, dy); rod.scale.set(1, Math.max(L, 0.001), 1);
        S(lCur, `${vt(n)}: ×${F}`, [CX - 1.5 + dx, 0.16 + dy, CZ + 0.3], [-40, -60]);
        S(lLog, 'escala logarítmica', [CX + 1.75, 2.72, CZ - 0.37], [40, -30]);
      }
      [pencil, prope].forEach(o => kit.fade(o, beat === 3 ? 1 : 0));
      if (beat === 3) {
        const PW = wrap(th, AP, PP, PY, [0.75, PY, AP], 0.75, [PX, 0, PZ], 0), pkey = th.toFixed(4);
        if (pkey !== pk) { pk = pkey; prope.setPoints(PW.pts); }
        const L = 0.6 * lenF(fac), ex = PX + PW.end[0], ez = PZ + PW.end[2];
        pA.set(v[4].set(PX + 0.8, PY, PZ + AP), v[5].set(PX + 0.8 + L, PY, PZ + AP));
        pH.set(v[6].set(ex + PW.t[0] * 0.05, PW.end[1], ez + PW.t[2] * 0.05), v[7].set(ex + PW.t[0] * 0.35, PW.end[1], ez + PW.t[2] * 0.35));
        S(lPen, `lápiz: ×${F}`, [PX, 1.64, PZ], [40, -70]);
        S(lBol, `bolardo: ×${F}`, [0, 2.43, 0], [-50, -60]);
      } else hide([pA, pH]);
      kit.fade(rig, beat === 4 ? 1 : 0);
      if (beat === 4) {
        const mode = R(p, 0.5, 0.6), muT = lerp(params.mu, 0.015, mode), Fs = [0, 1, 2, 3].map(k => Math.exp(-muT * k * PI / 2));
        kit.fade(sheathG, 1 - mode); kit.fade(pulG, mode);
        const c = 0.15 + 0.55 * Fs[3], J = [], An = [];
        let a = -PI / 2 - 0.3 * c, x = 2.05, y = 2.45;
        for (let i = 0; i < 3; i++) { J.push([x, y]); An.push(a); ph[i].position.set(x, y, 0); ph[i].rotation.z = a; x += LF[i] * Math.cos(a); y += LF[i] * Math.sin(a); a -= c; }
        const ck = c.toFixed(4);
        if (ck !== fk) {
          fk = ck; const q = route(-2.2);
          for (let i = 0; i < 3; i++) { const u = i === 2 ? 0.85 : 0.5, ai = An[i]; seg(q, q[q.length - 1], [J[i][0] + LF[i] * u * Math.cos(ai) + 0.05 * Math.sin(ai), J[i][1] + LF[i] * u * Math.sin(ai) - 0.05 * Math.cos(ai), 0], 0.12); }
          tendon.setPoints(q); tipP = q[q.length - 1];
        }
        fA[0].set(v[0].set(-0.55, 0.9, 0.35), v[1].set(-0.55 - 1.1 * Fs[0], 0.9, 0.35));
        fA[1].set(v[2].set(-0.32, 2.15, 0.35), v[3].set(-0.32, 2.15 - 1.1 * Fs[1], 0.35));
        fA[2].set(v[4].set(1.4, 2.3, 0.35), v[5].set(1.4 - 1.0 * Fs[2], 2.3, 0.35));
        const dx = 1.8 - tipP[0], dy = 2.2 - tipP[1], dl = Math.hypot(dx, dy) || 1, k3 = Math.min(0.9 * Fs[3], dl * 0.9);
        fA[3].set(v[6].set(tipP[0], tipP[1], 0.35), v[7].set(tipP[0] + dx / dl * k3, tipP[1] + dy / dl * k3, 0.35));
        fb.forEach((b, i) => { const h = 1.5 * Fs[i]; b.scale.y = h; b.position.y = 0.2 + h / 2; });
        S(lServo, 'servo: 100 %', [2.45, 1.7, 0.5], [70, -110]);
        S(lDedo, `dedo: ${Math.round(Fs[3] * 100)} %`, [3.35, 0.2 + 1.5 * Fs[3], 0.5], [60, -30]);
        S(lMode, mode > 0.5 ? 'con poleas' : 'vaina: 3 curvas', [-0.1, 0.7, 0.07], [-20, 105]);
        S(lMu, `μ = ${fm(muT)}`, [-1.6, 0.75, 0.15], [-40, -50]);
      } else hide(fA);
    }
  };
}
