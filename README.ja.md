# ketsuro（結露）

[English](README.md) | 日本語

冷えた麦茶のグラスの結露。曇りの中で粒が育ち、となりの粒とつながって重くなると、下の粒を拾いながら流れ落ちて、曇りに透明な道を残す。指でなぞると曇りが拭われる。

https://dotty-little-studio.github.io/ketsuro/

three.js r187（WebGPU / TSL）で作った。WebGPU が使えない環境では WebGL で動く。部屋もグラスも結露も手続きで作っていて、写真は読み込んでいない。

## クレジット

- 水の粒の見た目: Adam Chernick「Codevember 2026」（14 Tension、20 Cocoon）をもとにした。MIT — https://github.com/acher249/codevember-2026 ・表示: `Codevember-acher249-LICENSE.txt`
- 時計から絵を決めるループの作り方: akella の考え方にならった — https://github.com/akella/codevember-2026
- three.js、MIT — https://github.com/mrdoob/three.js ・表示: `three-LICENSE.txt`
- Mediabunny（ブラウザの中での録画、R キー）、MPL-2.0 — 手を加えずに使っている。ソースは https://github.com/Vanilagy/mediabunny ・表示: `mediabunny-LICENSE.txt`

## 物理の出典

- 粒がすべり出す条件: C. G. L. Furmidge, J. Colloid Sci. 17 (1962) — https://doi.org/10.1016/0095-8522(62)90011-9
- 流れる粒の形: Le Grand, Daerr & Limat, J. Fluid Mech. 541 (2005) — https://doi.org/10.1017/S0022112005006105
- 面の上で粒が合わさる動き: Andrieu, Beysens, Nikolayev & Pomeau, J. Fluid Mech. 453 (2002) — https://doi.org/10.1017/S0022112001007121 ; Narhe, Beysens & Nikolayev, Langmuir 20 (2004) — https://doi.org/10.1021/la034991g
- 流れた跡の幅: Leonard & Vandewalle — https://arxiv.org/abs/2509.12736
