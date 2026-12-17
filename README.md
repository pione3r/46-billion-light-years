# 46.2 Billion Light-Years

[한국어](README.ko.md)

Fly a spaceship from Earth orbit to the edge of the observable universe. It runs in the browser on plain WebGL2, with no libraries and nothing to install.

**[Play now](https://pione3r.github.io/46-billion-light-years/en/)**

![A flight past Saturn, the black hole at the center of the Milky Way and the Whirlpool Galaxy to the edge of the observable universe](screenshots/demo.webp)

The star map has 60 destinations: the planets and their moons, exoplanets, nebulae, black holes, galaxies, galaxy clusters and the first light in the universe. About 110,000 stars and 170,000 galaxies and quasars sit where real survey catalogs place them.

| Saturn | M87 black hole | The Moon from the cockpit |
|---|---|---|
| ![The research ship arriving at Saturn](screenshots/en/saturn.webp) | ![Light bending around the M87 black hole](screenshots/en/m87.webp) | ![The Moon through the cockpit window](screenshots/en/moon-cockpit.webp) |

## Running it

Open the [play page](https://pione3r.github.io/46-billion-light-years/en/). The first visit downloads about 20 MB, and more images load as you travel farther out.

You can also play offline:

1. Click **Code**, then **Download ZIP**, and unpack the file.
2. Double-click `en/index.html`.

You need a desktop browser with WebGL2. It has been tested in Chrome on macOS. If it runs slowly, press Esc and lower the image quality.

## Controls

On your first flight, press N. It takes you through 16 stops from the Moon to the edge of the observable universe.

| Key | Action |
|---|---|
| Drag mouse, A D, arrow keys | Steer |
| M | Steer by moving the mouse, press again to release |
| W S | Speed up, slow down |
| Shift | Hold to accelerate harder |
| X | Stop |
| Q E | Roll |
| R F | Slide up, down |
| V | Switch between cockpit and outside view |
| Right-drag, wheel | Look around, zoom |
| T | Open the star map |
| J | Autopilot to your destination, press again to cancel |
| N | Go to the next stop on the guided route |
| Z | Drift: fly on thrust and gravity alone |
| , . | Slow down, speed up time |
| H | Hide on-screen text |
| Esc | Pause, settings |

## What is not real

- Flying faster than light is fiction.
- Fine detail in nebulae and galaxies, the faces of exoplanets and the disks around black holes are artist's impressions based on observations.
- The Sun and stars are dimmed, as if seen through a filter.
- Positions of the moons of Jupiter and Saturn are approximate.
- Areas no probe has photographed, such as Triton's northern hemisphere, are filled in from their surroundings.
- Where the catalogs run out, stars and distant galaxies are generated to match the statistics.
- The 46.2 billion light-year limit is calculated from 2018 Planck results. Many sources give 46.5 billion.

## Data and licenses

The game code is under the [MIT License](LICENSE). The images and catalogs in `assets/` are not covered by MIT. They keep the terms of their sources:

| Data | Source | License |
|---|---|---|
| Sun, planet and Moon images | [Solar System Scope](https://www.solarsystemscope.com/textures/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Star catalog | [HYG Database 4.1](https://codeberg.org/astronexus/hyg) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Galaxy catalog | [2MASS Redshift Survey](http://tdc-www.harvard.edu/2mrs/) (Huchra et al., 2012) | Public data |
| Distant galaxies, quasars, Sloan Great Wall | [Sloan Digital Sky Survey DR18](https://www.sdss.org/dr18/) | Public data |
| Lunar terrain | [NASA LRO, Scientific Visualization Studio](https://svs.gsfc.nasa.gov/4720/) | Public data |
| Moon maps | [USGS Astrogeology](https://astrogeology.usgs.gov/search), NASA | Public data |

Images were resized and converted, with some colors and gaps corrected. Star and galaxy lists were reduced to the fields needed and converted to coordinates. The converted star catalog, `assets/cat/stars.js`, stays under CC BY-SA 4.0 like the original.

## Development

There is no build step. Edit a file and reload the page.

```sh
node --test   # orbits, cosmology, autopilot, translations
```

| File | Contents |
|---|---|
| `js/universe.js` | Positions, orbits and cosmology |
| `js/flight.js` | Flight physics and autopilot |
| `js/render.js`, `js/shaders.js` | Rendering |
| `js/ship-model.js` | 3D model of the ship |
| `js/ui.js`, `js/main.js` | On-screen text, star map, input |
| `js/lang.js` | English names and descriptions, language switching |
| `index.html`, `en/index.html` | Korean page and English page. A change to the structure of one needs the same change in the other |
| `tools/build_data.py` | Converts source images and catalogs to the format in `assets/` |

Browsers do not let a page opened by double-click upload image files to WebGL, so the images and catalogs are stored as base64 in `.js` files.

If you enjoyed the flight, please star this repository.
