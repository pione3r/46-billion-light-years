// 언어 선택과 영어 이름, 영어 해설. 화면 글자는 쓰는 자리에서 T('한국어', 'English')로 고른다
(function (root) {
  'use strict';
  const S = (root.S = root.S || {}), web = typeof document !== 'undefined';
  // 언어는 주소로 정해진다. index.html은 한국어, en/index.html은 영어
  S.lang = web && document.documentElement.lang === 'en' ? 'en' : 'ko'; S.T = (ko, en) => (S.lang === 'en' ? en : ko);
  S.setLang = (l) => { location.href = (l === 'en' ? 'en/' : './') + (location.protocol === 'file:' ? 'index.html' : ''); };

  const NAMES = {
    sun: 'Sun', mercury: 'Mercury', venus: 'Venus', earth: 'Earth', moon: 'Moon', mars: 'Mars', jupiter: 'Jupiter', io: 'Io', europa: 'Europa', ganymede: 'Ganymede', callisto: 'Callisto', saturn: 'Saturn', enceladus: 'Enceladus', titan: 'Titan', uranus: 'Uranus', neptune: 'Neptune', triton: 'Triton', pluto: 'Pluto', charon: 'Charon',
    proxima: 'Proxima Centauri', alphacen: 'Alpha Centauri', sirius: 'Sirius', vega: 'Vega', polaris: 'Polaris', antares: 'Antares', betelgeuse: 'Betelgeuse', rigel: 'Rigel', trappist: 'TRAPPIST-1', trappistb: 'TRAPPIST-1b', trappistc: 'TRAPPIST-1c', trappistd: 'TRAPPIST-1d', trappiste: 'TRAPPIST-1e', trappistf: 'TRAPPIST-1f', trappistg: 'TRAPPIST-1g', trappisth: 'TRAPPIST-1h',
    orion: 'Orion Nebula', eagle: 'Eagle Nebula', carina: 'Carina Nebula', crab: 'Crab Nebula', helix: 'Helix Nebula', sgra: 'Sagittarius A*', milkyway: 'Milky Way',
    lmc: 'Large Magellanic Cloud', smc: 'Small Magellanic Cloud', m31: 'Andromeda Galaxy', m33: 'Triangulum Galaxy', m81: 'Bode’s Galaxy M81', cena: 'Centaurus A', m51: 'Whirlpool Galaxy M51', m104: 'Sombrero Galaxy', m87: 'Virgo A (M87)', m87bh: 'M87 Black Hole',
    virgo: 'Virgo Cluster', coma: 'Coma Cluster', wall: 'Sloan Great Wall', ton618: 'TON 618', gnz11: 'GN-z11', momz14: 'MoM-z14', cmb: 'First Light', edge: 'Cosmic Horizon',
  };
  const TEXT = {
    sun: 'The surface is about 5,500 °C. Light leaving here takes 8 minutes 20 seconds to reach Earth.',
    mercury: 'It reaches 430 °C by day and drops to −180 °C at night. There is almost no atmosphere to hold the heat.',
    venus: 'What you see is the top of its sulfuric acid clouds. The ground below is at 465 °C, under about 90 times Earth’s air pressure.',
    earth: 'Where you set out. City lights show on the night side.',
    moon: 'It moves 3.8 cm farther from Earth every year. People have never set foot anywhere more distant.',
    mars: 'Olympus Mons is about 22 km high, more than twice the height of Everest. Martian sunsets are blue.',
    jupiter: 'The Great Red Spot is a storm wide enough to swallow Earth. It has been observed for more than 150 years.',
    io: 'It has more than 400 active volcanoes, heated by Jupiter’s gravity kneading its interior.',
    europa: 'The ocean under its ice is thought to hold more water than all of Earth’s seas combined.',
    ganymede: 'The largest moon in the Solar System. It is bigger than Mercury and makes its own magnetic field.',
    callisto: 'Craters cover every part of the surface. This ground has barely changed in 4 billion years.',
    saturn: 'The rings are 280,000 km across but mostly just tens of meters thick. Fly close and you can see the individual chunks of ice.',
    enceladus: 'Seawater sprays into space from cracks near its south pole.',
    titan: 'Under the thick haze, methane rain feeds rivers and lakes. The Huygens probe landed here in 2005.',
    uranus: 'Its axis is tilted 98 degrees, so it spins almost on its side. Each pole gets 42 years of day, then 42 years of night.',
    neptune: 'Winds blow at 2,000 km/h. Sunlight here is 900 times weaker than at Earth.',
    triton: 'It orbits against Neptune’s spin. It was probably a wandering body that Neptune captured.',
    pluto: 'The heart-shaped plain is nitrogen ice. We first saw it in 2015, when New Horizons flew past.',
    charon: 'It is half as wide as Pluto. The two always keep the same faces toward each other.',
    proxima: 'The closest star to the Sun. At Voyager 1’s speed, the trip would take more than 70,000 years.',
    alphacen: 'Close to the Sun in size and temperature. It and its companion circle each other every 80 years.',
    sirius: 'The brightest star in Earth’s night sky, about 25 times as luminous as the Sun.',
    vega: 'It spins once in under 17 hours, fast enough to bulge at the equator. In East Asian legend it is the Weaver Girl.',
    polaris: 'The star Earth’s axis points to today. It swells and shrinks every four days.',
    antares: 'A red supergiant, the heart of Scorpius. In the Sun’s place, it would swallow the orbit of Mars.',
    betelgeuse: 'More than 700 times as wide as the Sun. It is expected to explode as a supernova within 100,000 years.',
    rigel: 'A blue supergiant about 100,000 times as luminous as the Sun. It marks Orion’s left foot.',
    trappist: 'Seven Earth-sized planets circle this star, which is barely bigger than Jupiter. All seven orbits would fit inside Mercury’s.',
    trappistb: 'The closest to its star, and very hot.', trappistc: 'It appears to have almost no atmosphere.', trappistd: 'Smaller than Earth, at a distance where water is unlikely to last.', trappiste: 'It orbits at a distance where liquid water could exist on the surface.', trappistf: 'Its surface is probably frozen.', trappistg: 'The largest of the seven planets.', trappisth: 'The coldest and outermost planet.',
    orion: 'A stellar nursery you can see with the naked eye. The young stars at its center light up the gas around them.',
    eagle: 'The Pillars of Creation, photographed by the Hubble Space Telescope, are in here.',
    carina: 'Home of Eta Carinae, a star about 100 times as massive as the Sun.',
    crab: 'The remains of a star that exploded in 1054. Chinese records say it was visible in daylight. The neutron star at its center spins 30 times a second.',
    helix: 'The shell a Sun-like star cast off at the end of its life. The Sun will do the same in about 5 billion years.',
    sgra: 'The center of the Milky Way. 4.3 million times the mass of the Sun sits in a space smaller than Mercury’s orbit.',
    milkyway: 'More than 100 billion stars across about 100,000 light-years. The Sun is 26,000 light-years from the center.',
    lmc: 'A small galaxy orbiting the Milky Way. In 1987 people saw one of its stars explode with the naked eye.',
    smc: 'Partner to the Large Magellanic Cloud. A bridge of gas connects the two.',
    m31: 'One of the most distant things you can see with the naked eye. It and the Milky Way are approaching each other, with about a 50% chance of colliding within 10 billion years.',
    m33: 'The third-largest galaxy in this neighborhood, after Andromeda and the Milky Way.',
    m81: 'It swept past its neighbor M82 a few hundred million years ago.',
    cena: 'The dust lane across this elliptical galaxy is what remains of a spiral galaxy it swallowed.',
    m51: 'The first galaxy in which spiral structure was seen, in 1845.',
    m104: 'Its nearly edge-on disk and large bulge look like a wide-brimmed hat.',
    m87: 'A giant elliptical galaxy of more than a trillion stars. The black hole at its center fires a jet thousands of light-years long.',
    m87bh: 'The first black hole ever imaged, in 2019. It has 6.5 billion times the mass of the Sun.',
    virgo: 'More than 1,300 galaxies held together by gravity. Every dot you see here is a galaxy.',
    coma: 'In 1933 Fritz Zwicky measured how fast these galaxies move and argued that unseen matter must be here.',
    wall: 'A band of galaxies 1.4 billion light-years long, found in Sloan Digital Sky Survey data in 2003.',
    ton618: 'An ultramassive black hole estimated at 40 billion solar masses. Neptune’s whole orbit would fit inside its event horizon.',
    gnz11: 'A galaxy from about 430 million years after the Big Bang. It was far smaller than the Milky Way but was forming stars quickly.',
    momz14: 'Seen as it was 280 million years after the Big Bang. The James Webb Space Telescope confirmed its distance in 2025, when it was the most distant galaxy known.',
    cmb: 'The moment, 380,000 years after the Big Bang, when the universe had cooled enough for light to travel freely. The colors exaggerate temperature differences of about 1 part in 100,000.',
    edge: 'The farthest place whose light could have reached Earth. Space continues beyond it, but light from there has not arrived yet.',
  };
  S.EN = { NAMES, TEXT };
})(typeof globalThis !== 'undefined' ? globalThis : window);
