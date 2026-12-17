// 시작, 조작, 카메라, 저장
(function (root) {
  'use strict';
  const S = root.S, { V, Q, U, F, R, A, UI, Places, T } = S, ship = F.ship, KEY = 'gwangnyeon.v1';
  const $ = (q) => document.querySelector(q), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = (dt, t) => 1 - Math.exp(-dt / t), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st = { flying: false, target: null, seen: new Set(), names: true, hidden: false, rate: 1, date: Date.now(), stick: { x: 0, y: 0 }, mode: 'chase', next: null };
  const opt = { vol: 0.7, qual: 'auto', inv: false, names: true };
  const cam = { q: null, yaw: 0, pitch: 0, dist: 205, want: 205, blend: 1, from: null, off: [0, 0, 0], head: [0, 0, 0], fov: 0.9, warp: 0 };
  const keys = new Set(), input = { pitch: 0, yaw: 0, roll: 0, throttle: 0, strafe: null, boost: false };
  root.DATA = {};

  // ---------- 저장 ----------
  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { saved = null; }
  if (saved) { Object.assign(opt, saved.opt); (saved.seen || []).forEach((x) => st.seen.add(x)); st.names = opt.names; }
  function save() {
    const ref = ship.ref || { id: '', pos: ship.F }, rel = V.sub(V.sub(ship.F, ref.pos), V.mul(ship.pos, -1));
    const here = st.flying ? { ref: ref.id && U.byId[ref.id] ? ref.id : '', F: ref.id && U.byId[ref.id] ? null : ship.F, rel: ref.id && U.byId[ref.id] ? rel : ship.pos, q: ship.q, log: ship.log, stop: ship.stop || !!ship.auto, target: st.target && st.target.id, mode: st.mode } : saved && saved.here;
    try { localStorage.setItem(KEY, JSON.stringify({ opt, seen: [...st.seen], here })); } catch (e) { /* 저장 공간이 없으면 이번 비행만 즐긴다 */ }
  }
  function restore(h) {
    const b = U.byId[h.ref]; ship.F = b ? [0, 0, 0] : h.F; ship.pos = b ? V.add(b.pos, h.rel) : h.rel; ship.q = h.q; ship.w = [0, 0, 0]; ship.v = [0, 0, 0]; ship.speed = 0; ship.log = h.log; ship.stop = h.stop; ship.auto = null; ship.ref = b || null; st.target = U.byId[h.target] || null; st.mode = h.mode || 'chase';
  }

  // ---------- 항성 목록에서 실제 별 꺼내기 ----------
  const made = new Map();
  function starBody(i, name, id, temp) {
    if (made.has(i)) return made.get(i); const C = R.cat.stars, p = [C.pos[i * 3] * U.PC, C.pos[i * 3 + 1] * U.PC, C.pos[i * 3 + 2] * U.PC], M = (C.mag[i] / 255) * 32 - 12, ci = clamp((C.ci[i] / 255) * 2.6 - 0.4, -0.35, 2.1);
    const T = temp || clamp(4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62)), 2500, 38000), x = Math.log10(T) - 4, BC = -8.499 * x ** 4 + 13.421 * x ** 3 - 8.131 * x ** 2 - 3.901 * x - 0.438, L = 10 ** (0.4 * (4.74 - M - BC)), r = clamp(Math.sqrt(L) * (5772 / T) ** 2, 0.1, 1200) * U.RSUN;
    const b = { id: id || 'hyg' + i, idx: i, name, kind: 'star', pos: p, prev: p, r, temp: T, gm: 1.3e20, fixed: true, solid: true }; made.set(i, b); return b;
  }
  function starTargets() { const N = R.cat.stars.names; for (const i in N) { const s = Places.STARS[N[i]]; if (s) { const b = (U.byId[s[1]] = starBody(+i, s[0], s[1], s[2])); b.alt = S.lang === 'en' ? '' : S.EN.NAMES[s[1]]; } } }
  let nearStar = null, scanT = 0;
  function scan(dt) {
    scanT -= dt; const C = R.cat && R.cat.stars; if (C && scanT <= 0) { scanT = 0.25; nearStar = null; const p = V.mul(F.abs(), 1 / U.PC); if (V.len(p) > 0.02 && V.len(p) < 2e4) { let best = 0.25, j = -1; const a = C.pos; for (let i = 0, k = 0; i < C.n; i++, k += 3) { const x = a[k] - p[0]; if (x > best || x < -best) continue; const d = Math.hypot(x, a[k + 1] - p[1], a[k + 2] - p[2]); if (d < best) { best = d; j = i; } } if (j >= 0) nearStar = starBody(j, Places.KO[C.names[j]] || C.names[j] || T('이름 없는 별', 'Unnamed star')); } }
    F.extra = []; const t = ship.auto ? ship.auto.t : st.target; if (nearStar) F.extra.push(nearStar); if (t && t.idx != null && t !== nearStar) F.extra.push(t);
  }

  // ---------- 명령 ----------
  const next = () => { const i = st.target ? Places.TOUR.indexOf(st.target.id) : -1, k = ship.auto || i < 0 || st.seen.has(st.target.id) ? i + 1 : i, order = [...Places.TOUR.slice(k), ...Places.TOUR.slice(0, k)]; return U.byId[order.find((id) => !st.seen.has(id)) || order[0]]; };
  function go(id) { const o = U.byId[id]; if (!o) return; st.target = o; R.preload(o); if (o.exo) R.preload(U.byId[o.parent]); scan(0); F.engage(o); st.rate = 1; A.play('lock'); UI.toast(S.lang === 'en' ? `Course set: ${o.name}` : `${o.name}(으)로 향합니다`.replace(/(.)\(으\)로/, (m, c) => { const k = c.charCodeAt(0) - 0xac00, j = k >= 0 && k < 11172 ? k % 28 : 0; return c + (j && j !== 8 ? '으로' : '로'); })); }
  function toggleView() { st.mode = st.mode === 'chase' ? 'cockpit' : 'chase'; cam.yaw = cam.pitch = 0; A.play('tick'); }
  function reset() { st.date = Date.now(); U.update(U.days(st.date)); U.update(U.days(st.date)); F.start(); st.target = U.byId.moon; st.rate = 1; cam.q = null; cam.yaw = cam.pitch = 0; }
  const RATES = [1, 60, 3600, 86400];
  const open = () => document.querySelector('dialog[open]');
  function pause() { if (open()) return; release(); const m = $('#menu'); m.showModal(); A.pause(true); save(); }

  // ---------- 조작 ----------
  let drag = null, locked = false; const view = $('#view');
  const release = () => { keys.clear(); drag = null; if (locked) document.exitPointerLock(); st.stick.x = st.stick.y = 0; };
  view.addEventListener('contextmenu', (e) => e.preventDefault());
  view.addEventListener('pointerdown', (e) => { if (!st.flying) return; try { view.setPointerCapture(e.pointerId); } catch (x) { /* 포인터가 이미 떨어졌다 */ } drag = { look: e.button === 2 || e.altKey, x: e.clientX, y: e.clientY }; });
  addEventListener('pointerup', () => { drag = null; if (!locked) st.stick.x = st.stick.y = 0; });
  addEventListener('pointercancel', () => { drag = null; st.stick.x = st.stick.y = 0; });
  addEventListener('pointermove', (e) => {
    if (drag && drag.look) { cam.yaw -= (e.movementX || 0) * 0.0045; cam.pitch = clamp(cam.pitch - (e.movementY || 0) * 0.0045, -1.45, 1.45); return; }
    let x, y; if (locked) { x = st.stick.x + (e.movementX || 0) / 260; y = st.stick.y + (e.movementY || 0) / 260; } else if (drag) { const k = Math.min(innerHeight * 0.2, 170); x = (e.clientX - drag.x) / k; y = (e.clientY - drag.y) / k; } else return;
    const l = Math.max(1, Math.hypot(x, y)); st.stick.x = x / l; st.stick.y = y / l;
  });
  view.addEventListener('wheel', (e) => { e.preventDefault(); cam.want = clamp(cam.want * Math.exp(e.deltaY * 0.0012), 70, 700); }, { passive: false });
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === view; if (!locked) st.stick.x = st.stick.y = 0; UI.toast(locked ? T('마우스로 조종합니다. M을 누르면 풀립니다', 'Steering with the mouse. Press M to release') : T('마우스 조종을 풀었습니다', 'Mouse released'), 2200); });
  addEventListener('keydown', (e) => {
    if (!st.flying || e.metaKey || e.ctrlKey) return; if (open()) return; const c = e.code;
    if (c === 'Tab') return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'KeyT', 'KeyJ'].includes(c)) e.preventDefault(); keys.add(c); if (e.repeat) return;
    const i = RATES.indexOf(st.rate);
    switch (c) {
      case 'Escape': pause(); break; case 'KeyV': toggleView(); break; case 'KeyX': F.cancel(); ship.stop = true; A.play('off'); break;
      case 'KeyT': release(); UI.openChart(st); break; case 'KeyN': go(next().id); break;
      case 'KeyJ': if (ship.auto) { F.cancel(); A.play('off'); UI.toast(T('자동 항행을 해제했습니다', 'Autopilot cancelled')); } else if (st.target) go(st.target.id); else UI.openChart(st); break;
      case 'KeyZ': F.cancel(); ship.assist = !ship.assist; if (ship.assist) { ship.log = Math.log10(Math.max(ship.speed, 10)); ship.stop = ship.speed < 10; } A.play('lock'); UI.toast(ship.assist ? T('비행 보조를 켰습니다', 'Flight assist on') : T('관성 비행입니다. 추력과 중력만 작용합니다', 'Drifting. Only thrust and gravity move the ship')); break;
      case 'KeyM': if (locked) document.exitPointerLock(); else if (view.requestPointerLock) Promise.resolve(view.requestPointerLock()).catch(() => UI.toast(T('브라우저가 마우스 고정을 막았습니다. 끌어서 조종하세요', 'The browser blocked mouse capture. Drag to steer instead'))); break;
      case 'KeyH': st.hidden = !st.hidden; $('#panel').classList.toggle('off', st.hidden); if (st.hidden) UI.toast(T('H를 누르면 글자가 다시 나타납니다', 'Press H to bring the text back'), 1800); break;
      case 'Comma': st.rate = RATES[Math.max(0, i - 1)]; A.play('tick'); break; case 'Period': st.rate = RATES[Math.min(3, i + 1)]; A.play('tick'); break;
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', release);
  addEventListener('resize', () => R.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); A.pause(true); } else if (st.flying && !open()) A.pause(false); }); addEventListener('pagehide', save);
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('close', () => { A.pause(false); if (document.activeElement) document.activeElement.blur(); });

  function readInput() {
    const k = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0), curve = (x) => Math.sign(x) * Math.abs(x) ** 1.6, inv = opt.inv ? -1 : 1; let pad = null; try { pad = [...navigator.getGamepads()].find((p) => p && p.connected && p.axes.length >= 4); } catch (e) { pad = null; }
    const ax = (i) => (pad && Math.abs(pad.axes[i] || 0) > 0.12 ? pad.axes[i] : 0), bt = (i) => (pad && pad.buttons[i] ? pad.buttons[i].value : 0);
    input.pitch = clamp((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0) - curve(st.stick.y) - ax(1), -1, 1) * inv; input.yaw = clamp(k('KeyA', 'KeyD') + k('ArrowLeft', 'ArrowRight') - curve(st.stick.x) - ax(0), -1, 1); input.roll = clamp(k('KeyQ', 'KeyE') - ax(2) + input.yaw * 0.22, -1, 1);
    input.throttle = clamp(k('KeyW', 'KeyS') + bt(7) - bt(6), -1, 1); input.boost = keys.has('ShiftLeft') || keys.has('ShiftRight') || bt(0) > 0.5; const up = k('KeyR', 'KeyF') + bt(5) - bt(4); input.strafe = up ? [0, up, 0] : null;
    if (ship.auto && (Math.abs(input.pitch) > 0.3 || Math.abs(input.yaw) > 0.3 || input.throttle)) { F.cancel(); A.play('off'); UI.toast(T('수동 조종으로 바꿨습니다', 'Switched to manual control')); }
  }

  // ---------- 카메라 ----------
  function camera(dt, t) {
    const ck = st.mode === 'cockpit' && st.flying; cam.q = cam.q ? Q.norm(Q.slerp(cam.q, ship.q, ease(dt, ck ? 0.001 : 0.3))) : ship.q; cam.dist += (cam.want - cam.dist) * ease(dt, 0.15);
    const warp = ship.boost * smooth(5, 11, Math.log10(Math.max(ship.speed, 1))); cam.warp += (warp - cam.warp) * ease(dt, 0.5); cam.fov = ((ck ? 66 : 50) + (calm ? 0 : cam.warp * 9)) * U.D;
    let q = Q.mul(cam.q, Q.mul(Q.axis([0, 1, 0], cam.yaw), Q.axis([1, 0, 0], cam.pitch)));
    if (!drag && ck) { cam.yaw *= Math.exp(-dt / 0.5); cam.pitch *= Math.exp(-dt / 0.5); }
    const j = calm ? 0 : cam.warp, sh = [Math.sin(t * 31) * 0.5 + Math.sin(t * 47) * 0.5, Math.sin(t * 37 + 1) * 0.5 + Math.sin(t * 53) * 0.5];
    if (ck) { cam.head = [ship.w[1] * 0.02 + sh[0] * 0.0012 * j, -ship.w[0] * 0.015 + sh[1] * 0.0012 * j, 0]; q = Q.mul(q, Q.axis([1, 0, 0], -0.055)); cam.off = Q.rot(ship.q, [0, 3.4, -44]); cam.head = Q.rot(ship.q, cam.head); }
    else { q = Q.mul(q, Q.axis([1, 0, 0], -0.1)); cam.off = V.add(Q.rot(q, [sh[0] * 0.16 * j, cam.dist * 0.25 + sh[1] * 0.16 * j, cam.dist * (1 + cam.warp * 0.14)]), Q.rot(ship.q, [0, 0, -2])); }
    if (!st.flying) { // 첫 화면: 지구를 배경으로 배를 천천히 돈다
      const a = -0.62 + Math.sin(t * 0.05) * 0.16; q = Q.mul(ship.q, Q.mul(Q.axis([0, 1, 0], a), Q.axis([1, 0, 0], -0.1))); cam.off = Q.rot(q, [-34, 10, 118]); cam.fov = 44 * U.D; cam.q = ship.q; cam.from = { q: Q.mul(Q.inv(ship.q), q), off: Q.rot(Q.inv(ship.q), cam.off), fov: cam.fov }; cam.blend = 0; }
    else if (cam.blend < 1 && !ck) { // 첫 화면에서 비행 시점으로 부드럽게 옮긴다
      cam.blend = Math.min(1, cam.blend + dt / (calm ? 0.01 : 3.2)); const k = smooth(0, 1, cam.blend); q = Q.slerp(Q.mul(ship.q, cam.from.q), q, k); const a = V.len(cam.from.off), b = V.len(cam.off), m = V.lerp(Q.rot(ship.q, cam.from.off), cam.off, k); cam.off = V.mul(V.norm(m), a + (b - a) * k); cam.fov = cam.from.fov + (cam.fov - cam.from.fov) * k; }
    cam.R = Q.rot(q, [1, 0, 0]); cam.U = Q.rot(q, [0, 1, 0]); cam.F = Q.rot(q, [0, 0, -1]);
  }

  // ---------- 반복 ----------
  let last = 0, time = 0, first = true, slow = 0, fast = 0, saveT = 0, fade = 0, ended = false;
  function step(dt) {
    time += dt; const busy = open(), sd = st.flying && !busy ? dt * st.rate : dt; st.date += sd * 1000; U.update(U.days(st.date));
    if (st.flying && !busy) { readInput(); scan(dt); const b0 = ship.boost; F.step(dt, input, true); if (b0 < 0.1 && ship.boost >= 0.1 && Math.log10(Math.max(ship.speed, 1)) > 3) A.play('jump'); }
    else if (ship.ref) ship.pos = V.add(ship.pos, V.sub(ship.ref.pos, ship.ref.prev));
    if (ship.arrived) { const o = ship.arrived; ship.arrived = null; st.seen.add(o.id); UI.arrive(o); A.play('arrive'); save(); if (o.id === 'edge' && !ended) { ended = true; UI.toast(T('관측할 수 있는 우주의 끝입니다. 지구에서 462억 광년, 더 나아갈 수 없습니다.', 'This is the edge of the observable universe, 46.2 billion light-years from Earth. You can go no farther.'), 9000); } }
    if (ship.hit) { if (ship.hit.v > 300) A.play('warn'); ship.hit = null; }
    st.next = next(); for (const o of U.bodies) { if (!o.exo && V.len(F.rel(o)) < o.r * 60) R.preload(o); }
  }
  function draw(dt, now) {
    camera(dt, time); fade = Math.min(1, fade + dt / 1.4); const near = F.extra.find((b) => V.len(F.rel(b)) < 0.1 * U.PC);
    if (st.mode === 'cockpit' && st.flying) { const c = UI.dash(st, now); if (c) R.screens(c); }
    R.frame({ mode: st.mode === 'cockpit' && st.flying ? 'cockpit' : 'chase', off: cam.off, head: cam.head, R: cam.R, U: cam.U, F: cam.F, fov: cam.fov, time, dt, first, warp: cam.warp, input, lever: clamp(ship.log / F.MAXLOG, 0, 1) * (ship.stop ? 0 : 1), hide: near ? near.idx : null, fade }); first = false;
    UI.hud(st, cam, now); if (st.flying) UI.update(st, now);
    const d = Math.log10(Math.max(F.fromSun(), 1)); A.update({ thrust: ship.thrust, boost: ship.boost, warp: cam.warp, cockpit: st.mode === 'cockpit', depth: d < 14.5 ? 0 : d < 20.8 ? 1 : d < 24.5 ? 2 : 3 });
  }
  function loop(now) {
    requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0.001, 0.05); try { step(dt); draw(dt, now); } catch (e) { fail(e); throw e; }
    // 느리면 해상도를 낮춘다
    if (R.busy > 0) R.busy--; else if (opt.qual === 'auto' && raw < 0.25) { if (raw > 0.0235) slow++; else { slow = Math.max(0, slow - 1.5); fast++; } if (slow > 45 && R.quality > 0.45) { R.quality = Math.max(0.45, R.quality * 0.86); R.resize(); slow = 0; fast = 0; } if (fast > 2400 && R.quality < 1 && raw < 0.0125) { R.quality = Math.min(1, R.quality * 1.08); R.resize(); fast = 0; } }
    if (now - saveT > 8000) { saveT = now; if (st.flying) save(); }
  }
  let dead = false; function fail(e) { if (dead) return; dead = true; $('#fail').hidden = false; $('#fail p').textContent = e.message; $('#title').hidden = true; $('#panel').hidden = true; }

  // ---------- 시작 ----------
  function launch(h) { A.start(); A.setVolume(opt.vol); if (h) restore(h); st.flying = true; $('#title').classList.add('off'); $('#panel').hidden = false; setTimeout(() => { $('#title').hidden = true; }, 1200); if (!h) { st.target = U.byId.moon; UI.toast(T('마우스를 끌어 기수를 돌리고 W로 속도를 올리세요. J를 누르면 달까지 자동으로 갑니다.', 'Drag the mouse to steer and press W to speed up. Press J to fly to the Moon on autopilot.'), 9000); } document.activeElement.blur(); }
  (async function boot() {
    const say = (t) => { $('#load').textContent = t; };
    try {
      await document.fonts.ready; R.onError = (t) => UI.toast(t, 6000); R.quality = opt.qual === 'auto' ? 1 : +opt.qual; await R.init(view, say); reset(); R.preload(U.byId.earth); R.preload(U.byId.sun); R.preload(U.byId.moon);
      say(T('별 10만 개와 은하 17만 개 배치', 'Placing 100,000 stars and 170,000 galaxies')); let i = 0; for (const f of ['stars', 'galaxies', 'sdss_gal', 'sdss_qso', 'wall', 'web']) { await R.script(`assets/cat/${f}.js`); i++; } void i; R.catalogs(root.DATA); root.DATA = {}; starTargets();
      UI.init({ go }); say(T('지구 사진 여는 중', 'Loading Earth')); const t0 = performance.now(); while (!R.ready('earth_day', 'earth_clouds', 'earth_night') && performance.now() - t0 < 15000) { R.upload(); await new Promise((r) => setTimeout(r, 30)); }
    } catch (e) { fail(e); throw e; }
    view.addEventListener('webglcontextlost', (e) => { e.preventDefault(); save(); fail(new Error(T('그래픽 장치가 초기화되었습니다. 새로 고침하면 마지막 자리에서 이어서 비행할 수 있습니다.', 'The graphics device was reset. Reload the page to continue from where you were.'))); });
    $('#vol').value = opt.vol; $('#qual').value = opt.qual; $('#inv').checked = opt.inv; $('#names').checked = opt.names;
    $('#lang').value = S.lang; $('#lang').onchange = (e) => S.setLang(e.target.value); $('#swap').onclick = (e) => { e.preventDefault(); S.setLang(T('en', 'ko')); };
    $('#vol').oninput = (e) => { opt.vol = +e.target.value; A.setVolume(opt.vol); }; $('#qual').onchange = (e) => { opt.qual = e.target.value; R.quality = opt.qual === 'auto' ? 1 : +opt.qual; R.resize(); }; $('#inv').onchange = (e) => { opt.inv = e.target.checked; }; $('#names').onchange = (e) => { opt.names = st.names = e.target.checked; }; $('#home').onclick = () => { reset(); $('#menu').close(); UI.toast(T('지구 궤도로 돌아왔습니다', 'Back in Earth orbit')); };
    say(''); const b = $('#go'); b.disabled = false; b.textContent = T('출발', 'Launch'); b.onclick = () => launch(); b.focus({ preventScroll: true }); if (saved && saved.here) { $('#resume').hidden = false; $('#resume').onclick = () => launch(saved.here); }
    last = performance.now(); requestAnimationFrame(loop);
  })();
  S.game = { st, cam, opt, go, input, step, draw };
})(globalThis);
