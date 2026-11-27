"""05 盤（六角形）：令和2年国勢調査 500mメッシュ人口（T001141）を H3 解像度8 の六角形に配り直す

- 配り方：500mメッシュを 5×5 の小区画に割り、人口の1/25ずつを小区画の中心が入る六角形に足す
- kind：中心が大阪府（N03）の内側＝1。外側は隣の府県（京都・兵庫・奈良・和歌山の N03）の内側なら陸＝2、それ以外は海＝0
- 座標：平面近似（lat0=34.68, lon0=135.5, 1単位=10m）。描画は app/lib/hexmap.js（osaka-civ からの流用）
- 市町村・区の代表点と人口も付ける（地図の地名に使う）
出力：data/interim/grid.json（07 で各レンズの六角形ごとの件数を足して cells.json にする）
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import geopandas as gpd
import h3
import numpy as np
import pandas as pd
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import INT, RAW  # noqa: E402

LAT0, LON0, UNIT = 34.68, 135.5, 10
KX = 111320 * math.cos(math.radians(LAT0)) / UNIT
KY = 110574 / UNIT
RES = 8
mesh = __import__("importlib").import_module("04_campus_scores")  # mesh500 / mesh500_center を共用


def proj(lon, lat):
    return (np.asarray(lon) - LON0) * KX, (LAT0 - np.asarray(lat)) * KY


def verts(cell, cx, cy):
    b = h3.cell_to_boundary(cell)  # [(lat, lon), ...]
    out = []
    for la, lo in b[:6]:
        x, y = proj(lo, la)
        out += [int(round(float(x) - cx)), int(round(float(y) - cy))]
    return out


def main():
    pref_g = gpd.read_file(RAW / "ksj/N03-20250101_27_GML/N03-20250101_27.geojson").to_crs(4326)
    pref = pref_g.union_all()
    nb = gpd.GeoSeries(pd.concat([gpd.read_file(next((RAW / f"ksj/N03-20250101_{p}_GML").glob("*.geojson"))).to_crs(4326).geometry
                                  for p in ("26", "28", "29", "30")]), crs=4326).union_all()
    ms = mesh.mesh500()
    # 人口を小区画で配る
    pop = {}
    dlat, dlon = 15 / 3600, 22.5 / 3600
    offs = (np.arange(5) - 2) / 5
    for lon, lat, p in zip(ms.lon, ms.lat, ms["pop"]):
        if p <= 0:
            continue
        for a in offs:
            for b in offs:
                c = h3.latlng_to_cell(lat + a * dlat, lon + b * dlon, RES)
                pop[c] = pop.get(c, 0) + p / 25
    minx, miny, maxx, maxy = pref.bounds
    m = 0.22
    box = h3.LatLngPoly([(miny - m, minx - m), (miny - m, maxx + m), (maxy + m, maxx + m), (maxy + m, minx - m)])
    allc = list(h3.polygon_to_cells(box, RES))
    ll = np.array([h3.cell_to_latlng(c) for c in allc])
    pts = shapely.points(ll[:, 1], ll[:, 0])
    shapely.prepare(pref)
    shapely.prepare(nb)
    inp = shapely.contains(pref, pts)
    inn = shapely.contains(nb, pts)
    xs, ys = proj(ll[:, 1], ll[:, 0])
    area = h3.average_hexagon_area(RES, "km^2")
    cells, sea, land = [], [], []
    tpl = None
    for c, x, y, a, b in zip(allc, xs, ys, inp, inn):
        x, y = int(round(float(x))), int(round(float(y)))
        if a:
            p = int(round(pop.get(c, 0)))
            v = verts(c, float(x), float(y))
            cells.append([c, 1, x, y, p, int(round(p / area)), v])
            tpl = tpl or v
        elif b:
            land += [x, y]
        else:
            sea += [x, y]
    # 市町村・区
    def places(key):
        g = pref_g.dissolve(by=key).reset_index()
        out = []
        cx = np.array([c[2] for c in cells]); cy = np.array([c[3] for c in cells])  # noqa: E702
        cp = np.array([c[4] for c in cells])
        cll = np.array([h3.cell_to_latlng(c[0]) for c in cells])
        cpts = shapely.points(cll[:, 1], cll[:, 0])
        for _, r in g.iterrows():
            rp = r.geometry.representative_point()
            x, y = proj(rp.x, rp.y)
            inside = shapely.contains(r.geometry, cpts)
            p = int(cp[inside].sum())
            ar = gpd.GeoSeries([r.geometry], crs=4326).to_crs(6674).area.iloc[0] / 1e6
            nm = r[key] if isinstance(r[key], str) else "".join(str(v) for v in r[key] if isinstance(v, str))
            out.append(dict(name=nm, pop=p, area=round(ar, 2), dens=int(p / ar) if ar else 0,
                            x=int(round(float(x))), y=int(round(float(y)))))
        return sorted(out, key=lambda d: -d["pop"])
    pref_g["muni"] = pref_g.N03_004.fillna("")
    pref_g["ward"] = pref_g.N03_004.fillna("") + pref_g.N03_005.fillna("")
    out = dict(meta=dict(title="大阪府 人口密度（H3解像度8）",
                         source="総務省統計局「令和2年国勢調査 地域メッシュ統計（500mメッシュ・人口及び世帯）」e-Stat 統計表 T001141 を加工",
                         boundary="国土数値情報 行政区域 N03（2025年）を加工", year=2020, res=RES, unit="人/km²",
                         proj=dict(lat0=LAT0, lon0=LON0, unit_m=UNIT),
                         fields=["h3", "kind(1=府)", "x", "y", "pop", "dens", "verts(dx,dy×6)"],
                         outside="sea/land は中心座標の平坦な配列 [x0,y0,x1,y1,...]。tpl は六角形の型"),
               cells=cells, outside=dict(sea=sea, land=land, tpl=tpl),
               munis=places("muni"), wards=places("ward"))
    (INT / "grid.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("府内の六角形", len(cells), "人口合計", sum(c[4] for c in cells), " 外側 陸", len(land) // 2, "海", len(sea) // 2)


if __name__ == "__main__":
    main()
