# pipeline/ — 360°大学選択 のデータ作成（フェーズ1で作り、フェーズ2で材料を足した）

生データ（`data/raw/`、git管理外）から、画面が読む5本の JSON（`app/data/campuses.json`・`places.json`・`cells.json`・`lines.json`・`ingredients.json`）を作り直す。
フェーズ0の計測スクリプト（`phase0/`）を正式化したもの。式の全文は `lenses.py`（画面の「？」と同じ文字列）。

```bash
pip install osmium geopandas shapely pyarrow h3 scipy pyproj
bash pipeline/run_all.sh
```

| 順 | スクリプト | やること | 出力（data/interim/ または app/data/） |
|---|---|---|---|
| 01 | `01_download.py` | OSM 関西抽出（md5 照合・抽出時点の記録）、国土数値情報 P29・S12・P13・N03（大阪と隣の4府県）、e-Stat 小地域・500mメッシュ・境界、人流 1kmメッシュ | `data/raw/` |
| 02 | `02_campuses.py` | P29-23 の大学84行に **`campus_corrections.csv` の補正だけ**を当てて78キャンパスにし、OSM の大学の面（敷地）を紐づける | `campuses.parquet`・`grounds.parquet` |
| 03 | `03_places.py` | OSM から府内の店舗・施設を取り出してカテゴリを付け（フェーズ2でネットカフェを追加）、**敷地の内側を「学内」と判定**。公園・水辺の面も残す | `places.parquet`・`areas.parquet` |
| 04 | `04_campus_scores.py` | キャンパスごとの素点（軒数・面積・比率・距離）、駅グループと「駅前の街」、**繁華駅（新しい式）**。フェーズ2：深夜営業の店（`LATE_RULE`）、深夜に外から来ている人、半径ごと（500m・1km）のマイレンズの材料 | `stations.parquet`・`towns.parquet`・`raw_scores.parquet` |
| 05 | `05_mesh_to_h3.py` | 500mメッシュ人口を H3 r8 の六角形に配り直し、盤の外側を陸と海に分ける | `grid.json` |
| 06 | `06_slope.py` | OSM の道路網（約349万節点）で駅→キャンパスの徒歩経路を引き、地理院 DEM10B で累積上り・最大勾配。フェーズ2：同じ読み込みで幹線道路・鉄道の線（キャンパスから1.5km以内）も出す | `slope.parquet`・`lines.json`（DEMタイルは `data/raw/dem_tiles/`） |
| 07 | `07_export.py` | `lenses.py` の式で分位を出し、バッジ・近くの店・内訳・出典・**読み（`univ_yomi.csv`）・主な軒数（0軒の表示用）・一言要約**を付けて書き出す。道路・鉄道の線と駅も | `campuses.json`・`places.json`・`cells.json`・`lines.json` |
| 08 | `08_ingredients.py` | マイレンズの材料44種を「キャンパス×材料×範囲」の数で書き出す。材料の定義・作れない軸・初期プリセットは `ingredients.py` | `ingredients.json` |
| — | `x_yoru_candidates.py` | 検討用（01〜08 の外）。フェーズ1で夜の明るさの作り直し案を試算したもの（フェーズ2で案A＋案Bを lenses.py に採用） | `yoru_candidates.csv` |

- 手作業の直しはコードに書かない。キャンパスの補正はすべて `campus_corrections.csv`（理由と根拠URLつき）。02 は CSV の行が P29 に1行で当たらないと止まる。
- 所要時間の目安：03 と 06 がそれぞれ約3分（OSM 397MB を読むため）、全体で約10分。

- 大学名の読みは `univ_yomi.csv`（手入力）。07 は読みの無い大学があると止まる。
- マイレンズの計算はブラウザ内（`app/lib/mylens.js`）。pipeline の分位と同じになることを `node app/tests/mylens.check.cjs` で確かめる。
