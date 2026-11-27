# SOURCES.md — データの出典・年次・利用条件（360°大学選択）

フェーズ0で実際に取得したもの。取得の手順と件数は DATA_CHECK.md。追加したら必ずここに書く。

| データ | 提供元 | 年次 | 取得元 | 利用条件 | 使い道 |
|---|---|---|---|---|---|
| OpenStreetMap 関西抽出（kansai-latest.osm.pbf） | OpenStreetMap contributors（openstreetmap.fr の抽出） | 2026-11-27 00:18 UTC | https://download.openstreetmap.fr/extracts/asia/japan/ | ODbL 1.0（出典表示） | 店舗・施設、大学の敷地 |
| 学校データ P29-23（大阪府） | 国土数値情報（国土交通省） | 2023年 | https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P29-2023.html | CC BY 4.0 | キャンパスの一覧・位置 |
| 学校データ P29-13（大阪府） | 国土数値情報 | 2013年 | 同 KsjTmplt-P29.html | CC BY 4.0 | 比較のみ |
| 駅別乗降客数 S12-24（全国） | 国土数値情報 | 2011〜2023年 | https://nlftp.mlit.go.jp/ksj/gml/data/S12/S12-24/ | CC BY 4.0 | 最寄り駅・繁華駅・通いやすさ |
| 都市公園 P13-11（大阪府） | 国土数値情報 | 2011年 | https://nlftp.mlit.go.jp/ksj/gml/data/P13/P13-11/ | CC BY 4.0 | リフレッシュ・金欠の逃げ場（フェーズ1） |
| 行政区域 N03（大阪府） | 国土数値情報 | 2025-01-01 | https://nlftp.mlit.go.jp/ksj/gml/data/N03/N03-2025/ | CC BY 4.0 | 府の範囲 |
| 数値標高モデル DEM10B（地理院タイル zoom14） | 国土地理院 | — | https://cyberjapandata.gsi.go.jp/xyz/dem/14/{x}/{y}.txt | 国土地理院コンテンツ利用規約（出典表示） | 坂道しんどさ |
| 令和2年国勢調査 小地域「年齢（5歳階級）別人口」T001082 ＋ 小地域境界 | 総務省統計局（e-Stat） | 2020年 | https://www.e-stat.go.jp/gis/statmap-search/data?statsId=T001082&code=27 | 政府標準利用規約（CC BY 4.0互換） | 20代比率 |
| 令和2年国勢調査 地域メッシュ T001140〜T001145 | 総務省統計局（e-Stat） | 2020年 | 同 statsId=T00114x&code=5235 | 同上 | 列の確認のみ（20代は無い） |
| 全国の人流オープンデータ 1kmメッシュ（大阪府） | 国土交通省（G空間情報センター） | 2019-01〜2021-12（使うのは2019〜2020年のパターンのみ） | https://www.geospatial.jp/ckan/dataset/mlit-1km-fromto | 政府標準利用規約 | 夜の明るさ（式見直し中） |
| 大阪府 H3 r8 人口セル（モックの盤） | osaka-civ フェーズ0の出力をそのままコピー（元は令和2年国勢調査500mメッシュ T001141） | 2020年 | nariwrights/osaka-civ `mockups/data/osaka_pop_h3r8.js` | 同上 | モックの六角形 |

## 流用したコード
- `mockups/lib/hexmap.js`：osaka-civ（`claude/awesome-franklin-1fgh25` ブランチ）`mockups/lib/hexmap.js` をそのままコピー（改変なし）。
- `phase0/` の取得関数の形は osaka-civ `pipeline/01_download.py` に倣った。

## モックでの手作業の補正（`phase0/campus_sample.py`）
- P29-23 の「大阪市立大学」「大阪府立大学」のキャンパスを「大阪公立大学」と表示（2022年統合）。本部1点（大阪公立大学）は除外。
- 学部生が通わない拠点を除外：上智大学 大阪サテライト、関西学院大学 大阪梅田、総合研究大学院大学、関西大学 南千里国際プラザ・吹田みらいキャンパス。

## 画面の出典表示
© OpenStreetMap contributors（ODbL 1.0）／国土数値情報（学校・駅別乗降客数・行政区域）を加工して作成（CC BY 4.0）／国土地理院 数値標高モデルを加工して作成／政府統計の総合窓口（e-Stat）「令和2年国勢調査」（総務省統計局）を加工して作成／「全国の人流オープンデータ」（国土交通省）を加工して作成（2019年）
