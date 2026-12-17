// 탐사선 「한끝호」와 조종석의 3D 모형. 앞은 -z, 단위는 m.
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const { V } = S, TAU = Math.PI * 2;
  // 재질 번호 (셰이더의 vMat)
  const M = { hull: 0, dark: 1, foil: 2, metal: 3, glass: 4, radiator: 5, drive: 6, red: 7, navR: 8, navG: 9, strobe: 10, screen: 11, soft: 12, decal: 13, lamp: 14, frame: 15 };

  class Mesh {
    constructor() { this.v = []; this.i = []; this.f = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; this.o = [0, 0, 0]; }
    // 이후 만드는 부품의 축과 원점
    at(o, x = [1, 0, 0], y = [0, 1, 0], z = [0, 0, 1]) { this.o = o; this.f = [x, y, z]; return this; }
    p(a) { const f = this.f; return V.add(this.o, V.add(V.add(V.mul(f[0], a[0]), V.mul(f[1], a[1])), V.mul(f[2], a[2]))); }
    n(a) { const f = this.f; return V.norm(V.add(V.add(V.mul(f[0], a[0]), V.mul(f[1], a[1])), V.mul(f[2], a[2]))); }
    vert(a, n, m, u = 0, v = 0) { this.v.push(...this.p(a), ...this.n(n), m, u, v); return this.v.length / 9 - 1; }
    quad(a, b, c, d, m, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const n = V.cross(V.sub(b, a), V.sub(d, a)), k = [a, b, c, d].map((q, i) => this.vert(q, n, m, ...uv[i]));
      this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); return this;
    }
    // 모서리를 깎은 상자
    box(c, s, m, b = Math.min(...s) * 0.12) {
      const h = s.map((x) => x / 2);
      for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
        const u = (ax + 1) % 3, w = (ax + 2) % 3, q = (a, e, d) => { const r = [0, 0, 0]; r[ax] = d; r[u] = a; r[w] = e; return V.add(c, r); }, A = h[u] - b, B = h[w] - b, pt = [[-A, -B], [A, -B], [A, B], [-A, B]]; if (sg < 0) pt.reverse();
        this.quad(...pt.map(([a, e]) => q(a, e, sg * h[ax])), m);
        for (const s2 of [-1, 1]) { const e1 = [q(-A, s2 * B, sg * h[ax]), q(A, s2 * B, sg * h[ax]), q(A, s2 * h[w], sg * (h[ax] - b)), q(-A, s2 * h[w], sg * (h[ax] - b))]; if (sg * s2 > 0) this.quad(...e1, m); else this.quad(...e1.reverse(), m); }
      }
      return this;
    }
    // 회전체. prof: [반지름, z], 이웃 선분의 꺾임이 크면 모서리를 세운다
    lathe(prof, seg, m, o = {}) {
      const a0 = o.from || 0, a1 = o.to == null ? TAU : o.to, sx = o.sx || 1, sy = o.sy || 1, nor = [];
      for (let i = 0; i < prof.length - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dz = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dz) || 1; nor.push([dz / l, -dr / l]); }
      for (let i = 0; i < prof.length - 1; i++) {
        const blend = (a, b) => (a && a[0] * b[0] + a[1] * b[1] > 0.8 ? [a[0] + b[0], a[1] + b[1]] : b), n0 = blend(nor[i - 1], nor[i]), n1 = blend(nor[i + 1], nor[i]), base = this.v.length / 9, mat = typeof m === 'function' ? m(i) : m;
        for (let j = 0; j <= seg; j++) {
          const t = a0 + ((a1 - a0) * j) / seg, c = Math.cos(t), s = Math.sin(t), fl = o.flip ? -1 : 1;
          this.vert([prof[i][0] * c * sx, prof[i][0] * s * sy, prof[i][1]], [(n0[0] * c * fl) / sx, (n0[0] * s * fl) / sy, n0[1] * fl], mat, j / seg, i);
          this.vert([prof[i + 1][0] * c * sx, prof[i + 1][0] * s * sy, prof[i + 1][1]], [(n1[0] * c * fl) / sx, (n1[0] * s * fl) / sy, n1[1] * fl], mat, j / seg, i + 1);
        }
        for (let j = 0; j < seg; j++) { const k = base + j * 2; this.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
      return this;
    }
    tube(a, b, r, m, seg = 8, r2 = r) {
      const d = V.sub(b, a), l = V.len(d), z = V.mul(d, 1 / l), x = V.perp(z), y = V.cross(z, x), o = this.o, f = this.f, A = this.p(a), w = (q) => V.add(V.add(V.mul(f[0], q[0]), V.mul(f[1], q[1])), V.mul(f[2], q[2]));
      this.at(A, w(x), w(y), w(z)); this.lathe([[0, 0], [r, 0], [r2, l], [0, l]], seg, m); this.o = o; this.f = f; return this;
    }
    path(pts, r, m, seg = 10) { for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, m, seg); for (const p of pts) this.ball(p, r * 1.02, m, 8); return this; }
    ball(c, r, m, seg = 16, sc = [1, 1, 1]) {
      const b = this.v.length / 9, h = seg / 2;
      for (let i = 0; i <= h; i++) for (let j = 0; j <= seg; j++) { const a = (i / h) * Math.PI, t = (j / seg) * TAU, n = [Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t), Math.cos(a)]; this.vert(V.add(c, [n[0] * r * sc[0], n[1] * r * sc[1], n[2] * r * sc[2]]), [n[0] / sc[0], n[1] / sc[1], n[2] / sc[2]], m, j / seg, i / h); }
      for (let i = 0; i < h; i++) for (let j = 0; j < seg; j++) { const k = b + i * (seg + 1) + j; this.i.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); }
      return this;
    }
    torus(R, r, z, m, o = {}) {
      const a0 = o.from || 0, a1 = o.to == null ? TAU : o.to, nu = o.nu || 64, nv = o.nv || 14, b = this.v.length / 9;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = a0 + ((a1 - a0) * i) / nu, w = (j / nv) * TAU, e = o.sq || 1, pw = (x) => Math.sign(x) * Math.abs(x) ** e, cr = R + r * pw(Math.cos(w)), zz = z + r * (o.sz || 1) * pw(Math.sin(w)); this.vert([cr * Math.cos(u), cr * Math.sin(u), zz], [Math.cos(w) * Math.cos(u), Math.cos(w) * Math.sin(u), Math.sin(w)], m, (i / nu) * (o.ur || 1), j / nv); }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = b + i * (nv + 1) + j; this.i.push(k, k + nv + 1, k + 1, k + 1, k + nv + 1, k + nv + 2); }
      return this;
    }
    done() { return { v: new Float32Array(this.v), i: new Uint32Array(this.i) }; }
  }
  const polar = (r, a, z) => [r * Math.cos(a), r * Math.sin(a), z];

  function hull() {
    const m = new Mesh();
    // 사령선: 납작한 유선형 머리
    const nose = [[0, -50], [0.9, -49.8], [2.1, -48.9], [3.3, -47.2], [4.3, -44.6], [4.9, -41.2], [5.1, -37.4], [5.0, -33.8], [4.6, -31.2], [3.6, -29.4], [2.3, -28.6]];
    m.lathe(nose, 56, (i) => (i === 7 ? M.red : i > 8 ? M.dark : M.hull), { sy: 0.8 });
    // 조종석 유리 띠
    const win = [[3.36, -47.25], [4.36, -44.65], [4.72, -43.2]];
    for (let k = -3; k < 3; k++) m.lathe(win, 6, M.glass, { sy: 0.815, from: Math.PI / 2 + k * 0.235 + 0.018, to: Math.PI / 2 + (k + 1) * 0.235 - 0.018 });
    for (const s of [0, Math.PI]) for (let k = 0; k < 5; k++) { const z = -41.6 + k * 1.75; m.lathe([[5.0 + k * 0.035, z], [5.06 + k * 0.03, z + 1.0]], 3, M.glass, { sy: 0.8, from: s - 0.06 + 0.22, to: s + 0.06 + 0.22 }); }
    for (const [x, y] of [[-1.2, -0.8], [1.2, -0.8], [0, 1.2]]) m.tube([x, y, -48.5], [x * 1.1, y * 1.1, -55 - y], 0.09, M.metal, 6, 0.03);
    m.box([0, 4.25, -37.5], [1.5, 0.7, 5.5], M.dark); m.box([0, -4.2, -38], [3.4, 0.8, 7], M.dark);
    // 옆면 글자판
    for (const s of [-1, 1]) m.quad(...(s > 0 ? [[5.16, -0.9, -35], [5.16, -0.9, -40.5], [5.13, 1.15, -40.5], [5.13, 1.15, -35]] : [[-5.16, -0.9, -40.5], [-5.16, -0.9, -35], [-5.13, 1.15, -35], [-5.13, 1.15, -40.5]]), M.decal, [[0, 1], [1, 1], [1, 0], [0, 0]].map(([u, v]) => [s > 0 ? 1 - u : 1 - u, v]).map(([u, v]) => [1 - u, v]));
    // 목과 도킹 포트
    m.lathe([[2.3, -28.6], [2.3, -26], [2.7, -25.8], [2.7, -24.8], [2.3, -24.6], [2.3, -21], [3.3, -20.4]], 32, (i) => (i === 2 ? M.metal : M.hull));
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const d = polar(1, a, 0); m.at(V.mul(d, 2.1).map((x, i) => (i === 2 ? -26.9 : x)), [-d[1], d[0], 0], [0, 0, 1], d); m.lathe([[1.1, 0], [1.1, 1.1], [1.35, 1.2], [1.35, 1.6], [0.95, 1.65], [0.9, 1.3], [0, 1.3]], 20, (i) => (i < 1 ? M.hull : i < 4 ? M.metal : M.dark)); m.at([0, 0, 0]); }
    // 자세 제어 분사구
    for (const z of [-32.3, 27.5]) for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2, r = z < 0 ? 4.5 : 6.9, d = polar(1, a, 0), c = [d[0] * r, d[1] * r * (z < 0 ? 0.84 : 1), z]; m.box(c, [1, 1, 1.5], M.dark); for (const s of [-1, 1]) m.tube(V.add(c, [0, 0, s * 0.6]), V.add(c, [0, 0, s * 1.25]), 0.14, M.metal, 8, 0.3); m.tube(c, V.add(c, V.mul(d, 1.15)), 0.14, M.metal, 8, 0.3); }

    // 척추 트러스
    const z0 = -8, z1 = 27, w = 2.3, bay = 3.5; m.tube([0, 0, z0 - 1], [0, 0, z1], 0.95, M.dark, 18);
    for (let z = z0; z < z1 - 0.1; z += bay) for (let k = 0; k < 4; k++) { const c = (j) => [[w, w], [-w, w], [-w, -w], [w, -w]][j % 4], A = c(k), B = c(k + 1); m.tube([...A, z], [...A, z + bay], 0.16, M.metal, 7); m.tube([...A, z], [...B, z], 0.11, M.metal, 6); m.tube([...A, z], [...B, z + bay], 0.09, M.metal, 6); }
    for (const a of [0.3, 2.2, 4.0]) m.path([polar(1.3, a, z0), polar(1.3, a, 4), polar(1.55, a + 0.3, 7), polar(1.55, a + 0.3, z1)], 0.12, M.foil, 6);
    // 추진제 탱크: 앞줄은 금박, 뒷줄은 흰 외피
    const cap = (r, l) => { const p = []; for (let i = 0; i <= 7; i++) { const t = (i / 7) * (Math.PI / 2); p.push([r * Math.sin(t), r * 0.75 * (1 - Math.cos(t))]); } for (let i = 7; i >= 0; i--) { const t = (i / 7) * (Math.PI / 2); p.push([r * Math.sin(t), l - r * 0.75 * (1 - Math.cos(t))]); } return p; };
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2, c = polar(5.7, a, -5.6); m.at(c); m.lathe(cap(2.85, 13.5), 32, M.foil); for (const z of [3.2, 10.2]) m.torus(2.88, 0.13, z, M.metal, { nu: 32, nv: 6 }); m.at([0, 0, 0]); for (const z of [-2.4, 4.6]) m.tube(polar(2.6, a, z), polar(3.2, a, z), 0.35, M.metal, 8); }
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2, c = polar(5.5, a, 9.6); m.at(c); m.lathe(cap(2.6, 14), 32, (i) => (i === 7 ? M.hull : i > 11 ? M.dark : M.hull)); for (const z of [2.6, 7, 11.4]) m.torus(2.63, 0.12, z, z === 7 ? M.red : M.metal, { nu: 32, nv: 6, sz: z === 7 ? 5 : 1 }); m.at([0, 0, 0]); for (const z of [12.5, 20.5]) m.tube(polar(2.4, a, z), polar(3.2, a, z), 0.35, M.metal, 8); }
    // 방열판 네 장
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2, d = polar(1, a, 0), t = polar(1, a + Math.PI / 2, 0), P = (r, z, h) => [d[0] * r + t[0] * h, d[1] * r + t[1] * h, z];
      m.tube(P(2.6, 6.5, 0), P(9.4, 8.5, 0), 0.2, M.metal); m.tube(P(2.6, 24.5, 0), P(9.4, 23, 0), 0.2, M.metal);
      for (let s = 0; s < 3; s++) { const r0 = 9.5 + s * 4.6, r1 = r0 + 4.35, za = 5.5 + s * 1.3, zb = 25.5 - s * 0.9, za2 = za + 1.2, zb2 = zb - 0.8, h = 0.07, u0 = s / 3, u1 = (s + 0.95) / 3;
        m.quad(P(r0, za, h), P(r1, za2, h), P(r1, zb2, h), P(r0, zb, h), M.radiator, [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]); m.quad(P(r0, zb, -h), P(r1, zb2, -h), P(r1, za2, -h), P(r0, za, -h), M.radiator, [[u0, 1], [u1, 1], [u1, 0], [u0, 0]]);
        m.path([P(r0, za, 0), P(r1, za2, 0), P(r1, zb2, 0), P(r0, zb, 0), P(r0, za, 0)], 0.13, M.metal, 6); }
      m.ball(P(23.4, 9.6, 0), 0.22, k < 2 ? (k ? M.navR : M.navG) : k === 2 ? M.navR : M.navG, 8);
    }
    // 엔진부
    m.lathe([[2.4, 25.5], [5.2, 26.4], [6.4, 28], [6.6, 30], [6.6, 35], [6.1, 37], [4.6, 38.2], [0, 38.4]], 48, (i) => (i === 3 ? M.hull : i === 2 || i === 4 ? M.red : M.dark));
    for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; m.box(polar(6.75, a, 32.5).map((x) => x), [0.55, 0.55, 4], k % 4 ? M.metal : M.dark); }
    const bell = (x, y, r, l) => { m.at([x, y, 37.8]); const p = []; for (let i = 0; i <= 12; i++) { const t = i / 12; p.push([r * (0.3 + 0.7 * Math.pow(t, 0.55)), t * l]); } m.lathe([[r * 0.55, -1.2], [r * 0.3, 0], ...p.slice(1)], 36, (i) => (i < 2 ? M.foil : M.metal)); m.lathe(p.map(([q, z]) => [q * 0.955, z]).reverse(), 36, M.dark, {}); m.lathe([[0, 0.12 * l], [r * 0.52, 0.12 * l]], 24, M.drive, { flip: true }); m.torus(r, 0.09, l, M.metal, { nu: 36, nv: 6 }); for (const z of [0.35, 0.62]) m.torus(r * (0.3 + 0.7 * Math.pow(z, 0.55)) + 0.03, 0.08, z * l, M.metal, { nu: 36, nv: 6 }); m.at([0, 0, 0]); };
    bell(0, 0, 2.7, 7.2); for (let k = 0; k < 4; k++) bell(...polar(4.1, Math.PI / 4 + (k * Math.PI) / 2, 0).slice(0, 2), 1.45, 4.2);
    // 도약 고리
    m.torus(14.5, 1.15, 31.5, M.hull, { nu: 96, nv: 16, sq: 0.7, sz: 1.5 }); m.torus(13.42, 0.2, 31.5, M.drive, { nu: 96, nv: 8, sz: 3.4 });
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU, d = polar(1, a, 0), t = polar(1, a + Math.PI / 2, 0); m.at(polar(14.6, a, 31.5), t, [0, 0, 1], d); m.box([0, 0, 0.2], [3.2, 5.4, 2.7], k % 2 ? M.dark : M.red, 0.5); m.box([0, 0, 1.75], [1.4, 4, 0.5], M.metal, 0.12); m.at([0, 0, 0]); if (k % 2 === 0) { m.tube(polar(6.4, a, 29.4), polar(13.5, a, 31), 0.42, M.metal, 10); m.tube(polar(6.4, a, 34), polar(13.5, a, 32.2), 0.42, M.metal, 10); } }
    // 통신 안테나
    m.tube([0, 2.3, -5.5], [0, 10.4, -5.5], 0.22, M.metal, 8); m.at([0, 10.9, -5.5], [1, 0, 0], [0, 0.5, 0.866], [0, 0.866, -0.5]); const dish = []; for (let i = 0; i <= 8; i++) { const r = (i / 8) * 2.6; dish.push([r, r * r * 0.14]); } m.lathe(dish, 32, M.hull, { flip: true }); m.lathe(dish.map(([r, z]) => [r, z - 0.07]), 32, M.dark); for (let k = 0; k < 3; k++) m.tube([...polar(2, (k * TAU) / 3, 0.55)], [0, 0, 2], 0.05, M.metal, 5); m.ball([0, 0, 2], 0.2, M.dark, 8); m.at([0, 0, 0]);
    m.ball([0, 4.75, -35.2], 0.16, M.strobe, 8); m.ball([0, 0, 45.4], 0.01, M.strobe, 4); m.ball([5.2, 0, -33], 0.15, M.navG, 8); m.ball([-5.2, 0, -33], 0.15, M.navR, 8);
    return m.done();
  }

  // 도는 거주 고리. 원심력으로 중력을 만든다
  function ring() {
    const m = new Mesh(), z = -14, R = 18.5, n = 12;
    m.lathe([[2.4, z - 5.6], [3.5, z - 5], [3.5, z + 5], [2.4, z + 5.6]], 36, (i) => (i === 1 ? M.hull : M.metal));
    for (let k = 0; k < n; k++) { const a = (k / n) * TAU, g = 0.045; m.torus(R, 2.35, z, k % 3 === 0 ? M.red : M.hull, { from: a + g, to: a + TAU / n - g, nu: 10, nv: 20, sq: 0.72, sz: 1.15 }); m.torus(R, 2.05, z, M.metal, { from: a - g, to: a + g, nu: 3, nv: 18, sq: 0.8, sz: 1.2 });
      for (const s of [-1, 1]) for (let j = 0; j < 4; j++) { const t = a + g + 0.05 + j * 0.1, p = (q, h) => [(R + h) * Math.cos(q), (R + h) * Math.sin(q), z + s * 2.74]; const q4 = [p(t, -0.35), p(t + 0.06, -0.35), p(t + 0.06, 0.35), p(t, 0.35)]; if (s < 0) q4.reverse(); m.quad(...q4, M.glass, [[k * 0.37 + j * 0.25, k], [k * 0.37 + j * 0.25 + 0.1, k], [k * 0.37 + j * 0.25 + 0.1, k], [k * 0.37 + j * 0.25, k]]); } }
    for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.02; m.tube(polar(3.2, a, z), polar(R - 2, a, z), 0.95, M.hull, 16); m.torus(0, 0, 0, M.metal, { nu: 1, nv: 3 }); for (const s of [-1, 1]) m.tube(polar(3.3, a, z + s * 4.2), polar(R - 2, a, z + s * 1.4), 0.17, M.metal, 7); m.tube(polar(R - 3.4, a, z), polar(R - 1.8, a, z), 1.3, M.dark, 16); }
    return m.done();
  }

  // ---------- 조종석. 조종사 눈이 원점 ----------
  function cabin() {
    const m = new Mesh();
    // 계기판: 세 화면이 조종사를 감싼다
    const scr = (cx, cy, cz, w, h, yaw, pitch, u0, u1) => {
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), x = [cyw, 0, -syw], z = [syw * cp, sp, cyw * cp], y = V.cross(z, x); m.at([cx, cy, cz], x, y, z);
      m.box([0, 0, -0.025], [w + 0.05, h + 0.05, 0.045], M.soft, 0.012); m.quad([-w / 2, -h / 2, 0.001], [w / 2, -h / 2, 0.001], [w / 2, h / 2, 0.001], [-w / 2, h / 2, 0.001], M.screen, [[u0, 1], [u1, 1], [u1, 0], [u0, 0]]); m.at([0, 0, 0]);
    };
    scr(0, -0.425, -1.0, 0.5, 0.28, 0, 0.5, 1 / 3, 2 / 3); scr(-0.53, -0.415, -0.9, 0.47, 0.28, 0.5, 0.5, 0, 1 / 3); scr(0.53, -0.415, -0.9, 0.47, 0.28, -0.5, 0.5, 2 / 3, 1);
    m.quad([-1.25, -0.76, -0.62], [1.25, -0.76, -0.62], [1.05, -0.44, -1.2], [-1.05, -0.44, -1.2], M.soft); m.quad([-1.05, -0.44, -1.2], [1.05, -0.44, -1.2], [0.95, -0.4, -1.5], [-0.95, -0.4, -1.5], M.soft);
    m.quad([-1.3, -1.1, -0.58], [1.3, -1.1, -0.58], [1.25, -0.76, -0.62], [-1.25, -0.76, -0.62], M.frame); m.path([[-1.25, -0.75, -0.62], [0, -0.765, -0.6], [1.25, -0.75, -0.62]], 0.022, M.frame);
    for (let i = 0; i < 9; i++) if (Math.abs(i - 4) > 0) m.box([(i - 4) * 0.035, -0.715, -0.685], [0.022, 0.012, 0.022], i % 3 === 1 ? M.lamp : M.metal, 0.002);
    // 양옆 조작대
    for (const s of [-1, 1]) {
      m.box([s * 0.86, -0.72, -0.1], [0.46, 0.2, 1.1], M.soft, 0.03); m.box([s * 1.2, -0.62, -0.1], [0.24, 0.4, 1.9], M.frame, 0.05);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) m.box([s * (0.74 + j * 0.06), -0.612, -0.5 + i * 0.07], [0.034, 0.014, 0.034], (i * 3 + j + (s > 0 ? 1 : 0)) % 5 === 0 ? M.lamp : M.metal, 0.003);
      // 창틀: 이음 없이 굵기가 변하는 기둥
      const A = [s * 1.06, -0.4, -1.24], B = [s * 0.98, 0.12, -1.16], C = [s * 0.74, 0.58, -0.9], D = [s * 0.5, 0.8, -0.52];
      m.path([A, B, C, D], 0.042, M.frame, 12); m.path([[s * 1.3, -0.42, -0.35], [s * 1.24, 0.15, -0.3], [s * 0.98, 0.6, -0.2], [s * 0.56, 0.84, -0.12]], 0.045, M.frame, 12);
      m.path([A, [s * 1.3, -0.42, -0.35], [s * 1.34, -0.42, 0.7]], 0.04, M.frame, 10); m.path([C, [s * 0.98, 0.6, -0.2], [s * 1.0, 0.62, 0.7]], 0.03, M.frame, 10);
      for (const q of [B, C]) m.ball(V.add(q, [-s * 0.035, 0, 0.03]), 0.011, M.metal, 8);
    }
    m.path([[-0.5, 0.8, -0.52], [0, 0.85, -0.6], [0.5, 0.8, -0.52]], 0.042, M.frame, 12); m.path([[-0.74, 0.58, -0.9], [-0.3, 0.66, -1.06], [0.3, 0.66, -1.06], [0.74, 0.58, -0.9]], 0.028, M.frame, 12);
    m.box([0, 0.88, -0.15], [1.0, 0.1, 0.72], M.frame, 0.03); for (let i = 0; i < 8; i++) m.box([-0.35 + i * 0.1, 0.822, -0.3], [0.05, 0.02, 0.05], i === 2 || i === 5 ? M.lamp : M.metal, 0.005);
    // 뒤쪽 방. 햇빛이 창으로만 들어오게 막는 벽이기도 하다
    const w = 1.36, f = -1.1, c = 0.94, z0 = -0.56, z1 = 1.5;
    m.quad([-w, f, z1], [w, f, z1], [w, f, z0], [-w, f, z0], M.soft); m.quad([-w, c, -0.05], [w, c, -0.05], [w, c, z1], [-w, c, z1], M.soft); m.quad([w, f, z1], [-w, f, z1], [-w, c, z1], [w, c, z1], M.soft);
    for (const s of [-1, 1]) { m.quad([s * w, f, z0], [s * w, f, z1], [s * w, -0.42, z1], [s * w, -0.42, z0 - 0.7], M.soft); m.quad([s * 1.02, 0.62, 0], [s * 1.02, 0.62, z1], [s * 0.9, c, z1], [s * 0.6, c, 0], M.soft); m.quad([s * w, -0.42, 0.62], [s * w, -0.42, z1], [s * 1.02, 0.64, z1], [s * 1.02, 0.64, 0.62], M.soft); }
    return m.done();
  }
  function stick() { const m = new Mesh(); m.tube([0, 0, 0], [0, 0.13, 0], 0.014, M.metal, 10); m.lathe([[0, 0]], 3, M.soft); m.at([0, 0.13, 0], [1, 0, 0], [0, 0.25, -0.97], [0, 0.97, 0.25]); m.lathe([[0, -0.01], [0.026, 0], [0.023, 0.04], [0.028, 0.08], [0.03, 0.115], [0.02, 0.135], [0, 0.138]], 16, M.soft); m.box([0, 0.02, 0.12], [0.016, 0.02, 0.016], M.navR, 0.003); m.at([0, 0, 0]); m.lathe([[0.05, 0], [0.045, 0.02], [0.02, 0.03]], 16, M.dark); return m.done(); }
  function lever() { const m = new Mesh(); for (const s of [-1, 1]) { m.tube([s * 0.022, 0, 0], [s * 0.022, 0.12, 0], 0.009, M.metal, 8); } m.tube([-0.045, 0.125, 0], [0.045, 0.125, 0], 0.02, M.red, 14); return m.done(); }
  function plume() { const m = new Mesh(); const p = []; for (let i = 0; i <= 20; i++) p.push([1, i / 20]); m.lathe(p, 32, 0); return m.done(); }
  function rock() {
    const m = new Mesh(); m.ball([0, 0, 0], 1, 0, 12); const v = m.v;
    for (let i = 0; i < v.length; i += 9) { const x = v[i], y = v[i + 1], z = v[i + 2], k = 0.78 + 0.16 * Math.sin(x * 4.1 + y * 2.3) + 0.13 * Math.sin(y * 5.7 - z * 3.1 + 1) + 0.1 * Math.sin(z * 7.3 + x * 5.9 + 2); v[i] *= k; v[i + 1] *= k; v[i + 2] *= k; }
    return m.done();
  }
  S.Model = { hull, ring, cabin, stick, lever, plume, rock, nozzles: [[0, 0, 44.4, 2.5, 34], ...[0, 1, 2, 3].map((k) => [...polar(4.1, Math.PI / 4 + (k * Math.PI) / 2, 41.5), 1.3, 17])] };
})(globalThis);
