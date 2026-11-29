// 本実装の確認用：ローカルの簡易サーバーで app/ を開き、1440×900・1024×768・375×812 で撮る（フェーズ2の画面）。
// 使い方: node app/shoot.cjs [出力フォルダ]（既定は app/shots）。ページのエラーも出す
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = __dirname, OUT = process.argv[2] || path.join(ROOT, "shots");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(b); });
}).listen(0);
const SEL = 70; // 関西大学 千里山キャンパス（campuses.json の id）
const SHOTS = [
  ["1440", 1440, 900, ""], ["1440-campus", 1440, 900, `#p=report&l=meshi&c=${SEL}`], ["1440-saka", 1440, 900, `#p=report&l=saka&c=29`],
  ["1440-find", 1440, 900, `#p=find&l=meshi`], ["1440-my", 1440, 900, `#p=my&l=my-p_setsuyaku&c=${SEL}&new=1`],
  ["1440-cmp", 1440, 900, `#p=cmp&l=meshi`], ["1440-help", 1440, 900, `#p=report&l=yoru&help=1`],
  ["1440-mylens", 1440, 900, `#p=report&l=my-p_hitori&c=${SEL}`],
  ["375", 375, 812, ""], ["375-find-zero", 375, 812, `#p=find&l=cafe`], ["375-map", 375, 812, `#p=map&l=meshi&c=${SEL}`],
  ["375-report", 375, 812, `#p=report&l=meshi&c=${SEL}`], ["375-saka", 375, 812, `#p=map&l=saka&c=29`],
  ["375-my", 375, 812, `#p=my&l=meshi`], ["375-my-new", 375, 812, `#p=my&l=meshi&new=1`],
  ["375-cmp", 375, 812, `#p=cmp&l=meshi`], ["375-help", 375, 812, `#p=find&l=meshi&help=1`], ["375-mylens-map", 375, 812, `#p=map&l=my-p_yoru&c=26`],
  ["1024", 1024, 768, `#p=report&l=kayoi&c=${SEL}`],
];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = srv.address().port;
  const b = await chromium.launch();
  for (const [name, w, h, hash] of SHOTS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1, hasTouch: w < 500, isMobile: w < 500 });
    await ctx.addInitScript(() => { try { localStorage.setItem("ccv-compare", JSON.stringify([70, 18, 29, 26, 41])); } catch (e) {} });
    const pg = await ctx.newPage();
    const errs = [];
    pg.on("pageerror", (e) => errs.push(e.message));
    pg.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    await pg.goto(`http://127.0.0.1:${port}/index.html${hash}`);
    await pg.waitForFunction(() => window.__ready, null, { timeout: 15000 }).catch(() => errs.push("not ready"));
    await pg.waitForTimeout(1200);
    const ow = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (ow > 0) errs.push("横にはみ出し " + ow + "px");
    await pg.screenshot({ path: path.join(OUT, name + ".png") });
    console.log(name, errs.length ? "ERR " + errs.join(" | ") : "ok");
    await ctx.close();
  }
  await b.close(); srv.close();
})();
