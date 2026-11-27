"""mockups/src/*.html の <script src="../..."> を中身で置き換え、mockups/ 直下に単一HTMLとして書き出す。
使い方: python3 -I mockups/build.py"""
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
for src in sorted((HERE / "src").glob("*.html")):
    html = src.read_text(encoding="utf-8")

    def inline(m):
        p = (src.parent / m.group(1)).resolve()
        return "<script>/* " + p.relative_to(HERE).as_posix() + " */\n" + p.read_text(encoding="utf-8").replace("</script", "<\\/script") + "\n</script>"

    out = re.sub(r'<script src="([^"]+)"></script>', inline, html)
    (HERE / src.name).write_text(out, encoding="utf-8")
    print(src.name, f"{len(out)/1024:.0f}KB")
