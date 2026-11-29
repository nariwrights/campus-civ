"""06 坂道：最寄り駅からキャンパスまで、OSM の道路網に沿った徒歩経路を引き、地理院 DEM10B で標高を拾う

経路：OSM の highway のうち歩ける道（motorway・motorway_link と foot=no・access=private を除く）を無向グラフにし、
      最寄り駅（04 の駅グループのうち直線で近い5駅）からキャンパス点の最寄りの道の節点までの最短経路（距離最小）。
      5駅のうち経路が最も短い駅を「最寄り駅（経路）」とする
標高：経路を10m刻みに取り直し、地理院タイル DEM10B（zoom14）の値を引く。50mの移動平均でならしてから
      累積上り（駅→キャンパス）、累積下り、100m区間の最大上り勾配を出す
経路が引けないとき（グラフがつながらない等）は直線にして route_ok=False とし、画面に「直線での概算」と出す
フェーズ2：同じ読み込みで、地図に細く描く「幹線道路・鉄道の線」も取り出す（どこかのキャンパスから1.5km以内だけ）
出力：data/interim/slope.parquet、data/interim/lines.json
使い方：python3 -I pipeline/06_slope.py
"""
from __future__ import annotations

import math
import sys
import time
import urllib.request
from functools import lru_cache
from pathlib import Path

import numpy as np
import osmium
import pandas as pd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import INT, RAW, dist_m  # noqa: E402

BBOX = (135.0, 34.2, 135.85, 35.12)
Z = 14
TILE_DIR = RAW / "dem_tiles"
LINE_ROAD = {"motorway": "hw", "trunk": "major", "primary": "major", "secondary": "minor", "tertiary": "minor"}
LINE_RAIL = {"rail", "subway", "light_rail", "monorail"}
WALK_NO = {"motorway", "motorway_link", "construction", "proposed", "raceway", "bus_guideway", "platform"}


class Roads(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ids, self.lon, self.lat = {}, [], []
        self.a, self.b = [], []
        self.lines = []  # (種類, [(lon, lat), ...])

    def _nid(self, n):
        i = self.ids.get(n.ref)
        if i is None:
            i = self.ids[n.ref] = len(self.lon)
            self.lon.append(n.lon)
            self.lat.append(n.lat)
        return i

    def way(self, w):
        hw = w.tags.get("highway")
        rw = w.tags.get("railway")
        kind = LINE_ROAD.get(hw) or ("rail" if rw in LINE_RAIL and w.tags.get("service") is None else None)
        if kind:
            try:
                pts = [(n.lon, n.lat) for n in w.nodes]
            except osmium.InvalidLocationError:
                pts = []
            if pts and any(BBOX[0] <= x <= BBOX[2] and BBOX[1] <= y <= BBOX[3] for x, y in pts):
                self.lines.append((kind, pts))
        if not hw or hw in WALK_NO or w.tags.get("foot") == "no" or w.tags.get("access") in ("private", "no"):
            return
        try:
            nodes = [(n.ref, n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if not any(BBOX[0] <= x <= BBOX[2] and BBOX[1] <= y <= BBOX[3] for _, x, y in nodes):
            return
        prev = None
        for n in w.nodes:
            i = self._nid(n)
            if prev is not None and prev != i:
                self.a.append(prev)
                self.b.append(i)
            prev = i


def graph():
    r = Roads()
    r.apply_file(str(RAW / "osm/kansai.osm.pbf"), locations=True, idx="flex_mem")
    lon, lat = np.array(r.lon), np.array(r.lat)
    a, b = np.array(r.a), np.array(r.b)
    k = math.cos(math.radians(34.7))
    w = np.hypot((lon[a] - lon[b]) * 111320 * k, (lat[a] - lat[b]) * 110950)
    n = len(lon)
    g = coo_matrix((np.r_[w, w], (np.r_[a, b], np.r_[b, a])), shape=(n, n)).tocsr()
    _, lab = connected_components(g, directed=False)
    main = np.bincount(lab).argmax()
    keep = lab == main
    print(f"道路の節点 {n:,}（最大の連結成分 {keep.sum():,}）、辺 {len(a):,}、地図用の線 {len(r.lines):,}")
    return g, lon, lat, keep, r.lines


def clip_lines(lines, cps, r=1500):
    """どこかのキャンパスから r 以内の部分だけを残し、約8mで間引く（地図の位置の手がかり用）"""
    import shapely
    k = math.cos(math.radians(34.7))
    tree = cKDTree(np.c_[cps.lon * 111320 * k, cps.lat * 110950])
    out = []
    for kind, pts in lines:
        a = np.array(pts)
        d, _ = tree.query(np.c_[a[:, 0] * 111320 * k, a[:, 1] * 110950])
        ok = d <= r
        if not ok.any():
            continue
        run = []
        for i in range(len(a)):
            if ok[i] or (i > 0 and ok[i - 1]) or (i + 1 < len(a) and ok[i + 1]):
                run.append(a[i])
            elif run:
                out.append((kind, run)); run = []  # noqa: E702
        if run:
            out.append((kind, run))
    res = []
    for kind, run in out:
        if len(run) < 2:
            continue
        g = shapely.LineString(run).simplify(0.00008)
        res.append([kind, [[round(x, 5), round(y, 5)] for x, y in g.coords]])
    return res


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
        for i in range(5):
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
    return np.array([[np.nan if v == "e" else float(v) for v in row.split(",")] for row in txt.strip().split("\n")])


def elev(lon, lat):
    x, y = deg2px(lon, lat)
    a = tile(int(x // 256), int(y // 256))
    return np.nan if a is None else a[int(y % 256), int(x % 256)]


def resample(xs, ys, step=10.0):
    k = math.cos(math.radians(ys[0]))
    seg = np.hypot(np.diff(xs) * 111320 * k, np.diff(ys) * 110950)
    cum = np.r_[0, np.cumsum(seg)]
    d = np.arange(0, cum[-1] + 1e-9, step)
    if d[-1] < cum[-1]:
        d = np.r_[d, cum[-1]]
    return np.interp(d, cum, xs), np.interp(d, cum, ys), d


def metrics(xs, ys):
    lx, ly, d = resample(np.asarray(xs), np.asarray(ys))
    z = np.array([elev(x, y) for x, y in zip(lx, ly)])
    if np.isnan(z).all():
        return None
    z = pd.Series(z).interpolate(limit_direction="both").to_numpy()
    zs = pd.Series(z).rolling(5, center=True, min_periods=1).mean().to_numpy()  # 50m の移動平均
    dz = np.diff(zs)
    k = 10  # 100m
    g = [(zs[i + k] - zs[i]) / (d[i + k] - d[i]) * 100 for i in range(len(zs) - k)]
    pick = np.linspace(0, len(z) - 1, min(60, len(z))).round().astype(int)
    return dict(len_m=round(float(d[-1])), z_from=round(float(z[0]), 1), z_to=round(float(z[-1]), 1),
                climb=round(float(dz[dz > 0].sum()), 1), descent=round(float(-dz[dz < 0].sum()), 1),
                grade_max=round(float(max(g)), 1) if g else None,
                profile=[[round(float(d[i])), round(float(z[i]), 1)] for i in pick])


def main():
    cps = pd.read_parquet(INT / "campuses.parquet")
    st = pd.read_parquet(INT / "stations.parquet")
    g, lon, lat, keep, lines = graph()
    import json
    L = clip_lines(lines, cps)
    (INT / "lines.json").write_text(json.dumps(L, separators=(",", ":")))
    print("地図用の線（キャンパスから1.5km以内）", len(L), "本")
    idx = np.where(keep)[0]
    k = math.cos(math.radians(34.7))
    tree = cKDTree(np.c_[lon[idx] * 111320 * k, lat[idx] * 110950])
    near = lambda x, y: int(idx[tree.query([x * 111320 * k, y * 110950])[1]])  # noqa: E731
    rows = []
    for _, c in cps.iterrows():
        cn = near(c.lon, c.lat)
        dist_c, pred = dijkstra(g, directed=False, indices=cn, return_predecessors=True, limit=8000)
        sd = np.hypot((st.lon - c.lon) * 111320 * math.cos(math.radians(c.lat)), (st.lat - c.lat) * 110950)
        best = None
        for j in sd.nsmallest(5).index:
            s = st.loc[j]
            sn = near(s.lon, s.lat)
            if np.isfinite(dist_c[sn]) and (best is None or dist_c[sn] < best[1]):
                best = (j, dist_c[sn], sn)
        if best is None:  # 経路が引けない → 直線で概算
            j = sd.idxmin()
            s = st.loc[j]
            m = metrics([s.lon, c.lon], [s.lat, c.lat])
            rows.append(dict(id=c.id, station_id=int(j), route_ok=False, straight_m=round(float(sd[j])), **m))
            continue
        j, _, sn = best
        path = [sn]
        while path[-1] != cn:
            path.append(pred[path[-1]])
        s = st.loc[j]
        xs = [s.lon] + [lon[p] for p in path] + [c.lon]
        ys = [s.lat] + [lat[p] for p in path] + [c.lat]
        m = metrics(xs, ys)
        m["route"] = [[round(float(x), 5), round(float(y), 5)] for x, y in zip(xs, ys)][:: max(1, len(xs) // 120)] + [
            [round(float(c.lon), 5), round(float(c.lat), 5)]]
        rows.append(dict(id=c.id, station_id=int(j), route_ok=True,
                         straight_m=round(dist_m(s.lon, s.lat, c.lon, c.lat)), **m))
        print(f"{c.univ} {c.campus}: {s['name']} 経路{m['len_m']}m 上り{m['climb']}m 最大{m['grade_max']}%")
    df = pd.DataFrame(rows)
    df.to_parquet(INT / "slope.parquet")
    print("経路あり", int(df.route_ok.sum()), "/", len(df), " DEMタイル", len(list(TILE_DIR.glob("*.txt"))))


if __name__ == "__main__":
    main()
