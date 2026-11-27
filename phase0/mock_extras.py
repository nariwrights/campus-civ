"""フェーズ0 計測用：モックの背景（六角形ごとの店舗数）と繁華駅を作る

- 六角形：osaka-civ フェーズ0の H3解像度8セル（mockups/data/osaka_pop_h3r8.json）をそのまま流用し、
  OSM店舗・施設をセルごとに数えて足す（osaka-civ のファイルは改変せず、別ファイルに出す）
- 繁華駅（仮の式）：S12 の 2023年乗降客数（同名駅グループの合計）が 10万人/日 以上の駅のうち、キャンパスから最も近い駅
出力：mockups/data/cells_counts.js、mockups/data/campus_sample.js に hub を追記
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import h3
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
import sys  # noqa: E402

sys.path.insert(0, str(ROOT / "phase0"))
from campus_sample import osm  # noqa: E402

places = osm()
places["h3"] = [h3.latlng_to_cell(la, lo, 8) for la, lo in zip(places.lat, places.lon)]
GROUPS = {
    "meshi": ["飲食店", "ラーメン", "うどん・そば", "寿司", "和食", "中華", "カレー", "イタリアン", "焼肉・韓国", "粉もん",
              "カフェ", "ファストフード", "居酒屋・バー"],
    "yasu": ["ファストフード", "スーパー", "ドラッグストア", "100円ショップ"],
}
out = {}
for g, cats in GROUPS.items():
    s = places[places.cat.isin(cats)].groupby("h3").size()
    out[g] = {k: int(v) for k, v in s.items()}
js = ROOT / "mockups/data/cells_counts.js"
js.write_text("window.CELL_COUNTS=" + json.dumps(out, separators=(",", ":")) + ";\n", encoding="utf-8")
print({g: (len(v), sum(v.values())) for g, v in out.items()})

st = pd.read_csv(ROOT / "data/interim/stations_osaka.csv")
hub = st[st.p2023 >= 100_000].reset_index(drop=True)
print("繁華駅の候補（10万人/日以上）:", len(hub), "駅", ", ".join(hub.sort_values("p2023", ascending=False).name.head(30)))
f = ROOT / "mockups/data/campus_sample.js"
txt = f.read_text(encoding="utf-8")
data = json.loads(txt[len("window.CAMPUS_DATA = "):-2])
for c in data["campuses"]:
    d = np.hypot((hub.lon - c["lon"]) * 111320 * math.cos(math.radians(c["lat"])), (hub.lat - c["lat"]) * 110950)
    i = int(d.idxmin())
    c["hub"] = hub.loc[i, "name"]
    c["hub_dist"] = int(round(d.min()))
    c["hub_p2023"] = int(hub.loc[i, "p2023"])
data["hub_rule"] = "2023年乗降客数（同名駅グループ合計）10万人/日以上の駅のうち、キャンパスから直線で最も近い駅（仮）"
f.write_text("window.CAMPUS_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
