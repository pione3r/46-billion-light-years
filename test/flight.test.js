// 실행: node --test test/flight.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/universe.js'); require('../js/flight.js');
const { U, V, Q, F } = S;
const T0 = U.days(Date.UTC(2026, 11, 16, 12));
const idle = { pitch: 0, yaw: 0, roll: 0, throttle: 0 };
const reset = () => { U.update(T0); U.update(T0); F.start(); };
const go = (id, limit = 60) => { F.engage(U.byId[id]); F.ship.arrived = null; let t = 0; while (F.ship.auto && t < limit) { F.step(1 / 60, idle); t += 1 / 60; } return t; };
const angle = (a, b) => Math.acos(Math.min(1, V.dot(V.norm(a), V.norm(b)))) / U.D;

test('우주론 값이 알려진 값과 맞는다', () => {
  assert.ok(Math.abs(U.cosmo.age - 13.79) < 0.05, `나이 ${U.cosmo.age}`);
  assert.ok(Math.abs(U.cosmo.horizon / U.LY / 1e9 - 46.5) < 0.7, `한계 ${U.cosmo.horizon / U.LY / 1e9}`);
  assert.ok(Math.abs(U.cmbR / U.LY / 1e9 - 45.3) < 0.5, `최초의 빛 ${U.cmbR / U.LY / 1e9}`);
  assert.ok(Math.abs(U.cosmo.lookback(U.cosmo.fromZ(1)) - 7.94) < 0.1);
});
test('행성 위치: 동지 무렵 태양 적위와 화성 거리', () => {
  U.update(U.days(Date.UTC(2026, 11, 21, 20, 50))); // 2026년 동지
  const s = V.norm(V.mul(U.byId.earth.pos, -1));
  assert.ok(Math.abs(Math.asin(s[2]) / U.D + 23.44) < 0.02, `태양 적위 ${Math.asin(s[2]) / U.D}`);
  const d = V.len(V.sub(U.byId.moon.pos, U.byId.earth.pos)); assert.ok(d > 3.5e8 && d < 4.1e8);
});
test('지구 자전: 동지 정오(UTC)에 태양은 그리니치 자오선 근처에 있다', () => {
  U.update(U.days(Date.UTC(2026, 11, 21, 12)));
  const e = U.byId.earth, s = V.norm(V.mul(e.pos, -1)), lon = Math.atan2(V.dot(s, e.axes[1]), V.dot(s, e.axes[0])) / U.D;
  assert.ok(Math.abs(lon) < 1.5, `태양 직하점 경도 ${lon}`);
});
test('기체 방향 계산이 앞과 위를 지킨다', () => {
  for (let i = 0; i < 200; i++) { const f = V.norm([Math.random() - .5, Math.random() - .5, Math.random() - .5]), u = V.norm([Math.random() - .5, Math.random() - .5, Math.random() - .5]), q = Q.look(f, u); assert.ok(angle(Q.rot(q, [0, 0, -1]), f) < 0.01); assert.ok(V.dot(Q.rot(q, [0, 1, 0]), u) > -1e-9); }
});
test('모든 목적지에 자동으로 도착하고 천체를 뚫지 않는다', () => {
  for (const o of [...U.bodies, ...U.deep]) {
    if (o.id === 'milkyway') continue;
    reset(); F.engage(o); F.ship.arrived = null;
    let t = 0, worst = Infinity;
    while (F.ship.auto && t < 60) { F.step(1 / 60, idle); t += 1 / 60; const n = F.nearest(); worst = Math.min(worst, n.d / n.b.r); }
    assert.equal(F.ship.arrived, o, `${o.name}: ${t.toFixed(1)}초 안에 도착 못 함, 남은 거리 ${V.len(F.rel(o)) / o.r}배`);
    assert.ok(worst > 1, `${o.name}: 천체를 통과함 ${worst}`);
    assert.ok(angle(F.forward(), F.rel(o)) < 3, `${o.name}: 목적지를 보고 있지 않음`);
  }
});
test('먼 은하 옆에서도 위치가 떨리지 않는다', () => {
  reset(); go('m87bh');
  const o = U.byId.m87bh, a = F.rel(o); F.ship.stop = true; F.ship.speed = 0; F.ship.v = [0, 0, 0];
  for (let i = 0; i < 100; i++) F.step(1 / 60, idle);
  assert.ok(V.len(V.sub(F.rel(o), a)) < o.r * 1e-6);
});
test('끝에서 지구로 돌아올 수 있다', () => { reset(); go('edge'); assert.ok(F.fromSun() > U.cmbR); go('earth'); assert.equal(F.ship.arrived.id, 'earth'); assert.ok(F.fromEarth() < 5 * U.byId.earth.r); });
test('수동 비행: 전속력으로 돌진해도 지표에서 멈춘다', () => {
  reset(); const e = U.byId.earth; F.ship.q = Q.look(F.rel(e), [0, 0, 1]); F.ship.log = 20;
  for (let i = 0; i < 1800; i++) F.step(1 / 60, idle);
  assert.ok(F.fromEarth() > e.r, '지표 아래로 내려감'); assert.ok(F.ship.speed < 100);
});
test('관성 비행: 원궤도 속도면 고도가 유지된다', () => {
  reset(); const e = U.byId.earth, r = V.mul(F.rel(e), -1), d = V.len(r), t = V.norm(V.cross(e.axes[2], r));
  F.ship.assist = false; F.ship.ref = e; F.ship.v = V.mul(t, Math.sqrt(e.gm / d));
  let lo = d, hi = d; for (let i = 0; i < 60 * 600; i++) { F.step(1 / 60, idle); const x = F.fromEarth(); lo = Math.min(lo, x); hi = Math.max(hi, x); }
  assert.ok((hi - lo) / d < 0.01, `고도 변화 ${(hi - lo) / d}`);
});
