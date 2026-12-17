# 462억 광년

우주선을 직접 몰고 지구 궤도에서 관측 가능한 우주의 끝까지 가는 비행 시뮬레이터입니다. 브라우저에서 바로 실행되며, 외부 라이브러리 없이 WebGL2로 만들었습니다.

**[바로 플레이하기 / Play now](https://pione3r.github.io/46-billion-light-years/)**

> Fly a spaceship from Earth orbit to the edge of the observable universe. It runs in the browser with plain WebGL2, no install and no dependencies. Star and galaxy positions come from real survey catalogs. The interface is in Korean; press **N** to follow the guided route through 16 stops.

![토성에 도착한 탐사선 한끝호](screenshots/saturn.webp)

태양계의 행성과 위성, 외계 행성, 성운, 블랙홀, 은하, 은하단, 우주 최초의 빛까지 60곳을 항로도에서 골라 갈 수 있습니다. 별 약 11만 개와 은하, 퀘이사 약 17만 개는 실제 관측 목록의 위치에 있습니다.

| M87 블랙홀 | 조종석에서 본 달 |
|---|---|
| ![빛이 휘어 보이는 M87 블랙홀](screenshots/m87.webp) | ![조종석 창 너머의 달](screenshots/moon-cockpit.webp) |

## 실행

[플레이 페이지](https://pione3r.github.io/46-billion-light-years/)를 열면 바로 시작합니다. 처음 열 때 20MB 안팎을 내려받으며, 먼 곳으로 갈수록 필요한 사진을 추가로 받습니다.

내려받아서 인터넷 연결 없이 실행할 수도 있습니다.

1. 이 페이지의 **Code** 버튼에서 **Download ZIP**을 눌러 내려받고 압축을 풉니다.
2. `index.html`을 더블클릭합니다.

WebGL2를 지원하는 데스크톱 브라우저에서 실행되며, macOS의 크롬에서 확인했습니다. 화면이 느리면 Esc 메뉴에서 화질을 낮추세요.

## 조작

처음이라면 N을 누르세요. 달에서 관측 한계까지 16곳을 차례로 안내합니다.

| 키 | 동작 |
|---|---|
| 마우스 끌기, A D, 방향키 | 기수 돌리기 |
| M | 마우스로 계속 조종, 다시 누르면 해제 |
| W S | 속도 올리기, 내리기 |
| Shift | 누르고 있으면 더 빠르게 가속 |
| X | 정지 |
| Q E | 좌우로 기울이기 |
| R F | 위아래로 밀기 |
| V | 조종석과 바깥 시점 전환 |
| 마우스 오른쪽 끌기, 휠 | 둘러보기, 거리 조절 |
| T | 항로도 열기 |
| J | 목적지로 자동 항행, 다시 누르면 해제 |
| N | 안내 항로의 다음 장소로 |
| Z | 관성 비행(추력과 중력만 작용) |
| , . | 시간 늦추기, 빠르게 하기 |
| H | 화면 글자 숨기기 |
| Esc | 일시 정지, 설정 |

## 실제와 다른 점

- 빛보다 빠른 항행은 상상입니다.
- 성운과 은하의 세부, 외계 행성의 겉모습, 블랙홀 둘레의 원반은 관측값을 참고해 그린 상상도입니다.
- 태양과 별은 필터를 끼고 보는 것처럼 어둡게 그렸습니다.
- 목성과 토성의 위성 위치는 어림값입니다.
- 트리톤 북반구처럼 탐사선이 찍지 못한 곳은 주변 모습을 바탕으로 채웠습니다.
- 관측 목록이 비는 먼 은하와 별은 통계에 맞춰 만들어 채웠습니다.
- 관측 한계까지 거리는 플랑크 위성의 2018년 관측값으로 계산한 462억 광년입니다. 465억 광년으로 소개하는 자료도 많습니다.

## 자료 출처와 라이선스

게임 코드는 [MIT 라이선스](LICENSE)입니다. `assets/`의 사진과 관측 목록에는 MIT가 아니라 아래 원본의 조건이 적용됩니다.

| 자료 | 출처 | 라이선스 |
|---|---|---|
| 태양, 행성, 달 사진 | [Solar System Scope](https://www.solarsystemscope.com/textures/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 별 목록 | [HYG Database 4.1](https://codeberg.org/astronexus/hyg) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| 은하 목록 | [2MASS Redshift Survey](http://tdc-www.harvard.edu/2mrs/) (Huchra 외, 2012) | 공개 자료 |
| 먼 은하, 퀘이사, 슬론 장성 | [Sloan Digital Sky Survey DR18](https://www.sdss.org/dr18/) | 공개 자료 |
| 달 지형 | [NASA LRO, Scientific Visualization Studio](https://svs.gsfc.nasa.gov/4720/) | 공개 자료 |
| 위성 지도 | [USGS Astrogeology](https://astrogeology.usgs.gov/search), NASA | 공개 자료 |

사진은 크기와 형식을 바꾸고 일부 색과 빈 곳을 보정했습니다. 별과 은하 목록은 필요한 항목만 골라 좌표로 변환했습니다. 별 목록을 변환한 `assets/cat/stars.js`는 원본과 같은 CC BY-SA 4.0을 따릅니다.

## 개발

빌드 과정이 없어 파일을 고치고 새로고침하면 바로 반영됩니다.

```sh
node --test test/flight.test.js   # 궤도, 우주론 계산, 자동 항행 검사
```

| 파일 | 내용 |
|---|---|
| `js/universe.js` | 천체의 위치와 궤도, 우주론 계산 |
| `js/flight.js` | 비행 물리와 자동 항행 |
| `js/render.js`, `js/shaders.js` | 화면 그리기 |
| `js/ship-model.js` | 우주선 3D 모형 |
| `js/ui.js`, `js/main.js` | 화면 글자, 항로도, 조작 |
| `tools/build_data.py` | 원본 사진과 관측 목록을 `assets/`의 형식으로 변환 |

`index.html`을 더블클릭해 열면 브라우저가 이미지 파일을 WebGL에 쓰지 못하게 막습니다. 그래서 사진과 목록을 base64로 담은 `.js` 파일로 저장해 두었습니다.

재미있게 플레이했다면 이 페이지 오른쪽 위의 Star를 눌러 주세요.
