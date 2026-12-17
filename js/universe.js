// 우주의 좌표와 천체 목록. 단위는 m, 축은 ICRS 적도 좌표(x 춘분점, z 천구 북극), 원점은 태양.
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const D = Math.PI / 180;
  const AU = 1.495978707e11, LY = 9.4607304725808e15, PC = 3.0856775814913673e16, MPC = PC * 1e6, C = 299792458;
  const RSUN = 6.957e8;

  // ---------- 벡터와 회전 ----------
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    // a에 수직인 아무 단위벡터
    perp: (a) => V.norm(Math.abs(a[2]) < 0.9 ? V.cross(a, [0, 0, 1]) : V.cross(a, [1, 0, 0])),
  };
  const Q = {
    axis: (n, t) => { const s = Math.sin(t / 2); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(t / 2)]; },
    mul: (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
    norm: (q) => { const l = Math.hypot(...q); return q.map((x) => x / l); },
    rot: (q, v) => { const u = [q[0], q[1], q[2]], t = V.mul(V.cross(u, v), 2); return V.add(V.add(v, V.mul(t, q[3])), V.cross(u, t)); },
    inv: (q) => [-q[0], -q[1], -q[2], q[3]],
    slerp: (a, b, t) => {
      let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
      if (d < 0) { b = b.map((x) => -x); d = -d; }
      if (d > 0.9995) return Q.norm(a.map((x, i) => x + (b[i] - x) * t));
      const o = Math.acos(d), s = Math.sin(o), p = Math.sin((1 - t) * o) / s, r = Math.sin(t * o) / s;
      return a.map((x, i) => x * p + b[i] * r);
    },
    // 기체 축: +x 오른쪽, +y 위, -z 앞
    look: (fwd, up) => {
      const f = V.norm(fwd); let r = V.cross(f, up);
      if (V.len(r) < 1e-6) r = V.perp(f);
      r = V.norm(r); const u = V.cross(r, f), b = V.mul(f, -1);
      const m = [r, u, b], t = r[0] + u[1] + b[2]; let q;
      if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(u[2] - b[1]) / s, (b[0] - r[2]) / s, (r[1] - u[0]) / s, s / 4]; }
      else if (r[0] > u[1] && r[0] > b[2]) { const s = Math.sqrt(1 + r[0] - u[1] - b[2]) * 2; q = [s / 4, (u[0] + r[1]) / s, (b[0] + r[2]) / s, (u[2] - b[1]) / s]; }
      else if (u[1] > b[2]) { const s = Math.sqrt(1 + u[1] - r[0] - b[2]) * 2; q = [(u[0] + r[1]) / s, s / 4, (b[1] + u[2]) / s, (b[0] - r[2]) / s]; }
      else { const s = Math.sqrt(1 + b[2] - r[0] - u[1]) * 2; q = [(b[0] + r[2]) / s, (b[1] + u[2]) / s, s / 4, (r[1] - u[0]) / s]; }
      void m; return Q.norm(q);
    },
  };

  // ---------- 우주론 (Planck 2018) ----------
  const H0 = 67.66, OM = 0.3111, OR = 9.1e-5, OL = 1 - OM - OR;
  const table = { a: [], d: [], t: [] };
  (function build() {
    // ln a 로 적분하면 빅뱅 직후까지 고르게 다룰 수 있다
    const n = 6000, x0 = Math.log(1e-9), E = (a) => Math.sqrt(OM / a ** 3 + OR / a ** 4 + OL);
    const dH = 299792.458 / H0, tH = 977.792 / H0; // Mpc, Gyr
    let d = 0, t = 0;
    table.a.push(1); table.d.push(0); table.t.push(0);
    for (let i = n; i > 0; i--) {
      const x = (x0 * (n - i + 0.5)) / n, a = Math.exp(x), dx = -x0 / n;
      d += (dx / (a * E(a))) * dH; t += (dx / E(a)) * tH;
      table.a.push(Math.exp((x0 * (n - i + 1)) / n)); table.d.push(d); table.t.push(t);
    }
  })();
  function interp(xs, ys, x) {
    let lo = 0, hi = xs.length - 1; const up = xs[hi] > xs[0];
    if (up ? x >= xs[hi] : x <= xs[hi]) return ys[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (up ? xs[m] <= x : xs[m] >= x) lo = m; else hi = m; }
    return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo]);
  }
  const cosmo = {
    age: table.t.at(-1), // Gyr
    horizon: table.d.at(-1) * MPC,
    fromZ: (z) => interp(table.a, table.d, 1 / (1 + z)) * MPC,
    z: (m) => 1 / interp(table.d, table.a, m / MPC) - 1,
    lookback: (m) => interp(table.d, table.t, m / MPC), // Gyr
  };

  // ---------- 좌표 ----------
  const EPS = 23.4392911 * D;
  const ecl = (v) => [v[0], v[1] * Math.cos(EPS) - v[2] * Math.sin(EPS), v[1] * Math.sin(EPS) + v[2] * Math.cos(EPS)];
  const dir = (ra, dec) => [Math.cos(dec * D) * Math.cos(ra * D), Math.cos(dec * D) * Math.sin(ra * D), Math.sin(dec * D)];
  const at = (ra, dec, m) => V.mul(dir(ra, dec), m);
  // 은하 좌표축: x 은하 중심, z 은하 북극
  const GAL = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.44482963, 0.7469822445], [-0.867666149, -0.1980763734, 0.4559837762]];
  // 화면 위에서 본 기울기(i)와 위치각(pa)으로 원반의 법선을 구한다
  function discNormal(pos, incl, pa) {
    const l = V.norm(pos), n = V.norm(V.sub([0, 0, 1], V.mul(l, l[2]))), e = V.cross(n, l);
    const major = V.add(V.mul(n, Math.cos(pa * D)), V.mul(e, Math.sin(pa * D)));
    return V.norm(V.add(V.mul(l, -Math.cos(incl * D)), V.mul(V.cross(major, l), Math.sin(incl * D))));
  }

  // ---------- 태양계 ----------
  // JPL 근사 궤도 요소(1800~2050): a e I L ϖ Ω 와 100년당 변화
  const ELEM = {
    mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 3.7e-7, 1.906e-5, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 3.9e-6, -4.107e-5, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
    earth: [1.00000261, 0.01671123, -1.531e-5, 100.46457166, 102.93768193, 0, 5.62e-6, -4.392e-5, -0.01294668, 35999.37244981, 0.32327364, 0],
    mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 1.847e-5, 7.882e-5, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -1.1607e-4, -1.3253e-4, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -5.0991e-4, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, -0.00196176, -4.397e-5, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
    neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 2.6291e-4, 5.105e-5, 3.5372e-4, 218.45945325, -0.32241464, -0.00508664],
    pluto: [39.48211675, 0.2488273, 17.14001206, 238.92903833, 224.06891629, 110.30393684, -3.1596e-4, 5.17e-5, 4.818e-5, 145.20780515, -0.04062942, -0.01183482],
  };
  function kepler(id, d) {
    const e = ELEM[id], T = d / 36525, g = (i) => e[i] + e[i + 6] * T;
    const a = g(0), ec = g(1), I = g(2) * D, peri = g(4), node = g(5) * D, w = peri * D - node;
    let M = ((g(3) - peri) % 360) * D, E = M + ec * Math.sin(M);
    for (let i = 0; i < 8; i++) E -= (E - ec * Math.sin(E) - M) / (1 - ec * Math.cos(E));
    const x = a * (Math.cos(E) - ec), y = a * Math.sqrt(1 - ec * ec) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(node), sn = Math.sin(node), ci = Math.cos(I), si = Math.sin(I);
    return V.mul(ecl([(cw * cn - sw * sn * ci) * x + (-sw * cn - cw * sn * ci) * y, (cw * sn + sw * cn * ci) * x + (-sw * sn + cw * cn * ci) * y, sw * si * x + cw * si * y]), AU);
  }
  // 달: 주요 항만 쓴 간이 궤도. 위치 오차 약 1도
  function moonPos(d) {
    const M = (134.963 + 13.064993 * d) * D, F = (93.272 + 13.22935 * d) * D, l = (218.316 + 13.176396 * d + 6.289 * Math.sin(M)) * D, b = 5.128 * Math.sin(F) * D, r = (385001 - 20905 * Math.cos(M)) * 1e3;
    return V.mul(ecl([Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]), r);
  }

  const bodies = [], byId = {};
  function body(id, name, o) { const b = Object.assign({ id, name, kind: 'planet', pos: [0, 0, 0], prev: [0, 0, 0], solid: true }, o); bodies.push(b); byId[id] = b; return b; }
  // pole: [적경, 적위, W0, 하루 회전각] (IAU)
  // atm: 대기. tau 수직으로 내려다본 산란 두께, mie 연무 두께, H 척도 높이(반지름 대비), top 대기 끝
  body('sun', '태양', { kind: 'star', r: RSUN, gm: 1.32712440018e20, pole: [286.13, 63.87, 84.176, 14.1844], temp: 5772, tex: 'sun' });
  body('mercury', '수성', { r: 2.4397e6, gm: 2.2032e13, pole: [281.01, 61.414, 329.5469, 6.1385025], tex: 'mercury', bump: 1 });
  body('venus', '금성', { r: 6.0518e6, gm: 3.24859e14, pole: [272.76, 67.16, 160.2, -1.4813688], tex: 'venus', atm: { tau: [0.26, 0.21, 0.12], mie: 0.22, H: 0.0028, top: 0.026 } });
  body('earth', '지구', { r: 6.371e6, gm: 3.986004418e14, pole: [0, 90, 190.147, 360.9856235], tex: 'earth_day', night: 'earth_night', clouds: 'earth_clouds', atm: { tau: [0.046, 0.108, 0.265], mie: 0.03, H: 0.00145, top: 0.0145 } });
  body('moon', '달', { kind: 'moon', parent: 'earth', r: 1.7374e6, gm: 4.9048695e12, pole: [269.99, 66.54, 38.32, 13.17635815], tex: 'moon', normal: 'moon_normal', bump: 0.6, lock: true });
  body('mars', '화성', { r: 3.3895e6, gm: 4.282837e13, pole: [317.68143, 52.8865, 176.63, 350.89198226], tex: 'mars', bump: 0.8, atm: { tau: [0.11, 0.075, 0.045], mie: 0.11, H: 0.0034, top: 0.032 } });
  body('jupiter', '목성', { r: 6.9911e7, gm: 1.26686534e17, pole: [268.057, 64.495, 284.95, 870.536], flat: 0.0649, tex: 'jupiter', gas: 1, atm: { tau: [0.03, 0.036, 0.05], mie: 0.03, H: 0.0009, top: 0.008 } });
  body('io', '이오', { kind: 'moon', parent: 'jupiter', r: 1.8216e6, gm: 5.959916e12, orbit: [4.218e8, 1.769137786, 0.04, 106.077], tex: 'io', bump: 0.5 });
  body('europa', '유로파', { kind: 'moon', parent: 'jupiter', r: 1.5608e6, gm: 3.202739e12, orbit: [6.711e8, 3.551181041, 0.47, 175.732], tex: 'europa', bump: 0.25, ice: 1 });
  body('ganymede', '가니메데', { kind: 'moon', parent: 'jupiter', r: 2.6312e6, gm: 9.887834e12, orbit: [1.0704e9, 7.15455296, 0.18, 120.559], tex: 'ganymede', bump: 0.6 });
  body('callisto', '칼리스토', { kind: 'moon', parent: 'jupiter', r: 2.4103e6, gm: 7.179289e12, orbit: [1.8827e9, 16.6890184, 0.19, 84.445], tex: 'callisto', bump: 0.8 });
  body('saturn', '토성', { r: 5.8232e7, gm: 3.7931187e16, pole: [40.589, 83.537, 38.9, 810.7939024], flat: 0.098, tex: 'saturn', gas: 1, ring: { tex: 'saturn_ring', inner: 7.45e7, outer: 1.4022e8 }, atm: { tau: [0.05, 0.044, 0.03], mie: 0.04, H: 0.0013, top: 0.011 } });
  body('enceladus', '엔셀라두스', { kind: 'moon', parent: 'saturn', r: 2.521e5, gm: 7.21e9, orbit: [2.38042e8, 1.370218, 0.01, 200], tex: 'enceladus', bump: 0.3, ice: 1 });
  body('titan', '타이탄', { kind: 'moon', parent: 'saturn', r: 2.5747e6, gm: 8.9781e12, orbit: [1.22187e9, 15.945421, 0.35, 120], tex: 'titan', haze: 1, tint: [1.0, 0.62, 0.26], atm: { tau: [0.85, 0.5, 0.15], mie: 0.5, H: 0.0125, top: 0.11 } });
  body('uranus', '천왕성', { r: 2.5362e7, gm: 5.793939e15, pole: [257.311, -15.175, 203.81, -501.1600928], flat: 0.0229, tex: 'uranus', gas: 1, atm: { tau: [0.02, 0.05, 0.06], mie: 0.02, H: 0.0012, top: 0.01 } });
  body('neptune', '해왕성', { r: 2.4622e7, gm: 6.836529e15, pole: [299.36, 43.46, 253.18, 536.3128492], flat: 0.0171, tex: 'neptune', gas: 1, atm: { tau: [0.018, 0.04, 0.09], mie: 0.02, H: 0.001, top: 0.009 } });
  body('triton', '트리톤', { kind: 'moon', parent: 'neptune', r: 1.3534e6, gm: 1.4276e12, orbit: [3.54759e8, -5.876854, 23, 80], tex: 'triton', bump: 0.3, ice: 1 });
  body('pluto', '명왕성', { r: 1.1883e6, gm: 8.696e11, pole: [132.993, -6.163, 302.695, 56.3625225], tex: 'pluto', tint: [1.04, 0.9, 0.75], bump: 0.6, atm: { tau: [0.006, 0.011, 0.026], mie: 0.003, H: 0.02, top: 0.12 } });
  body('charon', '카론', { kind: 'moon', parent: 'pluto', r: 6.06e5, gm: 1.058e11, orbit: [1.9591e7, 6.3872304, 0.08, 10], tex: 'charon', bump: 0.6 });

  function axes(pole, d) {
    const [ra, dec, w0, wd] = pole, p = dir(ra, dec), n = [-Math.sin(ra * D), Math.cos(ra * D), 0], m = V.cross(p, n), W = ((w0 + wd * d) % 360) * D;
    const x = V.add(V.mul(n, Math.cos(W)), V.mul(m, Math.sin(W)));
    return [x, V.cross(p, x), p];
  }
  // 날짜(J2000 기준 일수)에 맞춰 태양계 천체를 옮긴다
  function update(d) {
    for (const b of bodies) {
      b.prev = b.pos;
      if (b.exo) { b.pos = exoPos(b, d); }
      else if (ELEM[b.id]) b.pos = kepler(b.id, d);
      else if (b.id === 'moon') b.pos = V.add(byId.earth.pos, moonPos(d));
      else if (b.orbit) {
        const [a, per, inc, L0] = b.orbit, P = byId[b.parent], A = axes(P.pole, 0), t = (L0 + (360 / per) * d) * D, n = V.add(V.mul(A[2], Math.cos(inc * D)), V.mul(A[0], Math.sin(inc * D)));
        const u = V.norm(V.cross(n, A[0])), w = V.cross(u, n);
        b.pos = V.add(P.pos, V.add(V.mul(w, a * Math.cos(t)), V.mul(u, a * Math.sin(t)))); b.up = n;
      }
      if (b.pole && !b.lock) b.axes = axes(b.pole, d);
      else if (b.parent) { // 조석 고정: 늘 모행성 쪽을 본다
        const x = V.norm(V.sub(byId[b.parent].pos, b.pos)), up = b.pole ? dir(b.pole[0], b.pole[1]) : b.up || [0, 0, 1], y = V.norm(V.cross(up, x));
        b.axes = [x, y, V.cross(x, y)];
      }
    }
  }

  // ---------- 외계 행성계 ----------
  function exoPos(b, d) {
    const [a, per, L0] = b.exo, P = byId[b.parent], t = (L0 + (360 / per) * d) * D, n = P.disc, u = V.perp(n), w = V.cross(n, u);
    b.up = n;
    return V.add(P.pos, V.add(V.mul(u, a * Math.cos(t)), V.mul(w, a * Math.sin(t))));
  }
  const trap = at(346.6224, -5.0414, 12.43 * PC);
  body('trappist', '트라피스트-1', { kind: 'star', r: 0.1192 * RSUN, gm: 1.19e19, temp: 2566, pos: trap, prev: trap, disc: discNormal(trap, 89.7, 40), axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], fixed: true });
  [['b', 0.01154, 1.510826, 1.116, 1], ['c', 0.0158, 2.421937, 1.097, 1], ['d', 0.02227, 4.049219, 0.788, 2], ['e', 0.02925, 6.101013, 0.92, 3], ['f', 0.03849, 9.20754, 1.045, 4], ['g', 0.04683, 12.352446, 1.129, 4], ['h', 0.06189, 18.772866, 0.755, 5]].forEach(([k, a, per, r, look], i) => {
    body('trappist' + k, '트라피스트-1' + k, { parent: 'trappist', r: r * 6.371e6, gm: r ** 3 * 3.986e14, exo: [a * AU, per, i * 77 + 30], look, seed: i * 7.3 + 2, bump: 0.8, guess: true, atm: look === 3 || look === 4 ? { tau: [0.05, 0.1, 0.2], mie: 0.05, H: 0.0018, top: 0.018 } : null });
  });

  // ---------- 블랙홀, 성운, 은하 ----------
  const GM_SUN = 1.32712440018e20, rs = (m) => (2 * GM_SUN * m) / (C * C);
  const deep = [];
  function add(id, name, kind, ra, dec, m, o = {}) { const pos = at(ra, dec, m), b = Object.assign({ id, name, kind, pos, prev: pos, fixed: true }, o); deep.push(b); byId[id] = b; return b; }
  const galC = at(266.41684, -29.00781, 8178 * PC);
  add('sgra', '궁수자리 A*', 'bh', 266.41684, -29.00781, 8178 * PC, { r: rs(4.3e6), solid: true, mass: 4.3e6, disc: V.norm([0.3, -0.5, 0.81]), heat: 0.8 });
  add('m87bh', 'M87 블랙홀', 'bh', 187.70593, 12.39112, 16.4 * MPC, { r: rs(6.5e9), solid: true, mass: 6.5e9, disc: V.norm([-0.62, 0.3, 0.72]), heat: 1, jet: 1 });
  add('ton618', 'TON 618', 'bh', 187.1003, 31.47722, cosmo.fromZ(2.219), { r: rs(4.07e10), solid: true, mass: 4.07e10, disc: V.norm([0.2, 0.85, 0.48]), heat: 1.6, jet: 1 });

  add('orion', '오리온 대성운', 'nebula', 83.822, -5.391, 412 * PC, { r: 4.2 * PC, style: 0, seed: 1.7 });
  add('eagle', '독수리 성운', 'nebula', 274.7, -13.807, 1740 * PC, { r: 11 * PC, style: 1, seed: 8.2 });
  add('carina', '용골자리 성운', 'nebula', 161.265, -59.684, 2600 * PC, { r: 55 * PC, style: 2, seed: 4.4 });
  add('crab', '게 성운', 'nebula', 83.6331, 22.0145, 2000 * PC, { r: 1.7 * PC, style: 3, seed: 3.1 });
  const helix = add('helix', '나선 성운', 'nebula', 337.4107, -20.8372, 200 * PC, { r: 0.44 * PC, style: 4, seed: 6.6 });
  helix.disc = V.norm(V.add(V.mul(V.norm(helix.pos), -1), V.mul(V.perp(V.norm(helix.pos)), 0.42)));
  for (const o of deep) if (o.kind === 'nebula') o.from = V.mul(V.norm(o.pos), -2.5); // 지구에서 보는 쪽에 도착한다

  const KPC = PC * 1e3;
  // map: 나선팔 모양 번호. 0 우리은하, 1 두 팔 나선, 2 여러 팔, 3 촘촘한 고리, 4 불규칙. ell: 타원은하
  const galaxy = (id, name, ra, dec, m, r, o) => { const g = add(id, name, 'galaxy', ra, dec, m, Object.assign({ r: r * KPC, seed: ra }, o)); if (o.incl != null) g.disc = discNormal(g.pos, o.incl, o.pa); return g; };
  const mw = { id: 'milkyway', name: '우리은하', kind: 'galaxy', pos: galC, prev: galC, r: 18 * KPC, disc: GAL[2], xaxis: V.mul(GAL[0], -1), map: 0, fixed: true };
  deep.push(mw); byId.milkyway = mw;
  galaxy('lmc', '대마젤란은하', 80.894, -69.756, 49.97 * KPC, 5.2, { map: 4, incl: 35, pa: 130 });
  galaxy('smc', '소마젤란은하', 13.187, -72.829, 62.1 * KPC, 3, { map: 4, incl: 60, pa: 45 });
  galaxy('m31', '안드로메다은하', 10.6847, 41.2688, 765 * KPC, 24, { map: 3, incl: 77, pa: 38 });
  galaxy('m33', '삼각형자리 은하', 23.4621, 30.6599, 840 * KPC, 9.5, { map: 2, incl: 56, pa: 23 });
  galaxy('m81', '보데 은하 M81', 148.8882, 69.0653, 3.63 * MPC, 14, { map: 1, incl: 59, pa: 157 });
  galaxy('cena', '센타우루스자리 A', 201.3651, -43.0191, 3.8 * MPC, 15, { ell: 0.85, dustlane: 1, incl: 80, pa: 122 });
  galaxy('m51', '소용돌이 은하 M51', 202.4696, 47.1952, 8.58 * MPC, 12, { map: 1, incl: 22, pa: 10 });
  galaxy('m104', '솜브레로 은하', 189.9976, -11.6231, 9.55 * MPC, 15, { map: 5, incl: 84, pa: 90, bulge: 0.62, big: 2.3, tilt: 0.2 });
  galaxy('m87', '처녀자리 A (M87)', 187.70593, 12.39112, 16.4 * MPC, 40, { ell: 0.95, incl: 40, pa: 150 });
  galaxy('gnz11', 'GN-z11', 189.1061, 62.2421, cosmo.fromZ(10.603), 0.9, { map: 4, incl: 50, pa: 30, young: 1 });
  galaxy('momz14', 'MoM-z14', 150.0933, 2.2731, cosmo.fromZ(14.44), 0.5, { map: 4, incl: 40, pa: 70, young: 1 });

  // 모형 없이 자리만 있는 곳
  add('virgo', '처녀자리 은하단', 'region', 187.7, 12.7, 16.5 * MPC, { r: 2.2 * MPC });
  add('coma', '머리털자리 은하단', 'region', 194.953, 27.981, cosmo.fromZ(0.0231), { r: 3 * MPC });
  add('wall', '슬론 장성', 'region', 195, 2, cosmo.fromZ(0.078), { r: 110 * MPC, from: [0, 0, -1.3], stand: 300 * MPC });
  add('cmb', '우주 최초의 빛', 'edge', 150, 2.3, cosmo.fromZ(1089.9) * 0.9985, { r: 2 * MPC, stand: 1000 * MPC });
  add('edge', '관측 한계', 'edge', 150, 2.3, cosmo.horizon * 0.9995, { r: 2 * MPC });

  S.V = V; S.Q = Q;
  S.U = { AU, LY, PC, KPC, MPC, C, RSUN, D, cosmo, bodies, deep, byId, update, GAL, galC, dir, at, discNormal, cmbR: cosmo.fromZ(1089.9), days: (ms) => ms / 86400000 - 10957.5 };
})(globalThis);
