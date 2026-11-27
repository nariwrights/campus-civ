#!/usr/bin/env bash
# 生データ（data/raw/）から app/data/ の3本の JSON を作り直す。01 は取得済みなら何もしない
set -euo pipefail
cd "$(dirname "$0")/.."
for s in 01_download 02_campuses 03_places 04_campus_scores 05_mesh_to_h3 06_slope 07_export; do
  echo "== $s"
  python3 -I "pipeline/$s.py"
done
