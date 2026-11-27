"""検討用（01〜07 の外）：保留レンズ「夜の明るさ」の作り直し案を、78キャンパスで試算して比べる

案A 深夜の外来滞在：人流（2019年・平日・深夜1〜4時の滞在人口）−常住人口（2020年国勢調査、同じ1kmメッシュ）。
                   深夜に「住んでいない人」がどれだけいるか。マイナスは0にする
案B 夜に開いていそうな業態の密度：500m内のコンビニ・居酒屋・バー・カラオケ・ファストフード・ネットカフェ・銭湯サウナ（学内を除く）。
                   opening_hours（充足率が低い）ではなく業態で数える
案C 旧式（フェーズ0）：深夜÷昼
出力：data/interim/yoru_candidates.csv と標準出力
使い方：python3 -I pipeline/x_yoru_candidates.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import INT  # noqa: E402

sc = __import__("04_campus_scores")
LATE = ["コンビニ", "居酒屋・バー", "カラオケ", "ファストフード", "銭湯・サウナ"]


def main():
    cps = pd.read_parquet(INT / "campuses.parquet")
    places = pd.read_parquet(INT / "places.parquet")
    p = places[places.in_campus.isna()]
    jr = sc.jinryu_2019()
    ms = sc.mesh500()
    ms["m1"] = ms.code.str[:8]
    res = ms.groupby("m1")["pop"].sum()
    rows = []
    for _, c in cps.iterrows():
        m = sc.mesh1(c.lon, c.lat)
        night = jr.loc[m, "night"] if m in jr.index else np.nan
        day = jr.loc[m, "day"] if m in jr.index else np.nan
        d = np.hypot(*sc.xy(p.lon, p.lat, c.lon, c.lat))
        late = int(((d <= 500) & p.cat.isin(LATE)).sum())
        rows.append(dict(univ=c.univ, campus=c.campus, night=night, day=day, resident=res.get(m, 0),
                         A_outside_night=max(0.0, night - res.get(m, 0)) if not np.isnan(night) else np.nan,
                         B_late_types=late, C_ratio=night / day if day else np.nan))
    df = pd.DataFrame(rows)
    df.to_csv(INT / "yoru_candidates.csv", index=False)
    print(df[["A_outside_night", "B_late_types", "C_ratio"]].corr(method="spearman").round(2).to_string())
    show = df.assign(n=df.univ + " " + df.campus)[["n", "night", "resident", "A_outside_night", "B_late_types", "C_ratio"]]
    print(show.sort_values("B_late_types", ascending=False).head(8).round(2).to_string())
    print(show.sort_values("B_late_types").head(6).round(2).to_string())
    print("案Aが0になるキャンパス", int((df.A_outside_night == 0).sum()), "/", len(df))


if __name__ == "__main__":
    main()
