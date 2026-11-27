# 360°大学選択（campus-civ）

大学を、偏差値や学部ではなく「キャンパスの周りで4年間どう暮らせるか」で見るための地図と報告書（大阪府版）。
このアプリは大学の中身ではなく、周りの暮らしだけを見るものです。

いまは**フェーズ1（大阪・キャンパス生活で完成）**。B案「受験生の指令室」を本実装した。公開（GitHub Pages・Public化）はまだしていない。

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
`data/raw/`（git管理外）に生データを取り、`app/data/` に campuses.json・places.json・cells.json を書き出す。手順は `pipeline/README.md`。

## ファイル
- `app/` … 本実装（`index.html`・`app.css`・`lib/app.js`・`lib/hexmap.js`・`data/`）。`node app/shoot.cjs` で 1440px・1024px・375px の確認用スクリーンショットを `app/shots/` に撮る
- `pipeline/` … 01_download → 02_campuses → 03_places → 04_campus_scores → 05_mesh_to_h3 → 06_slope → 07_export、式は `lenses.py`、キャンパス補正は `campus_corrections.csv`
- `DESIGN.md` … 参考例10件・3案の方針・**§5 フェーズ1で決めたこと**
- `DATA_CHECK.md` … 6データの実測（フェーズ0）と **§10〜16 フェーズ1の追記**（補正・学内・坂道の経路・繁華駅の式・夜の明るさの作り直し案）
- `SOURCES.md` … 出典・利用条件・補正の根拠
- `mockups/` … フェーズ0の3案（A・C は残すが本実装とは混ぜない）
- `phase0/` … フェーズ0の計測スクリプト（本実装のパイプラインは `pipeline/`）
