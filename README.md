# ketsuro

English | [日本語](README.ja.md)

Condensation on a cold glass of barley tea. Droplets grow in the fog on the glass; when one joins its neighbour and grows heavy, it runs down, picking up the drops below, and leaves a clear trail through the fog. Run a finger over the glass to wipe the fog away.

https://dotty-little-studio.github.io/ketsuro/

Built with three.js r187 (WebGPU / TSL). Falls back to WebGL when WebGPU is unavailable. The room, the glass and the condensation are generated procedurally; no photographs are loaded.

## Credits

- Water drop shading adapted from Adam Chernick, Codevember 2026 (14 Tension, 20 Cocoon), MIT — https://github.com/acher249/codevember-2026 · notice: `Codevember-acher249-LICENSE.txt`
- Clock-driven loop approach after akella — https://github.com/akella/codevember-2026
- three.js, MIT — https://github.com/mrdoob/three.js · notice: `three-LICENSE.txt`
- Mediabunny (in-browser recording, R key), MPL-2.0 — unmodified, source at https://github.com/Vanilagy/mediabunny · notice: `mediabunny-LICENSE.txt`

## Physics sources

- Sliding onset: C. G. L. Furmidge, J. Colloid Sci. 17 (1962) — https://doi.org/10.1016/0095-8522(62)90011-9
- Running drop shape: Le Grand, Daerr & Limat, J. Fluid Mech. 541 (2005) — https://doi.org/10.1017/S0022112005006105
- Coalescence on a surface: Andrieu, Beysens, Nikolayev & Pomeau, J. Fluid Mech. 453 (2002) — https://doi.org/10.1017/S0022112001007121 ; Narhe, Beysens & Nikolayev, Langmuir 20 (2004) — https://doi.org/10.1021/la034991g
- Cleared trail width: Leonard & Vandewalle — https://arxiv.org/abs/2509.12736
