// フェーズ2モックの撮影：node mockups/phase2/shoot.cjs → mockups/phase2/shots/{案}-{画面}.png（375×812）
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "../.."), OUT = path.join(__dirname, "shots");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": T[path.extname(f)] || "application/octet-stream" }); r.end(b); }); }).listen(0);
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  for (const p of ["p-jikokuhyo", "z-zine", "s-shireishitsu"]) for (const s of ["cards", "build", "cant"]) {
    const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage(); const errs = [];
    pg.on("pageerror", (e) => errs.push(e.message));
    await pg.goto(`http://127.0.0.1:${srv.address().port}/mockups/phase2/${p}.html?s=${s}`);
    await pg.waitForFunction(() => window.__ready, null, { timeout: 15000 }).catch(() => errs.push("not ready"));
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: path.join(OUT, `${p}-${s}.png`) });
    console.log(p, s, errs.join(" | ") || "ok"); await ctx.close();
  }
  await b.close(); srv.close();
})();
