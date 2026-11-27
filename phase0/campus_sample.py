"""フェーズ0 計測用：モック用にキャンパスごとの実測値を集計する（本実装の04_campus_scoresではない）

入力：P29-23（大学）、osm_osaka.parquet、stations_osaka.csv、DEMタイル、e-Stat 小地域（T001082＋境界）、
      人流 1kmメッシュ（2019年 平日 昼/深夜）
出力：mockups/data/campus_sample.js（window.CAMPUS_DATA = {...}）、data/interim/campus_sample.csv

※キャンパス一覧の補正（手作業・モック限り）：
  - P29-23 は 2023年時点で「大阪市立大学」「大阪府立大学」の各キャンパスを旧大学名で収録し、
    「大阪公立大学」は1点（本部）だけ。モックでは旧大学のキャンパス点を「大阪公立大学 ○○キャンパス」と表示する
  - 社会人向けサテライト・研究拠点（上智 大阪サテライト、関西学院 大阪梅田、総合研究大学院大学、関西大学 南千里国際プラザ／吹田みらい）と
    本部1点（大阪公立大学）は除外する（学部生が4年間通う場所ではないため）。本実装では除外条件を式で決める
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "phase0"))
from dem_stations import dist_m, profile  # noqa: E402

RAW = ROOT / "data/raw"
INT = ROOT / "data/interim"

EXCLUDE = {("上智大学", "大阪サテライトキャンパス"), ("関西学院大学", "大阪梅田キャンパス"),
           ("総合研究大学院大学", "人類文化研究コース"), ("関西大学", "南千里国際プラザ"),
           ("関西大学", "吹田みらいキャンパス")}
RENAME = {"大阪市立大学": "大阪公立大学", "大阪府立大学": "大阪公立大学"}


def campuses():
    p = gpd.read_file(RAW / "ksj/P29-23_27/P29-23_27.geojson")
    u = p[p.P29_003 == "16007"].copy()
    u = u[~u.apply(lambda r: (r.P29_004, r.P29_009) in EXCLUDE, axis=1)]
    u = u[u.P29_004 != "大阪公立大学"]
    u["univ"] = u.P29_004.replace(RENAME)
    u["campus"] = u.P29_009.fillna("")
    u["lon"], u["lat"] = u.geometry.x, u.geometry.y
    u["city"] = u.P29_005.str.replace("大阪府", "", regex=False).str.extract(r"^(.+?[市町村])")[0]
    # 堺市・大阪市は区まで
    u["city"] = u.P29_005.str.replace("大阪府", "", regex=False).str.extract(r"^(大阪市.+?区|堺市.+?区|.+?[市町村])")[0]
    u["renamed"] = u.P29_004 != u.univ
    return u[["P29_002", "univ", "campus", "city", "lon", "lat", "renamed"]].reset_index(drop=True)


def osm():
    d = pd.read_parquet(INT / "osm_osaka.parquet")
    d = d[d.in_osaka].copy()
    for c in ["amenity", "shop", "leisure", "cuisine", "name", "brand", "opening_hours"]:
        if c not in d:
            d[c] = None
    a, s, l = d.amenity.fillna(""), d.shop.fillna(""), d.leisure.fillna("")
    cu = d.cuisine.fillna("")
    cat = pd.Series("", index=d.index)
    cat[a == "restaurant"] = "飲食店"
    cat[(a == "restaurant") & cu.str.contains("ramen")] = "ラーメン"
    cat[(a == "restaurant") & cu.str.contains("udon|soba|noodle")] = "うどん・そば"
    cat[(a == "restaurant") & cu.str.contains("sushi")] = "寿司"
    cat[(a == "restaurant") & cu.str.contains("japanese")] = "和食"
    cat[(a == "restaurant") & cu.str.contains("chinese")] = "中華"
    cat[(a == "restaurant") & cu.str.contains("curry|indian")] = "カレー"
    cat[(a == "restaurant") & cu.str.contains("italian|pizza")] = "イタリアン"
    cat[(a == "restaurant") & cu.str.contains("yakiniku|korean|barbecue")] = "焼肉・韓国"
    cat[(a == "restaurant") & cu.str.contains("okonomiyaki|takoyaki")] = "粉もん"
    cat[a == "cafe"] = "カフェ"
    cat[a == "fast_food"] = "ファストフード"
    cat[a.isin(["bar", "pub"]) | cu.str.contains("izakaya")] = "居酒屋・バー"
    cat[s == "supermarket"] = "スーパー"
    cat[s == "convenience"] = "コンビニ"
    cat[s == "chemist"] = "ドラッグストア"
    cat[s == "variety_store"] = "100円ショップ"
    cat[s == "books"] = "書店"
    cat[s.isin(["laundry", "dry_cleaning"])] = "コインランドリー"
    cat[a == "library"] = "図書館"
    cat[a.isin(["hospital", "clinic", "doctors"])] = "病院・診療所"
    cat[a == "pharmacy"] = "薬局"
    cat[a == "karaoke_box"] = "カラオケ"
    cat[a == "cinema"] = "映画館"
    cat[l == "park"] = "公園"
    d["cat"] = cat
    return d[d.cat != ""].copy()


MESHI = ["飲食店", "ラーメン", "うどん・そば", "寿司", "和食", "中華", "カレー", "イタリアン",
         "焼肉・韓国", "粉もん", "カフェ", "ファストフード", "居酒屋・バー"]
YASU = ["ファストフード", "スーパー", "ドラッグストア", "100円ショップ"]


def age_points():
    t = pd.read_csv(next((RAW / "estat/T001082_27").glob("*.txt")), encoding="cp932",
                    skiprows=[1], dtype=str)
    t = t[t.HYOSYO.isin(["2", "3", "4"])]  # 町丁・字等
    num = lambda c: pd.to_numeric(t[c], errors="coerce")  # noqa: E731
    t["tot"] = num("T001082001")
    t["a20"] = num("T001082006") + num("T001082007")
    b = gpd.read_file(RAW / "estat/boundary_27/r2ka27.shp")
    b = b.to_crs(4326)
    b["KEY_CODE"] = b["KEY_CODE"].astype(str)
    b["c"] = b.geometry.representative_point()
    m = b[["KEY_CODE", "c"]].merge(t[["KEY_CODE", "tot", "a20"]], on="KEY_CODE", how="inner")
    m = m.dropna(subset=["tot"])
    m["lon"], m["lat"] = m.c.x, m.c.y
    return m[["lon", "lat", "tot", "a20"]]


def mesh1(lon, lat):
    p = int(lat * 1.5)
    u = int(lon - 100)
    q = int((lat * 1.5 - p) * 8)
    v = int((lon - 100 - u) * 8)
    r = int(((lat * 1.5 - p) * 8 - q) * 10)
    w = int(((lon - 100 - u) * 8 - v) * 10)
    return f"{p}{u}{q}{v}{r}{w}"


def jinryu():
    import zipfile
    frames = []
    for z in sorted((RAW / "jinryu/m/27/2019").glob("*/monthly_mdp_mesh1km.csv.zip")):
        with zipfile.ZipFile(z) as zf:
            with zf.open(zf.namelist()[0]) as f:
                frames.append(pd.read_csv(f, dtype={"mesh1kmid": str}))
    j = pd.concat(frames)
    j = j[j.dayflag == 1]  # 平日
    g = j.groupby(["mesh1kmid", "timezone"]).population.mean().unstack()
    g.columns = ["day", "night", "all"]
    return g


def pct(s):
    return (s.rank(pct=True, method="average") * 100).round(0)


def main():
    cps = campuses()
    places = osm()
    st = pd.read_csv(INT / "stations_osaka.csv")
    ages = age_points()
    jr = jinryu()
    ppx, ppy = places.lon.values, places.lat.values
    rows, near = [], {}
    for i, c in cps.iterrows():
        dx = (ppx - c.lon) * 111320 * math.cos(math.radians(c.lat))
        dy = (ppy - c.lat) * 110950
        dd = np.hypot(dx, dy)
        p5, p10 = places[dd <= 500], places[dd <= 1000]
        r = dict(id=i)
        cnt5 = p5.cat.value_counts()
        cnt10 = p10.cat.value_counts()
        meshi = p5[p5.cat.isin(MESHI)]
        r["meshi_n"] = int(len(meshi))
        gen = meshi.cat.value_counts()
        # ジャンル多様度：シンプソン指数（0〜1）。店が5軒未満は計算しない
        r["meshi_div"] = round(1 - ((gen / gen.sum()) ** 2).sum(), 3) if len(meshi) >= 5 else 0.0
        r["meshi_genres"] = {k: int(v) for k, v in gen.items()}
        r["yasu"] = {k: int(cnt5.get(k, 0)) for k in YASU}
        r["yasu_n"] = int(sum(r["yasu"].values()))
        r["c500"] = {k: int(v) for k, v in cnt5.items()}
        r["c1000"] = {k: int(v) for k, v in cnt10.items()}
        # 最寄り駅
        sd = np.hypot((st.lon - c.lon) * 111320 * math.cos(math.radians(c.lat)), (st.lat - c.lat) * 110950)
        s = st.loc[sd.idxmin()]
        dist, zs, gmax = profile(s.lon, s.lat, c.lon, c.lat)
        r.update(station=s["name"], st_dist=int(round(dist)), st_p2023=int(s.p2023) if not np.isnan(s.p2023) else None,
                 st_lines=int(s.lines), z_st=round(float(zs[0]), 1), z_cp=round(float(zs[-1]), 1),
                 dz=round(float(zs[-1] - zs[0]), 1), climb=round(float(np.nansum(np.clip(np.diff(zs), 0, None))), 1),
                 grade=round(float(gmax), 1) if not np.isnan(gmax) else None,
                 profile=[round(float(z), 1) for z in zs[:: max(1, len(zs) // 40)]])
        # 20代比率（半径1km内の町丁・字の代表点）
        ad = np.hypot((ages.lon - c.lon) * 111320 * math.cos(math.radians(c.lat)), (ages.lat - c.lat) * 110950)
        a = ages[ad <= 1000]
        r["pop1k"] = int(a.tot.sum())
        r["r20s"] = round(float(a.a20.sum() / a.tot.sum() * 100), 1) if a.tot.sum() > 0 else None
        # 人流（2019年 平日 月平均の年平均）：深夜/昼
        m = mesh1(c.lon, c.lat)
        if m in jr.index:
            r["night_ratio"] = round(float(jr.loc[m, "night"] / jr.loc[m, "day"]), 2)
            r["day_pop"] = int(jr.loc[m, "day"])
        else:
            r["night_ratio"], r["day_pop"] = None, None
        r["mesh1km"] = m
        # 半径2km以内の他大学キャンパス
        od = np.hypot((cps.lon - c.lon) * 111320 * math.cos(math.radians(c.lat)), (cps.lat - c.lat) * 110950)
        r["others2k"] = int(((od <= 2000) & (cps.univ != c.univ)).sum())
        rows.append(r)
        # 近くの店（めし・安く済むのカテゴリ、距離順8件）
        q = places[(dd <= 1000) & places.cat.isin(MESHI + YASU) & places.name.notna()].copy()
        q["d"] = dd[(dd <= 1000) & places.cat.isin(MESHI + YASU).values & places.name.notna().values]
        q = q.sort_values("d").head(8)
        near[i] = [dict(name=n, cat=k, d=int(round(x))) for n, k, x in zip(q.name, q.cat, q.d)]
    df = pd.concat([cps, pd.DataFrame(rows).drop(columns="id")], axis=1)
    # レンズ1 めし：0.7×（500m内の飲食店数の分位）＋0.3×（ジャンル多様度の分位）
    df["meshi_score"] = (0.7 * pct(df.meshi_n) + 0.3 * pct(df.meshi_div)).round(0)
    # レンズ2 安く済む：500m内のファストフード・スーパー・ドラッグストア・100円ショップ合計の分位
    df["yasu_score"] = pct(df.yasu_n)
    # レンズ10 坂道：駅→キャンパスの累積上り（直線・20m刻み）の分位（高いほどしんどい）
    df["saka_score"] = pct(df.climb)
    df["r20_score"] = pct(df.r20s.fillna(df.r20s.median()))
    df["night_score"] = pct(df.night_ratio.fillna(df.night_ratio.median()))
    df.drop(columns=["profile", "c500", "c1000", "meshi_genres", "yasu"]).to_csv(INT / "campus_sample.csv", index=False)
    out = dict(
        generated="2026-11-27",
        note="フェーズ0の実測値（モック用）。式は仮。",
        campuses=json.loads(df.to_json(orient="records", force_ascii=False)),
        near={str(k): v for k, v in near.items()},
    )
    (ROOT / "mockups/data").mkdir(parents=True, exist_ok=True)
    (ROOT / "mockups/data/campus_sample.js").write_text(
        "window.CAMPUS_DATA = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(len(df), "campuses")
    print(df[["univ", "campus", "city", "meshi_n", "meshi_div", "meshi_score", "yasu_n", "station", "st_dist",
              "climb", "r20s", "night_ratio", "others2k"]].sort_values("meshi_n").to_string())


if __name__ == "__main__":
    main()
