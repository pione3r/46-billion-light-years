// 계기와 글자. 조종석 화면 세 장도 여기서 그린다.
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const { V, Q, U, F, Places, T } = S, ship = F.ship, en = S.lang === 'en';
  const UI = (S.UI = {});
  const $ = (q) => document.querySelector(q), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const INK = '#dfe9f0', DIM = '#93a6b4', O3 = '#62dcc8', HA = '#ff6a66', NA = '#ffc46b', KFONT = '"Apple SD Gothic Neo", "Noto Sans KR", sans-serif', NFONT = '"DIN Alternate", "Avenir Next", "Apple SD Gothic Neo", sans-serif';

  // ---------- 숫자 쓰기 ----------
  const sig = (x) => (x >= 100 ? Math.round(x).toLocaleString(S.lang) : x >= 10 ? x.toFixed(1) : x.toFixed(2));
  const big = en ? (x) => (x >= 1e12 ? `${sig(x / 1e12)} trillion ` : x >= 1e9 ? `${sig(x / 1e9)} billion ` : x >= 1e6 ? `${sig(x / 1e6)} million ` : `${sig(x)} `) : (x) => (x >= 1e12 ? `${sig(x / 1e12)}조 ` : x >= 1e8 ? `${sig(x / 1e8)}억 ` : x >= 1e4 ? `${sig(x / 1e4)}만 ` : `${sig(x)}`);
  const dist = (m) => (m < 1e4 ? `${Math.round(m).toLocaleString(S.lang)}${T('', ' ')}m` : m < 0.02 * U.LY ? `${big(m / 1e3)}km` : `${big(m / U.LY)}${T('광년', 'ly')}`);
  function speed(v) {
    if (en && v >= 1000) { const l = v / U.LY; return v < 0.1 * U.C ? [sig(v / 1000), 'km/s'] : v < 1000 * U.C ? [sig(v / U.C), '× light speed'] : l < 0.01 ? [sig(v / U.AU), 'AU/s'] : l < 1e6 ? [sig(l), 'ly/s'] : l < 1e9 ? [sig(l / 1e6), 'million ly/s'] : [sig(l / 1e9), 'billion ly/s']; }
    if (v < 1000) return [Math.round(v).toString(), 'm/s']; if (v < 0.1 * U.C) { const k = v / 1000; return k < 1e4 ? [sig(k), 'km/s'] : [sig(k / 1e4), '만 km/s']; }
    if (v < 1000 * U.C) return [sig(v / U.C), '배 광속']; const l = v / U.LY; if (l < 0.01) return [sig(v / U.AU), 'AU/초']; return l < 1e4 ? [sig(l), '광년/초'] : l < 1e8 ? [sig(l / 1e4), '만 광년/초'] : [sig(l / 1e8), '억 광년/초'];
  }
  const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const span = en ? (s) => (s < 90 ? many(Math.max(1, Math.round(s)), 'second') : s < 5400 ? many(Math.round(s / 60), 'minute') : s < 129600 ? many(Math.round(s / 3600), 'hour') : s < 5e7 ? many(Math.round(s / 86400), 'day') : `${big(s / 3.156e7)}years`) : (s) => (s < 90 ? `${Math.max(1, Math.round(s))}초` : s < 5400 ? `${Math.round(s / 60)}분` : s < 129600 ? `${Math.round(s / 3600)}시간` : s < 5e7 ? `${Math.round(s / 86400)}일` : `${big(s / 3.156e7)}년`);
  UI.fmt = { dist, speed, span, big };
  // 빛이 지구까지 오는 데 걸리는 시간. 아주 멀면 우주의 팽창을 넣어 계산한다
  const lightTime = (m) => (m < 5e7 * U.LY ? m / U.C : U.cosmo.lookback(m) * 3.156e16);

  // ---------- 준비 ----------
  let cv, cx, dash, dx, W = 0, H = 0, act, marks = [], toastT = 0, hereId = null, hereT = 0, stars = [], starT = 0, dashT = 0, domT = 0;
  const pos = (m) => clamp((Math.log10(Math.max(m, 1e7)) - 7) / (Math.log10(U.cosmo.horizon) - 7), 0, 1);
  UI.init = function (actions) {
    act = actions; cv = $('#hud'); cx = cv.getContext('2d'); dash = document.createElement('canvas'); dash.width = 1920; dash.height = 360; dx = dash.getContext('2d');
    const r = $('#ruler'); for (let e = 8; e < 27; e++) { const i = document.createElement('i'); i.className = 'dec'; i.style.bottom = `${pos(10 ** e) * 100}%`; r.append(i); }
    for (const [id, name] of Places.RULER) { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.dataset.id = id; b.title = T(`${U.byId[id].name}(으)로 향하기`, `Set course: ${U.byId[id].name}`); b.style.bottom = `${pos(V.len(V.sub(U.byId[id].pos, U.byId.earth.pos))) * 100}%`; b.onclick = () => { act.go(id); b.blur(); }; r.append(b); marks.push(b); }
    const me = document.createElement('div'); me.className = 'me'; me.innerHTML = '<span></span>'; r.append(me);
    $('#keys').innerHTML = [[T('마우스 끌기', 'Drag mouse'), T('기수 돌리기', 'Steer')], ['M', T('마우스로 계속 조종, 다시 누르면 해제', 'Steer by moving the mouse, press again to release')], ['W S', T('속도 올리기, 내리기', 'Speed up, slow down')], ['Shift', T('누르고 있으면 더 빠르게 가속', 'Hold to accelerate harder')], ['X', T('정지', 'Stop')], ['A D', T('기수 돌리기', 'Steer')], ['Q E', T('좌우로 기울이기', 'Roll')], ['R F', T('위아래로 밀기', 'Slide up, down')], ['V', T('조종석과 바깥 시점 전환', 'Switch between cockpit and outside view')], [T('오른쪽 끌기, 휠', 'Right-drag, wheel'), T('둘러보기, 거리 조절', 'Look around, zoom')], ['T', T('항로도 열기', 'Open the star map')], ['J', T('목적지로 자동 항행, 다시 누르면 해제', 'Autopilot to your destination, press again to cancel')], ['N', T('안내 항로의 다음 장소로', 'Go to the next stop on the guided route')], ['Z', T('관성 비행: 추력과 중력만으로 날기', 'Drift: fly on thrust and gravity alone')], [', .', T('시간 늦추기, 빠르게 하기', 'Slow down, speed up time')], ['H', T('화면 글자 숨기기', 'Hide on-screen text')], ['Esc', T('일시 정지', 'Pause')]].map(([k, d]) => `<dt>${k.split(' ').every((x) => /^([A-Z.,]|Shift|Esc)$/.test(x)) ? k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('') + (k === 'A D' ? T(', 방향키', ', arrow keys') : '') : k}</dt><dd>${d}</dd>`).join('');
    const cols = $('#chart .cols'); for (const [name, ids] of Places.GROUPS) { const s = document.createElement('section'); s.innerHTML = `<h3>${name}</h3>`; for (const id of ids) { const o = U.byId[id]; if (!o) continue; const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id; b.innerHTML = `<b></b><span></span>`; b.firstChild.textContent = o.name; b.dataset.alt = o.alt || ''; b.onclick = () => { $('#chart').close(); act.go(id); }; s.append(b); } cols.append(s); }
    $('#find').oninput = (e) => { const q = e.target.value.trim().replace(/\s/g, '').toLowerCase(); let n = 0; for (const s of cols.children) { let k = 0; for (const b of s.querySelectorAll('button')) { b.hidden = !!q && !(b.textContent + b.dataset.alt).replace(/\s/g, '').toLowerCase().includes(q); if (!b.hidden) k++; } s.hidden = !k; n += k; } $('#chart .none').hidden = n > 0; };
    $('#find').onkeydown = (e) => { if (e.repeat && !e.target.value) e.preventDefault(); if (e.key === 'Enter') { const b = [...cols.querySelectorAll('button')].find((x) => !x.hidden && !x.closest('section').hidden); if (b) { e.preventDefault(); b.click(); } } };
    for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
  };
  UI.toast = (t, ms = 3600) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); };
  UI.openChart = function (s) {
    for (const b of document.querySelectorAll('#chart .cols button')) { const o = U.byId[b.dataset.id]; b.lastChild.textContent = dist(V.len(F.rel(o))); b.classList.toggle('seen', s.seen.has(o.id)); b.classList.toggle('on', s.target === o); }
    $('#find').value = ''; $('#find').oninput({ target: $('#find') }); $('#chart').showModal(); $('#find').focus();
  };

  // ---------- 글자 갱신 ----------
  UI.arrive = (o) => { hereId = null; show(o); };
  function show(o) { if (hereId === (o && o.id)) return; hereId = o ? o.id : ''; hereT = performance.now(); $('#here h2').textContent = o ? o.name : ''; const p = $('#here .text'); p.textContent = (o && Places.TEXT[o.id]) || ''; if (o && o.guess) p.textContent += T(' 겉모습은 상상도다.', ' Its appearance here is an artist’s impression.'); p.classList.remove('old'); }
  function whereAmI(target) {
    let best = null, bs = Infinity; for (const id in U.byId) { const o = U.byId[id], d = V.len(F.rel(o)), reach = o.kind === 'planet' || o.kind === 'moon' ? 14 : o.kind === 'star' ? 40 : o.kind === 'bh' ? 400 : o.kind === 'galaxy' ? 3.4 : o.stand ? (o.stand / o.r) * 1.3 : o.kind === 'region' ? 1.4 : o.kind === 'edge' ? 40 : 3.2; const k = o.r * reach * (o === target ? 0.2 : 1); if (o.id === 'milkyway' && o !== target && d < o.r * 1.2) continue; if (o.kind === 'region' && o !== target && F.fromSun() < 0.3 * V.len(V.add(F.abs(), F.rel(o)))) continue; if (d < o.r * reach && k < bs) { bs = k; best = o; } }
    return best;
  }
  UI.update = function (s, now) {
    if (now - domT < 70) return; domT = now; $('#panel').classList.toggle('inside', s.mode === 'cockpit');
    const here = whereAmI(s.target), e = F.fromEarth(); if (!here) { const d = F.fromSun(); const n = d < 0.05 * U.PC ? T('행성 사이 공간', 'Between the planets') : d < 2e3 * U.PC ? T('별과 별 사이', 'Between the stars') : V.len(V.sub(F.abs(), U.galC)) < 1.2 * U.byId.milkyway.r ? T('우리은하 안', 'Inside the Milky Way') : T('은하와 은하 사이', 'Between the galaxies'); if (hereId !== n) { show(null); hereId = n; $('#here h2').textContent = n; } } else show(here);
    $('#here .text').classList.toggle('old', now - hereT > 22000);
    const lt = lightTime(e), D = dist(e).replace(/ly$/, 'light-years'); $('#here .light').textContent = en ? (here && here.id === 'earth' ? `${dist(Math.max(0, e - U.byId.earth.r))} above Earth` : e > U.cmbR ? `${D} from Earth. Just after the Big Bang, when light was still trapped.` : lt > 3.156e7 * 50 ? `${D} from Earth. Earth sees it as it was ${big(lt / 3.156e7)}years ago.` : `${D} from Earth. Light takes ${span(lt)} to cover that.`) : here && here.id === 'earth' ? `지구 상공 ${dist(Math.max(0, e - U.byId.earth.r))}` : e > U.cmbR ? `지구에서 ${dist(e)}. 빅뱅 직후, 빛이 갇혀 있던 시대입니다.` : lt > 3.156e7 * 50 ? `지구에서 ${dist(e)}. 지구에서는 ${big(lt / 3.156e7)}년 전 모습이 보입니다.` : `지구에서 ${dist(e)}. 빛으로 ${span(lt)} 걸립니다.`;
    const [a, u] = speed(ship.speed); $('#speed b').textContent = a; $('#speed .value span').textContent = u;
    const c = ship.speed / U.C; $('#speed .rel').textContent = c < 1e-6 ? '' : c < 0.1 ? T(`빛의 속도의 ${(c * 100).toPrecision(2)}%`, `${(c * 100).toPrecision(2)}% of light speed`) : c < 1 ? '' : c < 1000 ? '' : T(`빛보다 ${big(c)}배 빠릅니다`, `${big(c)}times the speed of light`);
    const k = (x) => clamp((Math.log10(Math.max(x, 5)) - 0.7) / (F.MAXLOG - 0.7), 0, 1) * 100; $('.throttle i').style.width = `${k(ship.speed)}%`; $('.throttle u').style.left = `${ship.auto || ship.stop || !ship.assist ? k(ship.speed) : k(10 ** ship.log)}%`;
    $('#speed .mode').innerHTML = [ship.auto ? T('<em>자동 항행</em>', '<em>Autopilot</em>') : ship.assist ? (ship.stop ? T('정지', 'Stopped') : ship.braking ? T('<em>충돌 방지 제동</em>', '<em>Collision braking</em>') : T('수동 비행', 'Manual flight')) : T('<em>관성 비행</em>', '<em>Drifting</em>'), s.rate > 1 ? `<em>${T('시간 ', 'Time: ')}${{ 60: T('1분', '1 minute'), 3600: T('1시간', '1 hour'), 86400: T('하루', '1 day') }[s.rate]}${T('/초', ' per second')}</em>` : '', new Date(s.date).toLocaleString(S.lang, { dateStyle: 'long', timeStyle: 'short' })].filter(Boolean).join('<br>');
    const t = s.target; $('#target').hidden = !t;
    if (t) { const d = V.len(F.rel(t)), A = ship.auto; $('#target .name').textContent = t.name; const eta = A ? (A.phase === 'go' ? Math.max(1, A.T - A.age) : 0) : here !== t && ship.speed > 1 && V.dot(F.forward(), V.norm(F.rel(t))) > 0.9 ? d / ship.speed : 0; $('#target .dist').textContent = `${dist(Math.max(0, d - t.r * (t.kind === 'planet' || t.kind === 'moon' || t.kind === 'star' ? 1 : 0)))}${eta && eta < 3.2e9 ? T(`, 도착까지 ${span(eta)}`, `, ${span(eta)} to go`) : ''}`; $('#target .act').innerHTML = A ? `<kbd>J</kbd>${T('자동 항행 해제', 'Cancel autopilot')}` : here === t ? (s.next ? `<kbd>N</kbd>${T('다음 장소', 'Next stop:')} ${s.next.name}` : `<kbd>T</kbd>${T('항로도', 'Star map')}`) : `<kbd>J</kbd>${T('자동 항행', 'Autopilot')}`; }
    const m = $('#ruler .me'); m.style.bottom = `${pos(e) * 100}%`; m.firstChild.textContent = dist(e); for (const b of marks) { b.classList.toggle('seen', s.seen.has(b.dataset.id)); b.classList.toggle('on', !!t && t.id === b.dataset.id); b.style.visibility = Math.abs(pos(e) - parseFloat(b.style.bottom) / 100) * ($('#ruler').clientHeight || 1) < 19 ? 'hidden' : ''; }
  };

  // ---------- 화면 위 표식 ----------
  function starNames(s, now) {
    if (now - starT < 600) return; starT = now; stars = []; const C = S.R.cat && S.R.cat.stars; if (!C) return; const pc = V.mul(F.abs(), 1 / U.PC); if (V.len(pc) < 0.01 || V.len(pc) > 900) return;
    for (const i in C.names) { const en = C.names[i]; if (!Places.KO[en] && !Places.STARS[en]) continue; const d = V.sub([C.pos[i * 3], C.pos[i * 3 + 1], C.pos[i * 3 + 2]], pc), l = V.len(d), m = (C.mag[i] / 255) * 32 - 12 + 5 * Math.log10(l / 10); if (m < 2.4 && l > 0.05) stars.push({ name: Places.STARS[en] ? Places.STARS[en][0] : Places.KO[en], rel: V.mul(d, U.PC), m }); }
    stars.sort((a, b) => a.m - b.m); stars.length = Math.min(stars.length, 14);
  }
  UI.hud = function (s, cam, now) {
    const dpr = Math.min(devicePixelRatio || 1, 2); if (cv.width !== Math.round(innerWidth * dpr) || cv.height !== Math.round(innerHeight * dpr)) { cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); } W = innerWidth; H = innerHeight;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); if (s.hidden || !s.flying) return;
    const ty = Math.tan(cam.fov / 2), tx = (ty * W) / H, proj = (r) => { const z = V.dot(r, cam.F), x = V.dot(r, cam.R), y = V.dot(r, cam.U); return { z, x: W / 2 + (x / (Math.abs(z) * tx)) * (W / 2), y: H / 2 - (y / (Math.abs(z) * ty)) * (H / 2), nx: x, ny: y }; };
    cx.lineJoin = 'round'; cx.textBaseline = 'middle'; const used = [[0, 0, 440, 190], [W - 190, 0, 190, H], [0, H - 190, 340, 190], [W * 0.64, H - 110, 300, 110]];
    const text = (t, x, y, col, font, al = 'left') => { cx.font = font; cx.textAlign = al; cx.lineWidth = 3.5; cx.strokeStyle = 'rgba(0,0,0,.65)'; cx.strokeText(t, x, y); cx.fillStyle = col; cx.fillText(t, x, y); };
    const label = (name, rel, col, r = 0) => { const p = proj(rel); if (p.z <= 0 || p.x < 0 || p.x > W || p.y < 0 || p.y > H) return; const px = Math.min((r / V.len(rel) / ty) * (H / 2), 1e4); if (px > H * 0.42) return; cx.font = `500 13.5px ${KFONT}`; const w = cx.measureText(name).width, off = Math.max(8, px * 0.75 + 8), b = [p.x + off - 3, p.y - off - 10, w + 8, 20]; if (b[0] + w > W - 150 || (s.mode === 'cockpit' && b[1] > H * 0.62) || used.some((q) => b[0] < q[0] + q[2] && b[0] + b[2] > q[0] && b[1] < q[1] + q[3] && b[1] + b[3] > q[1])) return; used.push(b); cx.strokeStyle = col; cx.globalAlpha = 0.55; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(p.x + off * 0.5, p.y - off * 0.5); cx.lineTo(p.x + off - 2, p.y - off + 2); cx.stroke(); cx.globalAlpha = 0.95; text(name, p.x + off, p.y - off, col, `500 13.5px ${KFONT}`); cx.globalAlpha = 1; };

    // 목적지
    const t = s.target; if (t) {
      const rel = V.sub(F.rel(t), cam.off), p = proj(rel), px = clamp((t.r / V.len(rel) / ty) * (H / 2), 13, H), m = 46, inside = p.z > 0 && p.x > m && p.x < W - m && p.y > m && p.y < H - m;
      if (inside) { if (px < H * 0.4) { cx.strokeStyle = O3; cx.lineWidth = 1.6; const q = px + 7, k = Math.min(q * 0.5, 16); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { cx.beginPath(); cx.moveTo(p.x + a * q, p.y + b * (q - k)); cx.lineTo(p.x + a * q, p.y + b * q); cx.lineTo(p.x + a * (q - k), p.y + b * q); cx.stroke(); } text(t.name, p.x, p.y - q - 15, O3, `600 15px ${KFONT}`, 'center'); used.push([p.x - q - 40, p.y - q - 28, q * 2 + 80, q * 2 + 34]); } }
      else { let a = Math.atan2(-p.ny, p.nx); const k = Math.min((W / 2 - 235) / Math.max(Math.abs(Math.cos(a)), 1e-3), (H / 2 - 150) / Math.max(Math.abs(Math.sin(a)), 1e-3)), x = W / 2 + Math.cos(a) * k, y = H / 2 + Math.sin(a) * k; cx.save(); cx.translate(x, y); cx.rotate(a); cx.fillStyle = O3; cx.beginPath(); cx.moveTo(14, 0); cx.lineTo(-5, -8); cx.lineTo(-1, 0); cx.lineTo(-5, 8); cx.closePath(); cx.fill(); cx.restore(); text(t.name, x - Math.cos(a) * 22, y - Math.sin(a) * 22 + (Math.abs(Math.sin(a)) > 0.7 ? 0 : 18), O3, `600 14px ${KFONT}`, 'center'); }
    }
    // 기수와 진행 방향
    const f = proj(F.forward()); if (f.z > 0) { cx.strokeStyle = INK; cx.lineWidth = 1.5; cx.globalAlpha = 0.85; cx.beginPath(); cx.moveTo(f.x - 18, f.y); cx.lineTo(f.x - 7, f.y); cx.lineTo(f.x, f.y + 7); cx.lineTo(f.x + 7, f.y); cx.lineTo(f.x + 18, f.y); cx.stroke(); cx.globalAlpha = 1; }
    if (ship.speed > 1 && !ship.auto) { const v = proj(ship.v); if (v.z > 0 && Math.hypot(v.x - f.x, v.y - f.y) > 5) { cx.strokeStyle = HA; cx.lineWidth = 1.4; cx.beginPath(); cx.arc(v.x, v.y, 6, 0, 7); cx.moveTo(v.x - 12, v.y); cx.lineTo(v.x - 6, v.y); cx.moveTo(v.x + 6, v.y); cx.lineTo(v.x + 12, v.y); cx.moveTo(v.x, v.y - 12); cx.lineTo(v.x, v.y - 6); cx.stroke(); } }
    const st = s.stick; if (st && (st.x || st.y)) { const R = Math.min(H * 0.2, 170), x = W / 2 + st.x * R, y = H / 2 + st.y * R; cx.strokeStyle = 'rgba(223,233,240,.28)'; cx.lineWidth = 1; cx.beginPath(); cx.arc(W / 2, H / 2, R, 0, 7); cx.stroke(); cx.strokeStyle = 'rgba(223,233,240,.7)'; cx.beginPath(); cx.moveTo(W / 2, H / 2); cx.lineTo(x, y); cx.stroke(); cx.fillStyle = INK; cx.beginPath(); cx.arc(x, y, 4, 0, 7); cx.fill(); }

    if (!s.names) return;
    const sun = F.fromSun(), list = [], push = (o, col = DIM) => { if (o !== t) list.push([o.name, V.sub(F.rel(o), cam.off), col, o.r]); };
    for (const b of U.bodies) { const d = V.len(F.rel(b)); if (b.kind === 'star') { if (d < 60 * U.PC && d > b.r * 20) push(b); continue; } if (d > 0.01 * U.PC) continue; if (b.kind === 'moon') { const P = U.byId[b.parent]; if (d > 60 * V.len(V.sub(b.pos, P.pos))) continue; } if (b.exo && d > 1e11) continue; push(b, INK); }
    const inMW = V.len(V.sub(F.abs(), U.galC)) < 1.1 * U.byId.milkyway.r;
    for (const o of U.deep) { const d = V.len(F.rel(o)); if (d < o.r * 1.5) continue; if (inMW ? o.kind === 'nebula' ? sun > 2 * U.PC : o.id === 'sgra' ? sun > 30 * U.PC : false : o.kind === 'galaxy' ? d < 60 * U.MPC || o.young && d < 3000 * U.MPC : o.kind === 'region' ? d < 900 * U.MPC && sun > 3 * U.MPC : o.kind === 'bh' ? o.id === 'ton618' && sun > 1500 * U.MPC : sun > 3000 * U.MPC) push(o, o.kind === 'region' ? NA : DIM); }
    if (inMW) { starNames(s, now); for (const x of stars) list.push([x.name, x.rel, DIM, 0]); } for (const l of list) label(...l);
  };

  // ---------- 조종석 계기 화면 ----------
  UI.dash = function (s, now) {
    if (now - dashT < 100) return false; dashT = now; const x = dx; x.fillStyle = '#03090d'; x.fillRect(0, 0, 1920, 360); x.textBaseline = 'alphabetic';
    const tx = (t, X, Y, size, col = INK, al = 'left', f = KFONT, w = 600) => { x.font = `${w} ${size}px ${f}`; x.fillStyle = col; x.textAlign = al; x.fillText(t, X, Y); };
    const fit = (t, X, Y, size, w, col) => { x.font = `600 ${size}px ${KFONT}`; tx(t, X, Y, Math.min(size, Math.floor((size * w) / x.measureText(t).width)), col); };
    // 왼쪽: 목적지 방향계
    const t = s.target; tx(T('항법', 'Navigation'), 34, 52, 26, DIM); x.strokeStyle = 'rgba(147,166,180,.5)'; x.lineWidth = 2; const CX = 470, CY = 190; for (const r of [45, 90, 135]) { x.beginPath(); x.arc(CX, CY, r, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(CX - 150, CY); x.lineTo(CX + 150, CY); x.moveTo(CX, CY - 150); x.lineTo(CX, CY + 150); x.stroke();
    if (t) { const r = Q.rot(Q.inv(ship.q), V.norm(F.rel(t))), a = Math.acos(clamp(-r[2], -1, 1)) / Math.PI, h = Math.hypot(r[0], r[1]) || 1, X = CX + (r[0] / h) * Math.sqrt(a) * 135, Y = CY - (r[1] / h) * Math.sqrt(a) * 135; x.fillStyle = O3; x.beginPath(); x.arc(X, Y, 10, 0, 7); x.fill(); fit(t.name, 34, 140, 33, 285, O3); tx(dist(V.len(F.rel(t))), 34, 190, 30); tx(ship.auto ? T('자동 항행 중', 'Autopilot on') : T(`방위 차 ${Math.round(a * 180)}°`, `${Math.round(a * 180)}° off course`), 34, 238, 25, ship.auto ? NA : DIM); fit(ship.auto ? T('J 해제', 'J Cancel') : V.len(F.rel(t)) < t.r * 40 && s.next ? `N ${s.next.name}` : T('J 자동 항행', 'J Autopilot'), 34, 320, 25, 320, DIM); } else { tx(T('목적지 없음', 'No destination'), 34, 140, 31, DIM); tx(T('T를 눌러 고르세요', 'Press T to pick one'), 34, 184, 24, DIM); }
    // 가운데: 속력과 자세
    x.save(); x.beginPath(); x.rect(650, 10, 620, 290); x.clip(); const n = ship.near, rel = n ? Q.rot(Q.inv(ship.q), V.mul(n.r, 1 / n.d)) : [0, -1, 0], pitch = Math.asin(clamp(-rel[2], -1, 1)), roll = Math.atan2(rel[0], -rel[1]); x.translate(960, 180); if (n && n.d < n.b.r * 40) { x.rotate(roll); const oy = -pitch * 260; x.strokeStyle = 'rgba(98,220,200,.75)'; x.lineWidth = 3; for (let k = -8; k <= 8; k++) { const Y = oy + k * 45.4; if (Math.abs(Y) > 200) continue; const w = k === 0 ? 250 : 70; x.beginPath(); x.moveTo(-w, Y); x.lineTo(-40, Y); x.moveTo(40, Y); x.lineTo(w, Y); x.stroke(); } } x.restore();
    const [a, u] = speed(ship.speed); x.fillStyle = 'rgba(3,9,13,.8)'; x.fillRect(800, 122, 320, 112); tx(a, 960, 196, 78, INK, 'center', NFONT, 700); tx(u, 960, 228, 24, DIM, 'center'); x.strokeStyle = HA; x.lineWidth = 4; x.beginPath(); x.moveTo(760, 180); x.lineTo(786, 180); x.moveTo(1134, 180); x.lineTo(1160, 180); x.stroke(); tx(n && n.d < n.b.r * 60 ? `${n.b.name} ${dist(Math.max(0, n.h))}` : T('근처에 천체 없음', 'Nothing nearby'), 960, 330, 25, DIM, 'center');
    // 오른쪽: 기관
    tx(T('기관', 'Engines'), 1314, 52, 26, DIM); const bar = (name, v, Y, col) => { tx(name, 1314, Y, 25, INK); x.fillStyle = 'rgba(147,166,180,.22)'; x.fillRect(1420, Y - 20, 450, 18); x.fillStyle = col; x.fillRect(1420, Y - 20, 450 * clamp(v, 0, 1), 18); }; bar(T('추력', 'Thrust'), ship.thrust, 112, INK); bar(T('도약', 'Jump'), ship.boost, 156, O3); bar(T('방열', 'Heat'), clamp(ship.thrust * 0.5 + ship.boost * 0.6, 0, 1), 200, HA);
    tx(`${T('가속도', 'Acceleration')} ${ship.speed > 1e7 || ship.auto ? T('상쇄 중', 'cancelled') : `${ship.g.toFixed(1)}G`}`, 1314, 256, 25, DIM); tx(new Date(s.date).toLocaleString(S.lang, { dateStyle: 'medium', timeStyle: 'short' }), 1314, 296, 25, DIM); tx(ship.assist ? T('비행 보조 켜짐', 'Flight assist on') : T('관성 비행', 'Drifting'), 1314, 336, 25, ship.assist ? DIM : NA);
    x.strokeStyle = 'rgba(147,166,180,.25)'; x.lineWidth = 3; x.strokeRect(6, 6, 628, 348); x.strokeRect(646, 6, 628, 348); x.strokeRect(1286, 6, 628, 348); return dash;
  };
})(globalThis);
