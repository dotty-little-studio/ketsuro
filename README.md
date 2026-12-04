# Dotty Daily 02 / Ketsuro

English | [日本語](README.ja.md)

<img src="media/preview.gif" alt="Condensation on a cold glass of barley tea: a finger wipes the fog and a drop runs down" width="400">

**[Open it live →](https://dotty-little-studio.github.io/ketsuro/)** · mouse or touch · WebGPU, with a WebGL fallback

Condensation on a cold glass of barley tea, close up: 36 mm of the glass wall, at night, under a warm lamp. Tiny drops grow in the fog. When two of them join and the pair gets too heavy to hold on, it runs down, picks up the drops below it, and leaves a clear trail through the fog. Run a finger over the glass and the fog wipes away; the beads you push together merge and run. The room, the glass, the ice and the condensation are all generated in code; no photographs are loaded.

*Ketsuro* (結露) is Japanese for condensation.

## How to play

- **Drag** (mouse) or **run a finger** over the glass to wipe the fog. Beads ahead of your finger are pushed along; when they touch, they merge, and a merged bead that is too heavy starts to run.
- Leave it alone and it plays by itself: the first pair merges and runs at 2.7 s, a second pair at 15.6 s.
- **S** saves the current frame as a PNG. **R** records one loop as an MP4, in the browser.

### URL options

| Option | What it does |
| --- | --- |
| `?set={"demo":1}` | A scripted finger wipes the glass from 12.5 s to 14.65 s (the one in the preview). |
| `?t=5` | Freeze the picture at 5 s. |
| `?size=1080x1080` | Render at a fixed size, at one pixel per CSS pixel (for stills and recordings). |
| `?webgl` | Force the WebGL backend. |
| `?dpr=1` | Set the pixel ratio (default: the screen's, capped at 1.5). |
| `?orbit` | Free camera: drag to orbit. |

## At a glance

| | |
| --- | --- |
| Renderer | three.js r187 `WebGPURenderer`, shaders in TSL. Falls back to WebGL 2 when WebGPU is unavailable. |
| Loop | The picture is a function of the clock alone: seek to any time, in any order, and you get the same frame. Videos are 20 s at 30 fps. |
| Scene scale | The square shows 36 mm of glass; 1 mm is 30 px at 1080 px. The camera looks down 13.3°. Time runs at real speed. |
| Fog | 208,137 microscopic drops on the GPU, plus a few dozen large drops simulated one by one. |
| Frame time | 4.1 ms median, 5.3 ms at the 90th percentile (1280 × 800, DPR 1, 595 GPU-fenced frames; the same on a 390 × 844 phone-sized view at DPR 1.5). |
| First frame | About 1.2 s on the published page. |
| Download | About 1.6 MB before compression, most of it three.js. |

## How it works

### The fog

- The fog is 212,048 tiny spherical caps seeded on the glass. One RGBA texel holds a cap's centre, foot radius and occupancy, and a filtered coverage map turns them into the milky scattering of fog. 208,137 remain once the first large drops have cleared their footprints.
- Three of the caps are fed by vapour and grow. Once a cap's foot radius reaches 0.24 mm, it is promoted to a large drop and simulated on the CPU.
- A runner that crosses the fog collects every cap it touches, by each cap's own volume, and leaves the cells it cleared empty.

### When a drop starts to run

- A drop stays pinned while its weight is less than the contact line can hold: about kγw(cos θR − cos θA) (Furmidge), with the receding and advancing angles of plain soda-lime glass (28° and 40°, Sygusch & Rudolph).
- Before they meet, the two opening drops weigh 0.75 and 0.60 of what they can hold. After they merge, 33.17 µN pulls down against 30.67 µN of hold, and the merged drop starts to run on the next 240 Hz step.

### The running drop

- It runs at 3.26 mm/s, a capillary number of about 4.5 × 10⁻⁵. At that speed experiments show a drop with a round nose and a slightly tapered tail (Le Grand, Daerr & Limat), and that is the shape it takes.
- The trail it clears is 3.06 mm wide (median of 13 cross-sections), 0.93 times the drop's width, inside the 0.84–1.2 range measured by Leonard & Vandewalle. A few small beads survive on its shoulders, as they do on real glass.

### Two drops becoming one

- When two large drops merge, the new drop does not round off at once. It starts as one footprint spanning both old ones, centred on the pair's combined mass, and shrinks to a round cap over about half a second, because the contact line on glass is slow to move (Andrieu et al. 2002; Narhe et al. 2004).
- When a runner picks up a much smaller bead (a volume ratio under 0.176), only a small bulge appears where they touched, and it relaxes in 39–95 ms. The runner's upper half and its highlights stay put.

### Wiping

- The finger is a 6.19 mm pad. Water under it moves to the finger; beads beside or ahead of it are pushed. Contact, merging and running all use the same solver as the untouched glass.
- When nobody touches, the touch adds exactly nothing, so the untouched picture stays a function of the clock alone.

### The room

- The lamp, the barley tea, the bevelled ice and the walnut table are baked into one HDR image (`room.webp`) by `days/ketsuro/bake-room.py`. The encoding keeps highlights above display white until each drop has refracted them, so the lamp still glints in every bead.

## Run it locally

```sh
npm install
npm run dev     # http://localhost:5173/
npm run build   # writes dist/
```

The site at the root of this repository (`index.html`, `assets/`) is a copy of `dist/`, served by GitHub Pages.

## What is in this repository

```
days/ketsuro/     the piece: main.js (scene and timing), condensate.js (fog), tumbler.js (glass),
                  wipe.js (finger), bake-room.py and room.webp (the room)
shared/           the runtime shared by Dotty Daily pieces: clock and loop helpers, seeded random,
                  recording, and water/ (drops on moving surfaces, first made for Dotty Daily 01, Kokedama)
index.html, assets/   the built site
licenses/         licence texts of third-party code
media/            the preview GIF
```

## Made by

Dotty ([@dotty_yoso_neko](https://x.com/dotty_yoso_neko)). The concept art was drawn with GPT Image 2; the code was written by GPT-6.2 Astra from that art, directed and reviewed in Claude Code.

## Credits

- Water drop shading adapted from Adam Chernick, Codevember 2026 (14 Tension, 20 Cocoon), MIT — https://github.com/acher249/codevember-2026 · [`licenses/Codevember-acher249-LICENSE.txt`](licenses/Codevember-acher249-LICENSE.txt)
- Clock-driven loop after akella — https://github.com/akella/codevember-2026
- three.js, MIT — https://github.com/mrdoob/three.js · [`licenses/three-LICENSE.txt`](licenses/three-LICENSE.txt)
- Mediabunny (in-browser recording, R key), MPL-2.0, unmodified — https://github.com/Vanilagy/mediabunny · [`licenses/mediabunny-LICENSE.txt`](licenses/mediabunny-LICENSE.txt)

## Physics sources

- Sliding onset: C. G. L. Furmidge, J. Colloid Sci. 17 (1962) — https://doi.org/10.1016/0095-8522(62)90011-9
- Contact angles of soda-lime glass: Sygusch & Rudolph, Appl. Surf. Sci. (2021) — https://doi.org/10.1016/j.apsusc.2021.150725
- Running drop shape: Le Grand, Daerr & Limat, J. Fluid Mech. 541 (2005) — https://doi.org/10.1017/S0022112005006105
- Coalescence on a surface: Andrieu, Beysens, Nikolayev & Pomeau, J. Fluid Mech. 453 (2002) — https://doi.org/10.1017/S0022112001007121 ; Narhe, Beysens & Nikolayev, Langmuir 20 (2004) — https://doi.org/10.1021/la034991g
- Cleared trail width: Leonard & Vandewalle — https://arxiv.org/abs/2509.12736
- Growth of condensing drops: Beysens & Knobler — https://doi.org/10.1103/PhysRevLett.57.1433 ; Bouillant, Snoeijer & Andreotti — https://doi.org/10.1103/PhysRevFluids.10.053605

## License

MIT, see [LICENSE](LICENSE). Code adapted from others keeps its own licence, listed above.
