# phase0/ — フェーズ0の計測用スクリプト

本実装の `pipeline/` ではない。DATA_CHECK.md の数字とモックのデータを作るためだけのもの。生データは `data/raw/`（git管理外）に手で置いた（取得元は SOURCES.md）。

| 順 | スクリプト | 出力 |
|---|---|---|
| 1 | `osm_extract.py` | `data/interim/osm_osaka.parquet` |
| 2 | `osm_counts.py` | カテゴリ別件数・opening_hours 充足率、大学・カレッジ一覧 |
| 3 | `dem_stations.py` | 府内の駅グループ、DEMタイル、駅→キャンパスの標高差 |
| 4 | `campus_sample.py` | `mockups/data/campus_sample.js` |
| 5 | `mock_extras.py` | `mockups/data/cells_counts.js`、繁華駅 |

必要なパッケージ：osmium, geopandas, shapely, pyarrow, h3（v4）, pdfplumber（定義書の確認のみ）
