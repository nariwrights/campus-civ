"""フェーズ0 計測用：関西OSM抽出から大阪府内の店舗・施設を取り出す（本実装ではない）

入力 : data/raw/osm/kansai.osm.pbf（download.openstreetmap.fr の kansai 抽出）
       data/raw/ksj/N03-20250101_27_GML/N03-20250101_27.geojson（府の範囲判定）
出力 : data/interim/osm_osaka.parquet（1行＝1点。面は重心）
使い方: python3 -I phase0/osm_extract.py
"""
from __future__ import annotations

from pathlib import Path

import geopandas as gpd
import osmium
import pandas as pd
import shapely
from shapely.geometry import Point

ROOT = Path(__file__).resolve().parents[1]
PBF = ROOT / "data/raw/osm/kansai.osm.pbf"
N03 = ROOT / "data/raw/ksj/N03-20250101_27_GML/N03-20250101_27.geojson"
OUT = ROOT / "data/interim/osm_osaka.parquet"

KEYS = ["amenity", "shop", "leisure", "tourism", "healthcare", "cuisine", "brand",
        "opening_hours", "name", "name:en", "operator", "covered", "sport", "office",
        "public_transport", "railway", "landuse", "natural", "building"]
BBOX = (135.05, 34.25, 135.78, 35.07)
WANT = {"amenity", "shop", "leisure", "tourism", "healthcare"}


def keep(tags) -> bool:
    for k in WANT:
        if k in tags:
            return True
    return tags.get("railway") == "station"


class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rows = []

    def _add(self, kind, oid, lon, lat, tags):
        if not (BBOX[0] <= lon <= BBOX[2] and BBOX[1] <= lat <= BBOX[3]):
            return
        r = {"osm_type": kind, "osm_id": oid, "lon": lon, "lat": lat}
        for k in KEYS:
            v = tags.get(k)
            if v is not None:
                r[k] = v
        self.rows.append(r)

    def node(self, n):
        if n.tags and keep(n.tags) and n.location.valid():
            self._add("n", n.id, n.location.lon, n.location.lat, n.tags)

    def area(self, a):
        if not keep(a.tags):
            return
        try:
            wkb = osmium.geom.WKBFactory().create_multipolygon(a)
        except Exception:  # noqa: BLE001
            return
        g = shapely.from_wkb(bytes.fromhex(wkb))
        c = g.representative_point()
        kind = "w" if a.from_way() else "r"
        self._add(kind, a.orig_id(), c.x, c.y, a.tags)
        self.rows[-1]["area_m2_approx"] = g.area * (111_000 * 92_000)  # 大阪付近の概算


def main():
    h = H()
    h.apply_file(str(PBF), locations=True, idx="flex_mem")
    df = pd.DataFrame(h.rows)
    pref = gpd.read_file(N03).union_all()
    pts = gpd.GeoSeries([Point(x, y) for x, y in zip(df.lon, df.lat)], crs=4326)
    df["in_osaka"] = pts.within(pref).values
    OUT.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(OUT)
    print(len(df), "rows;", int(df.in_osaka.sum()), "in Osaka")


if __name__ == "__main__":
    main()
