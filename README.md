# Dotty Daily 02 / Ketsuro

English | [日本語](README.ja.md)

<img src="media/preview.gif" alt="Condensation on a cold glass of barley tea: a finger wipes the fog and drops run down" width="400">

**[Open it live →](https://dotty-little-studio.github.io/ketsuro/)** · mouse or touch · WebGPU, with a WebGL fallback

Condensation on a cold glass of barley tea, close up: 36 mm of the glass wall, at night, under a warm lamp. Tiny drops grow in the fog. When two of them join and the pair gets too heavy to hold on, it runs down, picks up the drops below it, and leaves a clear trail through the fog. Run a finger over the glass and the fog wipes away; the beads you push together merge and run. The room, the glass, the ice and the condensation are all generated in code; no photographs are loaded.

*Ketsuro* (結露) is Japanese for condensation.

## How to play

- **Drag** (mouse) or **run a finger** over the glass to wipe the fog. Beads under your finger are taken up by it. Water pushed aside gathers along the edges of the band, and what the finger carried is left as a drop where you lift it; a heavy one runs.
- A **tap** clears a small round spot and takes up the bead under it.
- Wiped glass fogs over again, from the edges inward, in about half a minute to a minute.
- Leave it alone and it plays by itself: the first pair merges and runs at 2.7 s, a second pair at 15.6 s. After that the glass keeps living: drops grow, join and run, for as long as the page is open.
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
| Loop | Without touch, the picture is a function of the clock alone: seek to any time, in any order, and you get the same frame. Videos are 20 s at 30 fps; the live page keeps going past 20 s. |
| Scene scale | The square shows 36 mm of glass; 1 mm is 30 px at 1080 px. The camera looks down 13.3°. Time runs at real speed. |
| Fog | 208,137 microscopic drops on the GPU that hold the water, a carpet of 22,111 optical footprints per 9.6 mm tile that you see between the beads, and a few dozen large drops simulated one by one. |
| Frame time | 4.2 ms median, 5.6 ms at the 90th percentile (1280 × 800, DPR 1, 595 GPU-fenced frames); 4.1 / 5.3 ms on a 390 × 844 phone-sized view at DPR 1.5. While you wipe, the page keeps pace with a 60 Hz display, also after ten minutes. |
| First frame | About 1.2 s on the published page. |
| Download | About 1.7 MB before compression, most of it three.js. |

## How it works

### The fog

- The water in the fog is 212,048 tiny spherical caps seeded on the glass. One RGBA texel holds a cap's centre, foot radius and occupancy. 208,137 remain once the first large drops have cleared their footprints.
- Three of the caps are fed by vapour and grow. Once a cap's foot radius reaches 0.24 mm, it is promoted to a large drop and simulated on the CPU.
- What you see between the beads is an optical carpet laid over that layer: 22,111 non-overlapping footprints per 9.6 mm tile, 11.5–263 µm across, covering 61.6% of the glass. Their sizes follow the distribution measured for breath figures, dN/d log r ∝ r^−1.75 (an exponent of 19/12 in volume, Stricker et al. 2022). The largest are placed first and the small ones pack around them, so the medium beads sit inside the carpet as its largest members. The carpet adds no water.
- Light reaches the camera through the fog in the tea's own colour. Each footprint dims what is behind it and mixes in a little blurred room light, instead of laying a white veil on top (forward scattering by drops on glass, Pollet & Pieters 2002).
- A runner that crosses the fog collects every cap it touches, by each cap's own volume.

### When a drop starts to run

- A drop stays pinned while its weight is less than the contact line can hold: about kγw(cos θR − cos θA) (Furmidge), with the receding and advancing angles of plain soda-lime glass (28° and 40°, Sygusch & Rudolph).
- Before they meet, the two opening drops weigh 0.75 and 0.60 of what they can hold. After they merge, 33.17 µN pulls down against 30.67 µN of hold, and the merged drop starts to run on the next 240 Hz step.

### The running drop

- It runs at 3.26 mm/s, a capillary number of about 4.5 × 10⁻⁵. At that speed experiments show a drop with a round nose and a slightly tapered tail (Le Grand, Daerr & Limat), and that is the shape it takes.
- It physically sweeps a strip 0.9 times its own width, inside the 0.84–1.2 range measured by Leonard & Vandewalle, and collects the caps in it.
- The trail is drawn narrower than that strip: 0.21 of the head's width, with a neck that widens into the head and a few small beads left inside, as in the concept art. This is a deliberate departure from the measured width. Outside the drawn line the glass keeps the look of fog, although the water there has already been collected.
- At the thick foot of the glass the drop refracts the foot's bright and dark bands (glass index 1.52 assumed).

### Resting drops

- No two large beads share a shape. Each pinned bead gets its own footprint from where its contact line is held and how it grew: elongated and fuller at the bottom under gravity, lobes left by earlier joins, growth axes at different tilts (ElSherbini & Jacobi 2004; Ravazzoli et al. 2019; Kapur & Gaskell 2007; Heima et al. 2024). The volume is kept to within 5 × 10⁻⁹, and the contact angle round the rim stays between the receding 28° and the advancing 40°.
- Surface tension keeps a resting outline smooth: no part of it bends tighter than 0.49 times the bead's radius, a bound fitted to outlines traced from photographs of condensation on cold glass.
- Highlights are traced, not painted. The reflected ray hits a finite lamp diffuser and the refracted ray passes through the tapered wall towards the lamp (water index 1.333), so each bead's highlight moves with its place on the curved glass and its shape.
- Edges are antialiased at 4×, and pixels that a bead only partly covers are kept.

### Two drops becoming one

- When two large drops merge, the new drop does not round off at once. It starts as one footprint spanning both old ones, centred on the pair's combined mass, and shrinks to a round cap over about half a second, because the contact line on glass is slow to move (Andrieu et al. 2002; Narhe et al. 2004).
- When a runner picks up a much smaller bead (a volume ratio under 0.176), only a small bulge appears where they touched, and it relaxes in 39–95 ms. The runner's upper half and its highlights stay put.

### Wiping

- The finger is a 6.19 mm pad. A bead under it is taken up continuously, by contact time and by the distance the finger sweeps over it, not moved as a whole: 84% of the water goes to the finger and 16% stays on the glass (finger transfer from glass measured at 77–94% by Lee et al.; the split depends on wetting, Chen et al.).
- Of the fog water it crosses, about 10% stays as a thin film streaked along the stroke, and a few percent is pushed into an uneven line of small drops along each edge. Larger film pockets drain downward as thin threads (0.22–1.71 mm/s, a gravity-driven film 8–23 µm thick).
- When the finger lifts, 38% of what it carried is left as a drop, which joins and runs with the same solver as the untouched glass. Every microlitre is kept in one ledger: caps, film, finger and drainage balance to within 10⁻¹² µL.
- A tap counts as at least 70 ms of contact, the low end of human taps, so even an instant click lifts water and leaves a wet footprint.
- A new touch changes only what it touches. Earlier wiped places keep their clearing and their age.
- When nobody touches, the touch adds exactly nothing, so the untouched picture stays a function of the clock alone.

### Fogging again, and after 20 seconds

- The glass is assumed at 5 °C, held by the ice, in 22 °C air at 65% relative humidity. Cleared sites renucleate after 5–13 s and the fog grows back over 28–58 s, starting at the edges of the band, as breath figures repopulate a cold plate (Stricker et al.).
- After the first 20 s, vapour keeps feeding the drops while gravity drains them at the heel, so the glass never freezes and the water neither piles up nor runs dry. Over ten minutes the visible caps hold 15–20 µL.
- The work stays bounded: solver checkpoints cover 4 s, pointer history 90 s, and at most 512 film pockets are kept. After ten minutes of wiping, frame times and memory are the same as after one.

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
days/ketsuro/     the piece: main.js (scene, timing and light in the beads), condensate.js (fog water),
                  breath.js (fog optics and wipe streaks), pinning.js (resting bead shapes),
                  wake.js (drawn trail), tumbler.js (glass), wipe.js (finger),
                  contact-print.js (wet footprints and edge water),
                  condensation-life.js (the glass after 20 s),
                  bake-room.py and room.webp (the room)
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
- Display transform adapted from mrdoob, Codevember 2026 (16 Spore, 19 Erosion), MIT — https://github.com/mrdoob/codevember-2026 · [`licenses/Erosion-LICENSE.txt`](licenses/Erosion-LICENSE.txt)
- Clock-driven loop after akella — https://github.com/akella/codevember-2026
- three.js, MIT — https://github.com/mrdoob/three.js · [`licenses/three-LICENSE.txt`](licenses/three-LICENSE.txt)
- Mediabunny (in-browser recording, R key), MPL-2.0, unmodified — https://github.com/Vanilagy/mediabunny · [`licenses/mediabunny-LICENSE.txt`](licenses/mediabunny-LICENSE.txt)

## Physics sources

- Sliding onset: C. G. L. Furmidge, J. Colloid Sci. 17 (1962) — https://doi.org/10.1016/0095-8522(62)90011-9
- Contact angles of soda-lime glass: Sygusch & Rudolph, Appl. Surf. Sci. (2021) — https://doi.org/10.1016/j.apsusc.2021.150725
- Running drop shape: Le Grand, Daerr & Limat, J. Fluid Mech. 541 (2005) — https://doi.org/10.1017/S0022112005006105
- Coalescence on a surface: Andrieu, Beysens, Nikolayev & Pomeau, J. Fluid Mech. 453 (2002) — https://doi.org/10.1017/S0022112001007121 ; Narhe, Beysens & Nikolayev, Langmuir 20 (2004) — https://doi.org/10.1021/la034991g ; Kapur & Gaskell, Phys. Rev. E 75 (2007) — https://doi.org/10.1103/PhysRevE.75.056315
- Cleared trail width: Leonard & Vandewalle — https://arxiv.org/abs/2509.12736
- Liquid transfer from glass to a finger: Lee et al. (2026) — https://doi.org/10.1049/bsb2.70026 ; Chen, Tang & Amirfazli, Soft Matter (2014) — https://doi.org/10.1039/C4SM00075G
- Time to visible condensation on a cold surface: Mukherjee et al., Joule (2019) — https://doi.org/10.1016/j.joule.2019.03.004
- Growth of condensing drops: Beysens & Knobler — https://doi.org/10.1103/PhysRevLett.57.1433 ; Bouillant, Snoeijer & Andreotti — https://doi.org/10.1103/PhysRevFluids.10.053605
- Size distribution of breath figures: Stricker et al., Phys. Rev. Research 4 (2022) — https://doi.org/10.1103/PhysRevResearch.4.L012019
- Light through drops on glass: Pollet & Pieters, Appl. Opt. 41 (2002) — https://doi.org/10.1364/AO.41.005122
- Drops on vertical and inclined surfaces: ElSherbini & Jacobi, J. Colloid Interface Sci. (2004) — https://doi.org/10.1016/j.jcis.2003.12.067 ; Ravazzoli et al., Phys. Rev. E 99 (2019) — https://doi.org/10.1103/PhysRevE.99.043105
- Contact lines on real surfaces: Heima et al., Langmuir (2024) — https://doi.org/10.1021/acs.langmuir.4c04227

## License

MIT, see [LICENSE](LICENSE). Code adapted from others keeps its own licence, listed above.
