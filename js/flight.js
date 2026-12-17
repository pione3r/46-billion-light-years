// 비행 물리와 자동 항행. 화면과 무관해서 Node에서 그대로 검증할 수 있다.
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const { V, Q, U } = S;
  const MAXLOG = Math.log10(3 * U.LY * 1e9); // 초속 30억 광년까지
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // 위치는 F(기준점의 절대 좌표) + pos 로 나눠 적는다.
  // 먼 은하 옆에서도 가까운 천체와의 거리가 배정밀도 안에서 정확해진다.
  const ship = {
    F: [0, 0, 0], pos: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], v: [0, 0, 0],
    log: 3.9, stop: false, assist: true, ref: null, auto: null, speed: 0, g: 0, cap: Infinity, near: null, thrust: 0, boost: 0,
  };
  const F = (S.F = { ship, MAXLOG });

  F.rel = (o) => V.sub(V.sub(o.pos, ship.F), ship.pos);
  F.abs = () => V.add(ship.F, ship.pos);
  F.fromSun = () => V.len(F.abs());
  F.fromEarth = () => V.len(F.rel(U.byId.earth));
  F.forward = () => Q.rot(ship.q, [0, 0, -1]);
  F.up = () => Q.rot(ship.q, [0, 1, 0]);
  function rebase(o) {
    const n = o ? o.pos : [0, 0, 0];
    if (n[0] === ship.F[0] && n[1] === ship.F[1] && n[2] === ship.F[2]) return;
    ship.pos = V.add(ship.pos, V.sub(ship.F, n));
    ship.F = n.slice();
  }
  F.rebase = rebase;

  // 부딪힐 수 있는 천체. main이 지금 가까운 항성을 끼워 넣는다.
  F.extra = [];
  F.solids = () => U.bodies.concat(U.deep.filter((d) => d.solid), F.extra);
  const floor = (b) => b.r * (b.kind === 'star' ? 1.12 : b.kind === 'bh' ? 3.2 : b.atm && b.haze ? 1.05 : 1.004) * (1) + 60;

  // 목적지마다 볼 만한 자리를 정한다: 행성은 햇빛이 비스듬히 드는 쪽, 은하는 원반 위쪽
  F.viewpoint = function (t) {
    const to = V.norm(F.rel(t)), back = V.mul(to, -1);
    const perpUp = (n) => (V.dot(n, back) < 0 ? V.mul(n, -1) : n);
    let d, k;
    if (t.kind === 'planet' || t.kind === 'moon') {
      const star = t.exo ? U.byId[t.parent] : U.byId.sun, s = V.norm(V.sub(star.pos, t.pos)), side = V.norm(V.cross(s, t.axes ? t.axes[2] : [0, 0, 1]));
      const sgn = V.dot(side, back) < 0 ? -1 : 1;
      d = V.norm(V.add(V.add(V.mul(s, 0.75), V.mul(side, 0.72 * sgn)), V.mul(t.axes ? t.axes[2] : [0, 0, 1], t.ring ? 0.34 * (V.dot(s, t.axes[2]) < 0 ? -1 : 1) : 0.16))) /* 고리는 햇빛이 드는 면에서 본다 */;
      k = t.ring ? 4.6 : 3.1;
    } else if (t.kind === 'star') { d = back; k = 7; }
    else if (t.kind === 'bh') { const n = perpUp(t.disc), p = V.norm(V.sub(back, V.mul(n, V.dot(back, n)))); d = V.norm(V.add(p, V.mul(n, 0.17))); k = 26; }
    else if (t.kind === 'galaxy') { const n = perpUp(t.disc || [0, 0, 1]), p = V.norm(V.sub(back, V.mul(n, V.dot(back, n)))); d = V.norm(V.add(p, V.mul(n, t.tilt || (t.ell ? 0.5 : 0.95)))); k = t.ell ? 3.2 : 2.5; }
    else if (t.kind === 'nebula') { d = back; k = 2.5; }
    else if (t.kind === 'region') { d = back; k = 3; }
    else { d = back; k = 0.5; }
    if (t.from) d = V.norm(V.add(back, t.from));
    return V.mul(d, t.stand || t.r * k);
  };

  F.engage = function (t) {
    const off = F.viewpoint(t), D = V.len(V.add(F.rel(t), off));
    if (D < Math.max(t.r * 0.05, 100)) { ship.auto = { t, off, phase: 'face', age: 0 }; return; }
    // 출발은 가까운 천체 크기에서, 도착은 목적지 크기에서 지수적으로 빨라지고 느려진다
    const near = nearest(), s0 = clamp(near ? near.h * 0.3 : 1e6, 2e4, D * 0.3), s1 = Math.max(t.r * 0.02, 1e3);
    const ln = Math.log(1 + D / 2 / s0) + Math.log(1 + D / 2 / s1);
    const T = clamp(5 + ln * 0.42, 7, 24);
    ship.auto = { t, off, phase: 'turn', age: 0, k: ln / T, s0, gone: 0, ln, T };
    ship.stop = false; ship.assist = true;
  };
  F.cancel = function () { if (ship.auto) { ship.auto = null; ship.log = clamp(Math.log10(Math.max(ship.speed, 1)), 1, MAXLOG); } };

  function nearest() {
    let best = null;
    for (const b of F.solids()) { const r = F.rel(b), d = V.len(r), h = d - b.r; if (!best || h < best.h) best = { b, r, d, h }; }
    return best;
  }
  F.nearest = nearest;

  // 앞을 막은 천체가 있으면 가장자리를 스치는 방향으로 튼다
  function steer(dir, dist, skip) {
    for (const b of F.solids()) {
      const r = F.rel(b), d = V.len(r); if (d > dist || b === skip) continue;
      // 회피 반경 안쪽이면 접선보다 바깥(106도)으로 올라가며 돌아 나간다
      const c = V.mul(r, 1 / d), R = floor(b) * 1.5, al = d > R ? Math.asin(R / d) : 1.85, cb = V.dot(dir, c);
      if (cb > Math.cos(al)) { let p = V.sub(dir, V.mul(c, cb)); if (V.len(p) < 1e-5) p = V.perp(c); dir = V.norm(V.add(V.mul(c, Math.cos(al)), V.mul(V.norm(p), Math.sin(al)))); }
    }
    return dir;
  }
  F.steer = steer;

  const ease = (dt, tau) => 1 - Math.exp(-dt / tau);
  function turnTo(dir, up, dt, rate) {
    const want = Q.look(dir, up), dq = Q.mul(Q.inv(ship.q), want), ang = 2 * Math.acos(clamp(Math.abs(dq[3]), 0, 1));
    const before = ship.q;
    ship.q = Q.norm(Q.slerp(ship.q, want, Math.min(1, ease(dt, 0.55), ang > 0 ? (rate * dt) / ang : 1)));
    const d = Q.mul(Q.inv(before), ship.q), k = (2 * (d[3] < 0 ? -1 : 1)) / Math.max(dt, 1e-4);
    ship.w = [d[0] * k, d[1] * k, d[2] * k];
    return ang;
  }

  function autopilot(dt) {
    const a = ship.auto; a.age += dt;
    const goal = V.add(F.rel(a.t), a.off), D = V.len(goal), look = F.rel(a.t);
    const up = a.t.kind === 'galaxy' || a.t.kind === 'bh' ? (a.t.disc ? V.mul(a.t.disc, V.dot(a.t.disc, a.off) < 0 ? -1 : 1) : F.up()) : a.t.axes ? a.t.axes[2] : F.up();
    if (a.phase === 'face') {
      ship.speed *= Math.exp(-dt / 0.25);
      ship.v = V.mul(F.forward(), ship.speed);
      if (turnTo(look, up, dt, 1.3) < 0.01 || a.age > 8) { ship.auto = null; ship.stop = true; ship.arrived = a.t; }
      return;
    }
    const dir = steer(V.mul(goal, 1 / D), D, a.t);
    if (a.phase === 'turn') {
      ship.speed *= Math.exp(-dt / 0.4);
      if (turnTo(dir, F.up(), dt, 1.5) < 0.035) { a.phase = 'go'; a.age = 0; }
      ship.v = V.mul(F.forward(), ship.speed);
      return;
    }
    const end = Math.max(a.t.r * 0.02, 1e3);
    let s = Math.min(a.k * (a.gone + a.s0), a.k * (D + end)) * (1 - Math.exp(-a.age / 0.6));
    s = Math.min(s, limit(dir, a.t));
    const step = Math.min(s * dt, D);
    ship.pos = V.mad(ship.pos, dir, step); a.gone += step; ship.speed = s; ship.v = V.mul(dir, s);
    // 거의 다 와서 목적지 쪽으로 고개를 돌린다
    const t = clamp(1 - Math.log(D / (a.t.r * 1.2) + 1) / 2.2, 0, 1);
    turnTo(t > 0 ? V.norm(V.add(V.mul(dir, 1 - t), V.mul(V.norm(look), t))) : dir, t > 0.3 ? up : F.up(), dt, 1.2);
    if (D < end * 0.6) { a.phase = 'face'; a.age = 0; }
  }

  // 안전 제동: 천체 쪽으로 갈 때는 남은 거리에 비례해서만 빨라질 수 있다
  function limit(dir, target) {
    let cap = Infinity;
    for (const b of F.solids()) {
      const r = F.rel(b), d = V.len(r), h = Math.max(d - floor(b), 0), c = V.dot(dir, r) / d;
      const miss = d * Math.sqrt(Math.max(0, 1 - c * c));
      if (c > 0 && miss < floor(b) * 1.3) cap = Math.min(cap, h * 0.9 + 15);
      else if (d < b.r * 30 && b !== target) cap = Math.min(cap, (h + b.r * 0.02) * (c > 0 ? 1.6 : 2.6) + 40);
    }
    return cap;
  }

  /** input: pitch yaw roll(-1~1), throttle(-1~1), strafe [x,y,z], boost */
  F.step = function (dt, input, moved) {
    // 움직이는 천체 곁에서는 그 천체와 함께 움직인다
    if (moved && ship.ref) ship.pos = V.add(ship.pos, V.sub(ship.ref.pos, ship.ref.prev));
    const n = nearest();
    ship.near = n;
    ship.ref = n && n.d < Math.max(n.b.r * 60, 2e8) ? n.b : null;
    const far = F.fromSun() > 0.02 * U.PC;
    if (far) { let best = null, bd = Infinity; for (const o of U.deep.concat(U.bodies, F.extra)) { const d = V.len(F.rel(o)); if (d < bd) { bd = d; best = o; } } if (best && bd < V.len(V.sub(F.abs(), ship.F)) * 0.5) rebase(best); }
    else rebase(null);

    const v0 = ship.v;
    if (ship.auto) autopilot(dt);
    else {
      const rate = [0.85, 0.62, 1.5], want = [input.pitch * rate[0], input.yaw * rate[1], input.roll * rate[2]];
      for (let i = 0; i < 3; i++) ship.w[i] += (want[i] - ship.w[i]) * ease(dt, 0.28);
      const a = V.len(ship.w);
      if (a > 1e-6) ship.q = Q.norm(Q.mul(ship.q, Q.axis(V.mul(ship.w, 1 / a), a * dt)));
      const f = F.forward();

      if (ship.assist) {
        if (input.throttle) { if (ship.stop) { ship.stop = false; ship.log = Math.max(1, Math.log10(Math.max(ship.speed, 10))); } ship.log = clamp(ship.log + input.throttle * dt * (input.boost ? 4.2 : 1.7), 0.7, MAXLOG); }
        let s = ship.stop ? 0 : 10 ** ship.log;
        ship.cap = limit(s > 0 && ship.speed > 1 ? V.norm(ship.v) : f);
        const free = s; s = Math.min(s, ship.cap); ship.braking = s < free * 0.98;
        // 속력은 로그 눈금으로 따라가야 어느 규모에서나 같은 손맛이 난다
        if (s < 1) ship.speed *= Math.exp(-dt / 0.45);
        else { const c = Math.max(ship.speed, 1); ship.speed = 10 ** (Math.log10(c) + (Math.log10(s) - Math.log10(c)) * ease(dt, 0.5)); if (ship.speed > ship.cap) ship.speed = ship.cap; }
        // 기수를 돌려도 진행 방향은 조금 늦게 따라온다
        const d0 = ship.speed > 1 && V.len(ship.v) > 0 ? V.norm(ship.v) : f, dirv = V.norm(V.lerp(d0, f, ease(dt, 0.5)));
        ship.v = V.mul(dirv, ship.speed);
        if (input.strafe) ship.v = V.add(ship.v, V.mul(Q.rot(ship.q, input.strafe), Math.max(20, ship.speed * 0.25)));
        ship.pos = V.mad(ship.pos, ship.v, dt);
      } else {
        // 관성 비행: 추력과 중력만 작용한다. 잘 맞추면 궤도를 돈다
        let acc = [0, 0, 0];
        for (const b of U.bodies) { if (!b.gm) continue; const r = F.rel(b), d = Math.max(V.len(r), b.r); if (ship.ref && b !== ship.ref && b !== U.byId.moon) continue; acc = V.mad(acc, r, b.gm / d ** 3); }
        const push = input.throttle * (input.boost ? 400 : 60);
        acc = V.mad(acc, f, push);
        if (input.strafe) acc = V.add(acc, V.mul(Q.rot(ship.q, input.strafe), 20));
        const m = 8, h = dt / m;
        for (let i = 0; i < m; i++) { ship.v = V.mad(ship.v, acc, h); ship.pos = V.mad(ship.pos, ship.v, h); }
        ship.speed = V.len(ship.v); ship.braking = false;
      }
      ship.thrust = clamp(ship.assist ? (ship.stop ? 0 : 0.25 + (ship.log / MAXLOG) * 0.6) + Math.max(0, input.throttle) * 0.35 : Math.abs(input.throttle), 0, 1);
    }
    if (ship.auto) ship.thrust = ship.auto.phase === 'go' ? 1 : 0.15;
    ship.boost += ((input.boost || (ship.auto && ship.auto.phase === 'go') ? 1 : 0) - ship.boost) * ease(dt, 0.4);

    // 지표 아래로는 내려가지 않는다
    for (const b of F.solids()) { const r = F.rel(b), d = V.len(r), m = floor(b); if (d < m) { ship.pos = V.mad(ship.pos, r, -(m / Math.max(d, 1) - 1)); const u = V.mul(r, 1 / d), into = V.dot(ship.v, u); if (into > 0) { ship.v = V.mad(ship.v, u, -into); ship.hit = { b, v: into }; if (!ship.assist) ship.speed = V.len(ship.v); } } }
    ship.g = Math.min(99, V.len(V.sub(ship.v, v0)) / Math.max(dt, 1e-3) / 9.80665);
    if (F.fromSun() > U.cosmo.horizon) { const a = F.abs(), k = U.cosmo.horizon / V.len(a); ship.pos = V.sub(V.mul(a, k), ship.F); ship.speed = 0; ship.v = [0, 0, 0]; ship.stop = true; }
  };

  // 지구 저궤도, 해가 막 비치기 시작하는 쪽에서 출발한다
  F.start = function () {
    const e = U.byId.earth, sun = V.norm(V.mul(e.pos, -1)), side = V.norm(V.cross(sun, e.axes[2]));
    const d = V.norm(V.add(V.add(V.mul(sun, 0.62), V.mul(side, -0.75)), V.mul(e.axes[2], 0.2)));
    ship.F = [0, 0, 0]; ship.pos = V.add(e.pos, V.mul(d, e.r * 1.16));
    const tangent = V.norm(V.cross(e.axes[2], d));
    ship.q = Q.look(V.norm(V.add(tangent, V.mul(d, -0.18))), d);
    ship.w = [0, 0, 0]; ship.log = 3.9; ship.stop = false; ship.assist = true; ship.speed = 7700; ship.v = V.mul(F.forward(), 7700); ship.auto = null; ship.ref = e;
  };
})(globalThis);
