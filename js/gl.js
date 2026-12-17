// WebGL2 도우미
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const G = (S.G = {});
  let gl;

  G.init = function (canvas) {
    gl = G.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error(S.T('이 브라우저는 WebGL2를 지원하지 않습니다.', 'This browser does not support WebGL2.'));
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error(S.T('이 그래픽 장치는 HDR 렌더링을 지원하지 않습니다.', 'This graphics device does not support HDR rendering.'));
    gl.getExtension('OES_texture_float_linear');
    G.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    G.empty = gl.createVertexArray();
    G.black = G.texture(1, 1, { data: new Uint8Array([0, 0, 0, 255]) });
    G.white = G.texture(1, 1, { data: new Uint8Array([255, 255, 255, 255]) });
    G.flat = G.texture(1, 1, { data: new Uint8Array([128, 128, 255, 255]) });
    return gl;
  };

  G.program = function (name, vs, fs) {
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, S.GLSL.head + src); gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${S.T('셰이더', 'Shader')} ${name}: ${gl.getShaderInfoLog(v) || ''}${gl.getShaderInfoLog(f) || ''}${gl.getProgramInfoLog(p) || ''}`);
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); let unit = 0;
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i), key = a.name.replace('[0]', ''), loc = gl.getUniformLocation(p, a.name);
      u[key] = { loc, type: a.type, size: a.size };
      if ([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW].includes(a.type)) u[key].unit = unit++;
    }
    return { p, u, name };
  };
  const target = () => ({ [gl.SAMPLER_2D]: gl.TEXTURE_2D, [gl.SAMPLER_2D_SHADOW]: gl.TEXTURE_2D, [gl.SAMPLER_3D]: gl.TEXTURE_3D, [gl.SAMPLER_CUBE]: gl.TEXTURE_CUBE_MAP });
  let targets;
  G.use = function (prog, vals) { gl.useProgram(prog.p); if (vals) G.set(prog, vals); };
  G.set = function (prog, vals) {
    targets = targets || target();
    for (const k in vals) {
      const u = prog.u[k], v = vals[k];
      if (!u || v == null) continue;
      if (u.unit != null) { gl.activeTexture(gl.TEXTURE0 + u.unit); gl.bindTexture(targets[u.type], v.tex || v); gl.uniform1i(u.loc, u.unit); continue; }
      switch (u.type) {
        case gl.FLOAT: u.size > 1 ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.INT: case gl.BOOL: u.size > 1 ? gl.uniform1iv(u.loc, v) : gl.uniform1i(u.loc, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
        default: throw new Error(`${prog.name}.${k} 형식 미지원`);
      }
    }
  };

  G.texture = function (w, h, o = {}) {
    const t = gl.createTexture(), T = gl.TEXTURE_2D;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, t);
    gl.texImage2D(T, 0, o.internal || gl.RGBA8, w, h, 0, o.format || gl.RGBA, o.type || gl.UNSIGNED_BYTE, o.data || null);
    const f = o.filter || gl.LINEAR, c = o.wrap || gl.CLAMP_TO_EDGE;
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, o.min || f); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, c); gl.texParameteri(T, gl.TEXTURE_WRAP_T, o.wrapT || c);
    return { tex: t, w, h };
  };
  G.imageTexture = function (img, o = {}) {
    const t = gl.createTexture(), T = gl.TEXTURE_2D;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, t);
    gl.texImage2D(T, 0, o.srgb === false ? gl.RGBA8 : gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(T);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, o.clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (G.aniso) gl.texParameterf(T, G.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return { tex: t, w: img.width, h: img.height };
  };
  G.fbo = function (w, h, o = {}) {
    const color = G.texture(w, h, { internal: o.internal || gl.RGBA16F, format: o.format || gl.RGBA, type: o.type || gl.HALF_FLOAT, filter: o.filter });
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color.tex, 0);
    return { f, tex: color.tex, w, h };
  };
  // 여러 표본으로 그린 뒤 한 장으로 합치는 주 화면
  G.msaa = function (w, h, samples) {
    const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT32F, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error(S.T('화면 버퍼를 만들지 못했습니다.', 'Could not create a screen buffer.'));
    return { f, w, h, c, d, free() { gl.deleteFramebuffer(f); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); } };
  };
  G.freeFbo = (o) => { if (o) { gl.deleteFramebuffer(o.f); gl.deleteTexture(o.tex); } };
  G.bind = (o, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : w, o ? o.h : h); };
  G.tri = () => { gl.bindVertexArray(G.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  /** attrs: [[위치, 개수, 형식, 정규화, 간격, 시작, 나눔], ...] */
  G.vao = function (data, attrs, index) {
    const v = gl.createVertexArray(); gl.bindVertexArray(v);
    const bufs = (Array.isArray(data) ? data : [data]).map((d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; });
    for (const [loc, size, type, norm, stride, off, div, buf] of attrs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[buf || 0]); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, stride, off);
      if (div) gl.vertexAttribDivisor(loc, div);
    }
    if (index) { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
    gl.bindVertexArray(null);
    return v;
  };

  // 사방으로 이어지는 3차원 잡음. rgb는 서로 다른 잡음, a는 세포 모양
  G.noise3d = function (n = 64) {
    let seed = 1234567; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const layer = (period) => {
      const g = new Float32Array(period ** 3 * 3);
      for (let i = 0; i < g.length; i += 3) { const z = rnd() * 2 - 1, a = rnd() * 6.2832, r = Math.sqrt(1 - z * z); g[i] = r * Math.cos(a); g[i + 1] = r * Math.sin(a); g[i + 2] = z; }
      const out = new Float32Array(n ** 3), f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
      for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
        const px = (x / n) * period, py = (y / n) * period, pz = (z / n) * period, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz), fx = px - ix, fy = py - iy, fz = pz - iz, u = f(fx), v = f(fy), w = f(fz);
        const d = (a, b, c) => { const i = (((iz + c) % period) * period + ((iy + b) % period)) * period + ((ix + a) % period); return g[i * 3] * (fx - a) + g[i * 3 + 1] * (fy - b) + g[i * 3 + 2] * (fz - c); };
        const l = (a, b, t) => a + (b - a) * t;
        out[o] = l(l(l(d(0, 0, 0), d(1, 0, 0), u), l(d(0, 1, 0), d(1, 1, 0), u), v), l(l(d(0, 0, 1), d(1, 0, 1), u), l(d(0, 1, 1), d(1, 1, 1), u), v), w);
      }
      return out;
    };
    const px = new Uint8Array(n ** 3 * 4);
    for (let c = 0; c < 3; c++) { const a = layer(8), b = layer(16), d = layer(32); for (let i = 0; i < n ** 3; i++) px[i * 4 + c] = Math.max(0, Math.min(255, 127.5 + 127.5 * 1.25 * (a[i] + b[i] * 0.5 + d[i] * 0.25))); }
    const cells = 8, pts = []; for (let i = 0; i < cells ** 3; i++) pts.push([rnd(), rnd(), rnd()]);
    for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
      const q = [(x / n) * cells, (y / n) * cells, (z / n) * cells], b = q.map(Math.floor); let m = 9;
      for (let dz = -1; dz < 2; dz++) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
        const w = [b[0] + dx, b[1] + dy, b[2] + dz].map((v) => (v + cells) % cells), p = pts[(w[2] * cells + w[1]) * cells + w[0]];
        const ex = b[0] + dx + p[0] - q[0], ey = b[1] + dy + p[1] - q[1], ez = b[2] + dz + p[2] - q[2]; m = Math.min(m, ex * ex + ey * ey + ez * ez);
      }
      px[o * 4 + 3] = Math.min(255, Math.sqrt(m) * 255);
    }
    const t = gl.createTexture(), T = gl.TEXTURE_3D; gl.bindTexture(T, t);
    gl.texImage3D(T, 0, gl.RGBA8, n, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(T);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(T, a, gl.REPEAT);
    return { tex: t };
  };

  G.bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
})(globalThis);
