"""03 店舗・施設：関西OSM抽出から大阪府内の店舗・施設を取り出し、カテゴリを付け、学内かどうかを判定する

カテゴリ（cat）は下の RULES の上から順に最初に当たったもの。1件は1カテゴリだけ。
学内：02 で決めたキャンパスの敷地（OSM の大学の面）の内側にある店舗・施設。
  → **数（スコア）と「近くの店」一覧からは外す**。報告書には「学内 n件（数えていない）」と1行で出す。
面積：公園（leisure=park ほか）と水辺（natural=water、川の面）は面のまま残し、04 で半径内の面積を出す。
出力：data/interim/places.parquet（1行＝1点。面は代表点）、data/interim/areas.parquet（公園・水辺の面）
使い方：python3 -I pipeline/03_places.py
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import osmium
import pandas as pd
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import INT, RAW  # noqa: E402

BBOX = (135.05, 34.25, 135.78, 35.07)
# フェーズ2：ネットカフェ（amenity=internet_cafe）を足した（夜の明るさ・マイレンズの材料）
KEYS = ["amenity", "shop", "leisure", "tourism", "cuisine", "brand", "name", "opening_hours",
        "highway", "railway", "public_transport", "natural", "water", "waterway", "landuse", "sport"]
DRUG = re.compile("マツモトキヨシ|ココカラ|ダイコク|スギ薬局|ウエルシア|サンドラッグ|キリン堂|ツルハ|コクミン|ライフォート|"
                  "セガミ|トモズ|ドラッグ|コスモス|クスリ|Matsumoto|Welcia|Sugi|Tsuruha|Kirindo")

# (カテゴリ, 条件) 上から順に判定
def classify(t: dict) -> str | None:
    a, s, l, cu = t.get("amenity", ""), t.get("shop", ""), t.get("leisure", ""), t.get("cuisine", "")
    nm = (t.get("name", "") or "") + " " + (t.get("brand", "") or "")
    if a == "restaurant":
        for k, pat in [("ラーメン", "ramen"), ("うどん・そば", "udon|soba|noodle"), ("寿司", "sushi"),
                       ("粉もん", "okonomiyaki|takoyaki"), ("焼肉・韓国", "yakiniku|korean|barbecue"),
                       ("カレー", "curry|indian|nepal"), ("中華", "chinese"), ("イタリアン", "italian|pizza"),
                       ("居酒屋・バー", "izakaya"), ("和食", "japanese|tonkatsu|tempura|donburi|teishoku")]:
            if re.search(pat, cu):
                return k
        return "飲食店"
    if a == "cafe":
        return "カフェ"
    if a == "fast_food":
        return "ファストフード"
    if a == "food_court":
        return "フードコート"
    if a in ("bar", "pub") or "izakaya" in cu:
        return "居酒屋・バー"
    if s == "supermarket":
        return "スーパー"
    if s == "convenience":
        return "コンビニ"
    if s == "chemist" or (a == "pharmacy" and DRUG.search(nm)):
        return "ドラッグストア"
    if a == "pharmacy":
        return "薬局"
    if s == "variety_store":
        return "100円ショップ"
    if s == "books":
        return "書店"
    if s in ("laundry", "dry_cleaning"):
        return "コインランドリー"
    if a == "library":
        return "図書館"
    if a == "hospital":
        return "病院"
    if a in ("clinic", "doctors", "dentist"):
        return "診療所"
    if a == "karaoke_box" or l == "karaoke":
        return "カラオケ"
    if a == "cinema":
        return "映画館"
    if a in ("music_venue", "nightclub") or (a == "theatre" and "live" in nm.lower()):
        return "ライブハウス"
    if a in ("theatre", "arts_centre"):
        return "劇場"
    if l in ("stadium",) or (l == "sports_centre" and t.get("sport") in ("baseball", "soccer", "multi") and False):
        return "スタジアム"
    if l == "amusement_arcade":
        return "ゲームセンター"
    if l == "bowling_alley":
        return "ボウリング"
    if s in ("anime", "games", "video_games", "music", "comic", "hobby", "collector"):
        return "アニメ・ホビー"
    if a == "internet_cafe":
        return "ネットカフェ"
    if l == "fitness_centre":
        return "ジム"
    if a == "public_bath" or l == "sauna":
        return "銭湯・サウナ"
    if l in ("park", "garden"):
        return "公園"
    if a == "community_centre":
        return "公民館"
    if a == "police":
        return "交番・警察"
    if a == "townhall":
        return "役所"
    if t.get("highway") == "bus_stop":
        return "バス停"
    if s in ("clothes", "shoes", "department_store", "mall", "electronics", "hairdresser", "beauty",
             "bakery", "confectionery", "mobile_phone", "optician", "stationery", "bicycle", "furniture",
             "hardware", "doityourself", "gift", "jewelry", "bag", "cosmetics", "tea", "coffee", "alcohol",
             "butcher", "greengrocer", "seafood", "deli", "pastry", "travel_agency", "copyshop", "florist",
             "tobacco", "kiosk", "general", "second_hand", "sports", "outdoor", "toys", "pet", "photo"):
        return "その他の店"
    return None


class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rows, self.areas = [], []
        self.f = osmium.geom.WKBFactory()

    def _add(self, kind, oid, lon, lat, t, cat):
        if BBOX[0] <= lon <= BBOX[2] and BBOX[1] <= lat <= BBOX[3]:
            r = dict(osm=kind + str(oid), lon=lon, lat=lat, cat=cat, name=t.get("name"), brand=t.get("brand"),
                     amenity=t.get("amenity"), shop=t.get("shop"), leisure=t.get("leisure"),
                     cuisine=t.get("cuisine"), opening_hours=t.get("opening_hours"))
            self.rows.append(r)

    def node(self, n):
        if not n.tags or not n.location.valid():
            return
        t = dict(n.tags)
        c = classify(t)
        if c:
            self._add("n", n.id, n.location.lon, n.location.lat, t, c)

    def area(self, a):
        t = dict(a.tags)
        c = classify(t)
        water = t.get("natural") == "water" or t.get("waterway") == "riverbank" or t.get("water") == "river"
        if not c and not water:
            return
        try:
            g = shapely.from_wkb(bytes.fromhex(self.f.create_multipolygon(a)))
        except Exception:  # noqa: BLE001
            return
        p = g.representative_point()
        if not (BBOX[0] <= p.x <= BBOX[2] and BBOX[1] <= p.y <= BBOX[3]):
            return
        kind = "w" if a.from_way() else "r"
        if c:
            self._add(kind, a.orig_id(), p.x, p.y, t, c)
        if c == "公園" or water:
            self.areas.append(dict(osm=kind + str(a.orig_id()), kind="公園" if c == "公園" else "水辺",
                                   name=t.get("name"), geometry=g))


def main():
    h = H()
    h.apply_file(str(RAW / "osm/kansai.osm.pbf"), locations=True, idx="flex_mem")
    df = pd.DataFrame(h.rows)
    pref = gpd.read_file(RAW / "ksj/N03-20250101_27_GML/N03-20250101_27.geojson").union_all()
    pts = gpd.GeoSeries(gpd.points_from_xy(df.lon, df.lat), crs=4326)
    df = df[pts.within(pref).values].reset_index(drop=True)
    # 学内判定
    gr = gpd.read_parquet(INT / "grounds.parquet")
    cp = pd.read_parquet(INT / "campuses.parquet")
    gid = dict(zip(cp.ground.dropna(), cp.dropna(subset=["ground"]).id))
    pts = gpd.GeoDataFrame(df[["osm"]], geometry=gpd.points_from_xy(df.lon, df.lat), crs=4326)
    j = gpd.sjoin(pts, gr[["osm", "geometry"]].rename(columns={"osm": "ground"}), predicate="within", how="left")
    j = j[~j.index.duplicated()]
    df["in_campus"] = j.ground.map(gid).astype("Int64").values
    df.to_parquet(INT / "places.parquet")
    ar = gpd.GeoDataFrame(h.areas, crs=4326)
    ar = ar[ar.representative_point().within(pref.buffer(0.02))]
    ar.to_parquet(INT / "areas.parquet")
    print(len(df), "places in Osaka;", int(df.in_campus.notna().sum()), "inside campus grounds;", len(ar), "areas")
    print(df.cat.value_counts().to_string())
    print("学内の内訳", df[df.in_campus.notna()].cat.value_counts().head(12).to_dict())


if __name__ == "__main__":
    main()
