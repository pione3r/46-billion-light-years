// 목적지 해설과 안내 항로, 별 이름
(function (root) {
  'use strict';
  const S = (root.S = root.S || {}), { T, EN } = S, en = S.lang === 'en';
  // guess: 겉모습이 알려지지 않아 상상으로 그린 곳
  const TEXT = {
    sun: '표면 온도는 약 5,500도다. 여기서 나온 빛이 지구에 닿기까지 8분 20초가 걸린다.',
    mercury: '낮에는 430도까지 오르고 밤에는 영하 180도로 떨어진다. 열을 붙잡아 둘 대기가 거의 없다.',
    venus: '보이는 것은 황산 구름의 꼭대기다. 그 아래 지표는 465도, 기압은 지구의 90배쯤 된다.',
    earth: '출발한 곳이다. 밤 쪽에는 도시의 불빛이 보인다.',
    moon: '해마다 3.8cm씩 지구에서 멀어지고 있다. 사람이 직접 발을 디딘 가장 먼 곳이다.',
    mars: '올림푸스 산은 높이가 약 22km로 에베레스트의 두 배가 넘는다. 화성의 저녁노을은 푸르다.',
    jupiter: '붉은 소용돌이인 대적점은 지구가 들어가고도 남는 폭풍으로, 150년 넘게 관측되었다.',
    io: '활화산이 400개 넘게 있다. 목성의 중력이 속을 주물러 덥히기 때문이다.',
    europa: '얼음 껍질 아래에 지구의 바닷물을 모두 합친 것보다 많은 물이 있을 것으로 추정된다.',
    ganymede: '태양계에서 가장 큰 위성이다. 수성보다 크고 스스로 만든 자기장도 있다.',
    callisto: '충돌 구덩이가 표면을 빈틈없이 덮고 있다. 40억 년 동안 거의 변하지 않은 땅이다.',
    saturn: '고리는 지름이 28만 km인데 두께는 대개 수십 m다. 가까이 가면 얼음덩이가 하나하나 보인다.',
    enceladus: '남극의 갈라진 틈에서 바닷물이 우주로 뿜어져 나온다.',
    titan: '짙은 대기 아래 메테인 비가 내리고 강과 호수가 있다. 2005년 하위헌스 탐사선이 내려앉았다.',
    uranus: '자전축이 98도 기울어 거의 누운 채로 돈다. 극지방은 낮과 밤이 각각 42년이다.',
    neptune: '바람이 시속 2,000km로 분다. 햇빛은 지구의 900분의 1밖에 닿지 않는다.',
    triton: '해왕성의 자전과 반대 방향으로 돈다. 떠돌던 천체가 붙잡힌 것으로 추정된다.',
    pluto: '하트 모양 평원은 질소 얼음이다. 2015년 뉴허라이즌스가 지나가며 찍은 사진으로 처음 알려졌다.',
    charon: '지름이 명왕성의 절반이다. 두 천체는 늘 같은 얼굴을 마주 보며 돈다.',
    proxima: '태양에서 가장 가까운 별이다. 보이저 1호의 속력이면 7만 년 넘게 걸린다.',
    alphacen: '태양과 크기와 온도가 비슷하다. 동반성과 80년에 한 번씩 서로를 돈다.',
    sirius: '지구의 밤하늘에서 가장 밝은 별이다. 태양보다 25배쯤 밝다.',
    vega: '한 바퀴 도는 데 17시간도 걸리지 않을 만큼 빨리 자전해 옆으로 퍼진 모양이다. 거문고자리의 직녀성이다.',
    polaris: '지구의 자전축이 지금 가리키는 별이다. 나흘에 한 번씩 부풀었다 줄어든다.',
    antares: '전갈자리의 심장인 적색 초거성이다. 태양 자리에 놓으면 화성 궤도까지 삼킨다.',
    betelgeuse: '지름이 태양의 700배가 넘는다. 앞으로 10만 년 안에 초신성으로 폭발할 것으로 예상된다.',
    rigel: '태양보다 10만 배쯤 밝은 청색 초거성이다. 오리온자리의 왼발에 있다.',
    trappist: '목성만 한 작은 별을 지구 크기의 행성 일곱 개가 돈다. 일곱 궤도 모두 수성 궤도보다 안쪽이다.',
    trappiste: '표면에 액체 상태의 물이 있을 수 있는 거리에서 돈다.',
    orion: '맨눈으로도 보이는, 별이 태어나는 곳이다. 가운데의 어린 별들이 둘레의 가스를 밝힌다.',
    eagle: '허블 우주 망원경이 찍은 「창조의 기둥」이 이 안에 있다.',
    carina: '태양의 100배쯤 무거운 별 에타 카리나가 이 안에 있다.',
    crab: '1054년에 폭발한 별의 잔해다. 중국의 기록에 낮에도 보였다고 남아 있다. 가운데 중성자별은 1초에 30번 돈다.',
    helix: '태양과 비슷한 별이 생을 마치며 벗어 던진 껍질이다. 태양도 50억 년쯤 뒤에 이렇게 된다.',
    sgra: '우리은하의 중심이다. 태양의 430만 배 질량이 수성 궤도보다 작은 공간에 들어 있다.',
    milkyway: '지름 약 10만 광년에 별이 1천억 개 넘게 모여 있다. 태양은 중심에서 2만 6천 광년 떨어져 있다.',
    lmc: '우리은하를 도는 작은 은하다. 1987년 이곳의 별이 폭발하는 모습이 맨눈으로 보였다.',
    smc: '대마젤란은하와 짝을 이룬다. 두 은하 사이에 가스가 다리처럼 이어져 있다.',
    m31: '맨눈으로 볼 수 있는 가장 먼 천체 가운데 하나다. 우리은하와 서로 다가오고 있고, 100억 년 안에 충돌할 확률은 절반쯤이다.',
    m33: '우리은하, 안드로메다은하에 이어 이 일대에서 세 번째로 크다.',
    m81: '이웃한 M82와 수억 년 전에 스쳐 지나갔다.',
    cena: '타원은하를 가로지르는 먼지 띠는 예전에 삼킨 나선은하의 흔적이다.',
    m51: '1845년에 나선 구조가 처음으로 확인된 은하다.',
    m104: '거의 옆에서 본 원반과 큰 중심부가 챙 넓은 모자처럼 보인다.',
    m87: '별이 1조 개 넘게 모인 거대 타원은하다. 중심의 블랙홀이 수천 광년 길이의 빛줄기를 뿜는다.',
    m87bh: '2019년에 인류가 처음으로 모습을 담은 블랙홀이다. 질량은 태양의 65억 배다.',
    virgo: '은하 1,300개 이상이 중력으로 묶여 있다. 여기 보이는 점 하나하나가 은하다.',
    coma: '1933년 프리츠 츠비키가 이곳 은하들의 속도를 재다가 보이지 않는 물질이 있다고 주장했다.',
    wall: '길이가 14억 광년에 이르는 은하의 띠다. 슬론 디지털 전천 탐사 자료에서 2003년에 발견되었다.',
    ton618: '태양의 400억 배로 추정되는 초대질량 블랙홀이다. 해왕성 궤도를 통째로 넣어도 사건의 지평선 안에 들어간다.',
    gnz11: '빅뱅 뒤 4억 3천만 년쯤에 있던 은하다. 우리은하보다 훨씬 작은데도 별을 빠르게 만들고 있었다.',
    momz14: '빅뱅 뒤 2억 8천만 년의 모습이다. 2025년 제임스 웹 우주 망원경으로 거리가 확인되었고, 당시 기록으로 가장 먼 은하였다.',
    cmb: '빅뱅 38만 년 뒤, 우주가 식어 처음으로 빛이 곧게 나아가기 시작한 순간이다. 색은 10만 분의 1 정도의 온도 차이를 크게 부풀린 것이다.',
    edge: '지구에 빛이 닿을 수 있는 가장 먼 곳이다. 이 너머에도 우주는 이어지지만, 그곳에서 떠난 빛은 아직 지구에 오지 못했다.',
  };
  for (const [k, look] of Object.entries({ b: '별에 가장 가까워 매우 뜨겁다.', c: '대기가 거의 없는 것으로 보인다.', d: '지구보다 작고 물이 남아 있기 어려운 거리에 있다.', f: '표면이 얼어 있을 가능성이 크다.', g: '일곱 행성 가운데 가장 크다.', h: '가장 바깥을 도는 추운 행성이다.' })) TEXT['trappist' + k] = look;
  if (en) Object.assign(TEXT, EN.TEXT);
  // 고른 언어의 이름을 쓰고, 다른 언어 이름은 항로도 검색에 쓴다
  for (const id in EN.NAMES) { const o = S.U.byId[id]; if (o) [o.name, o.alt] = en ? [EN.NAMES[id], o.name] : [o.name, EN.NAMES[id]]; }

  const GROUPS = [
    [T('태양계', 'Solar System'), ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'io', 'europa', 'ganymede', 'callisto', 'saturn', 'enceladus', 'titan', 'uranus', 'neptune', 'triton', 'pluto', 'charon']],
    [T('별과 외계 행성', 'Stars and exoplanets'), ['proxima', 'alphacen', 'sirius', 'vega', 'trappist', 'trappistb', 'trappistc', 'trappistd', 'trappiste', 'trappistf', 'trappistg', 'trappisth', 'polaris', 'antares', 'betelgeuse', 'rigel']],
    [T('우리은하', 'Milky Way'), ['helix', 'orion', 'eagle', 'crab', 'carina', 'sgra', 'milkyway']],
    [T('이웃 은하', 'Nearby galaxies'), ['lmc', 'smc', 'm31', 'm33', 'm81', 'cena', 'm51', 'm104', 'virgo', 'm87', 'm87bh']],
    [T('먼 우주', 'Deep universe'), ['coma', 'wall', 'ton618', 'gnz11', 'momz14', 'cmb', 'edge']],
  ];
  const TOUR = ['moon', 'mars', 'jupiter', 'saturn', 'pluto', 'trappiste', 'orion', 'sgra', 'milkyway', 'm31', 'm87bh', 'wall', 'ton618', 'momz14', 'cmb', 'edge'];
  // 눈금에 적는 곳
  const RULER = [['moon', T('달', 'Moon')], ['sun', T('태양', 'Sun')], ['pluto', T('명왕성', 'Pluto')], ['proxima', T('가장 가까운 별', 'Nearest star')], ['orion', T('오리온 대성운', 'Orion Nebula')], ['sgra', T('은하 중심', 'Galactic center')], ['m31', T('안드로메다', 'Andromeda')], ['m87', T('처녀자리', 'Virgo')], ['wall', T('슬론 장성', 'Sloan Great Wall')], ['edge', T('관측 한계', 'Cosmic Horizon')]];
  // 별 목록(HYG)의 이름 -> [한국어 이름, 목적지 아이디, 온도]
  const STARS = { 'Proxima Centauri': ['프록시마 센타우리', 'proxima', 3040], 'Rigil Kentaurus': ['센타우루스자리 알파', 'alphacen', 5790], Sirius: ['시리우스', 'sirius', 9940], Vega: ['베가(직녀성)', 'vega', 9600], Polaris: ['북극성', 'polaris', 6000], Antares: ['안타레스', 'antares', 3660], Betelgeuse: ['베텔게우스', 'betelgeuse', 3600], Rigel: ['리겔', 'rigel', 12100] };
  const KO = { Altair: '알타이르(견우성)', Deneb: '데네브', Arcturus: '아르크투루스', Capella: '카펠라', Procyon: '프로키온', Aldebaran: '알데바란', Spica: '스피카', Pollux: '폴룩스', Castor: '카스토르', Fomalhaut: '포말하우트', Regulus: '레굴루스', Canopus: '카노푸스', Achernar: '아케르나르', Hadar: '하다르', Acrux: '아크룩스', Mimosa: '미모사', Gacrux: '가크룩스', Bellatrix: '벨라트릭스', Alnilam: '알닐람', Alnitak: '알니타크', Mintaka: '민타카', Saiph: '사이프', Alcyone: '알키오네', Algol: '알골', Mirfak: '미르파크', Dubhe: '두베', Merak: '메라크', Phecda: '페크다', Megrez: '메그레즈', Alioth: '알리오츠', Mizar: '미자르', Alkaid: '알카이드', Albireo: '알비레오', Sadr: '사드르', Mira: '미라', Denebola: '데네볼라', Adhara: '아다라', Shaula: '샤울라', Kochab: '코카브', Thuban: '투반', Alpheratz: '알페라츠', Mirach: '미라크', Schedar: '셰다르', Hamal: '하말', Baekdu: '백두', "Barnard's Star": '바너드별', 'Wolf 359': '볼프 359', 'Lalande 21185': '랄랑드 21185', 'Tau Cet': '고래자리 타우', Ran: '에리다누스자리 엡실론', Toliman: '톨리만' };
  if (en) { for (const k in STARS) STARS[k][0] = EN.NAMES[STARS[k][1]]; for (const k in KO) KO[k] = { 'Tau Cet': 'Tau Ceti', Ran: 'Epsilon Eridani', Toliman: 'Alpha Centauri B' }[k] || k; }
  S.Places = { TEXT, GROUPS, TOUR, RULER, STARS, KO };
})(globalThis);
