# Dotty Daily 02 / Ketsuro（結露）

[English](README.md) | 日本語

<img src="media/preview.gif" alt="冷えた麦茶のグラスの結露。指が曇りを拭い、粒が流れ落ちる" width="400">

**[デモを見る →](https://dotty-little-studio.github.io/ketsuro/)**（マウス・タッチ操作に対応、WebGPU / WebGL 2）

冷えた麦茶のグラスに付いた結露を、接写で描いたインタラクティブ作品です。曇りの中で細かい水滴が成長・合体し、重くなると流れ落ちて透明な跡を残します。指でなぞると曇りを拭えます。部屋、グラス、氷、結露はすべてコードで生成しており、写真は使用していません。

## 操作方法

- **ドラッグ / なぞる**：曇りが拭われます。指の前の水滴は押されて移動し、ほかの水滴に触れると合体します。合体して重くなった水滴は流れ落ちます。
- **操作しない場合**：自動で進行します。2.7秒に最初の2粒が合体して流れ、15.6秒に別の2粒が流れます。
- **S キー**：現在のフレームを PNG で保存します。
- **R キー**：1ループを MP4 で書き出します（ブラウザー内でエンコード）。

### URL パラメーター

| パラメーター | 説明 |
| --- | --- |
| `?set={"demo":1}` | 12.5〜14.65秒に、自動の指がグラスを拭います（プレビューの動き）。 |
| `?t=5` | 5秒時点のフレームで停止します。 |
| `?size=1080x1080` | 指定サイズ、ピクセル比1で描画します（静止画・録画用）。 |
| `?webgl` | WebGL バックエンドで描画します。 |
| `?dpr=1` | ピクセル比を指定します（既定値は端末のピクセル比、上限1.5）。 |
| `?orbit` | カメラをドラッグで回転できます。 |

## 仕様

| 項目 | 内容 |
| --- | --- |
| レンダラー | three.js r187 `WebGPURenderer`、シェーダーは TSL。WebGPU 非対応の環境では WebGL 2 にフォールバックします。 |
| ループ | フレームは時刻のみで決まります（任意の時刻にシークしても同じフレームになります）。動画は20秒・30fps。 |
| スケール | 正方形の画面にグラスの36mm分を表示します（1080px で 1mm = 30px）。カメラの俯角は13.3°、時間は実時間です。 |
| 曇り | GPU 上の微小な水滴が208,137個。加えて、数十個の大きな水滴を個別にシミュレーションしています。 |
| フレーム時間 | 中央値 4.1ms、90パーセンタイル 5.3ms（1280×800、ピクセル比1、GPU の完了を待って595フレーム計測。スマートフォン相当の390×844・ピクセル比1.5でも同等）。 |
| 初回描画まで | 公開ページで約1.2秒 |
| 転送量 | 非圧縮で約1.6MB（大半は three.js） |

## 技術解説

### 曇り

- 曇りは、グラス表面に配置した212,048個の微小な球冠です。各水滴の中心・接触半径・有無をテクスチャの1ピクセル（RGBA）に格納し、それをぼかした被覆率マップから曇りの散乱を描画します。最初の大きな水滴が足元を空けたあとに残るのは208,137個です。
- そのうち3個は凝縮で成長します。接触半径が0.24mm に達すると大きな水滴に昇格し、CPU で個別に計算します。
- 流れる水滴は、触れた微小水滴をその体積ごと取り込みます。取り込んだ部分は空白のまま残ります。

### 水滴が流れ始める条件

- 水滴は、重力が接触線のピン止め力を下回る間は静止します。ピン止め力はおよそ kγw(cos θR − cos θA)（Furmidge の式）です。接触角は、コーティングなしのソーダ石灰ガラスの後退角28°と前進角40°（Sygusch & Rudolph）を使用しています。
- 最初の2粒は、合体前はそれぞれ保持限界の0.75倍と0.60倍です。合体すると下向きの力 33.17µN がピン止め力 30.67µN を上回り、次のステップ（240Hz）で流れ始めます。

### 流れる水滴

- 速度は 3.26mm/s、キャピラリー数 Ca は約4.5×10⁻⁵ です。この速度域では、実験でも前方が丸く後方がやや細い形状になるため（Le Grand, Daerr & Limat）、その形状を再現しています。
- 跡の幅は3.06mm（13断面の中央値）で、流れる水滴の幅の0.93倍です。Leonard & Vandewalle の実測値0.84〜1.2倍の範囲に収まっています。実物と同様に、跡の縁には小さな水滴が残ります。

### 水滴の合体

- 大きな水滴同士が合体しても、すぐには丸くなりません。2粒の跡にまたがる形状で、合体後の重心から始まり、約0.5秒かけて丸い水滴に収縮します。ガラス上では接触線がすぐには動けないためです（Andrieu ら 2002、Narhe ら 2004）。
- 流れる水滴がずっと小さな水滴（体積比0.176未満）を取り込む場合は、接触部分だけに小さなこぶができ、39〜95ms で戻ります。流れる水滴の上半分とハイライトは動かしません。

### 指で拭う

- 指は幅6.19mm の指先として扱います。指の下の水は指に移り、指の前方と側方の水滴は押されます。接触・合体・流下の判定は、操作しない場合と同じ計算で行います。
- 操作しない場合、指による上乗せはちょうど0になります。そのため操作しないときのフレームは、時刻のみで決まります。

### 部屋

- ランプ、麦茶、角氷、ウォルナットのテーブルは、`days/ketsuro/bake-room.py` で1枚の HDR 画像（`room.webp`）にベイクしています。白を超える輝度も保持しているため、どの水滴にもランプのハイライトが映り込みます。

## 開発

```sh
npm install
npm run dev     # http://localhost:5173/
npm run build   # dist/ に出力
```

リポジトリ直下の `index.html` と `assets/` は `dist/` のコピーで、GitHub Pages で公開しています。

## ディレクトリ構成

```
days/ketsuro/     作品本体: main.js（シーンと時間）、condensate.js（曇り）、tumbler.js（グラス）、
                  wipe.js（指）、bake-room.py・room.webp（部屋）
shared/           Dotty Daily 共通のモジュール: 時間とループのユーティリティ、シード付き乱数、録画、
                  water/（動く面の上の水滴。Dotty Daily 01 の苔玉で作成）
index.html, assets/   ビルド済みのファイル
licenses/         サードパーティーのライセンス
media/            プレビュー GIF
```

## 作者

Dotty（[@dotty_yoso_neko](https://x.com/dotty_yoso_neko)）。コンセプトアートは GPT Image 2 で作成し、それをもとに GPT-6.2 Astra がコードを書きました。ディレクションとレビューは Claude Code で行っています。

## クレジット

- 水滴のシェーディング：Adam Chernick「Codevember 2026」（14 Tension、20 Cocoon）をもとにしています。MIT — https://github.com/acher249/codevember-2026 ・ [`licenses/Codevember-acher249-LICENSE.txt`](licenses/Codevember-acher249-LICENSE.txt)
- 時刻から絵を決めるループの設計：akella を参考にしています — https://github.com/akella/codevember-2026
- three.js、MIT — https://github.com/mrdoob/three.js ・ [`licenses/three-LICENSE.txt`](licenses/three-LICENSE.txt)
- Mediabunny（ブラウザー内録画、R キー）、MPL-2.0、改変なし — https://github.com/Vanilagy/mediabunny ・ [`licenses/mediabunny-LICENSE.txt`](licenses/mediabunny-LICENSE.txt)

## 参考文献

- 水滴がすべり始める条件：C. G. L. Furmidge, J. Colloid Sci. 17 (1962) — https://doi.org/10.1016/0095-8522(62)90011-9
- ソーダ石灰ガラスの接触角：Sygusch & Rudolph, Appl. Surf. Sci. (2021) — https://doi.org/10.1016/j.apsusc.2021.150725
- 流れる水滴の形状：Le Grand, Daerr & Limat, J. Fluid Mech. 541 (2005) — https://doi.org/10.1017/S0022112005006105
- 面上での水滴の合体：Andrieu, Beysens, Nikolayev & Pomeau, J. Fluid Mech. 453 (2002) — https://doi.org/10.1017/S0022112001007121 ; Narhe, Beysens & Nikolayev, Langmuir 20 (2004) — https://doi.org/10.1021/la034991g
- 流れた跡の幅：Leonard & Vandewalle — https://arxiv.org/abs/2509.12736
- 結露の成長：Beysens & Knobler — https://doi.org/10.1103/PhysRevLett.57.1433 ; Bouillant, Snoeijer & Andreotti — https://doi.org/10.1103/PhysRevFluids.10.053605

## ライセンス

MIT（[LICENSE](LICENSE)）。他者のコードをもとにした部分は、上記それぞれのライセンスに従います。
