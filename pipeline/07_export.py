"""07 書き出し：app/data/ に campuses.json・places.json・cells.json の3本を書く

- campuses.json：78キャンパスの場所・全レンズの分位と内訳・バッジ5点・近くの店（最大8）・式・出典
- places.json：どこかのキャンパスから1km以内の店舗・施設（地図の輪の中の点、学内は区別して持つ）
- cells.json：六角形の盤（05）に、レンズごとの「六角形内の件数」と標高を足したもの
- lines.json：寄った地図に細く描く幹線道路・鉄道と駅（06 の出力、キャンパスから1.5km以内）＝フェーズ2
フェーズ2で足したもの：大学名の読み（univ_yomi.csv）、レンズごとの主な軒数（0軒の誤読対策）、一言要約、夜の明るさの新しい式
使い方：python3 -I pipeline/07_export.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import h3  # noqa: E402
from common import INT, OUT, RAW  # noqa: E402
from lenses import COUNT_OF, LENSES, compute  # noqa: E402

sc = __import__("04_campus_scores")
sl = __import__("06_slope")

NEAR_SKIP = {"バス停", "その他の店", "公園", "公民館"}
NOTICE = ("店舗・施設情報はOpenStreetMapの登録状況に基づきます。登録漏れや閉店済みの店舗が含まれる場合があります。"
          "このアプリはキャンパス周辺の生活環境を見る補助であり、大学の教育内容・入試難易度・就職実績は扱っていません")
SCOPE = "このアプリは大学の中身ではなく、周りの暮らしだけを見るものです"


def clean(o):
    """NaN・numpy の型を JSON に書ける形にする"""
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, np.ndarray)):
        return [clean(v) for v in o]
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return None if math.isnan(o) else float(o)
    if o is pd.NA or o is None:
        return None
    return o


def osm_date():
    return (RAW / "osm/timestamp.txt").read_text().strip()[:10]


def source_line(d):
    return (f"© OpenStreetMap contributors（ODbL 1.0、{d}時点）／国土数値情報「学校」P29（2023年）・「駅別乗降客数」S12（2023年）・"
            "「行政区域」N03（2025年）を加工（CC BY 4.0）／国土地理院 数値標高モデル DEM10B を加工／e-Stat「令和2年国勢調査」"
            "（総務省統計局）を加工／「全国の人流オープンデータ」（国土交通省、2019年）を加工（夜の明るさ・マイレンズの材料1つだけ）")


def sources(d):
    return [
        dict(k="OSM", text=f"© OpenStreetMap contributors（ODbL 1.0）、{d} 時点の抽出"),
        dict(k="学校", text="国土数値情報「学校データ」P29（2023年）を加工（CC BY 4.0）。補正は pipeline/campus_corrections.csv"),
        dict(k="駅", text="国土数値情報「駅別乗降客数」S12（2023年の値）を加工（CC BY 4.0）。乗降客数は事業者ごとの集計の目安"),
        dict(k="行政区域", text="国土数値情報「行政区域」N03（2025年）を加工（CC BY 4.0）"),
        dict(k="標高", text="国土地理院 数値標高モデル（DEM10B、地理院タイル）を加工"),
        dict(k="人口", text="政府統計の総合窓口（e-Stat）「令和2年国勢調査」小地域（年齢5歳階級）・500mメッシュ（人口及び世帯）を加工（総務省統計局）"),
        dict(k="人流", text="「全国の人流オープンデータ」（国土交通省）2019年・平日・深夜1〜4時の1kmメッシュ滞在人口を加工。夜の明るさ（30%分）と、マイレンズの材料「深夜に外から来ている人」だけに使う"),
        dict(k="読み", text="大学名の読みは各大学の名称の読みを手入力（pipeline/univ_yomi.csv）。五十音順の並びにだけ使う"),
    ]


def build_df():
    cps = pd.read_parquet(INT / "campuses.parquet")
    raw = pd.read_parquet(INT / "raw_scores.parquet")
    slope = pd.read_parquet(INT / "slope.parquet")
    st = pd.read_parquet(INT / "stations.parquet")
    df = cps.merge(raw, on="id").merge(slope, on="id")
    df["c500"] = df.c500.map(json.loads)
    df["c1000"] = df.c1000.map(json.loads)
    s = st.loc[df.station_id]
    df["station"] = s.name.values
    df["st_riders"] = s.p2023.values
    df["st_lines"] = s.lines.values
    df["st_line_names"] = s.line_names.values
    df["route_len"] = df.len_m
    return df, st


def near_list(places, c):
    p = places[places.in_campus.isna() & ~places.cat.isin(NEAR_SKIP) & places.name.notna()]
    d = np.hypot(*sc.xy(p.lon, p.lat, c.lon, c.lat))
    p = p.assign(d=d)[d <= 1000].sort_values("d").head(8)
    return [dict(name=n, cat=k, d=int(round(x))) for n, k, x in zip(p.name, p.cat, p.d)]


def fmt_n(v):
    return f"{int(v):,}"


def km(m):
    return f"{m/1000:.1f}km" if m >= 1000 else f"{int(round(m))}m"


def parts_of(L, c, kur):
    g5 = lambda ks: sum(c.c500.get(k, 0) for k in ks)  # noqa: E731
    g10 = lambda ks: sum(c.c1000.get(k, 0) for k in ks)  # noqa: E731
    i = L["id"]
    if i == "meshi":
        return [["500m内の飲食", f"{c.meshi_n}軒"], ["ジャンル", f"{c.meshi_genres}種"], ["多様度", f"{c.meshi_div:.2f}"]] + [
            [k, f"{c.c500.get(k, 0)}"] for k in L["cats"] if c.c500.get(k, 0)]
    if i == "yasu":
        return [[k, f"{c.c500.get(k, 0)}"] for k in L["cats"]]
    if i == "cafe":
        return [[k, f"{c.c500.get(k, 0)}"] for k in L["cats"]]
    if i == "baito":
        return [["1km内の店・施設", fmt_n(c.baito_n)], ["1km内の駅の乗降客数", fmt_n(c.riders_1km) + "人/日"]]
    if i == "hitori":
        return [[k, f"{c.c1000.get(k, 0)}"] for k in L["cats"]] + [
            ["20代の1人世帯の割合", "—" if pd.isna(c.single20_share) else f"{c.single20_share}%"]]
    if i == "asobi":
        return [[k, f"{c.c1000.get(k, 0)}"] for k in L["cats"]] + [["種類", f"{c.asobi_types}/6"]]
    if i == "kayoi":
        return [["道のり", km(c.route_len)], ["直線", km(c.straight_m)],
                ["乗降客数（目安）", fmt_n(c.st_riders) + "人/日"], ["路線", f"{c.st_lines}"], ["駅", c.station]]
    if i == "yoru":
        return [["500m内の深夜営業の店", f"{c.late_500}軒"], ["深夜に外から来ている人（1kmメッシュ）", "—" if pd.isna(c.night_outside) else f"{int(c.night_outside):,}人"],
                ["参考：1km内の深夜営業の店", f"{c.late_1000}軒"]]
    if i == "saka":
        return [["累積上り", f"{c.climb:.0f}m"], ["最大の上り勾配（100m）", f"{c.grade_max:.0f}%"],
                ["累積下り", f"{c.descent:.0f}m"], ["道のり", km(c.route_len)],
                ["計算", "道路に沿った経路" if c.route_ok else "直線での概算"]]
    if i == "gakusei":
        return [["2km内の他大学のキャンパス", f"{c.others2k}"], ["1km内の20代の割合", f"{c.r20s}%"],
                ["20代の1人世帯の割合", "—" if pd.isna(c.single20_share) else f"{c.single20_share}%"]]
    if i == "kuruma":
        return [[k, "◯" if v else "×"] for k, v in kur.items()]
    if i == "refresh":
        return [["公園の面積", f"{c.park_ha:.1f}ha"], ["水辺の面積", f"{c.water_ha:.1f}ha"], ["ジム", f"{c.gym_n}"],
                ["銭湯・サウナ", f"{c.bath_n}"]]
    if i == "oshi":
        return [[k, f"{c.c1000.get(k, 0)}"] for k in L["cats"]] + [[f"{c.hub}駅800m内の同じ施設", f"{c.hub_oshi800}"]]
    if i == "kinketsu":
        return [["図書館", f"{c.c1000.get('図書館', 0)}"], ["公民館", f"{c.c1000.get('公民館', 0)}"], ["公園の面積", f"{c.park_ha:.1f}ha"]]
    return []


def fact_of(L, c, kur):
    i = L["id"]
    g5 = lambda ks: sum(c.c500.get(k, 0) for k in ks)  # noqa: E731
    g10 = lambda ks: sum(c.c1000.get(k, 0) for k in ks)  # noqa: E731
    return {
        "meshi": f"500m内の飲食 {c.meshi_n}軒・{c.meshi_genres}ジャンル",
        "yasu": f"500m内 FF{g5(['ファストフード','フードコート'])}・スーパー{g5(['スーパー'])}・ドラッグ{g5(['ドラッグストア'])}・100円{g5(['100円ショップ'])}",
        "cafe": f"500m内 カフェ{g5(['カフェ'])}・図書館{g5(['図書館'])}・書店{g5(['書店'])}",
        "baito": f"1km内の店・施設 {fmt_n(c.baito_n)}・駅の乗降 {fmt_n(c.riders_1km)}人/日",
        "hitori": f"1km内 スーパー{g10(['スーパー'])}・コンビニ{g10(['コンビニ'])}・ランドリー{g10(['コインランドリー'])}・医療と薬{g10(['病院','診療所','薬局','ドラッグストア'])}",
        "asobi": f"1km内 {c.asobi_n}軒・{c.asobi_types}種類",
        "kayoi": f"{c.station}駅から道のり{km(c.route_len)}・{c.st_lines}路線",
        "yoru": f"500m内の深夜営業の店 {c.late_500}軒・深夜の外来 " + ("—" if pd.isna(c.night_outside) else f"{int(c.night_outside):,}人"),
        "saka": f"{c.station}駅から上り{c.climb:.0f}m・最大{c.grade_max:.0f}%" + ("" if c.route_ok else "（直線での概算）"),
        "gakusei": f"2km内の他大学 {c.others2k}・20代 {c.r20s}%",
        "kuruma": f"{sum(kur.values())}/5を満たす" + ("：" + "・".join(k for k, v in kur.items() if v) if any(kur.values()) else ""),
        "refresh": f"1km内 公園と水辺{c.park_ha + c.water_ha:.0f}ha・ジム{c.gym_n}・銭湯{c.bath_n}",
        "oshi": f"1km内 {c.oshi_n}か所・{c.hub}駅周辺 {c.hub_oshi800}",
        "kinketsu": f"1km内 図書館{c.c1000.get('図書館', 0)}・公民館{c.c1000.get('公民館', 0)}・公園{c.park_ha:.0f}ha",
    }[i]


def badges(c):
    return [
        dict(id="kisei", name="帰省しやすさ", text=f"新大阪 {km(c.to_shin_osaka)}・伊丹空港 {km(c.to_itami)}・関西空港 {km(c.to_kix)}",
             note="直線距離（大阪空港駅・関西空港駅まで）。高速バスは数えていない"),
        dict(id="shukatsu", name="就活出撃", text=f"梅田 {km(c.to_umeda)}・難波 {km(c.to_namba)}",
             note="直線距離（大阪駅・難波駅まで）。乗り換えは数えていない"),
        dict(id="ame", name="雨の日耐性", text=f"{c.station}駅から道のり {km(c.route_len)}・300m内のバス停 {c.bus300}か所",
             note="屋根のある道（アーケード・地下道）は数えていない"),
        dict(id="komatta", name="困ったとき",
             text="最寄りの病院 " + (km(c.near_hospital) if pd.notna(c.near_hospital) else "—") +
                  "・交番 " + (km(c.near_police) if pd.notna(c.near_police) else "—") +
                  "・役所 " + (km(c.near_townhall) if pd.notna(c.near_townhall) else "—"),
             note="学外の施設までの直線距離"),
        dict(id="uchiage", name="打ち上げ", text=f"繁華駅 {c.hub}（{km(c.hub_dist)}）・駅前500m内 飲食{c.hub_food500}・居酒屋{c.hub_izakaya500}",
             note="直線距離。繁華駅の式は「？」"),
    ]


def summary(c):
    """カードの一言要約。評価の言葉は使わず、数えた事実を2〜3つ並べる（閾値は「？」に書く）"""
    a = [f"500m内にごはん屋{c.meshi_n}軒" if c.meshi_n else "500m内にごはん屋の登録なし"]
    a.append("駅からほぼ平ら" if c.climb < 5 else f"駅から上り{c.climb:.0f}m")
    a.append(f"繁華駅の{c.hub}まで{km(c.hub_dist)}")
    return "・".join(a)


SUMMARY_RULE = ("一言要約は、500m内の飲食の軒数・最寄り駅からの累積上り（5m未満は「ほぼ平ら」）・繁華駅までの直線距離を並べたもの。"
                "「歩いて○分」は道のり÷80m（不動産の表示と同じ基準）を切り上げたもの")


def dem_cells(cells):
    """六角形の中心の標高（DEM10B zoom12、約40m格子）。坂道レンズの背景に使う"""
    import urllib.request
    z = 12
    tdir = RAW / "dem_tiles_z12"
    tdir.mkdir(parents=True, exist_ok=True)
    cache = {}
    out = []
    for c in cells:
        la, lo = h3.cell_to_latlng(c[0])
        n = 2 ** z * 256
        x = (lo + 180) / 360 * n
        s = math.sin(math.radians(la))
        y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
        key = (int(x // 256), int(y // 256))
        if key not in cache:
            f = tdir / f"{z}_{key[0]}_{key[1]}.txt"
            if not f.exists():
                try:
                    with urllib.request.urlopen(f"https://cyberjapandata.gsi.go.jp/xyz/dem/{z}/{key[0]}/{key[1]}.txt", timeout=60) as r:
                        f.write_bytes(r.read())
                except Exception:  # noqa: BLE001
                    f.write_text("")
            t = f.read_text().strip()
            cache[key] = None if not t else [r.split(",") for r in t.split("\n")]
        a = cache[key]
        v = None if a is None else a[int(y % 256)][int(x % 256)]
        out.append(None if v in (None, "e") else round(float(v)))
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    d = osm_date()
    df, st = build_df()
    yomi = pd.read_csv(Path(__file__).resolve().parent / "univ_yomi.csv").set_index("univ").yomi
    miss = sorted(set(df.univ) - set(yomi.index))
    if miss:
        raise SystemExit(f"univ_yomi.csv に読みが無い大学: {miss}")
    S = compute(df)
    kur = S.pop("_kuruma_detail")
    places = pd.read_parquet(INT / "places.parquet")
    lens_out = []
    for L in LENSES:
        sc_ = S[L["id"]]
        vals = [None if pd.isna(v) else int(v) for v in sc_]
        v = sorted(x for x in vals if x is not None)
        lens_out.append(dict(id=L["id"], no=L["no"], name=L["name"], group=L["group"], status=L.get("status", "正式"),
                             reverse=bool(L.get("reverse")), r=L["r"], formula=L["formula"],
                             median=v[len(v) // 2] if v else None,
                             cats=L["cats"], count=dict(zip(("col", "label", "unit"), COUNT_OF[L["id"]])) if L["id"] in COUNT_OF else None))
    import geopandas as gpd
    gr = gpd.read_parquet(INT / "grounds.parquet").set_index("osm")

    def ground_ring(osm):
        """敷地の外周（地図に細線で描く）。約5mで間引く"""
        if not isinstance(osm, str) or osm not in gr.index:
            return None
        g = gr.loc[osm].geometry.simplify(0.00005)
        polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g]
        return [[[round(x, 5), round(y, 5)] for x, y in pg.exterior.coords] for pg in polys if pg.area > 1e-8]

    camp = []
    for k, c in df.iterrows():
        kd = kur.loc[k].to_dict()
        camp.append(dict(
            id=int(c.id), univ=c.univ, yomi=yomi[c.univ], campus=c.campus, city=c.city, address=c.address,
            lon=round(c.lon, 5), lat=round(c.lat, 5), source=c.source,
            ground=dict(osm=c.ground, name=c.ground_name, ha=c.ground_ha, how=c.ground_how, ring=ground_ring(c.ground)),
            in_campus_n=int(c.in_campus_n),
            station=dict(name=c.station, lines=int(c.st_lines), line_names=c.st_line_names, riders=int(c.st_riders),
                         route_m=int(c.route_len), straight_m=int(c.straight_m), route_ok=bool(c.route_ok)),
            slope=dict(climb=c.climb, descent=c.descent, grade_max=c.grade_max, z_from=c.z_from, z_to=c.z_to,
                       profile=[list(x) for x in c.profile], route=[list(x) for x in c.route] if c.route is not None else None),
            hub=dict(name=c.hub, names=c.hub_names, dist=int(c.hub_dist), riders=int(c.hub_riders),
                     food500=int(c.hub_food500), izakaya500=int(c.hub_izakaya500)),
            scores={L["id"]: (None if pd.isna(S[L["id"]].iloc[k]) else int(S[L["id"]].iloc[k])) for L in LENSES},
            facts={L["id"]: fact_of(L, c, kd) for L in LENSES},
            parts={L["id"]: parts_of(L, c, kd) for L in LENSES},
            badges=badges(c), near=near_list(places, c), summary=summary(c), walk_min=int(math.ceil(c.route_len / 80)),
            n={k: int(c[v[0]]) for k, v in COUNT_OF.items()},
        ))
    meta = dict(generated=pd.Timestamp.now(tz="Asia/Tokyo").strftime("%Y-%m-%d"), osm_date=d, n=len(camp),
                scope=SCOPE, notice=NOTICE, sources=sources(d), source_line=source_line(d), hub_rule=sc.HUB_RULE,
                in_campus_rule="キャンパスの敷地（OSM amenity=university の面）の内側にある店舗・施設は「学内」とし、"
                               "すべてのレンズの数と「近くの店・施設」から外す。報告書には件数だけを出す。敷地の面がOSMに無いキャンパス"
                               "（高層ビル内など）は学内の判定をしていない",
                pct_rule="分位＝府内のキャンパスのうち、その値以下のキャンパスの割合（同値は平均順位）を0〜100にしたもの。順位ではない",
                corrections=pd.read_csv(Path(__file__).resolve().parent / "campus_corrections.csv", dtype=str).fillna("")
                [["action", "p29_name", "p29_campus", "new_univ", "new_campus", "reason", "evidence"]].to_dict("records"),
                late_rule=sc.LATE_RULE, summary_rule=SUMMARY_RULE,
                held=[dict(id="shuden", name="終電逃し耐性",
                           why="OSM の opening_hours の充足率が対象業態で29.0%しかなく、終電の時刻のデータも無い。営業時間で数えると登録の有無を測ってしまうため作らない。"
                               "マイレンズの「作れない軸」に代わりの材料を出している")])
    (OUT / "campuses.json").write_text(json.dumps(clean(dict(meta=meta, lenses=lens_out, campuses=camp)), ensure_ascii=False,
                                                  separators=(",", ":"), allow_nan=False))
    # places.json：どこかのキャンパスから1km以内
    keep = np.zeros(len(places), bool)
    for c in camp:
        keep |= np.hypot(*sc.xy(places.lon, places.lat, c["lon"], c["lat"])) <= 1050
    p = places[keep].reset_index(drop=True)
    cats = sorted(p.cat.unique())
    ci = {k: i for i, k in enumerate(cats)}
    late = [int(sc.is_late(k, o, n, b)) for k, o, n, b in zip(p.cat, p.opening_hours, p.name, p.brand)]
    rows = [[round(a, 5), round(b, 5), ci[k], (n if isinstance(n, str) else ""), (-1 if pd.isna(ic) else int(ic)), lt]
            for a, b, k, n, ic, lt in zip(p.lon, p.lat, p.cat, p.name, p.in_campus, late)]
    (OUT / "places.json").write_text(json.dumps(dict(
        meta=dict(osm_date=d, fields=["lon", "lat", "cat", "name", "in_campus(キャンパスid、-1=学外)", "late(深夜営業の店=1、式は campuses.json の meta.late_rule)"],
                  note="どこかのキャンパスから1km以内の店舗・施設（学内を含む。in_campus で区別）"),
        cats=cats, p=rows), ensure_ascii=False, separators=(",", ":")))
    # cells.json
    grid = json.loads((INT / "grid.json").read_text())
    idx = {c[0]: i for i, c in enumerate(grid["cells"])}
    allp = places[places.in_campus.isna()]
    hc = [h3.latlng_to_cell(la, lo, 8) for la, lo in zip(allp.lat, allp.lon)]
    allp = allp.assign(h3=hc)
    counts = {}
    for L in lens_out:
        cats_ = L["cats"]
        if cats_ == "BAITO":
            q = allp[~allp.cat.isin(sc.NOT_BAITO)]
        elif cats_ == "LATE":
            q = allp[[sc.is_late(k, o, n, b) for k, o, n, b in zip(allp.cat, allp.opening_hours, allp.name, allp.brand)]]
        elif cats_:
            q = allp[allp.cat.isin(cats_)]
        else:
            continue
        arr = [0] * len(grid["cells"])
        for h, n in q.groupby("h3").size().items():
            if h in idx:
                arr[idx[h]] = int(n)
        counts[L["id"]] = arr
    grid["counts"] = counts
    grid["elev"] = dem_cells(grid["cells"])
    grid["meta"]["counts"] = "レンズごとの六角形内の件数（学内を除く）。cells と同じ並び"
    grid["meta"]["elev"] = "六角形の中心の標高 m（国土地理院 DEM10B zoom12）"
    (OUT / "cells.json").write_text(json.dumps(grid, ensure_ascii=False, separators=(",", ":")))
    lines = json.loads((INT / "lines.json").read_text())
    stx = st[["name", "lon", "lat", "p2023"]]
    near_st = np.zeros(len(stx), bool)
    for c in camp:
        near_st |= np.hypot(*sc.xy(stx.lon, stx.lat, c["lon"], c["lat"])) <= 1500
    (OUT / "lines.json").write_text(json.dumps(dict(
        meta=dict(osm_date=d, note="寄った地図に細く描く線。どこかのキャンパスから1.5km以内。kind: hw=高速道路 major=国道・主要道 minor=県道など rail=鉄道",
                  stations="S12（2023年）の駅グループ。キャンパスから1.5km以内"),
        lines=lines, stations=[[r.name, round(r.lon, 5), round(r.lat, 5)] for r in stx[near_st].itertuples()]),
        ensure_ascii=False, separators=(",", ":")))
    for f in ["campuses.json", "places.json", "cells.json", "lines.json"]:
        print(f, f"{(OUT / f).stat().st_size / 1024:.0f}KB")
    print(len(camp), "campuses;", len(rows), "places;", len(grid["cells"]), "cells")
    print(pd.DataFrame({L["id"]: S[L["id"]] for L in LENSES}).assign(n=df.univ + df.campus).head(10).to_string())


if __name__ == "__main__":
    main()
