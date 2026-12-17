// 화면 그리기. 먼 것부터 차례로: 최초의 빛, 은하, 은하수와 성운, 별, 천체, 우주선, 후처리
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const { V, Q, U, F, G } = S, L = S.GLSL, PC = U.PC, MPC = U.MPC;
  const R = (S.R = { quality: 1, w: 0, h: 0, env: null, adapt: 1, stats: {} });
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const m3 = (x, y, z) => [...x, ...y, ...z], FULL = [-1, -1, 1, 1], ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  let gl, P, noise, maps, mesh, buf = {}, cat = {}, shadow, envSmall, envBig, mwCube, mwFast, half, screenTex, decal, bloom = [], main, resolved, low, mwTiles = 3;

  // 사진이 아직 없을 때, 그리고 점으로 보일 때 쓰는 평균 색
  const TONE = { mercury: [0.36, 0.33, 0.3], venus: [0.85, 0.74, 0.52], earth: [0.24, 0.33, 0.5], moon: [0.3, 0.29, 0.27], mars: [0.5, 0.26, 0.15], jupiter: [0.62, 0.5, 0.38], saturn: [0.68, 0.57, 0.4], uranus: [0.45, 0.68, 0.74], neptune: [0.22, 0.38, 0.72], pluto: [0.6, 0.5, 0.42], io: [0.7, 0.62, 0.3], europa: [0.68, 0.62, 0.54], titan: [0.72, 0.5, 0.2] };
  R.tone = (b) => TONE[b.id] || (b.look ? [0.45, 0.38, 0.34] : [0.5, 0.48, 0.46]);
  R.kelvin = (T) => { const t = clamp(T, 1000, 40000) / 100, f = (x) => clamp(x, 0, 1) ** 2; return [f(t <= 66 ? 1 : 1.2929 * (t - 60) ** -0.1332), f(t <= 66 ? 0.39008 * Math.log(t) - 0.63184 : 1.1299 * (t - 60) ** -0.0755), f(t >= 66 ? 1 : t <= 19 ? 0 : 0.54321 * Math.log(t - 10) - 1.19625)]; };

  // ---------- 사진 불러오기 ----------
  const tex = {}, queue = [];
  // 온라인에서는 일시적인 오류가 날 수 있어 두 번까지 다시 받는다
  const online = location.protocol !== 'file:', lost = (src) => (online ? S.T(`${src} 파일을 받지 못했습니다.`, `Could not download ${src}.`) : S.T(`${src} 파일이 없습니다.`, `${src} is missing.`));
  R.script = (src, left = online ? 2 : 0) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => { s.remove(); ok(); }; s.onerror = () => { s.remove(); if (left) setTimeout(() => R.script(src, left - 1).then(ok, no), left === 2 ? 800 : 3000); else no(new Error(`${lost(src)} ${online ? S.T('인터넷 연결을 확인하고 새로 고침하세요.', 'Check your connection and reload the page.') : S.T('폴더를 통째로 옮겼는지 확인하세요.', 'Make sure you copied the whole folder.')}`)); }; document.head.append(s); });
  root.TEXTURE = async (name, url) => {
    const t = tex[name];
    try {
      const im = new Image(); im.src = url; await im.decode();
      const bmp = await createImageBitmap(im, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      queue.push(() => { t.gl = G.imageTexture(bmp, { srgb: name !== 'moon_normal', clamp: name === 'saturn_ring' }); bmp.close(); t.state = 'ready'; });
    } catch (e) { t.state = 'failed'; R.onError && R.onError(S.T(`${name} 사진을 열지 못했습니다. 단색으로 표시합니다.`, `Could not open the ${name} image. Showing a plain color instead.`)); }
  };
  R.texture = function (name) {
    if (!name) return null;
    let t = tex[name];
    if (!t) { t = tex[name] = { state: 'loading', gl: null }; const src = `assets/tex/${name}.js`; R.script(src).catch(() => { t.state = 'failed'; R.onError && R.onError(`${lost(src)} ${S.T('단색으로 표시합니다.', 'Showing a plain color instead.')}`); }); }
    t.used = performance.now();
    return t.gl;
  };
  R.upload = () => { if (queue.length) queue.shift()(); };
  R.preload = (b) => { if (b) for (const n of [b.tex, b.night, b.clouds, b.normal, b.ring && b.ring.tex]) R.texture(n); };
  R.ready = (...names) => names.every((n) => tex[n] && tex[n].state !== 'loading');
  function tidy() { // 오래 안 쓴 사진은 그래픽 메모리에서 내린다
    const now = performance.now();
    for (const n in tex) { const t = tex[n]; if (t.gl && now - t.used > 90000) { gl.deleteTexture(t.gl.tex); delete tex[n]; } }
  }

  // ---------- 준비 ----------
  R.init = async function (canvas, step) {
    gl = G.init(canvas);
    const yieldNow = () => new Promise((r) => setTimeout(r));
    const list = {
      planet: [L.box, L.planet], ring: [L.box, L.ring], star: [L.box, L.star], glare: [L.full, L.glare], stars: [L.starVS, L.starFS], field: [L.fieldVS, L.starFS], dot: [L.dotVS, L.starFS], gal: [L.galVS, L.galFS], gmap: [L.full, L.gmap], galaxy: [L.box, L.galaxy], gstar: [L.gstarVS, L.gstarFS], nebula: [L.box, L.nebula], hole: [L.box, L.hole], cmb: [L.full, L.cmb],
      ship: [L.shipVS, L.shipFS], shadow: [L.shadowVS, L.shadowFS], plume: [L.plumeVS, L.plumeFS], rock: [L.rockVS, L.rockFS], cube: [L.full, L.cube], copy: [L.full, L.copy], soft: [L.full, L.soft], down: [L.full, L.down], upsample: [L.full, L.upsample], final: [L.full, L.final],
    };
    P = {}; const names = Object.keys(list);
    for (let i = 0; i < names.length; i++) { step(`${S.T('그래픽 준비', 'Preparing graphics')} ${i + 1}/${names.length}`, i / names.length); await yieldNow(); P[names[i]] = G.program(names[i], ...list[names[i]]); }
    step(S.T('지형과 구름 무늬 생성', 'Generating terrain and clouds'), 1); await yieldNow();
    noise = G.noise3d(64); maps = []; galaxyMap(0);
    step(S.T('우주선 조립', 'Assembling the ship'), 1); await yieldNow();
    const M = (m) => ({ v: G.vao(m.v, [[0, 3, gl.FLOAT, false, 36, 0], [1, 3, gl.FLOAT, false, 36, 12], [2, 3, gl.FLOAT, false, 36, 24]], m.i), n: m.i.length });
    mesh = {}; for (const k of ['hull', 'ring', 'cabin', 'stick', 'lever', 'plume', 'rock']) mesh[k] = M(S.Model[k]());
    shadow = { w: 2048, h: 2048, f: gl.createFramebuffer(), tex: gl.createTexture() };
    gl.bindTexture(gl.TEXTURE_2D, shadow.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT32F, 2048, 2048);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow.tex, 0); gl.drawBuffers([gl.NONE]);
    envSmall = cube(256); envBig = null; mwCube = cube(2048, gl.R11F_G11F_B10F, 1); mwCube.at = null; mwCube.N = 16; mwFast = cube(640, gl.R11F_G11F_B10F, 1); mwFast.N = 4; mwFast.next = 0;
    decal = canvasTexture(nameplate(), gl.R8, gl.RED); screenTex = null;
    R.resize();
  };
  // 은하의 위에서 본 지도는 처음 필요할 때 한 번 그린다
  function galaxyMap(k) {
    if (maps[k]) return maps[k]; const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT), bl = gl.isEnabled(gl.BLEND), f = G.fbo(2048, 2048);
    G.bind(f); gl.disable(gl.BLEND); G.use(P.gmap, { uKind: k, uNoise: noise }); G.tri(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(...vp); if (bl) gl.enable(gl.BLEND); return (maps[k] = f);
  }
  function cube(n, format = gl.RGBA16F, levels = Math.log2(n) + 1) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, format, n, n);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const faces = []; for (let i = 0; i < 6; i++) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, t, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); faces.push({ f, w: n, h: n }); }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); if (levels > 1) gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    return { tex: t, faces, next: 0, n, age: 1e9 };
  }
  const FACE = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]];
  function canvasTexture(c, internal, format) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (G.aniso) gl.texParameterf(gl.TEXTURE_2D, G.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); return { tex: t }; }
  function nameplate() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 384; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 384); x.fillStyle = '#fff';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 250px "Apple SD Gothic Neo", sans-serif'; x.fillText('한끝호', 512, 190); x.fillRect(90, 350, 844, 14); return c;
  }
  /** 조종석 계기 화면. 캔버스가 바뀌었을 때만 부른다 */
  R.screens = function (c) { if (!screenTex) { screenTex = canvasTexture(c, gl.RGBA8, gl.RGBA); return; } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, screenTex.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); };

  R.catalogs = function (D) {
    const f32 = (b) => new Float32Array(G.bytes(b)), u8 = (b) => new Uint8Array(G.bytes(b));
    const s = D.stars; cat.stars = { n: s.n, pos: f32(s.pos), mag: u8(s.mag), ci: u8(s.ci), names: s.names };
    const mc = new Uint8Array(s.n * 2); for (let i = 0; i < s.n; i++) { mc[i * 2] = cat.stars.mag[i]; mc[i * 2 + 1] = cat.stars.ci[i]; }
    buf.stars = { v: G.vao([cat.stars.pos, mc], [[0, 3, gl.FLOAT, false, 12, 0, 1, 0], [1, 2, gl.UNSIGNED_BYTE, true, 2, 0, 1, 1]]), n: s.n };
    // 따로 모형을 만든 은하는 점 목록에서 뺀다
    const g = D.galaxies, gp = f32(g.pos), gl_ = u8(g.lum), gt = u8(g.type), keep = [], own = U.deep.filter((d) => d.kind === 'galaxy' && d.id !== 'milkyway').map((d) => V.norm(d.pos));
    for (let i = 0; i < g.n; i++) { const d = V.norm([gp[i * 3], gp[i * 3 + 1], gp[i * 3 + 2]]), r = Math.hypot(gp[i * 3], gp[i * 3 + 1], gp[i * 3 + 2]); if (!(r < 60 && own.some((o) => V.dot(o, d) > 0.999995))) keep.push(i); }
    const p2 = new Float32Array(keep.length * 3), q2 = new Uint8Array(keep.length * 2); keep.forEach((i, j) => { p2.set(gp.subarray(i * 3, i * 3 + 3), j * 3); q2[j * 2] = gl_[i]; q2[j * 2 + 1] = gt[i]; });
    buf.gal = { v: G.vao([p2, q2], [[0, 3, gl.FLOAT, false, 12, 0, 0, 0], [1, 1, gl.UNSIGNED_BYTE, true, 2, 0, 0, 1], [2, 1, gl.UNSIGNED_BYTE, true, 2, 1, 0, 1]]), n: keep.length };
    for (const [k, d] of [['sdss_gal', D.gal], ['sdss_qso', D.qso]]) buf[k] = { v: G.vao(f32(d.pos), [[0, 3, gl.FLOAT, false, 12, 0]]), n: d.n };
    const wl = u8(D.wall.lum), wq = new Uint8Array(D.wall.n * 2); wl.forEach((x, i) => { wq[i * 2] = x; wq[i * 2 + 1] = x > 150 ? 0 : 1; });
    buf.wall = { v: G.vao([f32(D.wall.pos), wq], [[0, 3, gl.FLOAT, false, 12, 0, 0, 0], [1, 1, gl.UNSIGNED_BYTE, true, 2, 0, 0, 1], [2, 1, gl.UNSIGNED_BYTE, true, 2, 1, 0, 1]]), n: D.wall.n };
    buf.web = { v: G.vao(new Uint16Array(G.bytes(D.web.pos)), [[0, 3, gl.UNSIGNED_SHORT, true, 6, 0]]), n: D.web.n, box: D.web.box };
    cat.web = D.web; R.cat = cat;
  };

  R.resize = function () {
    const c = gl.canvas, cw = Math.max(1, innerWidth), ch = Math.max(1, innerHeight), dpr = Math.min(devicePixelRatio || 1, 2);
    const full = cw * ch * dpr * dpr, k = Math.min(1, Math.sqrt(3.4e6 / full)) * R.quality, w = Math.max(320, Math.round(cw * dpr * k)), h = Math.max(200, Math.round(ch * dpr * k));
    if (w === R.w && h === R.h) return;
    R.w = c.width = w; R.h = c.height = h;
    if (main) { main.free(); G.freeFbo(resolved); G.freeFbo(half); G.freeFbo(low); bloom.forEach(G.freeFbo); }
    main = G.msaa(w, h, Math.min(4, gl.getParameter(gl.MAX_SAMPLES))); resolved = G.fbo(w, h); half = G.fbo(Math.ceil(w * 0.7), Math.ceil(h * 0.7)); low = G.fbo(Math.ceil(w * 0.48), Math.ceil(h * 0.48));
    bloom = []; for (let i = 0, a = w, b = h; i < 7 && Math.min(a, b) > 8; i++) { a = Math.ceil(a / 2); b = Math.ceil(b / 2); bloom.push(G.fbo(a, b)); }
  };

  // ---------- 시점 도우미 ----------
  // 공이 화면에서 차지하는 사각형. 화면 밖이면 null
  function box(c, rel, r) {
    const x = V.dot(rel, c.R), y = V.dot(rel, c.U), z = V.dot(rel, c.F); if (z < -r) return null; if (z <= r * 1.0001) return FULL;
    const e = (a, t) => { const s = r * Math.sqrt(Math.max(a * a + z * z - r * r, 0)), d = z * z - r * r; return [(a * z - s) / d / t, (a * z + s) / d / t]; };
    const X = e(x, c.tan[0]), Y = e(y, c.tan[1]), px = 3 / c.h; if (X[1] < -1 || X[0] > 1 || Y[1] < -1 || Y[0] > 1) return null;
    return [Math.max(-1, X[0] - px), Math.max(-1, Y[0] - px), Math.min(1, X[1] + px), Math.min(1, Y[1] + px)];
  }
  const quad = () => { gl.bindVertexArray(G.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const view = (c) => ({ uR: c.R, uU: c.U, uF: c.F, uTan: c.tan, uRes: [c.w, c.h], uPix: (2 * c.tan[1]) / c.h, uTime: c.time, uNoise: noise });
  const ADD = () => { gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); }, OVER = () => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA), THROUGH = () => gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA);

  // 카메라가 있는 곳의 별 밀도. 태양 근처가 약 0.35
  function density(abs) {
    let best = 0, axes = null;
    for (const g of U.deep) { if (g.kind !== 'galaxy') continue; const p = V.mul(V.sub(abs, g.pos), 1 / g.r), A = gaxes(g), x = V.dot(p, A[0]), y = V.dot(p, A[1]), z = V.dot(p, A[2]), r = Math.hypot(x, y), q = V.len(p); if (q > 1.6) continue; const d = g.ell ? 0.5 * Math.exp(-q * 4) : 2.15 * Math.exp(-r * 4) * Math.exp(-Math.abs(z) * 16); if (d > best) { best = d; axes = A; } }
    return { d: Math.min(best, 1), axes };
  }
  const gaxes = (g) => g.gx || (g.gx = (() => { const z = g.disc || [0, 0, 1], x = g.xaxis || V.perp(z); return [x, V.cross(z, x), z]; })());
  // 별 목록이 듬성해지는 곳을 메우는 별 무리. [상자 크기 pc, 개수, 밝은 쪽, 어두운 쪽, 메우기 시작하는 거리 pc]
  const FIELD = [[50, 7000, 5, 13, 25], [320, 10000, 1, 6.5, 120], [2000, 14000, -2.5, 2, 500], [8000, 9000, -6, -1.2, 1200]];

  const young = (o) => o.young_ || (o.young_ = (() => { let a = (o.seed || 1) * 9301 + 7; const rnd = () => (a = (a * 16807) % 2147483647) / 2147483647, one = o.style > 2; return Array.from({ length: one ? 1 : 26 }, (_, i) => { const k = one ? 0 : i < 5 ? 0.025 : 0.36 * rnd() + 0.05, z = rnd() * 2 - 1, f = rnd() * 6.2832, q = Math.sqrt(1 - z * z); return [V.add(one ? [0, 0, 0] : [0.1, -0.08, 0.05], V.mul([q * Math.cos(f), q * Math.sin(f), z], k)), one ? 4 : i < 5 ? -3.5 + i * 0.6 : -1.5 + rnd() * 4]; }); })());

  // ---------- 하늘 ----------
  function sky(c, s, o) {
    const abs = s.abs, sun = V.len(abs), v = view(c); gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    // 우주 최초의 빛
    const cm = s.cmb; if (cm.show > 0.001 || cm.plasma > 0) { OVER(); G.use(P.cmb, { ...v, uCam: V.mul(abs, 1 / U.cmbR), uShow: cm.show, uPlasma: cm.plasma, uWhite: cm.white }); G.tri(); }
    if (cm.plasma >= 1) return;
    ADD();
    // 은하 목록. 우리은하 안에서는 눈에 거의 보이지 않는다
    const out = s.outside, cam = V.mul(abs, 1 / MPC);
    G.use(P.gal, { ...v, uSeed: 0 });
    const pts = (b, u) => { G.set(P.gal, u); gl.bindVertexArray(b.v); gl.drawArrays(gl.POINTS, 0, b.n); };
    if (buf.gal && sun < 900 * MPC) pts(buf.gal, { uMode: 0, uCam: cam, uScale: 1, uGain: 1.5 * out + 0.02, uSize: 0.05, uFar: 900, uTint: [1, 1, 1] });
    if (buf.sdss_gal && out > 0.1) {
      const big = smooth(25, 420, sun / MPC);
      pts(buf.sdss_gal, { uMode: 1, uCam: cam, uScale: 1, uGain: 0.75 * out, uSize: 0.06 + big * 0.55 + smooth(500, 3000, sun / MPC) * 0.8, uFar: 9000, uTint: [1, 0.86, 0.7], uSeed: 9 });
      pts(buf.sdss_qso, { uMode: 1, uCam: cam, uScale: 1, uGain: 0.9 * out, uSize: 0.06 + big * 2.2, uFar: 26000, uTint: [0.7, 0.86, 1.25], uSeed: 31 });
      if (buf.wall && s.wall > 0.01) pts(buf.wall, { uMode: 0, uCam: cam, uScale: 1, uGain: 3.2 * s.wall * out, uSize: 0.16, uFar: 3000, uTint: [1.1, 0.86, 0.62], uSeed: 57 });
      const gap = smooth(60, 260, sun / MPC) * (1 - smooth(0.965, 0.99, sun / U.cmbR));
      if (gap > 0.01) { const B = buf.web.box, b = cam.map((x) => Math.floor(x / B));
        for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const o2 = [b[0] + i, b[1] + j, b[2] + k], rel = V.sub(cam, V.mul(o2, B)); if (!box(c, V.sub([B / 2, B / 2, B / 2], rel), B * 0.87)) continue; pts(buf.web, { uMode: 1, uCam: rel, uScale: B, uGain: (1.5 - s.wall * 0.9) * gap, uSize: 0.075, uFar: B, uTint: s.webTint, uSeed: 100 + ((o2[0] * 7 + o2[1] * 13 + o2[2] * 29) % 97) }); } }
    }
    // 은하수와 성운
    THROUGH();
    if (o.mw) { ADD(); G.use(P.cube, { ...v, uEnv: o.mw.tex, uFine: o.mw.fine, uMix: o.mw.mix }); G.tri(); THROUGH(); }
    if (o.half) { G.use(P.soft, { uTex: o.half.tex }); G.tri(); } else volumes(c, s, 24, !o.mw && !(o.env && s.outside < 0.5));
    ADD();
    for (const g of U.deep) { if (g.kind !== 'galaxy' || g.ell) continue; const rel = V.sub(F.rel(g), s.off), q = V.len(rel) / g.r, k = smooth(0.8, 1.6, q) * smooth(16, 5, q); if (k < 0.01 || !box(c, rel, g.r)) continue; G.use(P.gstar, { ...v, uCam: [V.dot(rel, gaxes(g)[0]) / -g.r, V.dot(rel, gaxes(g)[1]) / -g.r, V.dot(rel, gaxes(g)[2]) / -g.r], uAxes: m3(...gaxes(g)), uMap: galaxyMap(g.map || 0), uGain: 0.55 * k, uThick: g.map === 4 ? 1.9 : 1 }); gl.bindVertexArray(G.empty); gl.drawArrays(gl.POINTS, 0, 70000); }
    for (const o of U.deep) { if (o.kind !== 'nebula') continue; const rel = V.sub(F.rel(o), s.off), d = V.len(rel); if (d > o.r * 30 || !box(c, rel, o.r)) continue; for (const [x, M] of young(o)) { const q = V.mad(rel, x, o.r), l = V.len(q), m = M + 5 * Math.log10(l / PC / 10); if (m < s.limit) magDot(c, V.mul(q, 1 / l), m, [0.72, 0.84, 1], s); } }
    // 별
    const pc = V.mul(abs, 1 / PC), hi = pc.map(Math.fround), lo = V.sub(pc, hi), move = V.mul(s.vel, -o.shutter / PC), star = { ...v, uLim: s.limit, uGain: s.starGain, uMax: 4.2 * (c.h / 1300), uMove: move };
    if (buf.stars && sun < 60000 * PC) { G.use(P.stars, { ...star, uCam: hi, uLow: lo, uHide: s.hide }); gl.bindVertexArray(buf.stars.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, buf.stars.n); }
    if (s.dens.d > 0.002) {
      const A = s.dens.axes, gp = [V.dot(pc, A[0]), V.dot(pc, A[1]), V.dot(pc, A[2])]; gl.bindVertexArray(G.empty); G.use(P.field, { ...star, uAxes: m3(...A) });
      FIELD.forEach(([B, n, a, b, from], i) => { const fade = smooth(from * 0.4, from * 1.6, sun / PC); if (fade > 0) { G.set(P.field, { uFrac: gp.map((x) => x / B - Math.floor(x / B)), uBox: B, uDens: s.dens.d, uFade: fade, uMlo: a, uMhi: b, uSeed: i + 1 }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); } });
    }
  }
  function drawGalaxy(c, g, rel, steps, fine = 1 - smooth(0.75, 1.5, V.len(rel) / g.r)) {
    const b = box(c, rel, g.r * 1.15); if (!b) return; const A = gaxes(g), map = galaxyMap(g.map || 0);
    G.use(P.galaxy, { ...view(c), uBox: b, uCam: V.mul(rel, -1 / g.r), uAxes: m3(...A), uMap: map, uGain: g.young ? 2 : g.ell ? 0.8 * (0.012 + 0.988 * smooth(0.05, 1.6, V.len(rel) / g.r)) : 1.55, uBulge: g.bulge || (g.map === 4 ? 0.03 : g.map === 0 ? 1 : 0.8), uEll: g.ell || 1, uLane: g.dustlane || 0, uYoung: g.young || 0, uBig: g.big || 1, uThick: g.map === 4 ? 1.9 : 1, uFine: g.ell ? 0 : +fine, uDim: g.ell ? 1 : 0.07 + 0.93 * smooth(0.004, 0.2, V.len(rel) / g.r), uSteps: steps, uIsEll: g.ell ? 1 : 0 }); quad();
  }
  // 부피가 있는 것들을 먼 것부터 겹친다
  function volumes(c, s, steps, mw) {
    const list = [];
    for (const o of U.deep) { if (o.kind !== 'galaxy' && o.kind !== 'nebula') continue; if (o.id === 'milkyway' && !mw) continue; const rel = V.sub(F.rel(o), s.off), d = V.len(rel); if (o.r / d < (2.4 * 2 * c.tan[1]) / c.h) continue; list.push({ o, rel, d }); }
    list.sort((a, b) => b.d - a.d);
    for (const { o, rel } of list) {
      if (o.kind === 'galaxy') drawGalaxy(c, o, rel, steps);
      else { const b = box(c, rel, o.r); if (b) { G.use(P.nebula, { ...view(c), uBox: b, uCam: V.mul(rel, -1 / o.r), uAxes: m3(...(o.disc ? gaxes(o) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]])), uStyle: o.style, uSeed: o.seed, uGain: 1.15 }); quad(); } }
    }
  }
  function face(C, i, base) { const [r, u, f] = FACE[i]; G.bind(C.faces[i]); return { ...base, R: r, U: u, F: f, tan: [1, 1], w: C.n, h: C.n }; }

  // 은하수는 은하 안에서 천천히 움직일 때만 미리 그려 둔 것을 쓴다
  function milkyCache(c, s) {
    const mw = U.byId.milkyway, d = V.len(V.sub(s.abs, mw.pos)), slow = V.len(s.vel) < 4 * PC; if (d > mw.r || !slow) { mwCube.at = null; return null; }
    // 한 번에 그리면 화면이 멈칫하므로 조각으로 나눠 여러 프레임에 걸쳐 그린다.
    // 흐린 지도를 먼저 완성해 보여 주고, 뒤에서 정밀한 지도를 그려 천천히 바꾼다
    const M = mwCube, F_ = mwFast, done = (C) => C.next >= 6 * C.N * C.N; let left = 0;
    if (!M.at || V.len(V.sub(M.at, s.abs)) > 30 * PC) { M.old = !!M.at && done(M); M.at = s.abs; F_.next = 0; M.next = M.old ? M.next : 0; M.mix = M.old ? 1 : 0; }
    const tile = (C) => {
      const n = C.next++, N = C.N, i = n % (N * N), z = C.n / N, f = face(C, Math.floor(n / (N * N)), c);
      gl.enable(gl.SCISSOR_TEST); gl.scissor((i % N) * z, Math.floor(i / N) * z, z, z); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST); ADD(); drawGalaxy(f, mw, V.sub(mw.pos, M.at), C === F_ ? 110 : 170, true); gl.disable(gl.SCISSOR_TEST);
    };
    if (!done(F_)) { R.busy = 8; for (left = s.first ? 96 : 12; left-- && !done(F_);) tile(F_); if (done(F_)) { M.next = 0; M.mix = 0; M.old = false; } }
    else if (!done(M)) { R.busy = 8; mwTiles = clamp(mwTiles * (s.dt > 0.0125 ? 0.8 : 1.12), 4, 24); for (left = Math.round(mwTiles); left-- && !done(M);) tile(M); }
    else M.mix = Math.min(1, M.mix + s.dt / 1.5);
    return done(F_) || M.old ? { tex: F_.tex, fine: M.tex, mix: smooth(0, 1, M.mix) } : null;
  }

  // 선체에 비치는 하늘, 블랙홀 뒤로 휘어 보이는 하늘
  function environment(c, s, mw) {
    const big = s.hole && s.hole.d < s.hole.o.r * 4000; if (big && !envBig) envBig = cube(1024);
    const E = big ? envBig : envSmall; E.age += s.dt;
    if (E.next >= 6) { if (E.age < (big ? 0.6 : 1.5)) return E; E.next = 0; E.age = 0; }
    for (let k = 0; k < (s.first || (big && !E.done) ? 6 : 1) && E.next < 6; k++) { const f = face(E, E.next++, c); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); sky(f, { ...s, starGain: s.starGain * (big ? 1.1 : 0.5), vel: [0, 0, 0] }, { mw, half: null, shutter: 0, env: true }); }
    if (E.next === 6) { E.done = true; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, E.tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); }
    return E;
  }

  // ---------- 천체 ----------
  const lightOf = (b) => (b.exo ? U.byId[b.parent] : U.byId.sun);
  function drawPlanet(c, s, b, rel) {
    const A = b.axes || [[1, 0, 0], [0, 1, 0], [0, 0, 1]], st = lightOf(b), sun = V.norm(V.sub(st.pos, b.pos)), col = V.mul(V.lerp([1, 1, 1], R.kelvin(st.temp), st.id === 'sun' ? 0.5 : 0.75), 1.5), at = b.atm, v = view(c);
    const rOut = Math.max(1 + (at ? at.top : 0), 1) * b.r, bb = box(c, rel, rOut * 1.002);
    // 일식과 월식: 다른 천체가 해를 가리면 어두워진다
    let occ = [0, 0, 0, 0], best = 1e9; for (const o of U.bodies) { if (o === b || o.kind === 'star' || !!o.exo !== !!b.exo) continue; if (o.parent !== b.id && b.parent !== o.id && o.parent !== b.parent) continue; const q = V.mul(V.sub(o.pos, b.pos), 1 / b.r), al = V.dot(q, sun); if (al < 0) continue; const off = V.len(V.mad(q, sun, -al)) - o.r / b.r; if (off < 1.5 && off < best) { best = off; occ = [...q, o.r / b.r]; } }
    const cam = V.mul(rel, -1 / b.r), T = R.texture(b.tex), night = R.texture(b.night), cl = R.texture(b.clouds), nm = R.texture(b.normal), rt = b.ring && R.texture(b.ring.tex);
    OVER(); gl.depthMask(true);
    if (bb) {
      G.use(P.planet, { ...v, uBox: bb, uCam: cam, uSun: sun, uSunCol: col, uTint: T ? b.tint || [1, 1, 1] : R.tone(b), uAxes: m3(...A), uRadius: b.r, uFlat: b.flat || 0, uBump: b.bump || 0, uGas: b.gas || 0, uIce: b.ice || 0, uSeed: b.seed || 0, uAlpha: 1, uLook: b.look || 0, uHasNorm: nm ? 1 : 0, uHasNight: night ? 1 : 0, uHasCloud: cl ? 1 : 0, uHasRing: rt ? 1 : 0, uAtm: at ? 1 : 0,
        uTex: T || G.white, uNight: night || G.black, uCloud: cl || G.black, uNorm: nm || G.flat, uRing: rt || G.black, uRingR: b.ring ? [b.ring.inner / b.r, b.ring.outer / b.r] : [1, 2], uTau: at ? at.tau : [0, 0, 0], uMie: at ? at.mie : 0, uH: at ? at.H : 1, uTop: at ? at.top : 0, uOcc: occ });
      quad();
    }
    if (rt) { const rb = box(c, rel, b.ring.outer); if (rb) { G.use(P.ring, { ...v, uBox: rb, uCam: cam, uSun: sun, uAxes: m3(...A), uRadius: b.r, uFlat: b.flat || 0, uRingR: [b.ring.inner / b.r, b.ring.outer / b.r], uRing: rt }); gl.depthMask(false); quad(); gl.depthMask(true); } }
  }
  const LSUN = (b) => (b.r / U.RSUN) ** 2 * (b.temp / 5772) ** 4;
  function magDot(c, dir, mag, col, s) { G.use(P.dot, { ...view(c), uDir: V.mul(dir, 10), uMag: mag, uCol: col, uLim: s.limit, uGain: Math.max(s.starGain, 0.5), uMax: 2.6 * (c.h / 1300), uMove: [0, 0, 0] }); gl.bindVertexArray(G.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  // 해를 가리는 천체가 있으면 눈부심이 줄어든다. 0 완전히 가림 ~ 1
  function visible(rel, r, skip, list) {
    const d = V.len(rel), n = V.mul(rel, 1 / d), a = r / d; let k = 1;
    for (const o of list) { if (o.b === skip || o.d > d) continue; const ar = Math.asin(Math.min(1, o.b.r / o.d)), sep = Math.acos(clamp(V.dot(n, o.rel) / o.d, -1, 1)); k = Math.min(k, smooth(ar - a, ar + a, sep)); }
    return k;
  }

  // ---------- 한 장면 ----------
  /** v: {mode, off(우주선에서 카메라까지), R,U,F, fov, time, dt, look} */
  R.frame = function (v) {
    const ship = F.ship, c = { R: v.R, U: v.U, F: v.F, w: R.w, h: R.h, time: v.time }; c.tan = [Math.tan(v.fov / 2) * (R.w / R.h), Math.tan(v.fov / 2)];
    R.upload(); if ((R.tick = (R.tick || 0) + 1) % 600 === 0) tidy();
    const abs = V.add(F.abs(), v.off), sun = V.len(abs), s = { abs, off: v.off, dt: v.dt, vel: ship.v, first: v.first };
    // 지금 보이는 물체들
    const objs = U.bodies.concat(F.extra).map((b) => { const rel = V.sub(F.rel(b), v.off); return { b, rel, d: V.len(rel) }; });
    const holes = U.deep.filter((d) => d.kind === 'bh').map((o) => { const rel = V.sub(F.rel(o), v.off); return { o, rel, d: V.len(rel) }; }).sort((a, b) => a.d - b.d); s.hole = holes[0];
    const mwd = V.len(V.sub(abs, U.galC)) / (U.KPC * 1); s.outside = smooth(1.2, 2.4, Math.log10(Math.max(mwd, 1)));
    s.dens = density(abs); s.hide = v.hide == null ? -1 : v.hide; s.webTint = V.lerp([1, 0.95, 0.9], [1.5, 0.7, 0.4], smooth(0.5, 1, sun / U.cmbR));
    const wr = V.sub(F.rel(U.byId.wall), v.off); s.wall = smooth(4, 1.4, V.len(wr) / U.byId.wall.stand) * smooth(40, 150, V.len(s.abs) / MPC);
    s.cmb = { show: smooth(0.755, 0.93, sun / U.cmbR), plasma: smooth(0.9985, 1.0, sun / U.cmbR), white: smooth(0.6, 1, (sun - U.cmbR) / (U.cosmo.horizon * 0.9995 - U.cmbR)) };

    // 밝은 행성이나 해가 화면을 채우면 별빛이 묻힌다
    let glow = 0, starFill = 0; for (const o of objs) { const a = Math.min(1, o.b.r / o.d); if (a < 0.002) continue; const b = box(c, o.rel, o.b.r); if (!b) continue; const area = ((b[2] - b[0]) * (b[3] - b[1])) / 4; if (o.b.kind === 'star') { starFill = Math.max(starFill, area); continue; } const st = lightOf(o.b), ph = 0.5 - 0.5 * V.dot(V.norm(o.rel), V.norm(V.sub(st.pos, o.b.pos))); glow = Math.max(glow, Math.sqrt(area) * ph); }
    const want = 1 - 0.72 * smooth(0.02, 0.55, glow) - 0.7 * smooth(0, 0.12, starFill); R.adapt += (want - R.adapt) * (v.first ? 1 : 1 - Math.exp(-v.dt / 0.8)); s.starGain = 1.15 * R.adapt; s.limit = 6.7 + s.outside * 0.4;
    const exposure = 1.05 * (1 - 0.6 * smooth(0.02, 0.5, starFill)) * (v.exposure || 1);

    const mw = milkyCache(c, s), env = environment(c, s, mw);
    if (ship && v.mode !== 'none') drawShadow(v, s, objs, holes);
    // 은하와 성운은 작게 그려 늘린다. 성운이 화면을 채우면 더 작게 그린다
    const vol = !mw && s.outside < 0.5 || U.deep.some((o) => o.kind === 'nebula' && V.len(V.sub(F.rel(o), v.off)) < o.r * 5) ? low : half;
    G.bind(vol); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); THROUGH(); if (s.cmb.plasma < 1) volumes({ ...c, w: vol.w, h: vol.h }, s, vol === low ? 56 : 88, !mw);

    G.bind(main); gl.clearColor(0, 0, 0, 1); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    sky(c, s, { mw, half: vol, shutter: 0.045 });
    flow(c, s, v);

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
    const pxr = (2 * c.tan[1]) / c.h, seen = objs.filter((o) => { const st = lightOf(o.b); return o.b.kind === 'star' || V.len(V.sub(st.pos, abs)) < 0.05 * PC; });
    const things = seen.concat(holes.filter((h) => (34 * h.o.r) / h.d > pxr * 2).map((h) => ({ ...h, hole: true }))).sort((a, b) => b.d - a.d), glares = [];
    for (const o of things) {
      if (o.hole) { const b = box(c, o.rel, o.o.r * 34); if (b) { const A = gaxes(o.o); OVER(); gl.depthMask(true); G.use(P.hole, { ...view(c), uBox: b, uCam: V.mul(o.rel, -1 / o.o.r), uAxes: m3(...A), uEnv: env, uHeat: o.o.heat, uScale: o.o.r, uJet: o.o.jet || 0 }); quad(); } continue; }
      const b = o.b, a = b.r / o.d;
      if (b.kind === 'star') {
        if (o.d > 2 * PC) continue; const near = 1 - smooth(0.05 * PC, 0.5 * PC, o.d), E = LSUN(b) * (U.AU / o.d) ** 2; glares.push({ o, a, gain: clamp(E ** 0.3, 0.006, 2.2) * near });
        if (a > pxr * 0.2) { const bb = box(c, o.rel, b.r * 1.16); if (bb) { OVER(); gl.depthMask(true); G.use(P.star, { ...view(c), uBox: bb, uCam: V.mul(o.rel, -1 / b.r), uRadius: b.r, uTemp: b.temp, uNear: smooth(0.03, 0.11, a), uAxes: m3(...(b.axes || [[1, 0, 0], [0, 1, 0], [0, 0, 1]])) }); quad(); } }
        continue;
      }
      if (a > pxr * 0.9) drawPlanet(c, s, b, o.rel);
      else { const st = lightOf(b), ds = V.len(V.sub(st.pos, b.pos)), ph = 0.5 - 0.5 * V.dot(V.mul(o.rel, 1 / o.d), V.norm(V.sub(st.pos, b.pos))), m = -26.7 - 2.5 * Math.log10(Math.max(1e-30, 0.3 * ph * a * a * (U.AU / ds) ** 2 * LSUN(st))); gl.disable(gl.DEPTH_TEST); ADD(); gl.depthMask(false); magDot(c, V.mul(o.rel, 1 / o.d), m, V.lerp(R.tone(b), [1, 1, 1], 0.5), s); gl.enable(gl.DEPTH_TEST); }
    }
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); ADD(); R.sunlight = 0;
    for (const g of glares) { const vis = visible(g.o.rel, g.o.b.r, g.o.b, objs); if (g.o.b.id === 'sun') R.sunlight = vis; if (vis <= 0 || g.gain < 0.004) continue; G.use(P.glare, { ...view(c), uDir: V.mul(g.o.rel, 1 / g.o.d), uCol: V.lerp([1, 1, 1], R.kelvin(g.o.b.temp), 0.6), uAng: g.a, uNear: smooth(0.03, 0.11, g.a), uGain: g.gain * vis }); G.tri(); }
    gl.enable(gl.DEPTH_TEST);
    ice(c, s, objs, v);
    if (v.mode !== 'none') drawShip(c, s, v, env);

    // 합치기, 번짐, 톤 조정
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, main.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolved.f); gl.blitFramebuffer(0, 0, R.w, R.h, 0, 0, R.w, R.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    let src = resolved; bloom.forEach((b, i) => { G.bind(b); G.use(P.down, { uTex: src, uFirst: i === 0 ? 1 : 0 }); G.tri(); src = b; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = bloom.length - 1; i > 0; i--) { G.bind(bloom[i - 1]); G.use(P.upsample, { uTex: bloom[i], uK: 0.85 }); G.tri(); } gl.disable(gl.BLEND);
    G.bind(null, R.w, R.h); G.use(P.final, { uTex: resolved, uBloom: bloom[0], uExp: exposure, uTime: v.time, uWarp: v.warp || 0, uBloomK: 0.028, uFade: v.fade == null ? 1 : v.fade }); G.tri();
  };

  // 속도를 느끼게 하는 먼지 흐름. 어느 규모에서나 속력의 자릿수에 따라 흐른다
  const drift = [0, 0, 0];
  function flow(c, s, v) {
    const sp = F.ship.speed; if (sp < 2) return; const k = 0.02 + 0.035 * Math.max(0, Math.log10(sp) - 1), d = V.mul(V.norm(F.ship.v), k);
    for (let i = 0; i < 3; i++) { drift[i] += d[i] * v.dt; drift[i] -= Math.floor(drift[i]); }
    ADD(); G.use(P.field, { ...view(c), uAxes: [1, 0, 0, 0, 1, 0, 0, 0, 1], uFrac: drift, uBox: 1, uDens: 1, uFade: 0.16 + 0.5 * (v.warp || 0), uMlo: 14.5, uMhi: 18, uSeed: 77, uLim: 6.5, uGain: 0.9, uMax: 2.2, uMove: V.mul(d, -0.05 - 0.05 * (v.warp || 0)) });
    gl.bindVertexArray(G.empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 900);
  }

  // 토성 고리를 이루는 얼음덩이
  function ice(c, s, objs, v) {
    const o = objs.find((q) => q.b.ring); if (!o || o.d > o.b.ring.outer * 1.3) return; const b = o.b, n = b.axes[2], h = -V.dot(o.rel, n), rel = V.mul(o.rel, -1), rr = V.len(V.mad(rel, n, -h)); if (Math.abs(h) > 14000 || rr < b.ring.inner || rr > b.ring.outer) return;
    const sun = V.norm(V.mul(b.pos, -1)); OVER(); gl.depthMask(true); G.use(P.rock, { ...view(c), uPlane: n, uPlaneD: -h, uThin: 2600, uSun: sun, uCol: [0.82, 0.77, 0.7], uGain: 1.3, uAlpha: 1 }); gl.bindVertexArray(mesh.rock.v);
    for (const [B, size, cnt] of [[26000, 260, 2600], [7000, 60, 2600]]) { G.set(P.rock, { uFrac: rel.map((x) => x / B - Math.floor(x / B)), uBox: B, uSize: size }); gl.drawElementsInstanced(gl.TRIANGLES, mesh.rock.n, gl.UNSIGNED_INT, 0, cnt); }
  }

  // ---------- 우주선 ----------
  const light = { dir: [0, 0, 1], col: [0, 0, 0], m: ID };
  const rotZ = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function parts(v) {
    if (v.mode !== 'cockpit') return [[mesh.hull, ID], [mesh.ring, rotZ(v.time * 0.62)]];
    const i = v.input, t = (M, x, rx, rz) => { const a = Q.mul(Q.axis([1, 0, 0], rx), Q.axis([0, 0, 1], rz)), X = Q.rot(a, [1, 0, 0]), Y = Q.rot(a, [0, 1, 0]), Z = Q.rot(a, [0, 0, 1]); return [M, [...X, 0, ...Y, 0, ...Z, 0, ...x, 1]]; };
    return [[mesh.cabin, ID], t(mesh.stick, [0.82, -0.617, -0.22], i.pitch * 0.22, -(i.yaw + i.roll) * 0.2), t(mesh.lever, [-0.82, -0.63, -0.2 - v.lever * 0.2], -0.5 + v.lever * -0.5, 0)];
  }
  const shipAxes = () => m3(Q.rot(F.ship.q, [1, 0, 0]), Q.rot(F.ship.q, [0, 1, 0]), Q.rot(F.ship.q, [0, 0, 1]));
  function drawShadow(v, s, objs, holes) {
    // 가장 밝게 비추는 광원을 고른다
    let best = null, E = 0; for (const o of objs) if (o.b.kind === 'star') { const e = LSUN(o.b) * (U.AU / o.d) ** 2; if (e > E) { E = e; best = o; } }
    light.dir = best ? V.mul(best.rel, 1 / best.d) : [0, 0, 1]; let k = clamp(1.15 + 0.12 * Math.log10(Math.max(E, 1e-12)), 0, 1.6); k *= best ? visible(best.rel, best.b.r, best.b, objs) : 0; light.col = best ? V.mul(V.lerp([1, 1, 1], R.kelvin(best.b.temp), 0.55), k * 1.08) : [0, 0, 0];
    const h = holes[0]; if (h && h.d < h.o.r * 200) { light.dir = V.mul(h.rel, 1 / h.d); light.col = V.mul([1, 0.72, 0.45], 1.1 * smooth(200, 15, h.d / h.o.r)); }
    const r = V.perp(light.dir), u = V.cross(light.dir, r), z = V.mul(light.dir, -1), H = v.mode === 'cockpit' ? 2.8 : 62, ce = v.mode === 'cockpit' ? [0, 0, 0] : Q.rot(F.ship.q, [0, 0, -4]), w = (a) => -V.dot(ce, a) / H;
    light.m = [r[0] / H, u[0] / H, z[0] / H, 0, r[1] / H, u[1] / H, z[1] / H, 0, r[2] / H, u[2] / H, z[2] / H, 0, w(r), w(u), w(z), 1];
    G.bind(shadow); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); G.use(P.shadow, { uShadowM: light.m, uQ: shipAxes() });
    for (const [M, m] of parts(v)) { G.set(P.shadow, { uM: m }); gl.bindVertexArray(M.v); gl.drawElements(gl.TRIANGLES, M.n, gl.UNSIGNED_INT, 0); }
    // 가까운 행성이 되비추는 빛
    light.b = [0, 0, 1]; light.bc = [0, 0, 0]; let w0 = 0; for (const o of objs) { if (o.b.kind === 'star') continue; const a = (o.b.r / o.d) ** 2; if (a < 1e-4) continue; const st = lightOf(o.b), ph = clamp(0.5 - 0.5 * V.dot(V.mul(o.rel, 1 / o.d), V.norm(V.sub(st.pos, o.b.pos))), 0, 1); if (a * ph > w0) { w0 = a * ph; light.b = V.mul(o.rel, 1 / o.d); light.bc = V.mul(R.tone(o.b), Math.min(a, 1) * ph ** 1.5 * 0.75); } }
    // 성운과 은하 곁에서는 그 빛이 은은하게 닿는다
    if (w0 < 0.01) for (const o of U.deep) { if (o.kind !== 'nebula' && o.kind !== 'galaxy') continue; const rel = F.rel(o), a = Math.min(1, o.r / V.len(rel)); if (a > 0.08) { light.b = V.norm(rel); light.bc = V.mul(o.kind === 'nebula' ? [0.5, 0.25, 0.32] : [0.4, 0.38, 0.36], a * a * 0.16); } }
    if (s.cmb.show > 0) light.bc = V.add(light.bc, V.mul([0.6, 0.3, 0.12], 0.16 * s.cmb.show + s.cmb.plasma * 0.5));
  }
  function drawShip(c, s, v, env) {
    const ship = F.ship, cock = v.mode === 'cockpit', off = cock ? V.mul(v.off, -1) : V.mul(v.off, -1), A = shipAxes(), lit = light.col[0] > 0.25 ? 1 : 0;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    G.use(P.ship, { ...view(c), uQ: A, uOff: cock ? V.mul(v.head, -1) : off, uShadowM: light.m, uNudge: cock ? 0.008 : 0.09, uSun: light.dir, uSunCol: light.col, uBounce: light.b, uBounceCol: V.mul(light.bc, cock ? 0.45 : 1), uUp: F.up(), uHeat: clamp(ship.thrust * 0.5 + ship.boost * 0.6, 0, 1), uDrive: clamp(ship.thrust * 0.6 + ship.boost * 0.5, 0, 1), uGlow: cock ? 0.02 * (v.warp || 0) : 0.02 * ship.boost, uCabin: cock ? 1 : 0, uFill: cock ? 0.035 : lit ? 0.02 : 0.12, uShadow: shadow, uScreen: screenTex || G.black, uDecal: decal, uEnv: env });
    for (const [M, m] of parts(v)) { G.set(P.ship, { uM: m }); gl.bindVertexArray(M.v); gl.drawElements(gl.TRIANGLES, M.n, gl.UNSIGNED_INT, 0); }
    if (cock) return;
    gl.enable(gl.BLEND); ADD(); gl.depthMask(false); const pw = clamp(ship.thrust, 0, 1); if (pw > 0.02) { G.use(P.plume, { ...view(c), uQ: A, uOff: off, uPower: 0.3 + pw * 1.2 + ship.boost * 0.8, uCol: V.lerp([0.16, 0.45, 1], [0.35, 0.7, 1], ship.boost) }); gl.bindVertexArray(mesh.plume.v); for (const [x, y, z, r, l] of S.Model.nozzles) { G.set(P.plume, { uAt: [x, y, z], uWid: r, uLen: l * (0.25 + pw * 0.9 + ship.boost * 1.3) }); gl.drawElements(gl.TRIANGLES, mesh.plume.n, gl.UNSIGNED_INT, 0); } }
  }
  R.gl = () => gl;
})(globalThis);
