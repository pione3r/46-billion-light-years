// 소리는 모두 그 자리에서 합성한다
(function (root) {
  'use strict';
  const S = (root.S = root.S || {});
  const A = (S.A = { volume: 0.7 });
  let ac, master, n = {};
  const g = (v, to) => { const x = ac.createGain(); x.gain.value = v; x.connect(to); return x; };
  const osc = (type, f, to) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  const filt = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const to = (p, v, t) => p.setTargetAtTime(v, ac.currentTime, t);

  A.start = function () {
    if (ac) { ac.resume(); return; }
    try { ac = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { return; }
    const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination); master = g(A.volume, comp);
    // 울림
    const len = ac.sampleRate * 5, ir = ac.createBuffer(2, len, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    n.hall = ac.createConvolver(); n.hall.buffer = ir; n.hall.connect(g(0.5, master));
    const nb = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate), d = nb.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.12; d[i] = b; }
    const noise = (dst) => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(dst); s.start(0, Math.random() * 5); };
    // 엔진: 낮은 톱니파와 거친 바람 소리
    n.eng = g(0, master); n.engF = filt('lowpass', 120, 1.2, n.eng); n.e1 = osc('sawtooth', 41, g(0.28, n.engF)); n.e2 = osc('sawtooth', 41.6, g(0.28, n.engF)); n.e3 = osc('sine', 27, g(0.5, n.engF));
    n.roar = g(0, master); n.roarF = filt('bandpass', 240, 0.5, n.roar); noise(n.roarF);
    // 도약: 배음이 서서히 올라간다
    n.warp = g(0, master); n.warp.connect(n.hall); n.warpF = filt('lowpass', 400, 4, n.warp); n.w = [1, 1.5, 2.005, 3.01].map((k) => [osc('triangle', 55 * k, g(0.22 / k, n.warpF)), k]);
    // 조종석의 환기 소리
    n.air = g(0, master); noise(filt('bandpass', 900, 0.3, n.air));
    // 배경음
    n.pad = g(0.16, n.hall); n.padF = filt('lowpass', 700, 0.4, n.pad); n.voices = [0, 1, 2, 3].map(() => { const v = g(0, n.padF), p = ac.createStereoPanner(); p.pan.value = Math.random() * 1.4 - 0.7; p.connect(v); return { v, o: [osc('sine', 110, p), osc('triangle', 110, g(0.25, p))] }; });
    A.next = 0;
  };
  A.setVolume = (v) => { A.volume = v; if (ac) to(master.gain, v, 0.05); };
  A.pause = (p) => { if (ac) p ? ac.suspend() : ac.resume(); };
  // 멀리 갈수록 낮고 넓은 화음을 고른다
  const CHORDS = [[[50, 57, 62, 66], [47, 54, 62, 64], [43, 55, 59, 66], [45, 52, 61, 64]], [[45, 52, 59, 64], [41, 52, 57, 64], [38, 53, 57, 60], [40, 47, 55, 62]], [[36, 48, 55, 62], [33, 45, 55, 60], [41, 48, 55, 64], [31, 50, 55, 57]], [[29, 41, 48, 55], [36, 43, 50, 58], [31, 43, 46, 53], [34, 41, 48, 57]]];
  /** s: {thrust, boost, warp, cockpit, depth 0~3} */
  A.update = function (s) {
    if (!ac || ac.state !== 'running') return;
    const t = s.thrust, b = s.boost, ck = s.cockpit ? 0.55 : 1;
    to(n.eng.gain, (0.05 + t * 0.2 + b * 0.12) * ck, 0.15); to(n.engF.frequency, 70 + t * 170 + b * 260, 0.2); for (const [o, f] of [[n.e1, 41], [n.e2, 41.6], [n.e3, 27]]) to(o.frequency, f * (1 + t * 0.25 + b * 0.5), 0.3);
    to(n.roar.gain, (t * t * 0.16 + b * 0.22) * ck, 0.2); to(n.roarF.frequency, 160 + t * 260 + b * 700, 0.3);
    to(n.warp.gain, s.warp * 0.12, 0.5); to(n.warpF.frequency, 200 + s.warp * 1500, 0.6); for (const [o, k] of n.w) to(o.frequency, (49 + s.warp * 24) * k, 0.8);
    to(n.air.gain, s.cockpit ? 0.035 : 0, 0.3);
    if (ac.currentTime > A.next) { const set = CHORDS[Math.min(3, Math.floor(s.depth))], c = set[Math.floor(Math.random() * set.length)]; A.next = ac.currentTime + 11 + Math.random() * 5; n.voices.forEach((v, i) => { const f = 440 * 2 ** ((c[i] - 69) / 12), at = ac.currentTime + i * 0.7; v.v.gain.setTargetAtTime(0, ac.currentTime, 1.1); v.v.gain.setTargetAtTime(0.3 - i * 0.04, at + 2.4, 2.6); for (const o of v.o) o.frequency.setValueAtTime(f, at + 2.4); }); }
  };
  const tone = (f, when, dur, vol, type = 'sine') => { const v = g(0, master); v.connect(n.hall); const o = osc(type, f, v), t = ac.currentTime + when; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + 0.012); v.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.stop(t + dur + 0.1); };
  A.play = function (k) {
    if (!ac || ac.state !== 'running') return;
    if (k === 'tick') tone(1180, 0, 0.06, 0.04); else if (k === 'lock') { tone(660, 0, 0.12, 0.06); tone(990, 0.08, 0.2, 0.06); } else if (k === 'arrive') [392, 493.9, 587.3, 784].forEach((f, i) => tone(f, i * 0.16, 2.4, 0.06, 'triangle')); else if (k === 'off') { tone(520, 0, 0.12, 0.05); tone(390, 0.08, 0.2, 0.05); }
    else if (k === 'jump') { tone(48, 0, 2.2, 0.5); tone(72, 0.05, 1.8, 0.25); } else if (k === 'warn') { tone(440, 0, 0.14, 0.08, 'square'); tone(440, 0.22, 0.14, 0.08, 'square'); }
  };
})(globalThis);
