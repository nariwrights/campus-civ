# 360°大学選択（campus-civ）

大学を、偏差値や学部ではなく「キャンパスの周りで4年間どう暮らせるか」で見るための地図と報告書（大阪府版）。
このアプリは大学の中身ではなく、周りの暮らしだけを見るものです。

いまは**フェーズ2**：大学生本人がスマホで使う前提の画面（S案「指令室・ポケット版」：下部タブ・キャンパスカード・地図の横スワイプ）と、自分で軸を作れる「マイレンズ」（材料44種・作れない軸と代わりの材料）。フェーズ1の報告書（A4縦）は「詳しく見る」の奥に残した。公開（GitHub Pages・Public化）はまだしていない。

## 動かし方
```bash
cd app && python3 -m http.server 8000
```
ブラウザで http://localhost:8000/ を開く（JSON を読むので、ファイルを直接開くのではなくサーバー経由で）。

## データを作り直す
```bash
pip install osmium geopandas shapely pyarrow h3 scipy pyproj
bash pipeline/run_all.sh
```
`data/raw/`（git管理外）に生データを取り、`app/data/` に campuses.json・places.json・cells.json・lines.json・ingredients.json を書き出す。手順は `pipeline/README.md`。

## ファイル
- `app/` … 本実装（`index.html`・`app.css`・`lib/app.js`・`lib/mylens.js`・`lib/hexmap.js`・`data/`・PWA の `manifest.webmanifest`・`sw.js`）。確認は `app/README.md`（スクリーンショット・375pxのタップ操作・計算の照合）
- `pipeline/` … 01_download → 02_campuses → 03_places → 04_campus_scores → 05_mesh_to_h3 → 06_slope → 07_export → 08_ingredients、式は `lenses.py`、マイレンズの材料は `ingredients.py`、キャンパス補正は `campus_corrections.csv`、読みは `univ_yomi.csv`
- `DESIGN.md` … 参考例10件・3案の方針・§5 フェーズ1で決めたこと・**§6 フェーズ2の参考10件と3案・§7 S案で決めたこと**
- `DATA_CHECK.md` … 6データの実測（フェーズ0）、§10〜16 フェーズ1の追記、**§17〜23 フェーズ2の追記**（再生成・材料・作れない軸・0軒・夜の明るさ・道路と鉄道・読み）
- `SOURCES.md` … 出典・利用条件・補正の根拠
- `mockups/` … フェーズ0の3案と、`mockups/phase2/` フェーズ2の3案（P・Z は残すが本実装とは混ぜない）
- `phase0/` … フェーズ0の計測スクリプト（本実装のパイプラインは `pipeline/`）
