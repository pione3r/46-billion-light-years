// 실행: node --test test/lang.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const load = (lang) => { for (const k of Object.keys(require.cache)) delete require.cache[k]; delete globalThis.S; require('../js/lang.js'); S.lang = lang; require('../js/universe.js'); require('../js/flight.js'); require('../js/places.js'); return S; };
const hangul = /[가-힣]/;

test('영어에서는 이름, 해설, 항로도에 한국어가 남지 않는다', () => {
  const { U, Places } = load('en'), stars = new Set(Object.values(Places.STARS).map((s) => s[1]));
  for (const id in U.byId) assert.ok(!hangul.test(U.byId[id].name), `이름 ${id}`);
  for (const [group, ids] of Places.GROUPS) { assert.ok(!hangul.test(group), group); for (const id of ids) { assert.ok(U.byId[id] || stars.has(id), id); assert.ok(Places.TEXT[id] && !hangul.test(Places.TEXT[id]), `해설 ${id}`); } }
  for (const v of [...Places.RULER.map((r) => r[1]), ...Object.values(Places.STARS).map((s) => s[0]), ...Object.values(Places.KO)]) assert.ok(v && !hangul.test(v), v);
});

test('한국어에서는 이름과 해설이 그대로이고 영어 이름으로도 찾을 수 있다', () => {
  const { U, Places } = load('ko');
  assert.equal(U.byId.moon.name, '달'); assert.equal(U.byId.moon.alt, 'Moon'); assert.equal(Places.RULER[0][1], '달');
  for (const [, ids] of Places.GROUPS) for (const id of ids) assert.ok(hangul.test(Places.TEXT[id]), `해설 ${id}`);
});

const read = (p) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');

test('한국어 문서와 영어 문서의 구조가 같다', () => {
  const ko = read('index.html'), en = read('en/index.html');
  const shape = (html) => [...html.slice(html.indexOf('<body>')).matchAll(/<(\w+)([^>]*)>/g)].map(([, tag, a]) => [tag, ...['id', 'class', 'src', 'value'].map((k) => new RegExp(`\\b${k}="([^"]*)"`).exec(a)?.[1])].join(' '));
  assert.deepEqual(shape(en), shape(ko));
  assert.ok(!hangul.test(en.slice(en.indexOf('<body>')).replace('>한국어</a>', '').replace('언어 / Language', '').replace('>한국어</option>', '')));
});

test('검색과 링크 미리보기 정보가 두 문서에서 맞고, 가리키는 그림이 있다', () => {
  const ko = read('index.html'), en = read('en/index.html');
  const url = (html, re) => re.exec(html)[1], links = (html) => [...html.matchAll(/hreflang="([\w-]+)" href="(https[^"]+)"/g)].map((m) => m.slice(1).join(' '));
  assert.deepEqual(links(en), links(ko)); assert.equal(links(ko).length, 3);
  for (const html of [ko, en]) {
    const canon = url(html, /rel="canonical" href="([^"]+)"/), ld = JSON.parse(url(html, /ld\+json">([\s\S]*?)<\/script>/));
    assert.equal(url(html, /og:url" content="([^"]+)"/), canon); assert.equal(ld.url, canon); assert.ok(read('sitemap.xml').includes(`<loc>${canon}</loc>`));
    for (const img of [url(html, /og:image" content="([^"]+)"/), ...ld.screenshot]) read(img.replace('https://pione3r.github.io/46-billion-light-years/', ''));
  }
});
