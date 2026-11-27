"""フェーズ0 計測用：駅（S12）とキャンパス（P29）を結び、地理院DEMで標高差・勾配を試算する

- 駅：国土数値情報 S12-24（2023年の乗降客数 = S12_057）。府内の駅は線の中点で判定し、
  同名駅（事業者違い）は「駅グループ」としてまとめる（重心・乗降客数の合計・路線数）
- 標高：地理院タイル DEM10B（zoom14、約10m格子の数値標高モデル）を txt で取得
- 坂：駅→キャンパスの直線上を20m刻みで標高を拾い、標高差と最大勾配（100m区間）を出す
  ※道路経路ではなく直線。本実装では OSM の道路網で経路を引く
出力：data/interim/campus_station_dem.csv、data/interim/stations_osaka.csv
"""
from __future__ import annotations

import math
import time
import urllib.request
from functools import lru_cache
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data/raw"
OUT = ROOT / "data/interim"
TILE_DIR = RAW / "dem_tiles"
Z = 14


def deg2px(lon, lat, z=Z):
    n = 2 ** z * 256
    x = (lon + 180) / 360 * n
    s = math.sin(math.radians(lat))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return x, y


@lru_cache(maxsize=4096)
def tile(tx, ty):
    TILE_DIR.mkdir(parents=True, exist_ok=True)
    f = TILE_DIR / f"{Z}_{tx}_{ty}.txt"
    if not f.exists():
        url = f"https://cyberjapandata.gsi.go.jp/xyz/dem/{Z}/{tx}/{ty}.txt"
        for i in range(4):
            try:
                with urllib.request.urlopen(url, timeout=60) as r:
                    f.write_bytes(r.read())
                break
            except Exception as e:  # noqa: BLE001
                if getattr(e, "code", None) == 404:  # 海などタイルなし
                    f.write_text("")
                    break
                time.sleep(2 ** i)
    txt = f.read_text()
    if not txt.strip():
        return None
    a = np.array([[np.nan if v == "e" else float(v) for v in row.split(",")]
                  for row in txt.strip().split("\n")])
    return a


def elev(lon, lat):
    x, y = deg2px(lon, lat)
    tx, ty = int(x // 256), int(y // 256)
    a = tile(tx, ty)
    if a is None:
        return np.nan
    return a[int(y % 256), int(x % 256)]


def dist_m(lon1, lat1, lon2, lat2):
    R = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def profile(lon1, lat1, lon2, lat2, step=20):
    d = dist_m(lon1, lat1, lon2, lat2)
    n = max(2, int(d // step) + 1)
    ts = np.linspace(0, 1, n)
    zs = np.array([elev(lon1 + (lon2 - lon1) * t, lat1 + (lat2 - lat1) * t) for t in ts])
    ds = ts * d
    # 100m区間の最大勾配（%）
    k = max(1, int(100 // step))
    g = [(zs[i + k] - zs[i]) / (ds[i + k] - ds[i]) * 100 for i in range(len(zs) - k)
         if not (np.isnan(zs[i + k]) or np.isnan(zs[i]))]
    return d, zs, (max(g, key=abs) if g else np.nan)


def stations():
    s = gpd.read_file(RAW / "ksj/S12-24_GML/UTF-8/S12-24_NumberOfPassengers.geojson")
    pref = gpd.read_file(RAW / "ksj/N03-20250101_27_GML/N03-20250101_27.geojson").union_all()
    s["mid"] = s.geometry.interpolate(0.5, normalized=True)
    s = s[s["mid"].within(pref)].copy()
    s["lon"], s["lat"] = s["mid"].x, s["mid"].y
    s["p2023"] = pd.to_numeric(s["S12_057"], errors="coerce")
    s["eorn2023"] = s["S12_055"]
    s["dup2023"] = s["S12_054"]
    raw = s[["S12_001", "S12_002", "S12_003", "lon", "lat", "p2023", "eorn2023", "dup2023"]]
    raw.columns = ["name", "operator", "line", "lon", "lat", "p2023", "eorn2023", "dup2023"]
    # 同名駅を 600m 以内でまとめる（例：梅田／大阪、難波 は別名なので別グループのまま）
    raw = raw.reset_index(drop=True)
    gid = [-1] * len(raw)
    g = 0
    for i, r in raw.iterrows():
        if gid[i] >= 0:
            continue
        gid[i] = g
        for j in range(i + 1, len(raw)):
            q = raw.loc[j]
            if gid[j] < 0 and q["name"] == r["name"] and dist_m(r.lon, r.lat, q.lon, q.lat) < 600:
                gid[j] = g
        g += 1
    raw["gid"] = gid
    # 重複フラグ（dup=2 は他行と同値の重複計上）を除いて合計
    ok = raw[raw["dup2023"].astype(str) != "2"]
    grp = raw.groupby("gid").agg(name=("name", "first"), lon=("lon", "mean"), lat=("lat", "mean"),
                                 lines=("line", "nunique"), operators=("operator", "nunique"))
    grp["p2023"] = ok.groupby("gid")["p2023"].sum()
    return raw, grp


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    raw, grp = stations()
    raw.to_csv(OUT / "stations_osaka_raw.csv", index=False)
    grp.to_csv(OUT / "stations_osaka.csv", index=False)
    print("S12 府内の行（駅×路線）:", len(raw), " 駅グループ:", len(grp))

    p = gpd.read_file(RAW / "ksj/P29-13_27/P29-13_27/P29-13_27.shp")
    u = p[p["P29_003"] == "16007"].copy()
    u["lon"], u["lat"] = u.geometry.x.round(4), u.geometry.y.round(4)
    u = u.drop_duplicates(["P29_005", "lon", "lat"])
    rows = []
    for _, c in u.iterrows():
        d = grp.apply(lambda s: dist_m(c.lon, c.lat, s.lon, s.lat), axis=1)
        st = grp.loc[d.idxmin()]
        dd, zs, gmax = profile(st.lon, st.lat, c.lon, c.lat)
        rows.append(dict(campus=c.P29_005, addr=c.P29_006, lon=c.lon, lat=c.lat,
                         station=st["name"], st_lines=st.lines, st_p2023=st.p2023,
                         dist_m=round(dd), z_station=round(zs[0], 1), z_campus=round(zs[-1], 1),
                         dz=round(zs[-1] - zs[0], 1), z_max=round(np.nanmax(zs), 1),
                         grade_max100=round(gmax, 1), nan_pts=int(np.isnan(zs).sum())))
    df = pd.DataFrame(rows).sort_values("dz", ascending=False)
    df.to_csv(OUT / "campus_station_dem.csv", index=False)
    print(df.to_string())
    print("DEMタイル数:", len(list(TILE_DIR.glob("*.txt"))))


if __name__ == "__main__":
    main()
