"""pipeline 共通：パス・距離・取得関数"""
from __future__ import annotations

import math
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data/raw"
INT = ROOT / "data/interim"
OUT = ROOT / "app/data"
OSM_DATE = "2026-11-27"  # download.openstreetmap.fr kansai 抽出の時点（01_download で記録した値に合わせる）


def fetch(url: str, dest: Path, tries: int = 5) -> Path:
    """url を dest に保存（既にあれば何もしない）。切断は指数バックオフで再試行"""
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "campus-civ-pipeline"})
            with urllib.request.urlopen(req, timeout=300) as r, open(tmp, "wb") as f:
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    f.write(b)
            tmp.rename(dest)
            return dest
        except Exception as e:  # noqa: BLE001
            print("  retry", i + 1, url, e)
            time.sleep(2 ** i)
    raise RuntimeError("download failed: " + url)


def extract(zp: Path, to: Path) -> Path:
    if not to.exists() or not any(to.iterdir()):
        to.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zp) as z:
            z.extractall(to)
    return to


def dist_m(lon1, lat1, lon2, lat2):
    R = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def dxy(lon, lat, lon0, lat0):
    """(lon0,lat0) を原点とした平面近似の m（numpy 配列可）"""
    return (lon - lon0) * 111320 * math.cos(math.radians(lat0)), (lat - lat0) * 110950
