"""04 キャンパスの素点：レンズとバッジの材料になる実数（軒数・面積・距離・比率）をキャンパスごとに数える

分位化（0〜100）とレンズの式は 07_export（pipeline/lenses.py）。ここは数えるだけ。
- 店舗・施設は 03 の places。**学内（どこかのキャンパスの敷地の内側）は数えない**
- 半径は直線距離（500m＝徒歩圏、1km＝自転車圏）
- 駅：S12-24（2023年の乗降客数 S12_057）。同名で600m以内の駅を「駅グループ」にまとめる（phase0 と同じ）。
  さらに 500m 以内でつながる駅グループを「駅前の街」にまとめる（梅田・大阪・東梅田・西梅田 → 1つの街）
- 繁華駅（打ち上げ・推し活に使う）：式は hub_rule を参照
出力：data/interim/stations.parquet、towns.parquet、raw_scores.parquet
"""
from __future__ import annotations

import json
import math
import re
import sys
import zipfile
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import INT, RAW, dist_m  # noqa: E402

MESHI = ["飲食店", "ラーメン", "うどん・そば", "寿司", "和食", "中華", "カレー", "イタリアン", "焼肉・韓国", "粉もん",
         "カフェ", "ファストフード", "フードコート", "居酒屋・バー"]
YASU = ["ファストフード", "フードコート", "スーパー", "ドラッグストア", "100円ショップ"]
CAFE = ["カフェ", "図書館", "書店"]
HITORI = ["スーパー", "コンビニ", "コインランドリー", "病院", "診療所", "薬局", "ドラッグストア"]
ASOBI = ["カラオケ", "映画館", "ゲームセンター", "ボウリング", "ライブハウス", "居酒屋・バー"]
OSHI = ["映画館", "ライブハウス", "劇場", "スタジアム", "アニメ・ホビー", "カラオケ"]
NOT_BAITO = {"公園", "バス停", "交番・警察", "役所", "公民館", "図書館"}
# 深夜営業の店（夜の明るさ・マイレンズの材料）。営業時間の登録は対象業態で約3割しかないので、登録があればそれに従い、無ければ業態で決める
LATE_CATS = ["コンビニ", "居酒屋・バー", "カラオケ", "ネットカフェ", "ファストフード", "ラーメン", "銭湯・サウナ"]
LATE_DEFAULT = {"コンビニ", "居酒屋・バー", "カラオケ", "ネットカフェ"}
LATE_CHAINS = re.compile("すき家|松屋|吉野家|なか卯|Sukiya|Matsuya|Yoshinoya|Nakau", re.I)
LATE_OH = re.compile(r"24/7|00:00-24:00|-\s*(2[4-9]|0[0-5]):\d\d")
LATE_RULE = ("深夜営業の店＝学外のコンビニ・居酒屋・バー・カラオケ・ネットカフェ・ファストフード・ラーメン・銭湯サウナのうち、"
             "①OSM に営業時間があれば、24時間営業か0時を過ぎて開いている店だけ ②営業時間が無ければ、コンビニ・居酒屋・バー・カラオケ・"
             "ネットカフェは数え、ファストフード・ラーメンは深夜営業の多いチェーン（すき家・松屋・吉野家・なか卯）だけ数え、銭湯サウナは数えない。"
             "実際に開いているかは確かめていない（推定）")


def is_late(cat, oh, name, brand):
    if cat not in LATE_CATS:
        return False
    if isinstance(oh, str) and oh.strip():
        return bool(LATE_OH.search(oh))
    if cat in LATE_DEFAULT:
        return True
    if cat in ("ファストフード", "ラーメン"):
        return bool(LATE_CHAINS.search(f"{name or ''} {brand or ''}"))
    return False


HUB = dict(min_riders=20_000, min_food=40, km_per_digit=2.0, cap_m=15_000, link_m=500)
HUB_RULE = ("駅前の街（同名駅を600m、さらに駅どうしを500m以内でつないだまとまり）のうち、2023年の乗降客数の合計が"
            f"{HUB['min_riders']:,}人/日以上で、いずれかの駅から500m内に飲食店・居酒屋（学内を除く）が{HUB['min_food']}軒以上ある街を候補とする。"
            f"キャンパスから直線{HUB['cap_m']//1000}km以内の候補のうち「log10(乗降客数) − 距離km÷{HUB['km_per_digit']:g}」が最大の街"
            f"（距離が{HUB['km_per_digit']:g}km延びるごとに、乗降客数が10倍の街でないと選ばれない）。"
            f"{HUB['cap_m']//1000}km以内に候補が無いときは最も近い候補")


def xy(lon, lat, lon0, lat0):
    return (np.asarray(lon) - lon0) * 111320 * math.cos(math.radians(lat0)), (np.asarray(lat) - lat0) * 110950


def stations():
    s = gpd.read_file(RAW / "ksj/S12-24_GML/UTF-8/S12-24_NumberOfPassengers.geojson")
    pref = gpd.read_file(RAW / "ksj/N03-20250101_27_GML/N03-20250101_27.geojson").union_all().buffer(0.03)
    s["mid"] = s.to_crs(6674).geometry.interpolate(0.5, normalized=True).to_crs(4326)  # 路線の中点
    s = s[s["mid"].within(pref)].copy()
    raw = pd.DataFrame(dict(name=s.S12_001.values, operator=s.S12_002.values, line=s.S12_003.values,
                            lon=s["mid"].x.values, lat=s["mid"].y.values,
                            p2023=pd.to_numeric(s.S12_057, errors="coerce").values,
                            dup=s.S12_054.astype(str).values))
    gid, g = [-1] * len(raw), 0
    for i in range(len(raw)):
        if gid[i] >= 0:
            continue
        gid[i] = g
        for j in range(i + 1, len(raw)):
            if gid[j] < 0 and raw.name[j] == raw.name[i] and dist_m(raw.lon[i], raw.lat[i], raw.lon[j], raw.lat[j]) < 600:
                gid[j] = g
        g += 1
    raw["gid"] = gid
    ok = raw[raw.dup != "2"]
    grp = raw.groupby("gid").agg(name=("name", "first"), lon=("lon", "mean"), lat=("lat", "mean"),
                                 lines=("line", "nunique"), operators=("operator", "nunique"))
    grp["p2023"] = ok.groupby("gid").p2023.sum().reindex(grp.index).fillna(0)
    grp["line_names"] = raw.groupby("gid").apply(lambda d: "・".join(sorted(set(d.operator + " " + d.line))))
    # 駅前の街：500m 以内の駅グループを単連結でまとめる
    town = list(range(len(grp)))

    def find(i):
        while town[i] != i:
            town[i] = town[town[i]]
            i = town[i]
        return i
    L = grp.reset_index(drop=True)
    for i in range(len(L)):
        dx, dy = xy(L.lon, L.lat, L.lon[i], L.lat[i])
        for j in np.where(np.hypot(dx, dy) < HUB["link_m"])[0]:
            if j > i:
                town[find(i)] = find(j)
    grp["town"] = [find(i) for i in range(len(L))]
    return grp.reset_index(drop=True)


def towns(st, places):
    """駅前の街。中心＝乗降客数が最大の駅。店の数は「いずれかの駅から r 以内」（和集合）"""
    p = places[places.in_campus.isna()]
    src = {"food500": (p[p.cat.isin(MESHI)], 500), "izakaya500": (p[p.cat == "居酒屋・バー"], 500),
           "oshi800": (p[p.cat.isin(OSHI)], 800)}
    rows = []
    for tid, d in st.groupby("town"):
        d = d.sort_values("p2023", ascending=False)
        r = dict(town=tid, name=d.name.iloc[0], names="・".join(d.name.unique()[:4]),
                 lon=d.lon.iloc[0], lat=d.lat.iloc[0], riders=d.p2023.sum())
        for col, (q, rad) in src.items():
            hit = np.zeros(len(q), bool)
            for x, y in zip(d.lon, d.lat):
                hit |= np.hypot(*xy(q.lon, q.lat, x, y)) <= rad
            r[col] = int(hit.sum())
        rows.append(r)
    return pd.DataFrame(rows)


def hub_of(c, t):
    cand = t[(t.riders >= HUB["min_riders"]) & (t.food500 >= HUB["min_food"])].copy()
    cand["d"] = np.hypot(*xy(cand.lon, cand.lat, c.lon, c.lat))
    near = cand[cand.d <= HUB["cap_m"]]
    if near.empty:
        return cand.loc[cand.d.idxmin()]
    w = np.log10(near.riders) - near.d / 1000 / HUB["km_per_digit"]
    return near.loc[w.idxmax()]


def mesh500_center(code: str):
    p, u, q, v, r, w, m = int(code[:2]), int(code[2:4]), int(code[4]), int(code[5]), int(code[6]), int(code[7]), int(code[8])
    lat = p / 1.5 + q * 5 / 60 + r * 30 / 3600 + (7.5 if m in (1, 2) else 22.5) / 3600
    lon = u + 100 + v * 7.5 / 60 + w * 45 / 3600 + (11.25 if m in (1, 3) else 33.75) / 3600
    return lon, lat


def mesh500():
    frames = []
    for f in sorted((RAW / "estat").glob("T001141_*/*.txt")):
        t = pd.read_csv(f, encoding="cp932", skiprows=[1], dtype=str)
        frames.append(t)
    t = pd.concat(frames)
    num = lambda c: pd.to_numeric(t[c], errors="coerce").fillna(0)  # noqa: E731  秘匿（*）は0
    out = pd.DataFrame(dict(code=t.KEY_CODE, pop=num("T001141001"), hh=num("T001141034"),
                            single20=num("T001141048")))
    ll = out.code.map(mesh500_center)
    out["lon"], out["lat"] = [a for a, _ in ll], [b for _, b in ll]
    return out


def age_points():
    t = pd.read_csv(next((RAW / "estat/T001082_27").glob("*.txt")), encoding="cp932", skiprows=[1], dtype=str)
    t = t[t.HYOSYO.isin(["2", "3", "4"])]
    num = lambda c: pd.to_numeric(t[c], errors="coerce")  # noqa: E731
    t["tot"] = num("T001082001")
    t["a20"] = num("T001082006") + num("T001082007")
    b = gpd.read_file(RAW / "estat/boundary_27/r2ka27.shp").to_crs(4326)
    b["KEY_CODE"] = b.KEY_CODE.astype(str)
    b["c"] = b.geometry.representative_point()
    m = b[["KEY_CODE", "c"]].merge(t[["KEY_CODE", "tot", "a20"]], on="KEY_CODE").dropna(subset=["tot", "a20"])
    return pd.DataFrame(dict(lon=m.c.x, lat=m.c.y, tot=m.tot, a20=m.a20))


def jinryu_2019():
    """人流 1kmメッシュ 2019年 平日の月平均（昼・深夜）。夜の明るさは保留レンズ（式見直しの検討材料としてだけ出す）"""
    frames = []
    for z in sorted((RAW / "jinryu/m/27/2019").glob("*/monthly_mdp_mesh1km.csv.zip")):
        with zipfile.ZipFile(z) as zf, zf.open(zf.namelist()[0]) as f:
            frames.append(pd.read_csv(f, dtype={"mesh1kmid": str}))
    j = pd.concat(frames)
    g = j[j.dayflag == 1].groupby(["mesh1kmid", "timezone"]).population.mean().unstack()
    g.columns = ["day", "night", "all"]
    return g


def mesh1(lon, lat):
    p = int(lat * 1.5); u = int(lon - 100)  # noqa: E702
    q = int((lat * 1.5 - p) * 8); v = int((lon - 100 - u) * 8)  # noqa: E702
    r = int(((lat * 1.5 - p) * 8 - q) * 10); w = int(((lon - 100 - u) * 8 - v) * 10)  # noqa: E702
    return f"{p}{u}{q}{v}{r}{w}"


def area_ha(areas, kind, lon, lat, r=1000):
    """半径 r の円に入る面の面積（ha）。平面直角座標 VI系で計算"""
    a = areas[areas.kind == kind]
    disc = gpd.GeoSeries([shapely.Point(lon, lat)], crs=4326).to_crs(6674).buffer(r, 64).iloc[0]
    sub = a.to_crs(6674)
    sub = sub[sub.intersects(disc)]
    if sub.empty:
        return 0.0
    return round(float(sub.geometry.union_all().intersection(disc).area / 1e4), 2)


def main():
    cps = pd.read_parquet(INT / "campuses.parquet")
    places = pd.read_parquet(INT / "places.parquet")
    areas = gpd.read_parquet(INT / "areas.parquet")
    st = stations()
    st.to_parquet(INT / "stations.parquet")
    tw = towns(st, places)
    tw.to_parquet(INT / "towns.parquet")
    print("駅グループ", len(st), " 駅前の街", len(tw))
    out_p = places[places.in_campus.isna()].copy()
    out_p["late"] = [is_late(c, o, n, b) for c, o, n, b in zip(out_p.cat, out_p.opening_hours, out_p.name, out_p.brand)]
    px, py = out_p.lon.values, out_p.lat.values
    ms, ages, jr = mesh500(), age_points(), jinryu_2019()
    ms["m1"] = ms.code.str[:8]
    res1k = ms.groupby("m1")["pop"].sum()
    allc = cps
    # 特定の駅（帰省・就活のバッジ用）：S12 の駅グループから名前で引く
    def town_of(name):
        g = st[st.name == name].sort_values("p2023", ascending=False).iloc[0]
        return g.lon, g.lat
    fixed = {k: town_of(v) for k, v in dict(shin_osaka="新大阪", umeda="大阪", namba="難波", kix="関西空港",
                                            itami="大阪空港").items()}
    rows = []
    for _, c in cps.iterrows():
        dx, dy = xy(px, py, c.lon, c.lat)
        dd = np.hypot(dx, dy)
        p5, p10 = out_p[dd <= 500], out_p[dd <= 1000]
        c5, c10 = p5.cat.value_counts(), p10.cat.value_counts()
        meshi = p5[p5.cat.isin(MESHI)]
        gen = meshi.cat.value_counts()
        r = dict(id=c.id)
        r["c500"] = json.dumps({k: int(v) for k, v in c5.items()}, ensure_ascii=False)
        r["c1000"] = json.dumps({k: int(v) for k, v in c10.items()}, ensure_ascii=False)
        r["in_campus_n"] = int(((places.in_campus == c.id)).sum())
        r["meshi_n"] = len(meshi)
        r["meshi_genres"] = len(gen)
        r["meshi_div"] = round(1 - ((gen / gen.sum()) ** 2).sum(), 3) if len(meshi) >= 5 else 0.0
        r["yasu_n"] = int(sum(c5.get(k, 0) for k in YASU))
        r["cafe_n"] = int(sum(c5.get(k, 0) for k in CAFE))
        r["baito_n"] = int(p10[~p10.cat.isin(NOT_BAITO)].shape[0])
        sd = np.hypot(*xy(st.lon, st.lat, c.lon, c.lat))
        r["riders_1km"] = int(st.p2023[sd <= 1000].sum())
        r["hitori_n"] = int(sum(c10.get(k, 0) for k in HITORI))
        r["asobi_n"] = int(sum(c10.get(k, 0) for k in ASOBI))
        r["asobi_types"] = int(sum(1 for k in ASOBI if c10.get(k, 0) > 0))
        # 20代：小地域（町丁・字）の代表点が1km内
        ad = np.hypot(*xy(ages.lon, ages.lat, c.lon, c.lat))
        a = ages[ad <= 1000]
        r["pop1k"] = int(a.tot.sum())
        r["r20s"] = round(float(a.a20.sum() / a.tot.sum() * 100), 1) if a.tot.sum() > 0 else None
        md = np.hypot(*xy(ms.lon, ms.lat, c.lon, c.lat))
        m = ms[md <= 1000]
        r["single20_share"] = round(float(m.single20.sum() / m.hh.sum() * 100), 1) if m.hh.sum() > 0 else None
        od = np.hypot(*xy(allc.lon, allc.lat, c.lon, c.lat))
        r["others2k"] = int(((od <= 2000) & (allc.univ != c.univ)).sum())
        r["park_ha"] = area_ha(areas, "公園", c.lon, c.lat)
        r["water_ha"] = area_ha(areas, "水辺", c.lon, c.lat)
        r["gym_n"] = int(c10.get("ジム", 0))
        r["bath_n"] = int(c10.get("銭湯・サウナ", 0))
        r["oshi_n"] = int(sum(c10.get(k, 0) for k in OSHI))
        r["oshi_types"] = int(sum(1 for k in OSHI if c10.get(k, 0) > 0))
        r["kinketsu_n"] = int(c10.get("図書館", 0) + c10.get("公民館", 0))
        h = hub_of(c, tw)
        hd = float(np.hypot(*xy([h.lon], [h.lat], c.lon, c.lat))[0])
        r.update(hub=h["name"], hub_names=h.names, hub_dist=round(hd), hub_riders=int(h.riders),
                 hub_food500=int(h.food500), hub_izakaya500=int(h.izakaya500), hub_oshi800=int(h.oshi800))
        r["oshi_hub"] = round(float(h.oshi800 * math.exp(-hd / 5000)), 2)
        # バッジ
        for k, (x, y) in fixed.items():
            r["to_" + k] = round(dist_m(c.lon, c.lat, x, y))
        bd = np.hypot(*xy(out_p.lon, out_p.lat, c.lon, c.lat))
        bus = out_p[(out_p.cat == "バス停") & (bd <= 300)]
        r["bus300"] = int(bus.name.fillna(bus.osm).nunique())
        for k in ["交番・警察", "役所", "病院"]:
            q = bd[(out_p.cat == k).values]
            r["near_" + {"交番・警察": "police", "役所": "townhall", "病院": "hospital"}[k]] = int(q.min()) if len(q) else None
        # 夜の明るさ（保留）：検討材料
        mm = mesh1(c.lon, c.lat)
        r["mesh1km"] = mm
        r["night_ratio_2019"] = round(float(jr.loc[mm, "night"] / jr.loc[mm, "day"]), 2) if mm in jr.index else None
        # 夜の明るさ（フェーズ2で作り直し）：案A 深夜の外来滞在、案B 深夜営業の店
        night = jr.loc[mm, "night"] if mm in jr.index else np.nan
        # 人流データは10人未満のメッシュを出力しないので、値が無いメッシュは0人とする
        r["night_outside"] = 0 if np.isnan(night) else round(float(max(0.0, night - res1k.get(mm, 0))))
        # マイレンズの材料：半径ごと（500m・1km）の量
        for R in (500, 1000):
            pr = out_p[dd <= R]
            r[f"late_{R}"] = int(pr.late.sum())
            r[f"baito_{R}"] = int((~pr.cat.isin(NOT_BAITO)).sum())
            r[f"riders_{R}"] = int(st.p2023[sd <= R].sum())
            r[f"stn_{R}"] = int((sd <= R).sum())
            bR = pr[pr.cat == "バス停"]
            r[f"bus_{R}"] = int(bR.name.fillna(bR.osm).nunique())
            a = ages[ad <= R]
            r[f"pop_{R}"] = int(a.tot.sum())
            r[f"r20s_{R}"] = round(float(a.a20.sum() / a.tot.sum() * 100), 1) if a.tot.sum() > 0 else None
            mR = ms[md <= R]
            r[f"single20_{R}"] = round(float(mR.single20.sum() / mR.hh.sum() * 100), 1) if mR.hh.sum() > 0 else None
            r[f"park_ha_{R}"] = r["park_ha"] if R == 1000 else area_ha(areas, "公園", c.lon, c.lat, R)
            r[f"water_ha_{R}"] = r["water_ha"] if R == 1000 else area_ha(areas, "水辺", c.lon, c.lat, R)
        rows.append(r)
    df = pd.DataFrame(rows)
    df.to_parquet(INT / "raw_scores.parquet")
    cp = cps.merge(df, on="id")
    print(cp[["univ", "campus", "meshi_n", "yasu_n", "in_campus_n", "park_ha", "r20s", "single20_share", "hub",
              "hub_dist", "hub_food500"]].to_string())


if __name__ == "__main__":
    main()
