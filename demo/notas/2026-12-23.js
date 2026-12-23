export default function build({ THREE, kit, colors }) {
  const C = colors, PI = Math.PI, cl = kit.clamp, lerp = kit.lerp, R = kit.ramp;
  const L = [2, 2, 1.3], W = 0.28, BX = -2.4, BY = 0.5, PHI = 0.3, LIM = [1.5, 1.65, 1.65];
  const TMAX = 9, ZF = 0.5, RC = 1, HOME = [-0.7, 0.94], FAR = [1.11, 0.96], CPL = [1, 0.9, 0.7];
  const A = (o) => { if (o && o.isObject3D && !o.parent) kit.add(o); return o; };
  const init = [[0, 0, 0], [0, 0.5, 0], [0, 1, 0]], STEEL = '#D9DEDA', FLOOR = -1.95;
  const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return A(g); };
  const put = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  A(kit.floor(FLOOR, 34));
  // Bancada: placa atornillada, soporte del dedo y motor con su carrete.
  group(put(kit.box(2.5, 0.16, 1.9, C.ink, { finish: 'metal', rough: 0.45 }), 0, FLOOR + 0.08, 0),
    put(kit.box(1.25, 1.95, 0.9, C.moss, { finish: 'gloss' }), -0.35, -0.82, 0),
    ...[-0.36, 0.36].map(z => { const m = kit.link(1.15, 0.3, 0.3, 0.12, C.moss, { finish: 'gloss' }); m.rotation.z = PI / 2; return put(m, 0, -0.65, z); }),
    ...[[-1.08, 0.78], [1.08, 0.78], [1.08, -0.78], [-1.08, -0.78]].map(([x, z]) => { const m = kit.bolt(0.09); m.rotation.x = -PI / 2; return put(m, x, FLOOR + 0.18, z); })
  ).position.set(BX, 0, 0);
  A(put(kit.disc(0.42, 0.3, STEEL, { finish: 'metal' }), BX, -0.65, 0.42));
  const spool = A(kit.pulley(0.26, 0.2, C.cream)); put(spool, BX, -0.65, ZF + 0.12);
  spool.add(put(kit.box(0.05, 0.17, 0.04, C.ink), 0, 0.12, 0.11), put(kit.bolt(0.07), 0, 0, 0.12));
  // Falanges: dos chapas aligeradas, espaciador, almohadilla de goma por la cara de agarre y ejes de acero.
  const ph = L.map((l, i) => {
    const g = group(...[-0.22, 0.22].map(z => put(kit.link(l, W, i === 2 ? W : W * 0.98, 0.1, C.shell, { finish: 'satin', window: true, pin: 0.09 }), 0, 0, z)),
      put(kit.box(l - 0.66, 0.2, 0.34, C.moss, { finish: 'rubber' }), l / 2, -0.17, 0),
      put(kit.disc(0.09, 0.74, STEEL, { finish: 'metal' }), 0, 0, 0), put(kit.bolt(0.13), 0, 0, -0.4));
    if (i === 2) g.add(put(kit.disc(W, 0.36, C.moss, { finish: 'rubber' }), l, 0, 0), put(kit.disc(0.09, 0.6, STEEL, { finish: 'metal' }), l, 0, 0));
    return g;
  });
  const pul = [0, 1, 2].map(() => { const g = group(kit.pulley(1, 0.16 / 0.3, C.cream, { finish: 'satin' })); return g; });
  const caps = [0, 1, 2].map(() => A(kit.bolt(0.1)));
  const tendon = A(kit.tube(init, 0.035, C.ember, { emissive: 0.25 }));
  const barT = group(...[0, 1, 2].map(() => kit.tube([[0, 0, 0], [0, 1, 0]], 0.055, STEEL, { finish: 'metal' })), ...[0, 1, 2, 3].map(() => kit.disc(0.1, 0.16, C.ink, { finish: 'metal' })));
  const spCol = [C.sand, C.mint, C.cream];
  const sp = spCol.map((c, i) => A(kit.spring(0.09 + i * 0.012, [0.02, 0.026, 0.032][i], 7, c, { finish: 'metal', rough: 0.32 })));
  // El objeto, sobre un pie que puede deslizarse.
  const obj = group(kit.disc(RC, 1.1, C.mint, { finish: 'gloss', round: 0.1 }), put(kit.ring(RC * 0.72, 0.025, C.cream), 0, 0, 0.55),
    put(kit.disc(0.2, 0.12, C.cream), 0, 0, 0.56), put(kit.disc(0.08, 1.7, STEEL, { finish: 'metal' }), 0, 0, -0.6),
    put(kit.cylinder(0.09, 2.85, STEEL, { finish: 'metal' }), 0, -1.42, -1.25), put(kit.cylinder(0.62, 0.12, C.ink, { finish: 'metal', rough: 0.45 }), 0, -2.84, -1.25),
    put(kit.sphere(0.15, STEEL, { finish: 'metal' }), 0, 0, -1.25));
  const arr = [0, 1, 2].map(() => A(kit.arrow(C.cream, 0.06)));
  const va = [0, 1, 2].map(() => new THREE.Vector3()), vb = [0, 1, 2].map(() => new THREE.Vector3());
  const chart = A(new THREE.Group()); chart.position.set(-6, FLOOR + 0.1, 0);
  chart.add(kit.box(2.9, 0.16, 1, C.ink, { finish: 'metal', rough: 0.45 }));
  const bars = [0, 1, 2].map(i => { const b = kit.box(0.5, 1, 0.5, spCol[i], { round: 0.05 }); b.position.x = (i - 1) * 0.85; chart.add(b); return b; });
  const tl = kit.box(2.9, 0.05, 0.8, C.ember, { emissive: 0.3, opacity: 0.78, round: 0.02 }); chart.add(tl);
  const all = [];
  const lab = (s, c = C.cream) => { const l = kit.label(s, { color: c }); all.push(l); return l; };
  const txt = (l, s) => { if (l._s !== s) { l._s = s; l.set(s); } };
  const lMotor = lab('un solo motor'), lTendon = lab('tendón único', C.ember), lSoft = lab('muelle blando', C.sand);
  const lStiff = lab('muelle rígido'), lObj = lab('objeto', C.mint), lT = lab('tensión del tendón', C.ember);
  const lB = ['umbral base', 'umbral media', 'umbral punta'].map((s, i) => lab(s, spCol[i]));
  const lFirst = lab('cede primero', C.sand), lF = [0, 1, 2].map(() => lab('F', C.cream));
  const lFollow = lab('la tensión sigue', C.ember), lMiss = lab('sin apoyo', C.sand);
  const lState = lab('en equilibrio'), lMode = lab('tendón', C.ember);
  const fmt = v => v.toFixed(1).replace('.', ',').replace('-', '−');
  const cnt = n => n === 1 ? '1 contacto' : `${n} contactos`;

  function fk(th) {
    const J = [], An = []; let a = PI / 2, x = BX, y = BY;
    for (let i = 0; i < 3; i++) { J.push([x, y]); a -= th[i]; An.push(a); x += L[i] * Math.cos(a); y += L[i] * Math.sin(a); }
    return { J, A: An, tip: [x, y] };
  }
  function clear(f, o, i) {
    const c = Math.cos(f.A[i]), s = Math.sin(f.A[i]), jx = f.J[i][0], jy = f.J[i][1];
    const u = cl((o.x - jx) * c + (o.y - jy) * s, 0.06 * L[i], L[i]);
    const dx = jx + c * u - o.x, dy = jy + s * u - o.y, dl = Math.hypot(dx, dy) || 1;
    return { d: dl - RC - W, nx: dx / dl, ny: dy / dl, ox: o.x + RC * dx / dl, oy: o.y + RC * dy / dl };
  }
  const hits = (th, o, lk) => { const f = fk(th); for (let i = lk + 1; i < 3; i++) if (clear(f, o, i).d < 0) return true; return false; };
  const angT = (T, d, th, lk) => [0, 1, 2].map(i => i <= lk ? th[i] : cl(T * d.r[i] / d.k[i] - PHI, 0, LIM[i]));
  function lockAt(th, o, lk, con) {
    const f = fk(th); let j = lk + 1, bd = 1e9;
    for (let i = lk + 1; i < 3; i++) { const q = clear(f, o, i).d; if (q < bd) { bd = q; j = i; } }
    con[j] = true; return j;
  }
  function solveT(Tend, o, d) {
    let th = [0, 0, 0], lk = -1, prev = 0; const con = [false, false, false], N = 120;
    for (let s = 1; s <= N && lk < 2; s++) {
      const T = Tend * s / N, c = angT(T, d, th, lk);
      if (!hits(c, o, lk)) { th = c; prev = T; continue; }
      let lo = prev, hi = T;
      for (let b = 0; b < 10; b++) { const m = (lo + hi) / 2; if (hits(angT(m, d, th, lk), o, lk)) hi = m; else lo = m; }
      th = angT(lo, d, th, lk); lk = lockAt(th, o, lk, con); prev = lo; s--;
    }
    return { th, con, lk };
  }
  function solveBar(qEnd, o) {
    const con = [false, false, false], ang = q => CPL.map((c, i) => Math.min(c * q, LIM[i])), N = 60; let prev = 0;
    for (let s = 1; s <= N; s++) {
      const q = qEnd * s / N; if (!hits(ang(q), o, -1)) { prev = q; continue; }
      let lo = prev, hi = q;
      for (let b = 0; b < 10; b++) { const m = (lo + hi) / 2; if (hits(ang(m), o, -1)) hi = m; else lo = m; }
      const th = ang(lo); lockAt(th, o, -1, con); return { th, con, lk: 2 };
    }
    return { th: ang(qEnd), con, lk: -1 };
  }
  function forces(sol, o, T, d, bar) {
    const f = fk(sol.th), F = [0, 0, 0], cp = [null, null, null]; let last = -1, nc = 0;
    for (let j = 0; j < 3; j++) if (sol.con[j]) { const q = clear(f, o, j); cp[j] = { x: q.ox, y: q.oy, nx: q.nx, ny: q.ny }; last = j; nc++; }
    const m = (i, j) => (cp[j].x - f.J[i][0]) * cp[j].ny - (cp[j].y - f.J[i][1]) * cp[j].nx;
    let ok = nc > 0, miss = -1;
    if (bar) {
      if (last >= 0) { let lev = 0; for (let i = 0; i <= last; i++) lev += CPL[i] * m(i, last); if (lev > 0.05) F[last] = T / lev; else ok = false; }
      return { F, cp, ok, miss, nc };
    }
    for (let i = 2; i >= 0; i--) {
      let rhs = T * d.r[i] - d.k[i] * (sol.th[i] + PHI);
      for (let j = i + 1; j < 3; j++) if (cp[j]) rhs -= F[j] * m(i, j);
      if (cp[i]) { const mi = m(i, i); F[i] = rhs / Math.max(mi, 0.05); if (F[i] < 0 || mi < 0.05) ok = false; }
      else if (i < last && !(sol.th[i] > LIM[i] - 0.01 && rhs > 0) && Math.abs(rhs) > 0.1 * T * d.r[i]) { ok = false; if (miss < 0) miss = i; }
    }
    return { F, cp, ok, miss, nc };
  }

  return {
    note: 'Real: equilibrio cuasiestático de un tendón con muelles precargados y fuerzas de contacto sin fricción (unidades arbitrarias). Simplificado: cada falange se detiene al tocar, sin inercia; el objeto está fijo hasta perder el equilibrio.',
    params: [
      { id: 'k', label: 'Rigidez muelle base', min: 0.4, max: 3, value: 1, step: 0.05, unit: '×' },
      { id: 'r', label: 'Radio polea punta', min: 0.5, max: 1.6, value: 1, step: 0.05, unit: '×' }
    ],
    beats: [
      { camera: [1.8, 3.4, 16.5], look: [-1.1, 1.9, 0] },
      { camera: [-1.2, 3.4, 16.5], look: [-3.3, 1.8, 0] },
      { camera: [2.8, 3, 11.5], look: [-0.9, 0.9, 0] },
      { camera: [4.6, 3.4, 14.5], look: [0.6, 0.8, 0] },
      { camera: [-3.6, 3.6, 16], look: [-1, 1.9, 0] }
    ],
    update({ beat, p, params }) {
      const d = { k: [params.k, 2.4, 3], r: [1.1, 0.85, 0.7 * params.r] };
      const thr = d.k.map((k, i) => k * PHI / d.r[i]), srt = [...thr].sort((a, b) => a - b);
      const T1 = lerp(srt[0], srt[1], 0.75), o = { x: HOME[0], y: HOME[1] };
      let T = 0, sol = null, barA = 0, fShow = beat > 0 ? 1 : 0, esc = 0, unstable = false, isBar = false;
      if (beat === 1) T = T1 * kit.ease(p);
      else if (beat === 2) T = lerp(T1, TMAX, R(p, 0, 0.85));
      else if (beat === 3) {
        const k = R(p, 0.08, 0.3); o.x = lerp(HOME[0], FAR[0], k); o.y = lerp(HOME[1], FAR[1], k);
        T = p < 0.3 ? TMAX * (1 - R(p, 0, 0.2)) : TMAX * R(p, 0.3, 0.65);
        const oF = { x: FAR[0], y: FAR[1] };
        unstable = !forces(solveT(TMAX, oF, d), oF, TMAX, d, false).ok;
        fShow = R(p, 0.3, 0.4) * (unstable ? 1 - R(p, 0.7, 0.75) : 1);
      } else if (beat === 4) {
        T = TMAX * R(p, 0, 0.35); barA = R(p, 0.45, 0.55);
        if (p >= 0.45 && p < 0.55) { const s = solveT(TMAX, o, d); sol = { th: s.th.map(v => v * (1 - barA)), con: [false, false, false], lk: -1 }; fShow = 0; }
        else if (p >= 0.55) { isBar = true; T = TMAX; sol = solveBar(1.5 * R(p, 0.55, 0.85), o); fShow = R(p, 0.85, 0.95); }
        else fShow = R(p, 0.15, 0.25) * (1 - R(p, 0.38, 0.44));
      }
      if (!sol) sol = solveT(T, o, d);
      const fr = forces(sol, o, T, d, isBar), con = sol.con;
      if (beat === 3 && unstable && p > 0.7) {
        esc = R(p, 0.7, 0.95); const fp = angT(TMAX, d, [0, 0, 0], -1);
        sol = { th: sol.th.map((v, i) => lerp(v, fp[i], esc)), con, lk: 2 };
        const e = R(p, 0.7, 0.88) * 3.2; o.x += e;
      }
      const f = fk(sol.th);
      const dir = f.A.map(a => [Math.cos(a), Math.sin(a)]), nr = f.A.map(a => [Math.sin(a), -Math.cos(a)]);
      for (let i = 0; i < 3; i++) {
        const [jx, jy] = f.J[i], pr = 0.3 * d.r[i];
        ph[i].position.set(jx, jy, 0); ph[i].rotation.z = f.A[i];
        pul[i].position.set(jx, jy, ZF - 0.05); pul[i].scale.set(pr, pr, 0.3); pul[i].rotation.z = f.A[i];
        caps[i].position.set(jx, jy, ZF + 0.07);
      }
      obj.position.set(o.x, o.y, 0);
      // El hilo abraza cada polea: arcos de verdad entre tramos rectos.
      const tp = [];
      const push = (x, y) => {
        const q = tp[tp.length - 1], n = q ? Math.min(12, Math.ceil(Math.hypot(q[0] - x, q[1] - y) / 0.12)) : 1;
        for (let k = 1; k <= n; k++) tp.push(q ? [lerp(q[0], x, k / n), lerp(q[1], y, k / n), ZF - 0.05] : [x, y, ZF + 0.1]);
      };
      push(BX + 0.26, -0.65);
      let na = 0;
      for (let i = 0; i < 3; i++) {
        const pr = 0.3 * d.r[i] + 0.03, [jx, jy] = f.J[i], nb = f.A[i] - PI / 2;
        for (let k = 0; k <= 6; k++) { const a = lerp(na, nb, k / 6); push(jx + pr * Math.cos(a), jy + pr * Math.sin(a)); }
        na = nb;
      }
      push(f.J[2][0] + dir[2][0] * 1.0 + nr[2][0] * 0.1, f.J[2][1] + dir[2][1] * 1.0 + nr[2][1] * 0.1);
      tendon.setPoints(tp); kit.fade(tendon, 1 - barA);
      const bp = [[BX - 0.62, 0.1, ZF]];
      for (let i = 0; i < 3; i++) bp.push([f.J[i][0] + dir[i][0] * L[i] * 0.55 - nr[i][0] * 0.42, f.J[i][1] + dir[i][1] * L[i] * 0.55 - nr[i][1] * 0.42, ZF]);
      for (let i = 0; i < 4; i++) { if (i < 3) barT.children[i].setPoints([bp[i], bp[i + 1]]); barT.children[3 + i].position.set(...bp[i]); }
      kit.fade(barT, barA);
      spool.rotation.z = -(isBar ? sol.th[0] * 2 : d.r.reduce((s, r, i) => s + r * sol.th[i], 0));
      let dp = [0, 1], npv = [1, 0]; const spc = [];
      for (let i = 0; i < 3; i++) {
        const [jx, jy] = f.J[i];
        const ax = jx - dp[0] * 0.45 - npv[0] * 0.42, ay = jy - dp[1] * 0.45 - npv[1] * 0.42;
        const bx = jx + dir[i][0] * 0.45 - nr[i][0] * 0.42, by = jy + dir[i][1] * 0.45 - nr[i][1] * 0.42;
        sp[i].set([ax, ay, 0.12], [bx, by, 0.12]);
        spc.push([(ax + bx) / 2 - (npv[0] + nr[i][0]) * 0.05, (ay + by) / 2 - (npv[1] + nr[i][1]) * 0.05, 0.12]);
        dp = dir[i]; npv = nr[i];
      }
      for (let j = 0; j < 3; j++) {
        const c = fr.cp[j];
        if (con[j] && c && fr.F[j] > 0 && fShow > 0.01) {
          const len = (0.25 + 0.75 * fr.F[j] / (fr.F[j] + 4)) * fShow;
          arr[j].set(va[j].set(c.x, c.y, 0.95), vb[j].set(c.x - c.nx * len, c.y - c.ny * len, 0.95));
        } else arr[j].set(va[j].set(0, -5, 0), vb[j].set(0, -5, 0));
      }
      const ca = beat === 1 ? 1 : beat === 2 ? 1 - R(p, 0, 0.3) : 0;
      kit.fade(chart, ca); chart.visible = ca > 0.01;
      const bh = thr.map(v => cl(v * 2.2, 0.03, 4.5));
      bars.forEach((b, i) => { b.scale.y = bh[i]; b.position.y = 0.08 + bh[i] / 2; });
      const ty = 0.08 + cl(T * 2.2, 0, 4.7); tl.position.y = ty;
      all.forEach(l => l.show(0));
      const S = (l, pos, a = 1, lead) => { l.at(pos, lead ?? [0, 0]); l.show(a); };
      const dors = (i, off) => [f.J[i][0] + dir[i][0] * L[i] / 2 - nr[i][0] * off, f.J[i][1] + dir[i][1] * L[i] / 2 - nr[i][1] * off, 0.5];
      const below = dy => [o.x + 0.1, o.y - RC - dy, 0.9];
      const iMin = d.k.indexOf(Math.min(...d.k)), iMax = d.k.indexOf(Math.max(...d.k)), iF = thr.indexOf(srt[0]);
      const fLabels = () => { for (let j = 0; j < 3; j++) { const c = fr.cp[j]; if (con[j] && c && fShow > 0.01) { txt(lF[j], `F${j + 1} = ${fmt(fr.F[j])}`); S(lF[j], [c.x + c.nx * 0.5, c.y + c.ny * 0.5, 0.3], fShow, [c.nx * 58, -c.ny * 52]); } } };
      const cLab = a => { if (!fr.nc) return; txt(lObj, cnt(fr.nc) + (fr.ok ? '' : ', inestable')); S(lObj, [o.x + 0.55, o.y - 0.65, 0.6], a, [74, 40]); };
      if (beat === 0) {
        S(lMotor, [BX - 0.2, -0.65, 0.6], 1, [-110, 6]); S(lTendon, [BX + 0.32, 3.4, ZF], 1, [70, -34]);
        S(lSoft, spc[iMin], 1, [-60, -26]); S(lStiff, spc[iMax], 1, [-60, -20]);
        txt(lObj, 'objeto'); S(lObj, [o.x + 0.6, o.y + 0.6, 0.6], 1, [62, -44]);
      } else if (beat === 1) {
        bars.forEach((b, i) => S(lB[i], [chart.position.x + b.position.x, chart.position.y + 0.08 + bh[i], 0], 1, [-26, -30]));
        S(lT, [chart.position.x + 1.4, chart.position.y + ty, 0.2], 1, [24, 34]); S(lFirst, spc[iF], R(p, 0.55, 0.75), [-46, -40]);
      } else if (beat === 2) {
        fLabels();
        if (sol.lk >= 0 && sol.lk < 2) S(lFollow, [f.J[sol.lk + 1][0] + dir[sol.lk + 1][0] + nr[sol.lk + 1][0] * 0.1, f.J[sol.lk + 1][1] + dir[sol.lk + 1][1] + nr[sol.lk + 1][1] * 0.1, ZF], 1, [96, 24]);
        cLab(1);
      } else if (beat === 3) {
        fLabels();
        if (p > 0.3 && fr.nc) { txt(lObj, cnt(fr.nc)); S(lObj, [o.x + 0.55, o.y - 0.65, 0.6], fShow, [74, 40]); }
        if (p > 0.6 && fr.miss >= 0) S(lMiss, dors(fr.miss, 0.2), fShow, [60, -44]);
        txt(lState, unstable ? 'se escapa' : 'en equilibrio');
        S(lState, below(esc > 0 ? 0.55 : 1.15), R(p, 0.6, 0.68));
      } else {
        txt(lMode, barA > 0.5 ? 'barra de acoplamiento' : 'tendón');
        S(lMode, barA > 0.5 ? bp[1] : [BX + 0.3, 0, ZF], 1, barA > 0.5 ? [-60, -30] : [-150, 20]);
        fLabels(); cLab(fShow);
      }
    }
  };
}
