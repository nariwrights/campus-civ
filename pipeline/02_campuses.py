"""02 キャンパス一覧：P29-23（大学）に補正リスト（pipeline/campus_corrections.csv）を当て、OSM の大学の敷地（面）を紐づける

補正は CSV に書いたものだけを当てる（ここに手作業の直しを書かない）。CSV に無い P29 の行はそのまま使う。
敷地の決め方（学内判定に使う）：
  1. キャンパス点を含む OSM amenity=university の面（名前が無いか、名前に大学名を含むもの）。複数なら最大の面
  2. 無ければ、点から 300m 以内にあり名前に大学名を含む面のうち最大のもの
  3. どちらも無ければ「敷地なし」（高層ビル内のキャンパスなど）。学内判定はしない
出力：data/interim/campuses.parquet、data/interim/grounds.parquet（敷地の面、WKB）
使い方：python3 -I pipeline/02_campuses.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import geopandas as gpd
import osmium
import pandas as pd
import shapely
from shapely.geometry import Point

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import INT, RAW, ROOT, dxy  # noqa: E402

BBOX = (135.05, 34.25, 135.78, 35.07)
CORR = ROOT / "pipeline/campus_corrections.csv"


class Univ(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.f = osmium.geom.WKBFactory()

    def area(self, a):
        if a.tags.get("amenity") != "university":
            return
        try:
            g = shapely.from_wkb(bytes.fromhex(self.f.create_multipolygon(a)))
        except Exception:  # noqa: BLE001
            return
        c = g.representative_point()
        if BBOX[0] <= c.x <= BBOX[2] and BBOX[1] <= c.y <= BBOX[3]:
            self.rows.append(dict(osm=("w" if a.from_way() else "r") + str(a.orig_id()),
                                  name=a.tags.get("name"), geometry=g))


def osm_grounds() -> gpd.GeoDataFrame:
    h = Univ()
    h.apply_file(str(RAW / "osm/kansai.osm.pbf"), locations=True, idx="flex_mem")
    g = gpd.GeoDataFrame(h.rows, crs=4326)
    g["ha"] = g.to_crs(6674).area / 1e4  # 平面直角座標 VI系
    return g


def p29() -> pd.DataFrame:
    p = gpd.read_file(RAW / "ksj/P29-23_27/P29-23_27.geojson")
    u = p[p.P29_003 == "16007"].copy()
    u["code"], u["no"] = u.P29_002, u.P29_008
    u["univ"], u["campus"] = u.P29_004, u.P29_009.fillna("")
    u["address"] = u.P29_005.str.replace(r"^(大阪府.+?[市町村区])\1", r"\1", regex=True)  # 住所の重複表記を直す
    u["lon"], u["lat"] = u.geometry.x, u.geometry.y
    u["source"] = "P29-23"
    return u[["code", "no", "univ", "campus", "address", "lon", "lat", "source"]].reset_index(drop=True)


def apply_corrections(u: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    corr = pd.read_csv(CORR, dtype=str).fillna("")
    log = []
    for _, r in corr.iterrows():
        if r.action == "add":
            u = pd.concat([u, pd.DataFrame([dict(code="", no="", univ=r.new_univ, campus=r.new_campus,
                                                 address=r.address, lon=float(r.lon), lat=float(r.lat),
                                                 source="補正:add")])], ignore_index=True)
            log.append((r.action, f"{r.new_univ} {r.new_campus}"))
            continue
        m = (u.code == r.p29_code) & (u.no == r.p29_campus_no)
        if m.sum() != 1:
            raise SystemExit(f"補正リストの行が P29 に1行で当たらない: {r.p29_code} {r.p29_campus_no} {r.p29_name}")
        i = u.index[m][0]
        if r.action == "exclude":
            u = u.drop(i)
        elif r.action == "rename":
            u.loc[i, ["univ", "campus", "source"]] = [r.new_univ, r.new_campus, "P29-23＋補正:rename"]
        elif r.action == "move":
            u.loc[i, ["univ", "campus", "address", "lon", "lat", "source"]] = [
                r.new_univ, r.new_campus, r.address, float(r.lon), float(r.lat), "補正:move"]
        else:
            raise SystemExit("未知の action: " + r.action)
        log.append((r.action, f"{r.p29_name} {r.p29_campus}"))
    return u.reset_index(drop=True), pd.DataFrame(log, columns=["action", "target"])


def city_of(addr: str) -> str:
    import re
    a = addr.replace("大阪府", "")
    m = re.match(r"^(大阪市.+?区|堺市.+?区|.+?郡.+?[町村]|.+?[市町村])", a)
    return m.group(1) if m else a


def match_grounds(u: pd.DataFrame, g: gpd.GeoDataFrame) -> pd.DataFrame:
    out = []
    for _, c in u.iterrows():
        pt = Point(c.lon, c.lat)
        base = c.univ.replace("大学", "")
        named = g.name.fillna("").str.contains(base, regex=False)
        inside = g[g.contains(pt) & (named | g.name.isna())]
        how = "含む面"
        if inside.empty:
            d = g.geometry.apply(lambda x: x.distance(pt)) * 100000  # 度→m の概算（300m判定だけに使う）
            inside = g[named & (d <= 300)]
            how = "300m内の同名の面"
        if inside.empty:
            out.append(dict(ground=None, ground_name=None, ground_ha=None, ground_how="敷地なし"))
            continue
        b = inside.sort_values("ha").iloc[-1]
        out.append(dict(ground=b.osm, ground_name=b["name"], ground_ha=round(float(b.ha), 1), ground_how=how))
    return pd.concat([u, pd.DataFrame(out)], axis=1)


def main():
    INT.mkdir(parents=True, exist_ok=True)
    u, log = apply_corrections(p29())
    print("P29-23 大学 84行 → 補正後", len(u), "キャンパス")
    print(log.groupby("action").size().to_string())
    g = osm_grounds()
    u = match_grounds(u, g)
    u["city"] = u.address.map(city_of)
    u = u.sort_values(["univ", "campus"], key=lambda s: s.str.normalize("NFKC")).reset_index(drop=True)
    u.insert(0, "id", range(len(u)))
    u.to_parquet(INT / "campuses.parquet")
    used = g[g.osm.isin(u.ground.dropna())]
    gpd.GeoDataFrame(used, crs=4326).to_parquet(INT / "grounds.parquet")
    print(u.ground_how.value_counts().to_string())
    print(u[["id", "univ", "campus", "city", "ground_name", "ground_ha", "ground_how"]].to_string())


if __name__ == "__main__":
    main()
