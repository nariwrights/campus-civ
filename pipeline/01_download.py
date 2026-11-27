"""01 取得：生データを data/raw/ に置く（git管理外）。出典・利用条件は SOURCES.md

使い方: python3 -I pipeline/01_download.py
DEM タイルは 06_slope が必要な分だけ取る。
"""
from __future__ import annotations

import hashlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import RAW, extract, fetch  # noqa: E402

KSJ = "https://nlftp.mlit.go.jp/ksj/gml/data"
ESTAT = "https://www.e-stat.go.jp/gis/statmap-search/data"
JINRYU = ("https://www.geospatial.jp/ckan/dataset/8fd79f08-00e6-4d14-9c89-e3bdca66af11/resource/"
          "1fdd4082-52ee-45ba-bc9b-3b65abea63eb/download/monthly_mdp_mesh1km_27.zip")
OSM = "https://download.openstreetmap.fr/extracts/asia/japan/kansai-latest.osm.pbf"

ITEMS = [
    # (url, 保存先, 展開先)
    (f"{KSJ}/P29/P29-23/P29-23_27_GML.zip", "ksj/P29-23_27_GML.zip", "ksj/P29-23_27"),
    (f"{KSJ}/S12/S12-24/S12-24_GML.zip", "ksj/S12-24_GML.zip", "ksj/S12-24_GML"),
    (f"{KSJ}/P13/P13-11/P13-11_27_GML.zip", "ksj/P13-11_27_GML.zip", "ksj/P13-11_27"),
    (f"{KSJ}/N03/N03-2025/N03-20250101_27_GML.zip", "ksj/N03-20250101_27_GML.zip", "ksj/N03-20250101_27_GML"),
    (f"{ESTAT}?statsId=T001082&code=27&downloadType=2", "estat/T001082_27.zip", "estat/T001082_27"),
    (f"{ESTAT}?dlserveyId=A002005212020&code=27&coordSys=1&format=shape&downloadType=5&datum=2000",
     "estat/boundary_27.zip", "estat/boundary_27"),
    # 500mメッシュ 人口（T001141）：六角形の背景（05_mesh_to_h3）。大阪府は1次メッシュ 5135・5235 にかかる
    (f"{ESTAT}?statsId=T001141&code=5135&downloadType=2", "estat/T001141_5135.zip", "estat/T001141_5135"),
    (f"{ESTAT}?statsId=T001141&code=5235&downloadType=2", "estat/T001141_5235.zip", "estat/T001141_5235"),
    # 隣の府県の行政区域：盤の外側を「陸」と「海」に塗り分けるだけに使う
    *[(f"{KSJ}/N03/N03-2025/N03-20250101_{p}_GML.zip", f"ksj/N03-20250101_{p}_GML.zip", f"ksj/N03-20250101_{p}_GML")
      for p in ("26", "28", "29", "30")],
    (JINRYU, "jinryu/monthly_mdp_mesh1km_27.zip", "jinryu/m"),
]


def main():
    for url, dest, to in ITEMS:
        z = fetch(url, RAW / dest)
        extract(z, RAW / to)
        print("ok", dest, f"{z.stat().st_size/1e6:.1f}MB")
    pbf = fetch(OSM, RAW / "osm/kansai.osm.pbf")
    md5 = fetch(OSM.replace("-latest", "") + ".md5", RAW / "osm/kansai.osm.pbf.md5").read_text().split()[0]
    h = hashlib.md5()
    with open(pbf, "rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""):
            h.update(b)
    print("osm md5", "一致" if h.hexdigest() == md5 else "不一致！", f"{pbf.stat().st_size/1e6:.0f}MB")
    import osmium  # 抽出時点を記録（画面の「OSM ○年○月○日」に使う）
    r = osmium.io.Reader(str(pbf), osmium.osm.osm_entity_bits.NOTHING)
    ts = r.header().get("osmosis_replication_timestamp")
    r.close()
    (RAW / "osm/timestamp.txt").write_text(ts + "\n")
    print("osm timestamp", ts)


if __name__ == "__main__":
    main()
