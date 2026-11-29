"""レンズの式（全文はここが正。画面の「？」と報告書の「式」欄はここの文字列をそのまま出す）

分位：府内78キャンパスの中で、その値以下のキャンパスの割合（同値は平均順位）を0〜100の整数にしたもの。
      「上から何番目」ではない。総合点・総合順位は作らない。
status：正式＝式を確定／概算＝式は確定だが材料に推定を含む（理由を式に書く）／保留＝画面には出すが数字は出さない
"""
from __future__ import annotations

import numpy as np
import pandas as pd


def pct(s: pd.Series) -> pd.Series:
    s = pd.Series(s, dtype=float)
    r = s.rank(pct=True, method="average") * 100
    return r.round(0)


def mix(*parts):
    out = sum(w * p for w, p in parts)
    return out.round(0)


MESHI_DETAIL = ["飲食店", "和食", "ラーメン", "うどん・そば", "寿司", "中華", "カレー", "イタリアン", "焼肉・韓国", "粉もん",
                "カフェ", "ファストフード", "フードコート", "居酒屋・バー"]

# 各レンズ：id, 番号, 名前, 群, 向き, 半径, 地図の点に使うカテゴリ, 式
LENSES = [
    dict(id="meshi", no=1, name="めし", group="基本", r=500,
         cats=MESHI_DETAIL,
         formula="0.7×分位（500m内の飲食店・カフェ・ファストフード・フードコート・居酒屋の軒数）＋0.3×分位（ジャンルの多様度）。"
                 "多様度はシンプソン指数（1−Σ(ジャンルの割合)²）で、5軒未満は0とする"),
    dict(id="yasu", no=2, name="安く済む", group="基本", r=500,
         cats=["ファストフード", "フードコート", "スーパー", "ドラッグストア", "100円ショップ"],
         formula="分位（500m内のファストフード＋フードコート＋スーパー＋ドラッグストア＋100円ショップの軒数）。"
                 "物価や家賃ではなく「安く済ませる選択肢の多さ」の代わり。ドラッグストアは shop=chemist と、薬局のうち店名・ブランドが"
                 "ドラッグストアのチェーンのもの"),
    dict(id="cafe", no=3, name="カフェ勉", group="基本", r=500, cats=["カフェ", "図書館", "書店"],
         formula="分位（500m内のカフェ＋図書館＋書店の軒数）。席の数・電源・営業時間はOSMにほとんど無いため数えない"),
    dict(id="baito", no=4, name="バイトしやすさ", group="基本", r=1000, cats="BAITO",
         formula="0.6×分位（1km内の店・施設の数。公園・バス停・交番・役所・公民館・図書館を除く）＋0.4×分位（1km内の駅の乗降客数の合計、2023年）。"
                 "求人の数ではなく「バイト先の候補の多さ」の代わり"),
    dict(id="hitori", no=5, name="一人暮らし", group="基本", r=1000,
         cats=["スーパー", "コンビニ", "コインランドリー", "病院", "診療所", "薬局", "ドラッグストア"],
         formula="0.7×分位（1km内のスーパー＋コンビニ＋コインランドリー＋病院＋診療所＋薬局＋ドラッグストア）＋"
                 "0.3×分位（1km内の500mメッシュで、一般世帯のうち世帯主20〜29歳の1人世帯の割合、2020年国勢調査）"),
    dict(id="asobi", no=6, name="遊び", group="基本", r=1000,
         cats=["カラオケ", "映画館", "ゲームセンター", "ボウリング", "ライブハウス", "居酒屋・バー"],
         formula="0.6×分位（1km内のカラオケ＋映画館＋ゲームセンター＋ボウリング＋ライブハウス＋居酒屋・バーの軒数）＋"
                 "0.4×分位（その6種類のうち1km内に1軒でもある種類の数）"),
    dict(id="kayoi", no=7, name="通いやすさ", group="基本", r=None, cats=[],
         formula="0.5×分位（最寄り駅からキャンパスまでの道路に沿った距離の短さ）＋0.3×分位（その駅の乗降客数、2023年）＋"
                 "0.2×分位（その駅の路線数）。最寄り駅は直線で近い5駅のうち道のりが最短の駅"),
    dict(id="yoru", no=8, name="夜の明るさ", group="基本", r=500, cats="LATE", status="概算",
         formula="0.7×分位（500m内の深夜営業の店の軒数）＋0.3×分位（深夜に外から来ている人）。"
                 "深夜営業の店は、営業時間の登録があればそれに従い、無ければ業態で推定する（コンビニ・居酒屋・バー・カラオケ・ネットカフェは数え、"
                 "ファストフード・ラーメンは深夜営業の多いチェーンだけ）。深夜に外から来ている人は、人流オープンデータ（2019年・平日・深夜1〜4時）の"
                 "1kmメッシュの滞在人口から常住人口（2020年国勢調査）を引いた数（マイナスと人流の値が無いメッシュは0）。"
                 "フェーズ1の式（深夜÷昼）は住宅地らしさを表してしまうため作り直した（DATA_CHECK.md §14・§21）"),
    dict(id="saka", no=10, name="坂道しんどさ", group="追加", r=None, cats=[], reverse=True,
         formula="分位（最寄り駅からキャンパスまで、道路に沿った徒歩経路の累積上り）。経路は10m刻みで国土地理院 DEM10B の標高を拾い、"
                 "50mの移動平均でならしてから上りだけを足す。高いほどしんどい（他のレンズと向きが逆）。"
                 "経路が引けなかったキャンパスは直線で計算し「直線での概算」と書く"),
    dict(id="gakusei", no=11, name="学生街", group="追加", r=2000, cats=[],
         formula="0.4×分位（2km内にある他大学のキャンパス数）＋0.3×分位（1km内の町丁・字の20代の割合、2020年国勢調査）＋"
                 "0.3×分位（1km内の世帯主20〜29歳の1人世帯の割合、同）"),
    dict(id="kuruma", no=12, name="車なしで生きられる度", group="追加", r=500,
         cats=["スーパー", "病院", "診療所", "薬局", "ドラッグストア"],
         formula="5つの条件のうち満たす数×20（分位ではない）：①最寄り駅まで道のり800m以内 ②500m内にスーパー ③500m内に病院か診療所 "
                 "④500m内に薬局かドラッグストア ⑤500m内に飲食5軒以上"),
    dict(id="refresh", no=13, name="リフレッシュ", group="追加", r=1000, cats=["公園", "ジム", "銭湯・サウナ"],
         formula="0.5×分位（1km内の公園と水辺〈川・池・海の面〉の面積の合計）＋0.25×分位（1km内のジム）＋0.25×分位（1km内の銭湯・サウナ）。"
                 "面積はOSMの面を半径1kmの円で切って測る"),
    dict(id="oshi", no=14, name="推し活", group="変わり種", r=1000,
         cats=["映画館", "ライブハウス", "劇場", "スタジアム", "アニメ・ホビー", "カラオケ"],
         formula="0.6×分位（1km内の映画館＋ライブハウス＋劇場＋スタジアム＋アニメ・ホビーの店＋カラオケ）＋"
                 "0.4×分位（繁華駅の800m内の同じ施設の数×exp(−繁華駅までの距離÷5km)）"),
    dict(id="kinketsu", no=15, name="金欠時の逃げ場", group="変わり種", r=1000, cats=["図書館", "公民館", "公園"],
         formula="0.5×分位（1km内の図書館＋公民館の数）＋0.5×分位（1km内の公園の面積）。お金を使わずにいられる場所の代わり"),
]


def compute(df: pd.DataFrame) -> dict[str, pd.Series]:
    c5 = df.c500
    c10 = df.c1000
    g5 = lambda ks: c5.map(lambda d: sum(d.get(k, 0) for k in ks))  # noqa: E731
    S = {}
    S["meshi"] = mix((0.7, pct(df.meshi_n)), (0.3, pct(df.meshi_div)))
    S["yasu"] = pct(df.yasu_n)
    S["cafe"] = pct(df.cafe_n)
    S["baito"] = mix((0.6, pct(df.baito_n)), (0.4, pct(df.riders_1km)))
    S["hitori"] = mix((0.7, pct(df.hitori_n)), (0.3, pct(df.single20_share.fillna(df.single20_share.median()))))
    S["asobi"] = mix((0.6, pct(df.asobi_n)), (0.4, pct(df.asobi_types)))
    S["kayoi"] = mix((0.5, pct(-df.route_len)), (0.3, pct(df.st_riders)), (0.2, pct(df.st_lines)))
    S["yoru"] = mix((0.7, pct(df.late_500)), (0.3, pct(df.night_outside.fillna(0))))
    S["saka"] = pct(df.climb)
    S["gakusei"] = mix((0.4, pct(df.others2k)), (0.3, pct(df.r20s.fillna(df.r20s.median()))),
                       (0.3, pct(df.single20_share.fillna(df.single20_share.median()))))
    kur = pd.DataFrame({
        "駅800m": df.route_len <= 800,
        "スーパー": g5(["スーパー"]) > 0,
        "病院・診療所": g5(["病院", "診療所"]) > 0,
        "薬局・ドラッグ": g5(["薬局", "ドラッグストア"]) > 0,
        "飲食5軒": df.meshi_n >= 5,
    })
    S["kuruma"] = kur.sum(axis=1) * 20
    S["refresh"] = mix((0.5, pct(df.park_ha + df.water_ha)), (0.25, pct(df.gym_n)), (0.25, pct(df.bath_n)))
    S["oshi"] = mix((0.6, pct(df.oshi_n)), (0.4, pct(df.oshi_hub)))
    S["kinketsu"] = mix((0.5, pct(df.kinketsu_n)), (0.5, pct(df.park_ha)))
    S["_kuruma_detail"] = kur
    return S


# 各レンズの「主な軒数」。0軒のキャンパスは分位が同値（平均順位）になるので、画面では分位の横に「0軒」を必ず出す
COUNT_OF = dict(meshi=("meshi_n", "500m内の飲食", "軒"), yasu=("yasu_n", "500m内の安く済む店", "軒"),
                cafe=("cafe_n", "500m内のカフェ・図書館・書店", "か所"), baito=("baito_n", "1km内の店・施設", "か所"),
                hitori=("hitori_n", "1km内の生活の店・医療", "か所"), asobi=("asobi_n", "1km内の遊ぶ場所", "か所"),
                yoru=("late_500", "500m内の深夜営業の店", "軒"), oshi=("oshi_n", "1km内の推し活の場所", "か所"),
                kinketsu=("kinketsu_n", "1km内の図書館・公民館", "か所"))
