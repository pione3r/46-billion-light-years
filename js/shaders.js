// 셰이더 모음. 좌표는 모두 카메라 기준이고, 깊이는 1m~500억 광년을 담도록 로그로 적는다.
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const L = (S.GLSL = {});

  L.head = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow;
#define PI 3.14159265
// 반올림 오차로 밑이 아주 조금 음수가 되면 결과가 NaN이 되어 화면에 검게 번진다
float powSafe(float x, float y){ return pow(max(x, 0.0), y); }
vec3 powSafe(vec3 x, vec3 y){ return pow(max(x, vec3(0.0)), y); }
#define pow powSafe
float logDepth(float m){ return log2(1.0 + max(m, 0.0)) / 92.0; }
vec3 kelvin(float t){
  t = clamp(t, 1000.0, 40000.0) / 100.0; vec3 c;
  c.r = t <= 66.0 ? 1.0 : clamp(1.2929 * pow(t - 60.0, -0.1332), 0.0, 1.0);
  c.g = t <= 66.0 ? clamp(0.39008 * log(t) - 0.63184, 0.0, 1.0) : clamp(1.1299 * pow(t - 60.0, -0.0755), 0.0, 1.0);
  c.b = t >= 66.0 ? 1.0 : t <= 19.0 ? 0.0 : clamp(0.54321 * log(t - 10.0) - 1.19625, 0.0, 1.0);
  return c * c;
}
float sq(float x){ return x * x; }
float hash1(float n){ return fract(sin(n) * 43758.5453); }
// 화소마다 다른 난수. 부피를 훑을 때 층이 보이지 않게 한다
float jit(vec2 p){ uvec2 q = uvec2(p); uint x = q.x * 1973u + q.y * 9277u + 26699u; x = (x ^ 61u) ^ (x >> 16); x *= 9u; x ^= x >> 4; x *= 0x27d4eb2du; x ^= x >> 15; return float(x >> 8) / 16777216.0; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
  const RAY = `uniform vec3 uR, uU, uF; uniform vec2 uTan;
vec3 rayDir(vec2 ndc){ return normalize(uF + ndc.x * uTan.x * uR + ndc.y * uTan.y * uU); }
`;
  L.full = `out vec2 vNdc; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vNdc = p * 2.0 - 1.0; gl_Position = vec4(vNdc, 0.0, 1.0); }`;
  // 화면의 일부만 덮는 사각형. uBox: ndc 왼쪽 아래, 오른쪽 위
  L.box = `uniform vec4 uBox; out vec2 vNdc; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); vNdc = mix(uBox.xy, uBox.zw, p); gl_Position = vec4(vNdc, 0.0, 1.0); }`;

  // ---------- 행성 ----------
  L.planet = RAY + `
in vec2 vNdc; out vec4 o;
uniform vec3 uCam, uSun, uSunCol, uTint; uniform mat3 uAxes;
uniform float uRadius, uFlat, uPix, uTime, uBump, uGas, uIce, uSeed, uAlpha;
uniform int uLook, uHasNorm, uHasNight, uHasCloud, uHasRing, uAtm;
uniform sampler2D uTex, uNight, uCloud, uNorm, uRing; uniform sampler3D uNoise;
uniform vec2 uRingR; uniform vec3 uTau; uniform float uMie, uH, uTop; uniform vec4 uOcc;

vec2 gx, gy;
vec2 equi(vec3 p){ return vec2(0.5 + atan(p.y, p.x) / (2.0 * PI), 0.5 - asin(clamp(p.z, -1.0, 1.0)) / PI); }
void grads(vec2 uv){ gx = dFdx(uv); gy = dFdy(uv); gx.x -= round(gx.x); gy.x -= round(gy.x); gx = clamp(gx, -0.03, 0.03); gy = clamp(gy, -0.03, 0.03); }
vec4 tx(sampler2D s, vec2 uv){ return textureGrad(s, uv, gx, gy); }
float fbm(vec3 p){ float a = 0.0, w = 0.5; for(int i = 0; i < 5; i++){ a += w * (texture(uNoise, p).r - 0.5); p = p * 2.03 + 0.17; w *= 0.5; } return a * 2.0; }

// 채프만 근사: 높이 x(척도 높이 단위 반지름), 천정각 코사인 c 방향의 대기 두께
float chap(float x, float c){
  float k = sqrt(1.5707963 * x);
  if(c >= 0.0) return k / ((k - 1.0) * c + 1.0);
  float s = sqrt(max(1.0 - c * c, 0.0)), x0 = max(s * x, 1.0);
  return 2.0 * sqrt(1.5707963 * x0) * exp(min(x - x0, 60.0)) - k / ((k - 1.0) * -c + 1.0);
}
vec3 sunThrough(vec3 p, vec3 s){
  if(uAtm == 0) return vec3(1.0);
  float r = length(p), h = max(r - 1.0, 0.0), od = exp(-h / uH) * min(chap(r / uH, dot(p, s) / r), 1e4);
  return exp(-(uTau + uMie * 1.1) * od);
}
float ringShadow(vec3 p, vec3 s){
  if(uHasRing == 0) return 1.0;
  float t = -p.z / s.z; if(t <= 0.0) return 1.0;
  float r = length(p.xy + s.xy * t), u = (r - uRingR.x) / (uRingR.y - uRingR.x);
  if(u < 0.0 || u > 1.0) return 1.0;
  return 1.0 - 0.92 * textureLod(uRing, vec2(u, 0.5), 2.0).a;
}

// 사진이 없는 외계 행성의 지표. 실제 모습은 알려지지 않았다
vec3 guess(vec3 p, vec3 s, out float spec, out float night){
  float n = fbm(p * 0.35 + uSeed), m = fbm(p * 1.3 + uSeed * 2.0), day = dot(p, s); spec = 0.0; night = 0.0;
  if(uLook == 1){ float crack = smoothstep(0.07, 0.0, abs(fbm(p * 0.6 + uSeed * 3.0))); night = crack * smoothstep(-0.5, 0.9, day + n) * 1.4; return mix(vec3(0.12, 0.085, 0.07), vec3(0.36, 0.22, 0.14), clamp(n + m + 0.5, 0.0, 1.0)); }
  if(uLook == 2) return mix(vec3(0.46, 0.27, 0.16), vec3(0.7, 0.52, 0.36), clamp(n * 1.4 + m * 0.6 + 0.5, 0.0, 1.0));
  if(uLook == 3 || uLook == 4){
    float melt = smoothstep(uLook == 3 ? 0.12 : 0.5, uLook == 3 ? 0.34 : 0.66, day + n * 0.35), land = smoothstep(0.06, 0.12, n + m * 0.35);
    vec3 sea = vec3(0.012, 0.05, 0.1), soil = mix(vec3(0.24, 0.19, 0.12), vec3(0.16, 0.12, 0.09), m + 0.5), ice = vec3(0.72, 0.78, 0.84) * (0.85 + m * 0.4);
    spec = melt * (1.0 - land); return mix(ice, mix(sea, soil, land), melt);
  }
  return mix(vec3(0.5, 0.53, 0.58), vec3(0.8, 0.83, 0.86), clamp(n + m + 0.55, 0.0, 1.0));
}

void main(){
  vec3 d = rayDir(vNdc), ob = uCam * uAxes, db = d * uAxes, sb = uSun * uAxes;
  float k = 1.0 / (1.0 - uFlat);
  vec3 os = vec3(ob.xy, ob.z * k), ds = vec3(db.xy, db.z * k);
  float a = dot(ds, ds), b = dot(os, ds); vec3 near = os - ds * (b / a); float q = length(near);
  float tc = -b / a, pw = max(tc, 1.0) * uPix, A = 1.0 + uTop;
  float cov = clamp((1.0 - q) / pw + 0.5, 0.0, 1.0) * step(0.0, tc);
  float ta = sqrt(max(A * A - q * q, 0.0) / a), t0 = max(tc - ta, 0.0), t1 = tc + ta;
  bool air = uAtm == 1 && q < A && t1 > 0.0;
  float th = tc - sqrt(max(1.0 - q * q, 0.0) / a);
  vec3 p = os + ds * max(th, 0.0); p /= max(length(p), 1e-6);
  vec2 uv = equi(p); grads(uv);
  if(cov <= 0.0 && !air) discard;

  vec3 col = vec3(0.0);
  if(cov > 0.0){
    vec3 n = normalize(vec3(p.xy, p.z * k)), base, N = n; float spec = 0.0, night = 0.0, alt = max(th, 1e-6) * uPix;
    if(uLook > 0) base = guess(p, sb, spec, night); else base = tx(uTex, uv).rgb * uTint;
    vec3 east = normalize(vec3(-p.y, p.x, 1e-5)), north = cross(n, east);
    if(uHasNorm == 1){ vec3 m = tx(uNorm, uv).rgb * 2.0 - 1.0; N = normalize(n * sqrt(max(1.0 - dot(m.xy, m.xy), 0.1)) + east * m.x + north * m.y); }
    // 사진 해상도보다 가까이 가면 잡음으로 지형의 결을 잇는다
    vec3 g = vec3(0.0); float lum = 0.0, f = 24.0, w = 1.0;
    for(int i = 0; i < 9; i++){
      float vis = smoothstep(0.5, 0.12, alt * f) * (i < 3 ? 0.35 : 1.0);
      if(vis > 0.0){ vec4 s = texture(uNoise, p * f * 0.125 + float(i) * 0.31); g += (s.rgb - 0.5) * vis * w; lum += (s.g - 0.5) * vis * w; }
      f *= 2.7; w *= 0.86;
    }
    float sea = 0.0;
    if(uHasNight == 1){ sea = smoothstep(0.004, 0.03, base.b - base.r * 1.05) * smoothstep(0.16, 0.06, base.r); spec = sea; }
    if(uGas > 0.0) base *= 1.0 + lum * 0.16; else { N = normalize(N + g * uBump * 0.85 * (1.0 - sea)); base *= 1.0 + lum * 0.4 * (1.0 - sea); }
    float nl = dot(N, sb), geo = dot(n, sb), nv = max(dot(n, -normalize(db)), 0.02);
    vec3 light = sunThrough(p * (1.0 + 0.0002), sb) * ringShadow(p, sb) * uSunCol;
    if(uOcc.w > 0.0){ vec3 rel = uOcc.xyz * uAxes - p; float along = dot(rel, sb), off = length(rel - sb * along); if(along > 0.0) light *= smoothstep(uOcc.w * 0.2, uOcc.w * 1.9, off); }
    float diff;
    if(uAtm == 0){ float mu0 = max(nl, 0.0); diff = mix(mu0, 2.0 * mu0 / (mu0 + nv), 0.55) * smoothstep(-0.02, 0.06, geo); } // 먼지 덮인 지표의 반사(롬멜-젤리거)
    else diff = max(nl, 0.0) * smoothstep(-0.06, 0.1, geo);
    float cloud = 0.0, cshade = 1.0;
    if(uHasCloud == 1){
      vec2 cu = uv + vec2(uTime * 2e-6, 0.0); cloud = tx(uCloud, cu).r;
      cloud = clamp(cloud * 1.25 - 0.06 + (texture(uNoise, p * 9.0).r - 0.5) * 0.3 * cloud * smoothstep(0.02, 0.003, alt * 9.0), 0.0, 1.0);
      vec3 sp = normalize(p + (sb - n * geo) * 0.0035 / max(geo, 0.25)); cshade = 1.0 - 0.6 * textureLod(uCloud, equi(sp) + vec2(uTime * 2e-6, 0.0), 1.0).r;
    }
    col = base * diff * light * cshade;
    if(spec > 0.0){
      vec3 h = normalize(sb - normalize(db)); vec3 wn = normalize(n + g * 0.05); float nh = max(dot(wn, h), 0.0), fr = 0.02 + 0.98 * pow(1.0 - max(dot(h, sb), 0.0), 5.0);
      float a2 = 0.0065, dd = nh * nh * (a2 - 1.0) + 1.0; col += light * spec * cshade * fr * a2 / (PI * dd * dd) * max(geo, 0.0) * 1.3;
      col += spec * light * max(geo, 0.0) * pow(1.0 - nv, 5.0) * vec3(0.12, 0.2, 0.32);
    }
    if(uIce > 0.0){ vec3 h = normalize(sb - normalize(db)); col += light * pow(max(dot(N, h), 0.0), 60.0) * 0.16 * diff; }
    if(cloud > 0.0){ float cl = max(geo + 0.08, 0.0) / 1.08; col = mix(col, vec3(0.9, 0.92, 0.95) * (cl * 0.92) * light, cloud * 0.94); }
    if(uHasNight == 1){ float dark = smoothstep(0.06, -0.12, geo); vec3 c = max(tx(uNight, uv).rgb - 0.012, 0.0); col += c * vec3(1.5, 1.05, 0.62) * dark * (1.0 - cloud * 0.85) * 1.15; }
    col += night * vec3(2.4, 0.5, 0.08) * 0.6;
    col *= 1.25;
  }
  float T = 1.0 - cov; vec3 tr = vec3(1.0), sc = vec3(0.0);
  if(air){
    float te = cov > 0.5 ? max(th, 0.0) : t1, dt = (te - t0) / 14.0, cs = dot(normalize(db), sb), dl = dt * sqrt(a);
    float pr = 0.0597 * (1.0 + cs * cs), gg = 0.76, pm = 0.0796 * (1.0 - gg * gg) / pow(1.0 + gg * gg - 2.0 * gg * cs, 1.5);
    float j = ign(gl_FragCoord.xy);
    for(int i = 0; i < 14; i++){
      vec3 s = os + ds * (t0 + dt * (float(i) + j)); float r = length(s), rho = exp(-max(r - 1.0, 0.0) / uH) / uH * dl;
      vec3 ext = (uTau + uMie * 1.1) * rho, lit = sunThrough(s, sb) * uSunCol;
      sc += tr * exp(-ext * 0.5) * lit * (uTau * rho * (pr + 0.012) + uMie * rho * (pm + 0.008)); tr *= exp(-ext);
    }
    sc *= 5.0;
  }
  vec3 outc = col * cov * tr + sc; float alpha = 1.0 - T * dot(tr, vec3(0.3333));
  if(alpha < 0.0005 && max(outc.r, outc.b) < 0.0004) discard;
  o = vec4(outc, alpha) * uAlpha;
  gl_FragDepth = logDepth((cov > 0.5 ? max(th, 0.0) : t1) * uRadius);
}`;

  // ---------- 고리 ----------
  L.ring = RAY + `
in vec2 vNdc; out vec4 o;
uniform vec3 uCam, uSun; uniform mat3 uAxes; uniform float uRadius, uPix, uFlat; uniform vec2 uRingR; uniform sampler2D uRing; uniform sampler3D uNoise;
void main(){
  vec3 d = rayDir(vNdc), ob = uCam * uAxes, db = d * uAxes, sb = uSun * uAxes;
  float t = -ob.z / db.z; if(t <= 0.0 || t > 1e6) discard;
  vec2 q = ob.xy + db.xy * t; float r = length(q), u = (r - uRingR.x) / (uRingR.y - uRingR.x), fw = fwidth(u);
  if(u < 0.0 || u > 1.0) discard;
  vec4 c = textureLod(uRing, vec2(u, 0.5), clamp(log2(fw * 4096.0), 0.0, 10.0));
  // 가까이 가면 잔고랑이 보인다
  float f = 900.0, fine = 0.0; for(int i = 0; i < 4; i++){ fine += (texture(uNoise, vec3(u * f, 0.37 + float(i) * 0.2, 0.5)).r - 0.5) * smoothstep(0.02, 0.002, fw * f * 0.1); f *= 3.7; }
  float op = clamp(c.a * (1.0 + fine * 0.9), 0.0, 1.0);
  float same = step(0.0, ob.z * sb.z), el = abs(sb.z), tau = -log(max(1.0 - op * 0.97, 0.02));
  float refl = op * (0.35 + 0.65 * sqrt(el)) * 1.7, thru = (exp(-tau) * tau) * (0.5 + pow(max(dot(normalize(db), sb), 0.0), 4.0) * 2.0);
  float I = mix(thru, refl, same) * 1.45 * smoothstep(0.0, 0.05, el);
  vec3 p = vec3(q, 0.0); float al = dot(p, sb); vec3 off = p - sb * al; off.z /= 1.0 - uFlat; if(al < 0.0) I *= mix(0.012, 1.0, smoothstep(0.985, 1.015, length(off)));
  vec3 col = pow(c.rgb, vec3(1.25)) * I * 1.15; float e = smoothstep(0.0, 2.0, u / fw) * smoothstep(0.0, 2.0, (1.0 - u) / fw);
  o = vec4(col * e, op * e * 0.96); gl_FragDepth = logDepth(t * uRadius);
}`;

  // ---------- 항성 ----------
  L.star = RAY + `
in vec2 vNdc; out vec4 o; uniform vec3 uCam; uniform float uRadius, uPix, uTemp, uTime, uNear; uniform sampler3D uNoise; uniform mat3 uAxes;
float nz(vec3 p, float f, float px, int c){ return textureLod(uNoise, p * f, max(log2(px * f * 64.0), 0.0))[c]; }
void main(){
  vec3 d = rayDir(vNdc); float b = dot(uCam, d); if(b > 0.0) discard; vec3 n0 = uCam - d * b; float q = length(n0), px = max(-b, 1.0) * uPix, cov = clamp((1.0 - q) / px + 0.5, 0.0, 1.0);
  // 가까이서는 태양 필터를 낀 것처럼 어둡게 보여 준다. 실제 밝기로는 아무 무늬도 보이지 않는다
  float Tv = uTemp * mix(0.6, 1.0, smoothstep(6500.0, 11000.0, uTemp)); vec3 col = vec3(0.0);
  if(cov > 0.0){
    float t = -b - sqrt(max(1.0 - q * q, 0.0)); vec3 p = normalize(uCam + d * t), s = p * uAxes; float mu = max(dot(p, -d), 0.0), fp = t * uPix / max(mu, 0.15), g = 0.0, w = 0.5, f = 2.1;
    vec3 wp = s + (vec3(nz(s, 1.3, fp, 0), nz(s, 1.3, fp, 1), nz(s, 1.3, fp, 2)) - 0.5) * 0.09;
    for(int i = 0; i < 6; i++){ vec3 x = wp + vec3(0.0, uTime * 0.0015, uTime * 0.001) * float(i + 1) / f * 3.0; g += w * (nz(x, f, fp, 0) - 0.5); f *= 2.17; w *= 0.9; }
    float belt = smoothstep(0.68, 0.4, abs(s.z)) * smoothstep(0.03, 0.14, abs(s.z)), act = smoothstep(0.5, 0.68, nz(wp, 0.85, fp, 1)) * belt;
    float sp = nz(wp, 3.1, fp, 2) * 0.72 + nz(wp, 9.7, fp, 0) * 0.28, pen = smoothstep(0.64, 0.665, sp) * smoothstep(0.35, 0.8, act), umb = smoothstep(0.685, 0.705, sp) * smoothstep(0.35, 0.8, act);
    float r1 = nz(wp, 2.6, fp, 0) - 0.5 + (nz(wp, 7.3, fp, 1) - 0.5) * 0.5, r2 = nz(wp, 6.1, fp, 2) - 0.5 + (nz(wp, 17.0, fp, 0) - 0.5) * 0.5, loop = act * (exp(-sq(r2 / 0.035)) * 0.9 + 0.3), dark = exp(-sq(r1 / 0.012)) * smoothstep(0.52, 0.64, nz(wp, 1.1, fp, 2)) * 0.45;
    float limb = mix(0.3, 1.0, pow(mu, 0.6)), I = limb * max(1.0 + g * 1.9, 0.12) * (1.0 - 0.42 * pen - 0.42 * umb) * (1.0 - dark) + loop * (0.8 + 0.5 * (1.0 - mu));
    vec3 near = kelvin(Tv * (1.0 + g * 0.16 + loop * 0.3 - umb * 0.2) * mix(0.8, 1.0, pow(mu, 0.5))) * mix(vec3(1.0, 0.62, 0.3), vec3(1.0), smoothstep(6500.0, 11000.0, uTemp)) * I * 1.7;
    vec3 far = kelvin(uTemp * mix(0.85, 1.0, pow(mu, 0.45))) * (1.0 + g * 0.5) * 7.0;
    col = mix(far, near, uNear) * cov; gl_FragDepth = logDepth(t * uRadius);
  } else gl_FragDepth = logDepth(-b * uRadius);
  // 가장자리 바로 위로 솟은 홍염
  if(uNear > 0.0 && cov < 1.0){
    float h = q - 1.0; vec3 e = n0 / q * uAxes; float k = nz(e, 1.9, px, 1), a = nz(e * (1.0 + h * 0.6), 5.0, px, 0) - 0.5 + (nz(e * (1.0 + h * 1.6), 13.0, px, 2) - 0.5) * 0.6, top = 0.006 + 0.1 * smoothstep(0.6, 0.78, k);
    float rim = exp(-h / 0.0045) * 0.8, pro = exp(-sq(a / 0.06)) * smoothstep(top, top * 0.3, h) * smoothstep(0.6, 0.68, k) * 1.1;
    col += kelvin(Tv * 0.72) * vec3(1.0, 0.75, 0.7) * (rim + pro) * uNear * (1.0 - cov);
  }
  o = vec4(col, cov);
}`;
  // 별빛의 번짐과 코로나
  L.glare = RAY + `
in vec2 vNdc; out vec4 o; uniform vec3 uDir, uCol; uniform float uAng, uGain, uTime, uNear; uniform sampler3D uNoise;
void main(){
  vec3 d = rayDir(vNdc); float c = clamp(dot(d, uDir), -1.0, 1.0), a = acos(c), x = a / uAng;
  vec3 e = normalize(d - uDir * c + 1e-9), u = normalize(cross(uDir, vec3(0.31, 0.2, 0.93))), v = cross(uDir, u); float th = atan(dot(e, v), dot(e, u));
  float cor = 0.0;
  if(x > 1.0){ // 자기장을 따라 뻗은 코로나 줄기
    float l = log(x), k = textureLod(uNoise, e * 0.33 + uTime * 0.0012, 0.0).r, k2 = textureLod(uNoise, e * 1.1 + l * 0.05 + uTime * 0.002, 0.0).g, k3 = textureLod(uNoise, e * 3.7 + l * 0.09, 0.0).b;
    float str = smoothstep(0.3, 0.75, k) * (0.35 + 1.3 * smoothstep(0.25, 0.8, k2 * 0.65 + k3 * 0.35)); cor = (pow(x, -5.5) * 0.9 + pow(x, -2.3) * str * 0.75) * mix(1.5, 0.42, uNear) * smoothstep(0.004, 0.03, uAng); }
  float halo = 0.00022 / (a * a + 0.000035) + 0.0016 * exp(-a * 3.2) / (a + 0.06), ray = pow(abs(cos(th * 3.0 + 0.4)), 60.0) * 0.00035 / (a * a * 1.2 + 0.0004) * smoothstep(0.35, 0.0, a);
    o = vec4(uCol * ((halo + ray) * uGain * mix(1.0, 0.07 * smoothstep(0.9, 1.1, x), uNear) + cor), 0.0);
}`;

  // ---------- 별 점 ----------
  const STARVS = `
uniform vec3 uR, uU, uF, uMove; uniform vec2 uTan, uRes; uniform float uLim, uGain, uMax;
out vec2 vP; out vec3 vC; flat out vec2 vS;
void emit(vec3 rel, float M, vec3 col, float d, float fade){
  float m = M + 2.1714724 * log(max(d, 1e-9)) - 5.0, flux = pow(10.0, -0.4 * (m - uLim));
  float I = flux < 1.0 ? flux * 0.55 : 0.55 * pow(flux, 0.42), size = flux < 1.0 ? 1.5 : min(1.5 * pow(flux, 0.17), uMax);
  I *= uGain * fade; vP = vec2(0.0); vC = vec3(0.0); vS = vec2(1.0);
  vec3 c = vec3(dot(rel, uR), dot(rel, uU), dot(rel, uF)); gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  if(I < 0.006 || c.z <= 0.0) return;
  vec2 A = c.xy / (c.z * uTan) * uRes * 0.5; vec3 r2 = rel + uMove; vec3 k = vec3(dot(r2, uR), dot(r2, uU), dot(r2, uF)); vec2 B = A;
  if(k.z > c.z * 0.02) { B = k.xy / (k.z * uTan) * uRes * 0.5; vec2 s = B - A; float l = length(s); if(l > uRes.y * 0.45) B = A + s / l * uRes.y * 0.45; }
  vec2 ax = B - A; float len = length(ax); ax = len > 0.5 ? ax / len : vec2(1.0, 0.0); vec2 ay = vec2(-ax.y, ax.x);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float hw = size * 2.2;
  vec2 px = (A + B) * 0.5 + ax * q.x * (len * 0.5 + hw) + ay * q.y * hw;
  vP = vec2(q.x * (len * 0.5 + hw), q.y * hw); vS = vec2(len * 0.5, size); vC = col * I * max(size * 2.0 / (size * 2.0 + len), 0.035);
  gl_Position = vec4(px / (uRes * 0.5), 0.0, 1.0);
}
vec3 bv(float ci){ ci = clamp(ci, -0.4, 2.0); float t = 4600.0 * (1.0 / (0.92 * ci + 1.7) + 1.0 / (0.92 * ci + 0.62)); return mix(vec3(1.0), kelvin(t), 0.8); }
`;
  L.starVS = STARVS + `
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aM; uniform vec3 uCam, uLow; uniform int uHide;
void main(){ vec3 rel = (aPos - uCam) - uLow; float d = length(rel); emit(rel, aM.x * 32.0 - 12.0, bv(aM.y * 2.6 - 0.4), d, gl_InstanceID == uHide ? 0.0 : 1.0); }`;
  // 관측 목록 너머의 별. 통계에 맞춰 카메라 둘레에 만들어 낸다
  L.fieldVS = STARVS + `
uniform vec3 uFrac; uniform mat3 uAxes; uniform float uBox, uDens, uFade, uMlo, uMhi, uSeed;
uint h(uint x){ x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float rf(inout uint s){ s = h(s + 0x9e3779b9u); return float(s >> 8) / 16777216.0; }
void main(){
  uint s = h(uint(gl_InstanceID) + uint(uSeed) * 7919u); vec3 b = vec3(rf(s), rf(s), rf(s)); float k = rf(s), m = rf(s), c = rf(s);
  vec3 rel = uAxes * ((fract(b - uFrac) - 0.5) * uBox); float d = length(rel);
  float M = mix(uMlo, uMhi, sqrt(m)), ci = M < 1.0 ? mix(-0.25, 1.5, step(0.45, c) * (0.6 + c * 0.5)) : mix(0.1, 1.5, clamp((M - 1.0) / 11.0, 0.0, 1.0)) + (c - 0.5) * 0.3;
  emit(rel, M, bv(ci), d, uFade * step(k, uDens) * smoothstep(0.5, 0.36, d / uBox));
}`;
  // 원반으로 보이지 않을 만큼 먼 행성과 은하
  L.dotVS = STARVS + `
uniform vec3 uDir, uCol; uniform float uMag;
void main(){ emit(uDir, uMag, uCol, 10.0, 1.0); }`;
  L.starFS = `in vec2 vP; in vec3 vC; flat in vec2 vS; out vec4 o;
void main(){ vec2 p = vec2(max(abs(vP.x) - vS.x, 0.0), vP.y) / vS.y; float r = dot(p, p); o = vec4(vC * (exp(-r * 2.6) + 0.02 * exp(-r * 0.5)), 0.0); }`;

  // ---------- 은하 점 ----------
  L.galVS = `
layout(location=0) in vec3 aPos; layout(location=1) in float aLum; layout(location=2) in float aType;
uniform vec3 uCam, uR, uU, uF; uniform vec2 uTan, uRes; uniform float uScale, uGain, uSize, uFar, uSeed; uniform int uMode; uniform vec3 uTint;
out vec3 vC; flat out vec4 vG;
void main(){
  vec3 rel = aPos * uScale - uCam; float d = length(rel); vec3 c = vec3(dot(rel, uR), dot(rel, uU), dot(rel, uF));
  gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 0.0, 1.0); vC = vec3(0.0); vG = vec4(0.0);
  if(c.z <= 0.0) return;
  float id = float(gl_VertexID) + uSeed, h = hash1(id * 0.137), L = uMode == 0 ? aLum : 0.35 + 0.5 * h * h;
  float px = uSize * mix(0.5, 1.5, L) / d * uRes.y * 0.5 / uTan.y, size = clamp(px, 1.6, 120.0);
  float I = uGain * pow(L, 1.5) * clamp(px * px * 0.5, 0.05, 1.0) * smoothstep(uFar, uFar * 0.6, d) * smoothstep(110.0, 50.0, px);
  if(I < 0.004) return;
  bool ell = uMode == 0 ? aType < 0.002 : h > 0.75;
  vC = I * uTint * (ell ? vec3(1.0, 0.72, 0.46) : mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.86, 0.68), hash1(id * 0.31)));
  vG = vec4(hash1(id * 0.71) * PI, ell ? mix(0.65, 1.0, h) : mix(0.18, 0.95, hash1(id * 0.53)), size, ell ? 0.0 : h > 0.4 ? 1.0 : -1.0);
  gl_PointSize = size * 2.4; gl_Position = vec4(c.xy / (c.z * uTan), 0.0, 1.0);
}`;
  L.galFS = `in vec3 vC; flat in vec4 vG; out vec4 o;
void main(){
  vec2 p = (gl_PointCoord * 2.0 - 1.0) * 1.2; if(vG.z < 4.0){ float r = dot(p, p); o = vec4(vC * exp(-r * 3.0), 0.0); return; }
  float s = sin(vG.x), c = cos(vG.x); p = vec2(c * p.x + s * p.y, (-s * p.x + c * p.y) / vG.y); float r = length(p), a = atan(p.y, p.x);
  float arm = vG.w == 0.0 ? 0.5 : pow(0.5 + 0.5 * cos(2.0 * a + vG.w * log(r + 0.05) * 5.5), 1.6);
  float core = exp(-r * 9.0) * 1.6, disc = exp(-r * 3.1) * mix(0.35, 1.15, arm * smoothstep(5.0, 14.0, vG.z) + 0.45 * (1.0 - smoothstep(5.0, 14.0, vG.z)));
  o = vec4((mix(vC, vC.rrr * vec3(1.0, 0.8, 0.58), exp(-r * 4.0)) * (core + disc)) * smoothstep(1.2, 0.8, r), 0.0);
}`;

  // ---------- 은하 (부피 렌더링) ----------
  // 위에서 본 은하 지도. r 늙은 별, g 젊은 팔, b 먼지, a 수소 구름
  L.gmap = `in vec2 vNdc; out vec4 o; uniform int uKind; uniform sampler3D uNoise;
float n(vec2 p, float z){ return texture(uNoise, vec3(p, z)).r - 0.5; }
float fb(vec2 p, float z){ float a = 0.0, w = 1.0; for(int i = 0; i < 5; i++){ a += w * n(p, z); p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.07 + 0.13; w *= 0.55; } return a; }
vec2 wind(float r, float a, float tp){ float h = a - log(max(r, 0.03)) / tp; return r * vec2(cos(h), sin(h)); } // 회전으로 감겨 늘어난 무늬를 만드는 좌표
float arms(float ph, float m, float sharp){ return pow(0.5 + 0.5 * cos(ph * m), sharp); }
void main(){
  vec2 p = vNdc; float r = length(p), a = atan(p.y, p.x), w = fb(p * 0.7, 0.2), v = fb(p * 2.6, 0.6), f = fb(p * 7.0, 0.4);
  float old, young, dust, hii, tp, m, sh, edge = smoothstep(1.0, 0.62, r + w * (uKind == 4 ? 0.75 : 0.22) + v * 0.2) * smoothstep(0.99, 0.9, r);
  float wl = n(p * 0.7, 0.2) + 0.45 * n(p * 1.6, 0.5); vec2 wq = wind(r, a, uKind == 3 ? 0.22 : uKind == 1 ? 0.46 : uKind == 2 ? 0.7 : 0.31); float fe = fb(wq * 3.3 + 0.2, 0.35), fr = pow(1.0 - abs(n(wq * 7.0, 0.7) * 1.6 + n(wq * 17.0, 0.1) * 0.8), 4.0);
  if(uKind == 0){ // 우리은하: 감김각 12.5도의 네 팔과 막대. 태양은 (0.454, 0)
    tp = 0.2217; float ph = a - log(max(r, 0.02) / 0.55) / tp + wl * 0.7 + fe * 0.22; float A = arms(ph, 4.0, 3.4) * 0.8 + arms(ph, 4.0, 1.2) * 0.28, B = arms(ph + PI * 0.5, 2.0, 1.2), D = arms(ph + 0.17, 4.0, 5.5);
    float spur = exp(-sq((r - 0.452 - 0.04 * a) / 0.018)) * smoothstep(0.9, 0.2, abs(a)) * 0.6;
    vec2 q = mat2(0.891, -0.454, 0.454, 0.891) * p; float bar = exp(-pow(length(q * vec2(1.0, 2.9)) / 0.17, 2.2));
    float in_ = smoothstep(0.13, 0.22, r);
    young = (A * mix(0.5, 1.0, B) + spur) * in_ * exp(-r * 1.9) * 2.6; old = exp(-r / 0.21) * 1.5 + bar * 1.6 + 0.35 * A * exp(-r * 3.0) * in_; dust = (D * 1.3 + spur * 0.8 + 0.3) * in_ * exp(-r * 1.7);
  } else if(uKind == 1){ tp = 0.36; float ph = a - log(max(r, 0.02)) / tp + wl * 0.5 + fe * 0.2, A = arms(ph, 2.0, 3.6) * 0.85 + arms(ph, 2.0, 1.2) * 0.2, D = arms(ph + 0.24, 2.0, 7.0); float in_ = smoothstep(0.05, 0.14, r);
    young = A * in_ * exp(-r * 1.7) * 2.9; old = exp(-r / 0.2) * 1.8 + 0.5 * A * exp(-r * 2.5) * in_; dust = (D * 1.8 + 0.12) * in_ * exp(-r * 1.4); }
  else if(uKind == 2){ tp = 0.55; float ph = a - log(max(r, 0.02)) / tp + w * 2.2 + v * 0.9, A = arms(ph, 3.0, 1.5); young = (A + max(v, 0.0) * 1.4) * exp(-r * 2.1) * 2.1; old = exp(-r / 0.24) * 0.9; dust = (arms(ph + 0.3, 3.0, 3.0) * 0.8 + 0.25) * exp(-r * 2.0); }
  else if(uKind == 3){ tp = 0.15; float ph = a - log(max(r, 0.02)) / tp + w * 1.1, A = arms(ph, 2.0, 2.0), ring = exp(-sq((r - 0.46 - w * 0.06) / 0.055)); float in_ = smoothstep(0.16, 0.34, r);
    young = (A * 0.75 + ring * 1.25) * in_ * exp(-r * 1.1) * 1.5; old = exp(-r / 0.2) * 2.3 + exp(-r / 0.38) * 0.35; dust = (arms(ph + 0.3, 2.0, 4.0) + ring * 1.2 + 0.12) * smoothstep(0.1, 0.24, r) * exp(-r * 0.8) * 1.2; }
  else if(uKind == 5){ float ring = exp(-sq((r - 0.7 - w * 0.03) / 0.06)), in_ = smoothstep(0.3, 0.6, r); // 솜브레로: 무늬 없는 원반을 짙은 먼지 고리가 두른다
    young = ring * 0.5 * in_; old = exp(-r / 0.34) * 1.15 + exp(-sq((r - 0.62) / 0.2)) * 0.28; dust = exp(-sq((r - 0.74 - w * 0.04) / 0.075)) * 3.4 + exp(-sq((r - 0.5 - v * 0.04) / 0.05)) * 0.5; }
  else { vec2 q = p + vec2(w, v) * 0.35; float bar = exp(-sq(length(q * vec2(1.0, 3.2)) / 0.42)); young = (smoothstep(-0.25, 0.45, w + v * 0.7) * 1.25 + bar * 0.7) * exp(-r * 2.2); old = exp(-r / 0.3) * 0.5 + bar * 0.75; dust = max(v, 0.0) * 0.7; }
  if(uKind < 4){ young = young * (0.22 + 2.3 * max(fe + 0.32, 0.0)) + young * fr * 0.5; dust *= 0.45 + 1.3 * fr + 0.9 * max(fe + 0.2, 0.0); old *= 1.0 + fe * 0.25; }
  float g1 = n(p * 19.0, 0.3), g2 = n(p * 43.0, 0.8), g3 = n(p * 91.0, 0.15), fil = pow(1.0 - abs(g1 * 1.7 + g2 * 0.7), 5.0);
  young *= (0.5 + 1.5 * max(v + f * 0.7 + 0.28, 0.0)) * (0.25 + 2.6 * pow(max(g1 * 0.8 + g2 * 0.8 + g3 * 0.5 + 0.42, 0.0), 1.6)); old *= 1.0 + g2 * 0.35;
  dust *= (0.3 + 1.9 * max(f * 0.9 + v * 0.8 + 0.34, 0.0)) * (0.35 + 1.5 * fil);
  hii = smoothstep(0.2, 0.46, n(p * 11.0, 0.1) * 0.8 + n(p * 37.0, 0.5) * 0.9 + min(young, 1.0) * 0.16) * smoothstep(0.1, 0.5, young) * 2.2;
  o = vec4(old, young, dust, hii) * edge;
}`;
  L.galaxy = RAY + `
in vec2 vNdc; out vec4 o;
uniform vec3 uCam; uniform mat3 uAxes; uniform sampler2D uMap; uniform sampler3D uNoise;
uniform float uGain, uBulge, uBig, uEll, uLane, uYoung, uThick, uFine, uPix, uDim; uniform int uSteps, uIsEll;
float fp; // 화소 하나가 덮는 크기. 화소마다 걸음이 어긋나므로 무늬의 세밀함을 직접 정한다
vec3 nz(vec3 p, float f){ return textureLod(uNoise, p, max(log2(fp * f * 64.0), 0.0)).rgb; }
void main(){
  vec3 d = rayDir(vNdc) * uAxes, c = uCam * uAxes; float H = uIsEll == 1 ? 1.15 : 0.3;
  float b = dot(c, d), q = dot(c, c) - 1.3225, disc = b * b - q; if(disc < 0.0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float s = sqrt(disc), t0 = max(-b - s, 0.0), t1 = -b + s;
  if(abs(d.z) > 1e-5){ float za = (-H - c.z) / d.z, zb = (H - c.z) / d.z; t0 = max(t0, min(za, zb)); t1 = min(t1, max(za, zb)); }
  if(t1 <= t0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  bool inside = t0 <= 0.0; float j = jit(gl_FragCoord.xy), n = float(uSteps), tz = abs(d.z) > 1e-5 ? clamp(-c.z / d.z, t0, t1) : -1.0;
  vec3 col = vec3(0.0), T = vec3(1.0); float prev = t0;
  // 밖에서 볼 때 얇은 원반은 한 겹의 면으로 그려야 무늬가 번지지 않는다
  float pl = uIsEll == 1 || tz <= t0 || tz >= t1 ? 0.0 : (1.0 - uFine) * smoothstep(0.1, 0.3, abs(d.z));
  for(int i = 0; i < uSteps; i++){
    // 안에서는 카메라 가까이, 밖에서는 원반 가까이를 촘촘히 훑는다
    float u = (float(i) + j) / n, t;
    if(inside || tz < 0.0) t = t0 + (t1 - t0) * u * u; else { float v = u * 2.0 - 1.0; v = v * v * v * 0.86 + v * 0.14; t = v < 0.0 ? tz + (tz - t0) * v : tz + (t1 - tz) * v; }
    float dt = max(t - prev, 0.0);
    if(pl > 0.0 && prev < tz && t >= tz){
      fp = tz * uPix; vec3 q = c + d * tz; vec4 m = textureLod(uMap, q.xy * 0.5 + 0.5, max(log2(fp * 1024.0), 0.0)); float k = uThick * (1.0 + dot(q.xy, q.xy) * 1.5) / max(abs(d.z), 0.1), cl = nz(q * 17.0, 17.0).g * 0.55 + nz(q * 47.0, 47.0).r * 0.45;
      vec3 su = (mix(vec3(0.46, 0.66, 1.0), vec3(0.75, 0.85, 1.0), uYoung) * m.g * (0.25 + 3.0 * cl * cl) * 0.125 + vec3(1.0, 0.24, 0.32) * m.a * cl * 0.085) * k, E = exp(-m.b * pow(max(cl * 2.9 - 0.8, 0.0), 1.6) * 1.35 * k * vec3(0.62, 0.88, 1.25));
      col += T * su * (0.3 + 0.7 * E) * pl; T *= mix(vec3(1.0), E, pl);
    }
    prev = t; fp = t * uPix; vec3 p = c + d * t; float r = length(p.xy), z = abs(p.z);
    vec3 em = vec3(0.0); float ab = 0.0;
    if(uIsEll == 1){
      vec3 e = vec3(p.xy, p.z / uEll); float R = length(e); em = vec3(1.0, 0.74, 0.46) * (0.9 * pow(R * 14.0 + 0.6, -2.3) * 16.0) * smoothstep(1.1, 0.5, R);
      if(uLane > 0.0){ float w = (nz(p * 1.4, 1.4).r - 0.5); ab = uLane * 60.0 * exp(-sq((p.z + w * 0.1) / 0.035)) * smoothstep(0.62, 0.2, r) * max(nz(p * 4.0, 4.0).g * 1.8 - 0.35, 0.0); }
    } else {
      vec4 m = textureLod(uMap, p.xy * 0.5 + 0.5, max(log2(fp * 1024.0), 0.0)); float flare = uThick * (1.0 + r * r * 1.5);
      vec3 ns = nz(p * vec3(5.0, 5.0, 9.0), 6.0), nf = nz(p * vec3(17.0, 17.0, 26.0), 20.0); float cl = ns.r * 0.65 + nf.g * 0.35, sharp = 0.0;
      if(uFine > 0.0){ // 안에서 볼 때는 가까운 먼지 구름의 잔결까지 그린다
        vec3 n3 = nz(p * 61.0, 61.0), n4 = nz(p * 173.0, 173.0); float w4 = smoothstep(0.22, 0.02, t); sharp = uFine;
        cl = mix(cl, ns.r * 0.36 + nf.g * 0.27 + n3.r * 0.22 + mix(0.5, n4.g, w4) * 0.15, sharp); ns.b += (n3.b - 0.5) * 0.7 * sharp; flare *= mix(1.0, 0.66, sharp); }
      float thin = exp(-z / (0.0115 * flare)), thick = exp(-z / (0.03 * flare)), dz = exp(-sq((z + (ns.b - 0.5) * 0.012) / (0.0078 * flare)));
      // 두꺼운 별 층은 시선 방향으로 겹쳐 보이므로 두께만큼 흐린 지도를 쓴다
      float old = textureLod(uMap, p.xy * 0.5 + 0.5, log2(max(fp, 0.018 * flare) * 1024.0)).r;
      em = vec3(1.0, 0.8, 0.6) * old * thick * 1.7 + mix(vec3(0.5, 0.68, 1.0), vec3(0.75, 0.85, 1.0), uYoung) * m.g * thin * (0.3 + 1.6 * cl * cl) * 5.5 * (1.0 - pl) + vec3(1.0, 0.2, 0.3) * m.a * thin * (0.3 + cl) * 5.5 * (1.0 - pl);
      vec3 bq = p / (vec3(0.105, 0.105, 0.072) * uBig); float B = length(bq); em += vec3(1.0, 0.7, 0.42) * 9.0 * uBulge * exp(-pow(B, 0.95) * 2.2);
      ab = (1.0 - pl) * m.b * dz * mix(pow(max(cl * 2.1 - 0.42, 0.0), 1.7) * 95.0, pow(max(cl * 4.6 - 1.95, 0.0), 1.6) * 190.0, sharp);
    }
    vec3 ext = ab * vec3(0.62, 0.88, 1.25); col += T * em * dt; T *= exp(-ext * dt);
  }
  { float l = dot(col, vec3(0.35)), k = l / (l + 0.16); vec3 in_ = mix(vec3(l * 0.95), col, 0.86) * k * k * 1.6; col = mix(col * uGain, in_, uFine); }
  o = vec4(max(col, 0.0) * uDim, dot(T, vec3(0.3333)));
}`;

  L.gstarVS = `uniform vec3 uCam, uR, uU, uF; uniform vec2 uTan, uRes; uniform mat3 uAxes; uniform sampler2D uMap; uniform float uGain, uThick; out vec3 vC;
uint h(uint x){ x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; } float rf(inout uint s){ s = h(s + 0x9e3779b9u); return float(s >> 8) / 16777216.0; }
void main(){ uint s = h(uint(gl_VertexID) + 3u); float r = pow(rf(s), 0.62), a = rf(s) * 6.2831853, z = (rf(s) + rf(s) + rf(s) - 1.5) * 0.02 * uThick, k = rf(s); vec3 p = vec3(cos(a) * r, sin(a) * r, z); vec4 m = textureLod(uMap, p.xy * 0.5 + 0.5, 1.0);
  vec3 rel = uAxes * (p - uCam), c = vec3(dot(rel, uR), dot(rel, uU), dot(rel, uF)); gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 0.0, 1.0); vC = vec3(0.0); if(c.z <= 0.0) return;
  float b = pow(k, 9.0), I = (m.g * 1.3 + m.r * 0.16) * (0.1 + b * 2.4) * uGain * exp(-m.b * 0.9); if(I < 0.006) return;
  vC = I * mix(mix(vec3(1.0, 0.82, 0.62), vec3(0.66, 0.8, 1.0), clamp(m.g * 1.6, 0.0, 1.0)), vec3(1.0, 0.35, 0.45), step(0.93, rf(s)) * clamp(m.a, 0.0, 1.0)); gl_PointSize = (1.5 + b * 2.0) * uRes.y / 1300.0; gl_Position = vec4(c.xy / (c.z * uTan), 0.0, 1.0); }`;
  L.gstarFS = `in vec3 vC; out vec4 o; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; o = vec4(vC * exp(-dot(p, p) * 2.2), 0.0); }`;

  // ---------- 성운 ----------
  L.nebula = RAY + `
in vec2 vNdc; out vec4 o; uniform vec3 uCam; uniform sampler3D uNoise; uniform mat3 uAxes; uniform float uSeed, uGain, uPix; uniform int uStyle;
float fp; vec3 sd;
vec3 nz(vec3 p, float f){ return textureLod(uNoise, p * f + sd, max(log2(fp * f * 64.0), 0.0)).rgb; }
void main(){
  vec3 d = rayDir(vNdc) * uAxes, c = uCam * uAxes; float b = dot(c, d), disc = b * b - dot(c, c) + 1.0; if(disc < 0.0){ o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float s = sqrt(disc), t0 = max(-b - s, 0.0), t1 = -b + s; if(t1 <= t0){ o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  int N = uStyle >= 3 ? 80 : 56; float n = float(N), dt = (t1 - t0) / n, j = ign(gl_FragCoord.xy); vec3 col = vec3(0.0), T = vec3(1.0); sd = vec3(uSeed * 0.37, uSeed * 0.11, uSeed * 0.23);
  for(int i = 0; i < N; i++){
    float t = t0 + dt * (float(i) + j); vec3 p = c + d * t; float r = length(p); fp = max(t * uPix, dt * 0.12);
    if(uStyle == 3){ // 게 성운: 푸른 빛 안개를 붉은 실 그물이 감싼다. 두 무늬의 경계가 만나는 선을 실로 쓴다
      vec3 w = nz(p, 0.55) - 0.5, q = p * vec3(1.0, 1.32, 1.18) + w * 0.42; float e = length(q); if(e > 1.0) continue;
      vec3 pw = p + w * 0.3, a = nz(pw, 1.15) - 0.5, b2 = nz(pw, 2.7) - 0.5, g = nz(pw, 6.3) - 0.5;
      float x = a.r + b2.g * 0.5 + g.b * 0.22, y = a.g + b2.r * 0.5 + g.r * 0.22, sheet = exp(-sq(x / 0.03)), fil = exp(-(x * x + y * y) / 0.0032), shell = smoothstep(0.22, 0.6, e) * smoothstep(1.0, 0.8, e);
      vec3 C = mix(vec3(1.0, 0.2, 0.07), vec3(1.0, 0.6, 0.22), smoothstep(-0.08, 0.14, b2.b)); C = mix(C, vec3(0.32, 0.8, 0.5), smoothstep(0.06, 0.2, a.b) * 0.75);
      float haze = exp(-e * e * 4.6) * max(0.5 + a.b * 1.6 + b2.r * 1.5 + g.g * 0.8, 0.05);
      col += T * (C * (fil * 8.0 + sheet * 0.45) * shell + vec3(0.34, 0.5, 1.0) * haze * 0.95) * dt; T *= exp(-(fil * 5.0 + sheet * 0.5) * shell * vec3(0.7, 1.0, 1.3) * dt); continue;
    }
    if(uStyle == 4){ // 나선 성운: 비스듬히 겹친 두 고리와, 가운데 별에서 바깥으로 뻗은 가스 줄기
      vec3 w = nz(p, 0.5) - 0.5; float R = length(p.xy), Rc = 0.47 + w.x * 0.2; vec2 u = p.xy / max(R, 0.03);
      vec3 k1 = nz(vec3(u * 0.9, R * 0.42 + p.z * 0.5), 2.0) - 0.5, k2 = nz(vec3(u * 0.9, R * 0.3 + p.z * 0.4), 5.3) - 0.5, g = nz(p + w * 0.3, 2.6) - 0.5, h = nz(p + w * 0.2, 7.1) - 0.5;
      float st = clamp(0.5 + k1.r * 1.7 + k2.g * 1.5, 0.0, 1.6), cl = clamp(0.55 + g.r * 1.8 + h.g * 1.1, 0.0, 1.6);
      vec3 p2 = vec3(p.x, p.y * 0.8 - p.z * 0.6, p.y * 0.6 + p.z * 0.8); float R2 = length(p2.xy);
      float a = exp(-sq((R - Rc) / 0.1)) * exp(-sq(p.z / 0.15)), b2 = exp(-sq((R2 - 0.66 - w.y * 0.2) / 0.06)) * exp(-sq(p2.z / 0.09)), halo = exp(-sq((r - 0.86) / 0.07)) * max(g.g * 3.0 + h.r * 1.5, 0.0), cav = exp(-sq(R / 0.34)) * exp(-sq(p.z / 0.3));
      vec3 C = mix(mix(vec3(0.1, 0.62, 0.66), vec3(1.0, 0.6, 0.28), smoothstep(Rc - 0.13, Rc - 0.01, R)), vec3(0.95, 0.15, 0.09), smoothstep(Rc - 0.02, Rc + 0.12, R));
      float den = a * st * (0.35 + cl) * 3.4, d2 = b2 * cl * (0.3 + st) * 2.0;
      col += T * (C * den + vec3(0.95, 0.2, 0.1) * d2 + vec3(0.85, 0.14, 0.1) * halo * 0.5 + vec3(0.1, 0.5, 0.6) * cav * (0.35 + cl * 0.4) * 0.55) * dt * 0.8; T *= exp(-(den + d2) * pow(max(st * cl, 0.0), 2.0) * 0.7 * dt * vec3(0.7, 1.0, 1.3)); continue;
    }
    // 가운데 어린 별들이 둘레의 가스를 비춘다. 별 쪽에 짙은 구름이 있으면 그늘이 진다
    vec3 w = nz(p, 0.31) - 0.5; float body = smoothstep(1.0, 0.3, r + w.x * 1.5 + w.y * 0.5) * smoothstep(1.0, 0.78, r); if(body < 0.004) continue;
    vec3 q = p - vec3(0.1, -0.08, 0.05), pw = p + w * 0.55; float R = length(q), cav = smoothstep(0.1, 0.42, R + w.z * 0.9);
    vec3 a = nz(pw, 0.85), e = nz(pw + a * 0.06, 2.1), g = nz(pw, 5.3), h = nz(pw, 12.7);
    float base = a.r * 0.44 + e.g * 0.28 + g.b * 0.17 + h.r * 0.11, rid = pow(1.0 - abs(e.r * 1.3 + g.g * 0.5 + h.b * 0.2 - 1.0), 6.0);
    float den = body * cav * pow(max(base * 2.6 - 0.98, 0.0), 1.7) * (0.55 + rid * 1.5) * 11.0, dust = body * smoothstep(0.1, 0.5, R) * pow(max(a.b * 0.62 + e.b * 0.26 + g.r * 0.12 - 0.46, 0.0) * 4.2, 2.0) * 26.0;
    if(den + dust < 0.02) continue;
    vec3 ps = pw - q / (R + 0.05) * 0.075; float occ = max((nz(ps, 0.85).r * 0.5 + nz(ps, 2.1).g * 0.32 + 0.09) * 2.6 - 0.98, 0.0), lit = (0.055 + 0.26 / (R * R * 7.0 + 0.16)) * (0.12 + 0.88 * exp(-occ * occ * cav * 7.0));
    vec3 core = uStyle == 2 ? vec3(0.5, 0.72, 1.0) : vec3(0.42, 0.86, 0.84), mid = uStyle == 1 ? vec3(1.0, 0.62, 0.34) : vec3(1.0, 0.42, 0.5), rim = uStyle == 1 ? vec3(0.85, 0.24, 0.1) : vec3(0.85, 0.1, 0.13);
    vec3 C = mix(mix(core, mid, smoothstep(0.12, 0.46, R + (e.r - 0.5) * 0.5)), rim, smoothstep(0.34, 0.85, R + (a.g - 0.5) * 0.5));
    col += T * (C * den * lit + vec3(0.5, 0.33, 0.24) * dust * lit * 0.05) * 2.1 * dt; T *= exp(-((dust + den * 0.12) * vec3(0.72, 1.0, 1.32)) * dt); if(T.r < 0.02) break;
  }
  o = vec4(col * uGain, dot(T, vec3(0.3333)));
}`;

  // ---------- 블랙홀: 빛의 경로를 한 걸음씩 휘며 따라간다 (단위: 슈바르츠실트 반지름) ----------
  L.hole = RAY + `
in vec2 vNdc; out vec4 o; uniform vec3 uCam; uniform mat3 uAxes; uniform samplerCube uEnv; uniform sampler3D uNoise; uniform float uTime, uHeat, uScale, uEdge, uJet;
const float IN = 3.0, OUT = 13.0;
vec4 disk(vec3 p, vec3 v){
  float r = length(p.xy), x = (r - IN) / (OUT - IN); if(x < 0.0 || x > 1.0) return vec4(0.0);
  float w = 0.42 / pow(r, 1.5), a = atan(p.y, p.x), n = 0.0;
  for(int i = 0; i < 2; i++){ float ph = fract(uTime * 0.05 + float(i) * 0.5), th = a - w * (ph - 0.5) * 40.0; vec3 q = vec3(cos(th) * r * 0.06, sin(th) * r * 0.06, r * 0.23); float k = textureLod(uNoise, q, 0.0).r * 0.5 + textureLod(uNoise, q * vec3(2.6, 2.6, 4.1), 0.0).g * 0.32 + textureLod(uNoise, q * vec3(6.1, 6.1, 11.0), 0.0).b * 0.18; n += k * (1.0 - abs(ph * 2.0 - 1.0)); }
  float den = smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.35, x) * clamp(n * 2.3 - 0.55, 0.0, 1.6);
  float T = pow(IN / r, 0.75) * pow(max(1.0 - sqrt(IN / r) * 0.93, 0.02), 0.25) * 1.5;
  // 도플러 효과와 중력 적색편이: 다가오는 쪽이 밝고 푸르다
  float be = min(sqrt(0.5 / (r - 1.0)), 0.7); vec3 dir = vec3(-p.y, p.x, 0.0) / r; float g = sqrt(1.0 - 1.0 / r) * sqrt(1.0 - be * be) / (1.0 - be * dot(dir, -v));
  vec3 c = kelvin(6200.0 * T * g * uHeat + 900.0) * pow(g, 3.2) * pow(T, 3.0) * 5.5;
  return vec4(c * den, clamp(den * 0.9, 0.0, 0.97));
}
void main(){
  vec3 d0 = rayDir(vNdc), p = uCam * uAxes, v = d0 * uAxes; vec3 bg = vec3(0.0), col = vec3(0.0); float T = 1.0, b0 = dot(p, v), q = length(p - v * b0); bool eaten = false;
  float R = length(p), far = 34.0; if(R > far){ float c = R * R - far * far, D = b0 * b0 - c; if(D > 0.0 && b0 < 0.0) p += v * (-b0 - sqrt(D)); else { o = vec4(0.0); return; } }
  vec3 hv = cross(p, v); float h2 = dot(hv, hv); float jd = ign(gl_FragCoord.xy);
  for(int i = 0; i < 260; i++){
    float r2 = dot(p, p), r = sqrt(r2); if(r < 1.0){ eaten = true; break; } if(r > far * 1.02 && dot(p, v) > 0.0) break;
    float dt = clamp((r - 0.85) * 0.11, 0.02, 1.8) * (i == 0 ? 0.5 + jd * 0.5 : 1.0); if(abs(p.z) < dt * 1.5 && r < OUT * 1.1) dt = min(dt, 0.6);
    vec3 a = -1.5 * h2 * p / (r2 * r2 * r), v1 = v + a * dt * 0.5, p1 = p + v1 * dt; float r1 = length(p1); v = v1 - 1.5 * h2 * p1 / (r1 * r1 * r1 * r1 * r1) * dt * 0.5;
    if(p.z * p1.z < 0.0 && T > 0.02){ vec4 k = disk(mix(p, p1, p.z / (p.z - p1.z)), normalize(v)); col += T * k.rgb; T *= 1.0 - k.a; }
    if(uJet > 0.0){ float z = abs(p1.z), w = 0.35 + z * 0.09, e = length(p1.xy) / w; if(z > 1.5) col += T * vec3(0.35, 0.55, 1.0) * exp(-e * e) * dt * 0.022 * uJet / w * smoothstep(34.0, 8.0, z); }
    p = p1;
  }
  vec3 out_ = normalize(uAxes * v); float fade = smoothstep(far, far * 0.72, q);
  if(!eaten) bg = textureLod(uEnv, out_, 0.0).rgb * T;
  o = vec4(mix(vec3(0.0), col + bg, fade), fade); gl_FragDepth = logDepth(R * uScale);
}`;

  // ---------- 우주 최초의 빛 ----------
  L.cmb = RAY + `
in vec2 vNdc; out vec4 o; uniform vec3 uCam; uniform float uShow, uPlasma, uTime, uWhite; uniform sampler3D uNoise;
vec3 pal(float x){ x = clamp(x, -1.0, 1.0); vec3 a = vec3(0.006, 0.012, 0.07), b = vec3(0.05, 0.045, 0.2), c = vec3(0.34, 0.07, 0.13), d = vec3(0.95, 0.33, 0.06), e = vec3(1.0, 0.8, 0.42);
  return x < -0.45 ? mix(a, b, (x + 1.0) / 0.55) : x < 0.0 ? mix(b, c, (x + 0.45) / 0.45) : x < 0.45 ? mix(c, d, x / 0.45) : mix(d, e, (x - 0.45) / 0.55); }
void main(){
  vec3 d = rayDir(vNdc); float b = dot(uCam, d), q = dot(uCam, uCam) - 1.0; vec3 col = vec3(0.0); float al = 0.0;
  if(uPlasma < 1.0){
    float t = -b + sqrt(max(b * b - q, 0.0)); vec3 p = normalize(uCam + d * t); float v = 0.0, w = 0.36, f = 0.35;
    // 1도 크기 얼룩이 가장 강하고 양옆 크기로 갈수록 약해지는 실제 요동의 성질을 흉내 낸다
    float W[7] = float[7](0.3, 0.35, 0.45, 0.65, 1.0, 1.0, 0.55); for(int i = 0; i < 7; i++){ v += W[i] * (textureLod(uNoise, p * f + float(i) * 0.23, 0.0).r - 0.5); f *= 1.9; }
    float fine = smoothstep(0.16, 0.03, t), u = 0.0; if(fine > 0.0) for(int i = 0; i < 4; i++){ u += (textureLod(uNoise, p * f + float(i) * 0.31, 0.0).g - 0.5) * 0.5; f *= 2.1; }
    float near = smoothstep(0.06, 0.004, t); vec3 fire = mix(vec3(0.9, 0.2, 0.04), vec3(1.0, 0.72, 0.4), clamp(0.5 + v * 0.8 + u * 1.3, 0.0, 1.0)) * 0.9;
    col = mix(pal(v * 1.15 + u * fine * 0.35) * 0.75, fire, near) * uShow; al = uShow;
  }
  if(uPlasma > 0.0){
    // 빛이 갇혀 있던 시대의 뜨거운 가스. 실처럼 얽힌 밝은 결 여섯 겹이 차례로 다가와 스쳐 간다
    vec3 s = vec3(0.0); for(int i = 0; i < 6; i++){ float c = uTime * 0.022 + float(i) / 6.0, ph = fract(c), k = floor(c), t = mix(2.4, 0.16, ph), wt = sin(ph * PI);
      vec3 p = d * t + vec3(k * 0.37 + float(i) * 0.71, k * 0.19, float(i) * 0.43), w = textureLod(uNoise, p * 0.31, 0.0).rgb - 0.5, q = p + w * 0.9; float a = textureLod(uNoise, q * 0.55, 0.0).g, e = textureLod(uNoise, q * 1.7, 0.0).b, g = textureLod(uNoise, q * 4.1, 0.0).r, h = textureLod(uNoise, q * 9.7, 0.0).g;
      float vein = pow(1.0 - abs(a * 1.2 + e * 0.5 + g * 0.2 + h * 0.1 - 1.0), 15.0), fog = sq(max(a * 0.7 + e * 0.35 + g * 0.2 - 0.42, 0.0));
      s += wt * (vein * mix(vec3(0.8, 0.24, 0.05), vec3(0.95, 0.5, 0.2), uWhite) * (0.3 + h * 0.9) * 0.62 + fog * vec3(0.62, 0.06, 0.012) * 1.7); }
    vec3 pl = s * 0.42 + s * s * 0.75 + vec3(0.02, 0.003, 0.004); col = mix(col, pl, uPlasma); al = mix(al, 1.0, uPlasma);
  }
  o = vec4(col, al);
}`;

  // ---------- 우주선 ----------
  L.shipVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aM;
uniform mat4 uM, uShadowM; uniform vec3 uOff, uR, uU, uF, uSun; uniform vec2 uTan; uniform mat3 uQ; uniform float uNudge; out vec3 vW, vN, vL, vLN, vSh; flat out int vMat; out vec2 vUV;
void main(){ vec4 l = uM * vec4(aP, 1.0); vL = l.xyz; vLN = mat3(uM) * aN; vW = uQ * l.xyz + uOff; vN = uQ * vLN; vMat = int(aM.x + 0.5); vUV = aM.yz; vec4 s = uShadowM * vec4(vW - uOff + vN * (dot(vN, uSun) < 0.0 ? -uNudge : uNudge), 1.0); vSh = s.xyz * 0.5 + 0.5;
  gl_Position = vec4(dot(vW, uR) / uTan.x, dot(vW, uU) / uTan.y, 0.0, dot(vW, uF)); }`;
  L.shadowVS = `layout(location=0) in vec3 aP; layout(location=2) in vec3 aM; uniform mat4 uM, uShadowM; uniform mat3 uQ; void main(){ gl_Position = uShadowM * vec4(uQ * (uM * vec4(aP, 1.0)).xyz, 1.0); if(int(aM.x + 0.5) == 4) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
  L.shadowFS = `out vec4 o; void main(){ o = vec4(1.0); }`;
  L.shipFS = `in vec3 vW, vN, vL, vLN, vSh; flat in int vMat; in vec2 vUV; out vec4 o;
uniform vec3 uSun, uSunCol, uBounce, uBounceCol, uUp; uniform float uHeat, uDrive, uTime, uGlow, uCabin, uFill; uniform sampler2DShadow uShadow; uniform sampler2D uScreen, uDecal; uniform samplerCube uEnv; uniform sampler3D uNoise;
float shade(vec3 n){ float s = 0.0, bias = 0.0011; for(int i = 0; i < 9; i++){ vec2 k = vec2(i % 3 - 1, i / 3 - 1) / 2048.0 * 1.2; s += texture(uShadow, vec3(vSh.xy + k, vSh.z - bias)); } return s / 9.0; }
float ggx(float nh, float a){ float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
// 외판 이음매: 물체 좌표에서 가장 넓게 보이는 면에 격자를 놓는다
vec2 panel(vec3 p, vec3 n, float s, out float id){ vec3 a = abs(n); vec2 q = a.x > a.y && a.x > a.z ? p.zy : a.y > a.z ? p.zx : p.xy; q *= s; float row = floor(q.y); q.x += hash1(row * 3.7) * 2.0; vec2 c = vec2(floor(q.x * 0.6), row); id = hash1(dot(c, vec2(12.9, 78.2))); vec2 f = fract(vec2(q.x * 0.6, q.y)), w = fwidth(vec2(q.x * 0.6, q.y)); vec2 e = min(f, 1.0 - f); return 1.0 - smoothstep(vec2(0.004), w + 0.012, e); }
void main(){
  vec3 N = normalize(vN), V = normalize(-vW), base = vec3(0.6), em = vec3(0.0); float rough = 0.5, metal = 0.0, id = 0.0, d = length(vW); vec3 Ng = cross(dFdx(vW), dFdy(vW)); if(dot(Ng, V) < 0.0) Ng = -Ng; if(dot(N, Ng) < 0.0) N = -N; int m = vMat;
  if(m == 0 || m == 7 || m == 13){ vec2 l = panel(vL, vLN, 0.46, id); float id2; vec2 l2 = panel(vL + 3.1, vLN, 1.7, id2); l = max(l, l2 * step(0.55, id) * 0.45); float lod = smoothstep(260.0, 40.0, d); base = (m == 7 ? vec3(0.62, 0.085, 0.05) : vec3(0.66, 0.68, 0.7)) * mix(1.0, 0.84 + id * 0.24, lod); rough = 0.42 + id * 0.16; float seam = max(l.x, l.y) * lod; base *= 1.0 - seam * 0.42; float dirt = texture(uNoise, vL * 0.07).r * 0.6 + texture(uNoise, vL * 0.31).g * 0.4; base *= 0.78 + dirt * 0.42;
    if(m == 13){ float t = texture(uDecal, vUV).r; base = mix(base, vec3(0.03, 0.06, 0.1), t * 0.92); } }
  else if(m == 1){ vec2 l = panel(vL, vLN, 1.1, id); base = vec3(0.045, 0.05, 0.058) * (0.8 + id * 0.6) * (1.0 - max(l.x, l.y) * 0.5); rough = 0.55; }
  else if(m == 2){ base = vec3(0.95, 0.62, 0.24); metal = 1.0; rough = 0.28; vec3 k = texture(uNoise, vL * 0.42).rgb - 0.5 + (texture(uNoise, vL * 1.3).rgb - 0.5) * 0.6; N = normalize(N + k * 0.95); }
  else if(m == 3){ base = vec3(0.56, 0.57, 0.6); metal = 1.0; rough = 0.34 + texture(uNoise, vL * 0.5).r * 0.2; }
  else if(m == 4){ base = vec3(0.012, 0.016, 0.02); rough = 0.06; float w = step(0.35, hash1(floor(vUV.x * 8.0) + floor(vUV.y) * 17.0)); em = vec3(1.0, 0.78, 0.5) * 0.85 * w; }
  else if(m == 5){ base = vec3(0.07, 0.072, 0.08); rough = 0.62; float rib = smoothstep(0.75, 1.0, abs(fract(vUV.y * 14.0) * 2.0 - 1.0)); base *= 1.0 + rib * 1.6; float h = uHeat * smoothstep(1.15, 0.0, vUV.x); em = vec3(1.0, 0.16, 0.03) * h * h * (0.55 + rib * 0.5); }
  else if(m == 6){ em = mix(vec3(0.12, 0.35, 0.75), vec3(0.7, 0.9, 1.0) * 5.0, uDrive) * (0.05 + uDrive * 1.25); base = vec3(0.04); }
  else if(m == 8) em = vec3(5.0, 0.2, 0.12); else if(m == 9) em = vec3(0.15, 4.0, 0.7); else if(m == 10) em = vec3(9.0) * step(0.94, fract(uTime * 0.7));
  else if(m == 11){ vec3 s = texture(uScreen, vUV).rgb; base = vec3(0.01); rough = 0.22; em = s * s * 0.9; }
  else if(m == 12){ base = vec3(0.05, 0.054, 0.06); rough = 0.72; float k = texture(uNoise, vL * 9.0).r; base *= 0.75 + k * 0.5; }
  else if(m == 14){ base = vec3(0.02); em = vec3(1.0, 0.62, 0.3) * (0.6 + 0.4 * step(0.5, fract(uTime * 0.5 + vUV.x * 3.0))) * 0.9; }
  else if(m == 15){ base = vec3(0.16, 0.17, 0.185); rough = 0.46; metal = 0.25; }
  vec3 F0 = mix(vec3(0.04), base, metal), Hh = normalize(V + uSun); float a = rough * rough, nl = max(dot(N, uSun), 0.0), nv = max(dot(N, V), 0.001), nh = max(dot(N, Hh), 0.0), vh = max(dot(V, Hh), 0.0);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0); float g = 0.5 / mix(2.0 * nl * nv, nl + nv, a), sh = nl > 0.0 ? shade(N) : 0.0;
  vec3 col = ((1.0 - F) * (1.0 - metal) * base / PI + F * ggx(nh, max(a, 0.004)) * g) * nl * sh * uSunCol * PI;
  float bl = max(dot(N, uBounce) * 0.6 + 0.4, 0.0); col += base * (1.0 - metal * 0.5) * bl * uBounceCol;
  vec3 R = reflect(-V, N), Fe = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0); vec3 env = textureLod(uEnv, R, rough * 7.0).rgb + uBounceCol * smoothstep(-0.2, 0.9, dot(R, uBounce)) * 1.2; col += env * Fe * (1.0 - rough * 0.5);
  col += base * vec3(0.5, 0.62, 0.8) * uFill * (0.6 + 0.4 * dot(N, uUp));
  if(uCabin > 0.0){ // 계기판 불빛이 조종석을 은은하게 비춘다
    vec3 lp = vec3(0.0, -0.36, -0.85), q = lp - vL; float f = max(dot(normalize(vLN), normalize(q)), 0.0) / (0.25 + dot(q, q) * 2.5); col += base * vec3(0.35, 0.7, 0.85) * f * 0.55 * uCabin; }
  col += base * vec3(0.5, 0.75, 1.0) * uDrive * uGlow;
  o = vec4(col + em, 1.0); gl_FragDepth = logDepth(dot(vW, vW) > 0.0 ? length(vW) : 0.0);
}`;
  // 분사염
  L.plumeVS = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat3 uQ; uniform vec3 uOff, uR, uU, uF, uAt; uniform vec2 uTan; uniform float uLen, uWid; out vec3 vN, vW; out float vT;
void main(){ vT = aP.z; vec3 l = vec3(aP.xy * uWid * (0.55 + 0.9 * sqrt(aP.z)) * (1.0 - aP.z * 0.35), aP.z * uLen) + uAt; vW = uQ * l + uOff; vN = uQ * aN; gl_Position = vec4(dot(vW, uR) / uTan.x, dot(vW, uU) / uTan.y, 0.0, dot(vW, uF)); }`;
  L.plumeFS = `in vec3 vN, vW; in float vT; out vec4 o; uniform float uPower, uTime; uniform vec3 uCol; uniform sampler3D uNoise;
void main(){ float f = abs(dot(normalize(vN), normalize(-vW))), n = texture(uNoise, vec3(vT * 0.5 - uTime * 1.7, f * 0.3, 0.5)).r; float I = pow(f, 2.2) * pow(1.0 - vT, 2.4) * (0.75 + n * 0.5) * uPower; float sh = 0.8 + 0.35 * cos(vT * 60.0) * exp(-vT * 5.0); o = vec4(mix(uCol, vec3(1.0), exp(-vT * 9.0) * f) * I * sh * 2.6, 0.0); gl_FragDepth = logDepth(length(vW)); }`;

  // ---------- 바위와 얼음 조각 ----------
  L.rockVS = `layout(location=0) in vec3 aP; uniform vec3 uFrac, uR, uU, uF, uPlane; uniform vec2 uTan; uniform float uBox, uSize, uThin, uPlaneD, uTime; out vec3 vN, vW, vL; out float vFade;
uint h(uint x){ x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; } float rf(inout uint s){ s = h(s + 0x9e3779b9u); return float(s >> 8) / 16777216.0; }
void main(){ uint s = h(uint(gl_InstanceID) + 11u); vec3 b = vec3(rf(s), rf(s), rf(s)), p = (fract(b - uFrac) - 0.5) * uBox; float k = rf(s), sz = uSize * (0.12 + pow(rf(s), 5.0) * 1.6), d = length(p);
  vec3 ax = normalize(vec3(rf(s), rf(s), rf(s)) - 0.5); float an = uTime * (0.1 + rf(s) * 0.35) + k * 6.28, c = cos(an), q = sin(an); vec3 l = aP * vec3(1.0, 0.62 + rf(s) * 0.35, 0.7 + rf(s) * 0.4); vec3 r = l * c + cross(ax, l) * q + ax * dot(ax, l) * (1.0 - c);
  float off = abs(dot(p, uPlane) - uPlaneD); vFade = smoothstep(0.5, 0.34, d / uBox) * (uThin > 0.0 ? smoothstep(uThin, uThin * 0.4, off) : 1.0) * smoothstep(sz * 2.5, sz * 6.0, d);
  vN = r; vL = aP * 3.0 + k * 9.0; vW = p + r * sz * step(0.01, vFade); gl_Position = vec4(dot(vW, uR) / uTan.x, dot(vW, uU) / uTan.y, 0.0, dot(vW, uF)); }`;
  L.rockFS = `in vec3 vN, vW, vL; in float vFade; out vec4 o; uniform vec3 uSun, uCol; uniform float uGain, uAlpha; uniform sampler3D uNoise;
void main(){ vec3 n = normalize(normalize(cross(dFdx(vW), dFdy(vW))) * 0.35 + normalize(vN) + (texture(uNoise, vL * 0.13).rgb - 0.5) * 1.1); float nl = max(dot(n, uSun), 0.0), v = texture(uNoise, vL * 0.3).g; o = vec4(uCol * (nl * uGain * (0.6 + v * 0.8) + 0.012), 1.0) * vFade * uAlpha; gl_FragDepth = logDepth(length(vW)); }`;

  // 미리 그려 둔 은하수(육면체 지도)를 화면에 펼친다
  L.cube = RAY + `in vec2 vNdc; out vec4 o; uniform samplerCube uEnv, uFine; uniform float uMix; void main(){ vec3 d = rayDir(vNdc); o = uMix <= 0.0 ? texture(uEnv, d) : mix(texture(uEnv, d), texture(uFine, d), uMix); }`;

  // ---------- 마무리 ----------
  L.copy = `in vec2 vNdc; out vec4 o; uniform sampler2D uTex; void main(){ o = texture(uTex, vNdc * 0.5 + 0.5); }`;
  L.soft = `in vec2 vNdc; out vec4 o; uniform sampler2D uTex;
void main(){ vec2 u = vNdc * 0.5 + 0.5, p = 1.0 / vec2(textureSize(uTex, 0)); vec4 s = vec4(0.0); for(int y = -1; y < 2; y++) for(int x = -1; x < 2; x++) s += texture(uTex, u + vec2(x, y) * p) * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); o = s / 16.0; }`;
  L.down = `in vec2 vNdc; out vec4 o; uniform sampler2D uTex; uniform float uFirst;
void main(){ vec2 u = vNdc * 0.5 + 0.5, p = 1.0 / vec2(textureSize(uTex, 0)); vec4 s = vec4(0.0); float w = 0.0;
  for(int y = -1; y < 2; y++) for(int x = -1; x < 2; x++){ float k = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); vec3 c = min(texture(uTex, u + vec2(x, y) * p * 1.5).rgb, vec3(60.0)); if(uFirst > 0.0) k /= 1.0 + max(c.r, max(c.g, c.b)); s += vec4(c * k, 0.0); w += k; }
  o = vec4(s.rgb / w, 1.0); }`;
  L.upsample = `in vec2 vNdc; out vec4 o; uniform sampler2D uTex; uniform float uK;
void main(){ vec2 u = vNdc * 0.5 + 0.5, p = 1.0 / vec2(textureSize(uTex, 0)); vec3 s = vec3(0.0); for(int y = -1; y < 2; y++) for(int x = -1; x < 2; x++) s += texture(uTex, u + vec2(x, y) * p).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); o = vec4(s / 16.0 * uK, 1.0); }`;
  L.final = `in vec2 vNdc; out vec4 o; uniform sampler2D uTex, uBloom; uniform float uExp, uTime, uWarp, uBloomK, uFade;
vec3 aces(vec3 x){ const mat3 A = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); x = A * x; x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081); return clamp(B * x, 0.0, 1.0); }
void main(){ vec2 u = vNdc * 0.5 + 0.5, c = vNdc; float r2 = dot(c, c), ab = (0.0002 + uWarp * 0.0014) * r2 * r2; vec3 s; s.r = texture(uTex, u + c * ab).r; s.g = texture(uTex, u).g; s.b = texture(uTex, u - c * ab).b;
  s += texture(uBloom, u).rgb * uBloomK; s = max(s - 0.0016, 0.0) * uExp * (1.0 - 0.1 * r2); s = aces(s * 1.15); s = pow(s, vec3(1.0 / 2.2)); s += (ign(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 160.0; o = vec4(s * uFade, 1.0); }`;
})(globalThis);
