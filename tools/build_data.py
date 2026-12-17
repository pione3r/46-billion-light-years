"""공개 천문 자료를 게임이 읽는 형식으로 바꾼다.

브라우저는 file:// 로 연 페이지에서 이미지를 WebGL 텍스처로 쓰지 못하게 막는다.
그래서 그림과 목록을 모두 base64로 담은 .js 파일로 만들어 <script>로 읽는다.

사용: python3 -I tools/build_data.py <원본 폴더> [cat|web|wall|tex|moons]
"""
import base64, csv, io, sys
from pathlib import Path
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'assets'
WHAT = sys.argv[2:] or ['cat', 'web', 'wall', 'tex', 'moons']

# ---------- 우주론: 적색편이 -> 공변거리 (Planck 2018) ----------
H0, OM, OR = 67.66, 0.3111, 9.1e-5
OL = 1 - OM - OR
Z = np.concatenate([np.linspace(0, 10, 4001)])
E = np.sqrt(OM * (1 + Z) ** 3 + OR * (1 + Z) ** 4 + OL)
DC = np.concatenate([[0], np.cumsum((1 / E[1:] + 1 / E[:-1]) / 2 * np.diff(Z))]) * 299792.458 / H0
mpc = lambda z: np.interp(z, Z, DC)

def xyz(ra, dec, d):
    ra, dec = np.radians(ra), np.radians(dec)
    return np.stack([np.cos(dec) * np.cos(ra) * d, np.cos(dec) * np.sin(ra) * d, np.sin(dec) * d], 1)

def write_js(path, call, payload):
    path.write_text(f"{call}({payload});\n", encoding='utf-8')
    print(f'{path.name:24s} {path.stat().st_size / 1e6:6.2f} MB')

def b64(a):
    return base64.b64encode(a.tobytes()).decode()

def catalogs():
    # 별: HYG 4.1. 거리가 확실한 것만 쓴다 (거리 불명은 100000pc로 적혀 있다)
    pos, mag, ci, hip, names = [], [], [], [], {}
    with open(SRC / 'dl_star/hyg.csv', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            if r['proper'] == 'Sol' or not r['dist'] or float(r['dist']) >= 99999:
                continue
            i = len(mag)
            pos.append((float(r['x']), float(r['y']), float(r['z'])))
            mag.append(float(r['absmag']))
            ci.append(float(r['ci']) if r['ci'] else 0.6)
            hip.append(int(r['hip']) if r['hip'] else 0)
            if r['proper']:
                names[i] = r['proper']
            elif r['bayer'] and float(r['mag']) < 4.5:
                names[i] = f"{r['bayer']} {r['con']}"
            elif r['gl'] and float(r['dist']) < 8:
                names[i] = r['gl']
    pos = np.array(pos, '<f4')
    m = np.clip((np.array(mag) + 12) / 32 * 255, 0, 255).astype('u1')
    c = np.clip((np.array(ci) + 0.4) / 2.6 * 255, 0, 255).astype('u1')
    nm = '{' + ','.join(f'{k}:{v!r}' for k, v in names.items()) + '}'
    write_js(OUT / 'cat/stars.js', 'DATA.stars=(x=>x)', f'{{n:{len(m)},pos:"{b64(pos)}",mag:"{b64(m)}",ci:"{b64(c)}",hip:"{b64(np.array(hip, "<i4"))}",names:{nm}}}')

    # 가까운 은하: 2MRS. 아주 가까운 은하는 후퇴 속도로 거리를 알 수 없어 따로 이름표로 다룬다
    ra, dec, k, v, typ, nid = [], [], [], [], [], []
    for line in open(SRC / 'dl_gal/catalog/2mrs_1175_done.dat', encoding='latin-1'):
        if line.startswith('#') or not line.strip():
            continue
        p = line.split()
        # 형태 부호에 빈칸이 섞여 있어 앞쪽 열만 위치로 읽고, 속도는 고정폭으로 찾는다
        try:
            t, cz = line[VT[0]:VT[1]].strip(), float(line[VV[0]:VV[1]])
        except ValueError:
            continue
        ra.append(float(p[1])); dec.append(float(p[2])); k.append(float(p[5])); v.append(cz); typ.append(t)
    ra, dec, k, v = map(np.array, (ra, dec, k, v))
    # 태양계의 운동을 국부은하군 기준으로 보정 (Karachentsev & Makarov 1996: 316 km/s, l=93, b=-4)
    apex = GAL_TO_EQ @ np.array([np.cos(np.radians(-4)) * np.cos(np.radians(93)), np.cos(np.radians(-4)) * np.sin(np.radians(93)), np.sin(np.radians(-4))])
    vlg = v + 316 * (xyz(ra, dec, 1.0) @ apex)
    ok = vlg > 250
    d = mpc(np.clip(vlg, 0, None) / 299792.458)
    M = k - 5 * np.log10(np.clip(d, .1, None) * 1e6 / 10)
    g = np.array([0 if (t[:1] == '-' or t[:1] == '0') else 1 for t in typ], 'u1')
    P = xyz(ra, dec, d).astype('<f4')[ok]
    lum = np.clip((-M[ok] - 16) / 12 * 255, 0, 255).astype('u1')
    write_js(OUT / 'cat/galaxies.js', 'DATA.galaxies=(x=>x)', f'{{n:{ok.sum()},pos:"{b64(P)}",lum:"{b64(lum)}",type:"{b64(g[ok])}"}}')

    # 먼 은하와 퀘이사: SDSS DR18 분광 표본
    for name in ('gal', 'qso'):
        a = np.genfromtxt(SRC / f'dl_gal/sdss_{name}.csv', delimiter=',', skip_header=2)
        a = a[np.isfinite(a).all(1)]
        P = xyz(a[:, 0], a[:, 1], mpc(a[:, 2])).astype('<f4')
        print(name, len(a), 'z', a[:, 2].min(), np.median(a[:, 2]), a[:, 2].max(), '최대 거리 Mpc', round(float(np.linalg.norm(P, axis=1).max())))
        write_js(OUT / f'cat/sdss_{name}.js', f'DATA.{name}=(x=>x)', f'{{n:{len(P)},pos:"{b64(P)}"}}')

GAL_TO_EQ = np.array([[-0.0548755604, 0.4941094279, -0.8676661490], [-0.8734370902, -0.4448296300, -0.1980763734], [-0.4838350155, 0.7469822445, 0.4559837762]])
MRS = SRC / 'dl_gal/catalog/2mrs_1175_done.dat'
head = next((l for l in open(MRS, encoding='latin-1') if l.startswith('#ID')), '') if MRS.exists() else ''
VT = (head.index('type') - 1, head.index(' ts ')) if head else (0, 0)
VV = (head.index(' ts ') + 3, head.index(' e_v')) if head else (0, 0)

def save_tex(name, im, q=86):
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=q, method=5)
    write_js(OUT / f'tex/{name}.js', 'TEXTURE', f'"{name}","data:image/webp;base64,{base64.b64encode(buf.getvalue()).decode()}"')

def normal_map(h, radius, strength, extra=None):
    """높이(m) -> 접선 공간 법선. 파랑 칸에는 다른 정보(바다 여부 등)를 담는다."""
    H, W = h.shape
    lat = (np.arange(H) + .5) / H * np.pi
    dx = 2 * np.pi * radius / W * np.clip(np.sin(lat), .05, 1)[:, None]
    dy = np.pi * radius / H
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * dx) * strength
    gy = np.gradient(h, axis=0) / dy * strength
    n = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
    c = lambda a: np.clip(a * 127.5 + 127.5, 0, 255).astype('u1')
    b = np.full_like(h, 255, dtype='u1') if extra is None else extra
    return Image.fromarray(np.dstack([c(-gx * n), c(gy * n), b]))

def textures():
    T = SRC / 'dl_tex'
    rgb = lambda f, w=None: (lambda im: im if w is None else im.resize((w, w // 2), Image.LANCZOS))(Image.open(T / f).convert('RGB'))
    save_tex('earth_day', rgb('8k_earth_daymap.jpg'), 84)
    save_tex('earth_night', rgb('8k_earth_nightmap.jpg', 4096), 84)
    save_tex('earth_clouds', rgb('8k_earth_clouds.jpg', 4096).convert('L').convert('RGB'), 84)
    save_tex('moon', rgb('8k_moon.jpg', 8192), 62)
    save_tex('mars', rgb('8k_mars.jpg', 8192), 80)
    save_tex('mercury', rgb('8k_mercury.jpg', 4096), 84)
    save_tex('venus', rgb('4k_venus_atmosphere.jpg', 2048))
    save_tex('jupiter', rgb('8k_jupiter.jpg', 4096), 90)
    save_tex('saturn', rgb('8k_saturn.jpg', 4096), 90)
    save_tex('uranus', rgb('2k_uranus.jpg', 1024), 92)
    save_tex('neptune', rgb('2k_neptune.jpg', 2048), 92)
    save_tex('sun', rgb('2k_sun.jpg'), 88)
    ring = np.asarray(Image.open(T / '8k_saturn_ring_alpha.png').convert('RGBA'))[250:251]
    save_tex('saturn_ring', Image.fromarray(np.repeat(ring, 4, 0)).resize((4096, 4), Image.BOX), 95)
    h = np.asarray(Image.open(SRC / 'dl_dem/moon.tif')).astype('f4') * 0.5  # 0.5m 단위
    im = Image.fromarray(h).resize((4096, 2048), Image.BOX)
    save_tex('moon_normal', normal_map(np.asarray(im), 1737400, 2.2), 90)

def fill_gap(im):
    """탐사선이 찍지 못해 검게 빈 곳을 둘레의 색과 반대쪽 반구의 잔무늬로 메운다."""
    a = np.asarray(im).astype('f4'); fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])
    blur = lambda x, r: np.fft.irfft2(np.fft.rfft2(x) * np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2)), x.shape)
    ok = (a.max(2) > 14).astype('f4'); ok = (blur(ok * 255, 4) > 250).astype('f4')
    low, done = np.zeros_like(a), np.zeros_like(ok)
    for r in (12, 40, 120, 400):
        w = blur(ok * 255, r) / 255; k = np.clip(w * 6, 0, 1) * (1 - done)
        low += np.dstack([blur(a[..., c] * ok, r) / np.maximum(w, 1e-3) for c in range(3)]) * k[..., None]; done += k
    low += (a * ok[..., None]).sum((0, 1)) / ok.sum() * (1 - done)[..., None]
    far = np.roll(a[::-1], a.shape[1] // 2, 1); detail = far - np.dstack([blur(far[..., c], 30) for c in range(3)]); detail *= np.roll(ok[::-1], a.shape[1] // 2, 1)[..., None]
    m = np.clip(blur(ok * 255, 6) / 255 * 2 - 1, 0, 1)[..., None]
    return Image.fromarray(np.clip(a * m + (low + detail) * (1 - m), 0, 255).astype('u1'))

def moons():
    for n, w in dict(io=4096, europa=4096, ganymede=4096, callisto=4096, titan=2048, enceladus=4096, triton=2048, pluto=4096, charon=2048).items():
        f = SRC / f'dl_moon/{n}.tif'
        if not f.exists():
            print('없음', n); continue
        im = Image.open(f)
        print(n, im.size, im.mode)
        a = im.convert('RGB').resize((w, w // 2), Image.LANCZOS)
        save_tex(n, fill_gap(a) if n == 'triton' else a, 82)

def web(n=128, box=400.0, keep=90000):
    """관측 목록이 비는 곳을 채울 우주 거대 구조. 젤도비치 근사로 만든, 사방으로 이어 붙는 정육면체."""
    rng = np.random.default_rng(465)
    k1 = np.fft.fftfreq(n, box / n) * 2 * np.pi
    kx, ky, kz = np.meshgrid(k1, k1, k1, indexing='ij')
    k = np.sqrt(kx ** 2 + ky ** 2 + kz ** 2); k[0, 0, 0] = 1
    q = k / (OM * (H0 / 100) ** 2)  # BBKS 전이 함수
    T = np.log(1 + 2.34 * q) / (2.34 * q) * (1 + 3.89 * q + (16.1 * q) ** 2 + (5.46 * q) ** 3 + (6.71 * q) ** 4) ** -.25
    amp = np.sqrt(k ** 0.965 * T ** 2) * np.exp(-(k * 1.6) ** 2 / 2)
    d = np.fft.fftn(rng.normal(size=(n, n, n))) * amp; d[0, 0, 0] = 0
    psi = [np.real(np.fft.ifftn(1j * c / k ** 2 * d)) for c in (kx, ky, kz)]
    s = 6.6 / np.std(np.stack(psi))  # 변위 크기(Mpc)
    g = np.arange(n) * box / n
    p = np.stack([(a + s * q_).ravel() for a, q_ in zip(np.meshgrid(g, g, g, indexing='ij'), psi)], 1) % box
    h, _ = np.histogramdd(p, bins=96, range=[(0, box)] * 3)
    i = (p / box * 96).astype(int) % 96
    w = h[i[:, 0], i[:, 1], i[:, 2]] ** 1.1; w[w < np.percentile(w, 45)] *= .05
    p = p[rng.choice(len(p), keep, replace=False, p=w / w.sum())] + rng.normal(scale=.35, size=(keep, 3))
    write_js(OUT / 'cat/web.js', 'DATA.web=(x=>x)', f'{{n:{keep},box:{box},pos:"{b64(((p % box) / box * 65535).astype("<u2"))}"}}')

def wall():
    # 슬론 장성 둘레: SDSS DR18에서 적경 125~230도, 적위 -3~8도, 적색편이 0.05~0.1인 은하를 모두 담는다.
    # 이웃이 많은 은하일수록 밝게 그리려고 둘레의 밀도를 함께 적는다
    a = np.genfromtxt(SRC / 'dl_wall/sdss_wall.csv', delimiter=',', skip_header=2)
    p = xyz(a[:, 0], a[:, 1], mpc(a[:, 2])).astype('<f4')
    c = np.floor((p - p.min(0)) / 4).astype(int) + 1
    h = np.zeros(c.max(0) + 2); np.add.at(h, tuple(c.T), 1)
    s = sum(h[tuple((c + (i, j, k)).T)] for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1))
    lum = np.clip(np.argsort(np.argsort(s)) / len(s) * 255, 0, 255).astype('u1')
    write_js(OUT / 'cat/wall.js', 'DATA.wall=(x=>x)', f'{{n:{len(p)},pos:"{b64(p)}",lum:"{b64(lum)}"}}')

if 'web' in WHAT: web()
if 'wall' in WHAT: wall()
if 'cat' in WHAT: catalogs()
if 'tex' in WHAT: textures()
if 'moons' in WHAT: moons()
