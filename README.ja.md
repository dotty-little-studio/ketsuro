# Dotty Daily 02 / Ketsuro（結露）

[English](README.md) | 日本語

<img src="media/preview.gif" alt="冷えた麦茶のグラスの結露。指が曇りを拭い、粒が流れ落ちる" width="400">

**[作品を開く →](https://dotty-little-studio.github.io/ketsuro/)** ・ マウスでも指でも触れる ・ WebGPU（使えないときは WebGL）

冷えた麦茶のグラスの結露を、すぐそばから見た作品。夜、暖かいランプの下で、グラスの壁 36 mm を写している。曇りの中で細かい粒が育ち、となりの粒とつながって、ガラスが支えきれない重さになると流れ出す。流れる粒は下の粒を拾いながら落ちていき、曇りに透明な道を残す。指でグラスをなぞると曇りが拭われ、押された粒が合わさって流れ出す。部屋もグラスも氷も結露も、すべてコードで作っていて、写真は読み込んでいない。

## 遊び方

- マウスで**ドラッグ**するか、**指でなぞる**と、曇りが拭われる。指の前の粒は押されて動き、ほかの粒に触れると合わさる。合わさって重くなった粒は流れ出す。
- 触らなければ、ひとりでに進む。最初の2粒が 2.7 秒に合わさって流れ、15.6 秒に別の2粒が流れる。
- **S** キーで今の絵を PNG で保存する。**R** キーで1ループを MP4 に書き出す（ブラウザの中で書き出す）。

### URL のオプション

| オプション | すること |
| --- | --- |
| `?set={"demo":1}` | 台本の指が 12.5〜14.65 秒にグラスを拭う（プレビューの動き）。 |
| `?t=5` | 5 秒の絵で止める。 |
| `?size=1080x1080` | 決まった大きさで、ピクセル比 1 で描く（静止画と録画用）。 |
| `?webgl` | WebGL で描く。 |
| `?dpr=1` | ピクセル比を決める（既定は画面のピクセル比で、上限 1.5）。 |
| `?orbit` | カメラを自由に動かす（ドラッグで回る）。 |

## 仕様

| | |
| --- | --- |
| 描画 | three.js r187 の `WebGPURenderer`。シェーダーは TSL で書いている。WebGPU が使えないときは WebGL 2 で描く。 |
| ループ | 絵は時計だけで決まる。どの時刻に、どの順で飛んでも、同じ時刻には同じ絵になる。動画は 20 秒・30 fps。 |
| 大きさ | 正方形の画面に、グラスの 36 mm が入る。1080 px のとき 1 mm が 30 px。カメラは 13.3° 見下ろしている。時間は実際の速さで進む。 |
| 曇り | GPU の上に細かい粒が 208,137 個。そのほかに、大きい粒を数十個、一粒ずつ計算している。 |
| 1コマの時間 | 中央値 4.1 ms、90パーセンタイル 5.3 ms（1280 × 800、ピクセル比 1、GPU の完了を待って 595 コマ測った。スマホの大きさ 390 × 844・ピクセル比 1.5 でも同じ）。 |
| 最初の絵まで | 公開ページで約 1.2 秒。 |
| 読み込む量 | 圧縮前で約 1.6 MB。ほとんどが three.js。 |

## 仕組み

### 曇り

- 曇りは、グラスにまいた 212,048 個の小さな球の一部（球冠）。1つの粒の中心・接地面の半径・あるかないかを、テクスチャの1画素（RGBA）に入れている。それをぼかした「覆われ具合」の地図から、曇りの白い散乱を描く。最初の大きい粒が自分の足もとを空けたあとに残るのは 208,137 個。
- そのうち3つは水蒸気を受けて育つ。接地面の半径が 0.24 mm になると大きい粒に上がり、CPU で一粒ずつ計算する。
- 流れる粒は、曇りの中で触れた粒を、それぞれの体積ごと取り込む。取り込んだ所は空いたまま残る。

### 粒が流れ出すとき

- 粒は、重さが接触線の支える力より小さいあいだ、その場にとどまる。支える力はおよそ kγw(cos θR − cos θA)（Furmidge の式）。角度は、何も塗っていないソーダ石灰ガラスの後退角 28° と前進角 40°（Sygusch & Rudolph）を使った。
- 最初の2粒は、合わさる前は支えられる重さの 0.75 と 0.60。合わさると、下へ引く力 33.17 µN が支える力 30.67 µN を超え、次の計算の刻み（240 Hz）で流れ出す。

### 流れる粒

- 速さは毎秒 3.26 mm、毛管数（Ca）は約 4.5 × 10⁻⁵。この速さでは、実験でも前が丸く、後ろが少し細い形になる（Le Grand, Daerr & Limat）。この形にしている。
- 流れた跡の幅は 3.06 mm（13 か所の断面の中央値）。流れる粒の幅の 0.93 倍で、Leonard & Vandewalle が測った 0.84〜1.2 倍の中にある。本物のガラスと同じく、跡の肩には小さい粒がいくつか残る。

### 2粒がひとつになるとき

- 大きい粒どうしが合わさっても、すぐには丸くならない。はじめは2粒の跡をまたいだ形で、2粒を合わせた重さの中心から始まり、半秒ほどかけて丸い粒に縮む。ガラスの上では、水の縁がすぐには動けないため（Andrieu ほか 2002、Narhe ほか 2004）。
- 流れる粒がずっと小さい粒（体積の比が 0.176 より小さいもの）を拾うときは、触れた所にだけ小さなこぶが出て、39〜95 ms で戻る。流れる粒の上半分と光る点は動かさない。

### 指で拭う

- 指は幅 6.19 mm の腹として扱う。指の下の水は指に移り、指の前や横の粒は押される。触れる・合わさる・流れ出すは、触らないときと同じ計算で決める。
- 触らないときは、指の分の足し算がちょうど 0 になる。だから触らない絵は、時計だけで決まったまま。

### 部屋

- ランプ、麦茶、角の立った氷、くるみ材のテーブルは、`days/ketsuro/bake-room.py` が1枚の HDR 画像（`room.webp`）に焼いている。画面の白より明るい光も、粒が屈折させるまで残す形で入れているので、どの粒にもランプが光って映る。

## 手元で動かす

```sh
npm install
npm run dev     # http://localhost:5173/
npm run build   # dist/ に書き出す
```

リポの直下にあるサイト（`index.html`、`assets/`）は `dist/` を写したもので、GitHub Pages で公開している。

## リポの中身

```
days/ketsuro/     作品: main.js（場面と時間）、condensate.js（曇り）、tumbler.js（グラス）、
                  wipe.js（指）、bake-room.py と room.webp（部屋）
shared/           Dotty Daily の作品で共通の部品: 時計とループの道具、シード付きの乱数、録画、
                  water/（動く面の上の水の粒。Dotty Daily 01 の苔玉で作ったもの）
index.html, assets/   組んだあとのサイト
licenses/         ほかの人のコードのライセンス本文
media/            プレビューの GIF
```

## 作った人

どってぃ（[@dotty_yoso_neko](https://x.com/dotty_yoso_neko)）。下絵は GPT Image 2 で描き、その絵をもとに GPT-6.2 Astra がコードを書いた。指示と確認は Claude Code で行った。

## クレジット

- 水の粒の見た目: Adam Chernick「Codevember 2026」（14 Tension、20 Cocoon）をもとにした。MIT — https://github.com/acher249/codevember-2026 ・ [`licenses/Codevember-acher249-LICENSE.txt`](licenses/Codevember-acher249-LICENSE.txt)
- 時計から絵を決めるループの作り方: akella の考え方にならった — https://github.com/akella/codevember-2026
- three.js、MIT — https://github.com/mrdoob/three.js ・ [`licenses/three-LICENSE.txt`](licenses/three-LICENSE.txt)
- Mediabunny（ブラウザの中での録画、R キー）、MPL-2.0、手を加えずに使っている — https://github.com/Vanilagy/mediabunny ・ [`licenses/mediabunny-LICENSE.txt`](licenses/mediabunny-LICENSE.txt)

## 物理の出典

- 粒がすべり出す条件: C. G. L. Furmidge, J. Colloid Sci. 17 (1962) — https://doi.org/10.1016/0095-8522(62)90011-9
- ソーダ石灰ガラスの接触角: Sygusch & Rudolph, Appl. Surf. Sci. (2021) — https://doi.org/10.1016/j.apsusc.2021.150725
- 流れる粒の形: Le Grand, Daerr & Limat, J. Fluid Mech. 541 (2005) — https://doi.org/10.1017/S0022112005006105
- 面の上で粒が合わさる動き: Andrieu, Beysens, Nikolayev & Pomeau, J. Fluid Mech. 453 (2002) — https://doi.org/10.1017/S0022112001007121 ; Narhe, Beysens & Nikolayev, Langmuir 20 (2004) — https://doi.org/10.1021/la034991g
- 流れた跡の幅: Leonard & Vandewalle — https://arxiv.org/abs/2509.12736
- 結露の粒の育ち方: Beysens & Knobler — https://doi.org/10.1103/PhysRevLett.57.1433 ; Bouillant, Snoeijer & Andreotti — https://doi.org/10.1103/PhysRevFluids.10.053605

## ライセンス

MIT（[LICENSE](LICENSE)）。ほかの人のコードをもとにした部分は、上に書いたそれぞれのライセンスに従う。
