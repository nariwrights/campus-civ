"""フェーズ0 計測用：大阪府内OSMのカテゴリ別件数と opening_hours 充足率、大学・カレッジの件数

入力：data/interim/osm_osaka.parquet（phase0/osm_extract.py）
出力：data/interim/osm_counts.csv、data/interim/osm_univ.csv、標準出力に表
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
df = pd.read_parquet(ROOT / "data/interim/osm_osaka.parquet")
df = df[df.in_osaka].copy()
for c in ["amenity", "shop", "leisure", "tourism", "healthcare", "cuisine", "opening_hours", "name"]:
    if c not in df:
        df[c] = None


def eq(k, *v):
    return df[k].isin(v)


cuis = df["cuisine"].fillna("")
CATS = {
    "飲食店（restaurant）": eq("amenity", "restaurant"),
    "  うちラーメン（cuisine=ramen）": eq("amenity", "restaurant") & cuis.str.contains("ramen"),
    "カフェ（cafe）": eq("amenity", "cafe"),
    "ファストフード（fast_food）": eq("amenity", "fast_food"),
    "居酒屋・バー・パブ（bar/pub/izakaya）": eq("amenity", "bar", "pub") | cuis.str.contains("izakaya"),
    "フードコート（food_court）": eq("amenity", "food_court"),
    "スーパー（shop=supermarket）": eq("shop", "supermarket"),
    "コンビニ（shop=convenience）": eq("shop", "convenience"),
    "ドラッグストア（shop=chemist）": eq("shop", "chemist"),
    "100円ショップ（shop=variety_store）": eq("shop", "variety_store"),
    "書店（shop=books）": eq("shop", "books"),
    "図書館（amenity=library）": eq("amenity", "library"),
    "カラオケ（amenity=karaoke_box）": eq("amenity", "karaoke_box") | eq("leisure", "karaoke"),
    "映画館（amenity=cinema）": eq("amenity", "cinema"),
    "ライブハウス（amenity=music_venue / nightclub）": eq("amenity", "music_venue", "nightclub"),
    "劇場（amenity=theatre）": eq("amenity", "theatre"),
    "ゲームセンター（leisure=amusement_arcade）": eq("leisure", "amusement_arcade"),
    "インターネットカフェ（amenity=internet_cafe）": eq("amenity", "internet_cafe"),
    "病院（amenity=hospital）": eq("amenity", "hospital"),
    "診療所（amenity=clinic / doctors）": eq("amenity", "clinic", "doctors"),
    "薬局（amenity=pharmacy）": eq("amenity", "pharmacy"),
    "コインランドリー（shop=laundry + self_service / laundry）": eq("shop", "laundry", "dry_cleaning"),
    "公園（leisure=park）": eq("leisure", "park"),
    "ジム・フィットネス（leisure=fitness_centre）": eq("leisure", "fitness_centre"),
    "プール（leisure=swimming_pool / sports_centre）": eq("leisure", "swimming_pool", "sports_centre"),
    "銭湯・サウナ（amenity=public_bath / leisure=sauna）": eq("amenity", "public_bath") | eq("leisure", "sauna"),
    "交番・警察（amenity=police）": eq("amenity", "police"),
    "役所（amenity=townhall）": eq("amenity", "townhall"),
    "アニメ・ゲーム・レコード店（shop=anime/games/video_games/music）": eq("shop", "anime", "games", "video_games", "music"),
    "大学（amenity=university）": eq("amenity", "university"),
    "カレッジ（amenity=college）": eq("amenity", "college"),
}

rows = []
for k, m in CATS.items():
    sub = df[m]
    n = len(sub)
    oh = sub["opening_hours"].notna().sum()
    named = sub["name"].notna().sum()
    h24 = sub["opening_hours"].fillna("").str.contains("24/7|00:00-24:00|24時間").sum()
    rows.append(dict(category=k, count=n, opening_hours=oh,
                     oh_rate=round(oh / n * 100, 1) if n else 0, h24=h24,
                     named_rate=round(named / n * 100, 1) if n else 0,
                     nodes=int((sub.osm_type == "n").sum())))
out = pd.DataFrame(rows)
out.to_csv(ROOT / "data/interim/osm_counts.csv", index=False)
print(out.to_string(index=False))

# 終電逃し耐性の対象（深夜帯に開いている可能性のある業態）
late = (eq("amenity", "karaoke_box", "internet_cafe", "fast_food") | eq("shop", "convenience")
        | eq("amenity", "public_bath") | eq("leisure", "sauna"))
s = df[late]
print("\n終電逃し対象 合計", len(s), " opening_hours あり", s.opening_hours.notna().sum(),
      f"({s.opening_hours.notna().mean()*100:.1f}%)")
# ブランド付与率（チェーン標準営業での補完可否）
if "brand" in df:
    print("終電逃し対象のうち brand タグあり", s["brand"].notna().sum(), f"({s['brand'].notna().mean()*100:.1f}%)")
    print(s["brand"].value_counts().head(25).to_string())

print("\nOSM 府内 抽出総数（amenity/shop/leisure/tourism/healthcare/駅）", len(df))

u = df[eq("amenity", "university", "college")][["osm_type", "osm_id", "amenity", "name", "lon", "lat", "area_m2_approx"]]
u.to_csv(ROOT / "data/interim/osm_univ.csv", index=False)
print("\n大学・カレッジ 内訳（種別×面/点）")
print(u.groupby(["amenity", "osm_type"]).size())
print(u.sort_values("name").to_string())
