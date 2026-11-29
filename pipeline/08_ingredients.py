"""08 マイレンズの材料：キャンパス×材料×範囲（500m・1km）の数を app/data/ingredients.json に書く（フェーズ2）

材料の定義・作れない軸・初期プリセットは ingredients.py。計算（分位と重み）はブラウザ内（app/lib/mylens.js）。
並びは campuses.json と同じ（キャンパス id 順）。値が無いとき（20代の割合が出せない等）は null で、分位では府内の中央値として扱う。
使い方：python3 -I pipeline/08_ingredients.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import OUT  # noqa: E402
from ingredients import CANNOT, INGREDIENTS, PRESETS  # noqa: E402

ex = __import__("07_export")
sc = __import__("04_campus_scores")
RADII = (500, 1000)


def value(df, ing, R):
    kind, arg = ing["src"]
    if kind == "cats":
        col = df.c500 if R == 500 else df.c1000
        return col.map(lambda d: sum(d.get(k, 0) for k in arg))
    if kind == "col":
        return df[arg.format(R=R)]
    return df[arg]


def num(v):
    if pd.isna(v):
        return None
    f = float(v)
    return int(f) if f.is_integer() else round(f, 2)


def main():
    df, _ = ex.build_df()
    df = df.sort_values("id").reset_index(drop=True)
    ids = {i["id"] for i in INGREDIENTS}
    for x in CANNOT + PRESETS:
        for it in x.get("alt", []) + x.get("items", []):
            assert it["id"] in ids, ("材料が定義に無い", it["id"])
    out, vals = [], {}
    for ing in INGREDIENTS:
        fixed = ing["src"][0] == "fix"
        note = ing.get("note", "")
        if note == "LATE_RULE":
            note = sc.LATE_RULE
        cats = ing["src"][1] if ing["src"][0] == "cats" else None
        out.append(dict(id=ing["id"], name=ing["name"], rev=ing.get("rev", ing["name"] + "の少なさ"), group=ing["group"],
                        unit=ing["unit"], dir=ing.get("dir", 1), fixed=fixed, count=ing["src"][0] == "cats",
                        cats=cats, note=note))
        if fixed:
            vals[ing["id"]] = {"fix": [num(v) for v in value(df, ing, None)]}
        else:
            vals[ing["id"]] = {str(R): [num(v) for v in value(df, ing, R)] for R in RADII}
    meta = dict(
        generated=pd.Timestamp.now(tz="Asia/Tokyo").strftime("%Y-%m-%d"), n=len(df), ids=[int(i) for i in df.id],
        rule=("マイレンズ＝Σ(重み×分位(材料))÷Σ重み を整数に丸めたもの。重みは1〜3。分位は既存のレンズと同じ"
              "（府内のキャンパスのうち、その値以下の割合。同値は平均順位。0〜100）。少ないほど高い材料は、値の符号を逆にしてから分位にする。"
              "値が無いキャンパス（人口の少ない地域で20代の割合が出せない等）は、その材料だけ府内の中央値として扱う。"
              "店・施設の数はどれも学外のもの（学内は数えない）。総合点・総合順位は作らない"),
        radii=list(RADII), max_items=5, weights={"1": "すこし", "2": "わりと", "3": "とても"},
        wish_rule="軸の名前だけを書いた場合は計算しません。要望としてこの端末に記録されるだけです",
    )
    (OUT / "ingredients.json").write_text(json.dumps(dict(meta=meta, ingredients=out, values=vals, cannot=CANNOT, presets=PRESETS),
                                                     ensure_ascii=False, separators=(",", ":"), allow_nan=False))
    print("ingredients.json", f"{(OUT / 'ingredients.json').stat().st_size / 1024:.0f}KB", len(out), "材料")
    z = {i["id"]: sum(1 for v in vals[i["id"]].get("500", vals[i["id"]].get("fix")) if v == 0) for i in out}
    print("500m（固定は値）で0のキャンパス数", z)


if __name__ == "__main__":
    main()
