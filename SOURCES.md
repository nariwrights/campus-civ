# SOURCES.md — データの出典・年次・利用条件（360°大学選択）

フェーズ0・1・2で実際に取得したもの。取得の手順と件数は DATA_CHECK.md、取得のコードは `pipeline/01_download.py`。追加したら必ずここに書く。

| データ | 提供元 | 年次 | 取得元 | 利用条件 | 使い道 |
|---|---|---|---|---|---|
| OpenStreetMap 関西抽出（kansai-latest.osm.pbf） | OpenStreetMap contributors（openstreetmap.fr の抽出） | 2026-11-29 00:18 UTC（フェーズ2で取り直し。フェーズ1は 2026-11-27） | https://download.openstreetmap.fr/extracts/asia/japan/ | ODbL 1.0（出典表示） | 店舗・施設、大学の敷地、寄った地図の幹線道路・鉄道の線（フェーズ2） |
| 学校データ P29-23（大阪府） | 国土数値情報（国土交通省） | 2023年 | https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P29-2023.html | CC BY 4.0 | キャンパスの一覧・位置 |
| 学校データ P29-13（大阪府） | 国土数値情報 | 2013年 | 同 KsjTmplt-P29.html | CC BY 4.0 | 比較のみ |
| 駅別乗降客数 S12-24（全国） | 国土数値情報 | 2011〜2023年 | https://nlftp.mlit.go.jp/ksj/gml/data/S12/S12-24/ | CC BY 4.0 | 最寄り駅・繁華駅・通いやすさ |
| 都市公園 P13-11（大阪府） | 国土数値情報 | 2011年 | https://nlftp.mlit.go.jp/ksj/gml/data/P13/P13-11/ | CC BY 4.0 | 取得のみ。フェーズ1の公園面積は OSM の面（新しく、面で切れる）を使い、P13 は使っていない |
| 行政区域 N03（大阪府） | 国土数値情報 | 2025-01-01 | https://nlftp.mlit.go.jp/ksj/gml/data/N03/N03-2025/ | CC BY 4.0 | 府の範囲、市町村・区 |
| 行政区域 N03（京都・兵庫・奈良・和歌山） | 国土数値情報 | 2025-01-01 | 同上 `N03-20250101_{26,28,29,30}_GML.zip` | CC BY 4.0 | 盤の外側を陸と海に塗り分けるだけ |
| 数値標高モデル DEM10B（地理院タイル zoom14・zoom12） | 国土地理院 | — | https://cyberjapandata.gsi.go.jp/xyz/dem/{z}/{x}/{y}.txt | 国土地理院コンテンツ利用規約（出典表示） | 坂道しんどさ（zoom14、経路上10m刻み）、盤の標高の段階（zoom12） |
| 令和2年国勢調査 小地域「年齢（5歳階級）別人口」T001082 ＋ 小地域境界 | 総務省統計局（e-Stat） | 2020年 | https://www.e-stat.go.jp/gis/statmap-search/data?statsId=T001082&code=27 | 政府標準利用規約（CC BY 4.0互換） | 20代比率 |
| 令和2年国勢調査 500mメッシュ「人口及び世帯」T001141（1次メッシュ 5135・5235） | 総務省統計局（e-Stat） | 2020年 | https://www.e-stat.go.jp/gis/statmap-search/data?statsId=T001141&code=5235&downloadType=2 | 同上 | 盤の六角形の人口（05）、世帯主20〜29歳の1人世帯の割合（一人暮らし・学生街） |
| 全国の人流オープンデータ 1kmメッシュ（大阪府） | 国土交通省（G空間情報センター） | 2019-01〜2021-12（使うのは2019〜2020年のパターンのみ） | https://www.geospatial.jp/ckan/dataset/mlit-1km-fromto | 政府標準利用規約 | 夜の明るさ（30%分、フェーズ2で作り直し）と、マイレンズの材料「深夜に外から来ている人」（2019年・平日・深夜1〜4時） |
| 大阪府 H3 r8 人口セル（モックの盤のみ） | osaka-civ フェーズ0の出力をそのままコピー（元は令和2年国勢調査500mメッシュ T001141） | 2020年 | nariwrights/osaka-civ `mockups/data/osaka_pop_h3r8.js` | 同上 | フェーズ0のモックだけ。本実装（app/）は 05_mesh_to_h3.py で T001141 から作り直した |

| 大学名の読み（`pipeline/univ_yomi.csv`） | 手入力（各大学の名称の読み） | — | — | — | 五十音順の並びと、ひらがなでの検索だけ |

## 流用したコード
- `mockups/lib/hexmap.js`：osaka-civ（`claude/awesome-franklin-1fgh25` ブランチ）`mockups/lib/hexmap.js` をそのままコピー（改変なし）。`app/lib/hexmap.js` も同じもの（先頭の注記と、フェーズ2で「大きさ0のときは描かない」1行だけ変更。スマホで地図タブが隠れている間の誤りを防ぐため）。
- `phase0/` の取得関数の形は osaka-civ `pipeline/01_download.py` に倣った。

## キャンパス一覧の補正（フェーズ1：`pipeline/campus_corrections.csv`）
フェーズ0では `phase0/campus_sample.py` の中に書いていた直しを、フェーズ1では CSV 1本に移した。02_campuses.py は CSV にない直しをしない。各行に理由と根拠を書いてある（DATA_CHECK.md §10）。

| 補正 | 根拠 |
|---|---|
| 大阪市立大学・大阪府立大学 → 大阪公立大学（読み替え4、本部の1点を除外） | 大阪公立大学 https://www.omu.ac.jp/ |
| 大阪府立大学 羽曳野キャンパスを除外、大阪公立大学 森之宮キャンパスを追加（位置は OSM の敷地） | 大阪公立大学「森之宮キャンパスへの移転に伴う…窓口対応等について」 https://www.omu.ac.jp/assets/reha_2509.pdf 、学びのキャンパス案内 https://www.omu.ac.jp/admissions/assets/2025manabi_campus.pdf |
| 近畿大学 大阪狭山キャンパス → おおさかメディカルキャンパス（堺市南区三原台1-14-1、位置は OSM の節点） | 堺市「泉ケ丘駅前地域への近畿大学医学部等の開設について」 https://www.city.sakai.lg.jp/shisei/toshi/senbokusaisei/gaiyou/ekimae_saihen/izumigaoka/kindai.html |
| 学部生が通わない拠点5つを除外（上智 大阪サテライト、関西学院 大阪梅田、総合研究大学院大学、関西大学 南千里国際プラザ・吹田みらい） | P29-23 のキャンパス名と所在地 |

## 画面の出典表示（報告書の末尾と「？」。フェーズ2の文）
© OpenStreetMap contributors（ODbL 1.0、2026-11-29時点）／国土数値情報「学校」P29（2023年）・「駅別乗降客数」S12（2023年）・「行政区域」N03（2025年）を加工（CC BY 4.0）／国土地理院 数値標高モデル DEM10B を加工／e-Stat「令和2年国勢調査」（総務省統計局）を加工／「全国の人流オープンデータ」（国土交通省、2019年）を加工（夜の明るさ・マイレンズの材料1つだけ）
