// 375px でタップ操作の主な流れを通す：カード → 地図 → 報告書 → 比較 → マイレンズ作成 → 反映（地図・カード・比較）→ 作れない軸 → 要望
// 使い方：node app/tests/flow375.cjs [スクリーンショットの出力先]
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), OUT = process.argv[2];
const ML = require("../lib/mylens.js");
const ING = JSON.parse(fs.readFileSync(path.join(ROOT, "data/ingredients.json")));
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html")); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": T[path.extname(f)] || "application/octet-stream" }); r.end(b); }); }).listen(0);
let fail = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? "ok  " : "NG  ") + m); if (!c) fail++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("pageerror", (e) => errs.push(e.message));
  pg.on("dialog", (d) => d.accept());
  const shot = async (name) => OUT && pg.screenshot({ path: path.join(OUT, name + ".png") });
  const hash = () => pg.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.slice(1))));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.waitForFunction(() => window.__ready);
  ok((await hash()).p === "find", "入口は「さがす」");
  ok((await pg.$$("#cards .card")).length === 78, "カードが78枚");
  const ow = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(ow <= 0, "横にはみ出さない");
  // 1 検索
  await pg.tap("#q"); await pg.keyboard.type("かんさいだいがく");
  await pg.waitForTimeout(150);
  const found = await pg.$$eval("#cards .card h3", (h) => h.map((x) => x.textContent));
  ok(found.length === 4 && found.every((x) => x === "関西大学"), `読み（ひらがな）で探す：「かんさいだいがく」→ 関西大学${found.length}件`);
  await pg.fill("#q", "関大前"); await pg.dispatchEvent("#q", "input");
  await pg.waitForTimeout(150);
  ok((await pg.$$("#cards .card")).length === 1, "駅名「関大前」で1件に絞れる");
  await shot("f1-find");
  // 2 カード → 地図
  await pg.tap('#cards [data-card="70"] [data-act=map]');
  await pg.waitForTimeout(500);
  let h = await hash();
  ok(h.p === "map" && h.c === "70", "「地図で見る」で地図タブ・関西大学 千里山が選ばれる");
  ok(await pg.isVisible("#carousel"), "地図の下にカードの横スワイプ");
  await shot("f2-map");
  // 横スワイプで隣のキャンパス
  await pg.evaluate(() => { const b = document.querySelector("#carousel"); b.scrollBy({ left: b.querySelector(".card").offsetWidth + 8 }); });
  await pg.waitForTimeout(700);
  h = await hash();
  ok(h.c !== "70", `横にめくると隣のキャンパスが選ばれる（c=${h.c}）`);
  // 地図の線（寄ると読む）
  await pg.waitForFunction(() => performance.getEntriesByType("resource").some((r) => r.name.includes("lines.json")), null, { timeout: 5000 }).catch(() => {});
  ok(await pg.evaluate(() => performance.getEntriesByType("resource").some((r) => r.name.includes("lines.json"))), "寄った地図で道路・鉄道の線（lines.json）を読む");
  // 3 報告書
  const cur = h.c;
  await pg.tap(`#carousel [data-card="${cur}"] [data-act=report]`);
  await pg.waitForTimeout(300);
  h = await hash();
  ok(h.p === "report" && (await pg.isVisible("#sheet .place h1")), "「詳しく見る」で報告書が全面に開く");
  ok(await pg.isVisible("#sheet .formula"), "報告書に式（内訳）がある");
  await shot("f3-report");
  await pg.tap("#tCmp");
  ok((await pg.textContent("#tabbar")).includes("1/6"), "報告書から比較に入れる（1/6）");
  await pg.tap("#tBack");
  await pg.waitForTimeout(300);
  ok((await hash()).p === "map", "「← 戻る」で地図タブに戻る");
  // 4 マイレンズを作る
  await pg.tap('#tabbar [data-page=my]');
  await pg.waitForTimeout(200);
  ok((await pg.$$(".mylist li")).length === 6, "最初から6つのプリセット（節約派〜勉強集中派）");
  await pg.tap("#myNew");
  await pg.fill("#bName", "テスト軸"); await pg.dispatchEvent("#bName", "input");
  await pg.tap('[data-add=super]'); await pg.tap('[data-add=flat]'); await pg.tap('[data-add=late]');
  await pg.tap('[data-w="0:3"]'); await pg.tap('[data-w="1:1"]'); await pg.tap('[data-rev="2"]');
  await pg.tap('[data-r="500"]');
  const fx = await pg.textContent(".fxbox p.mono");
  ok(fx === "(3×分位(500m内のスーパー)＋1×分位(坂の少なさ)＋2×分位(500m内の深夜営業の店の少なさ))÷6", "式がそのまま出る：" + fx);
  await shot("f4-build");
  await pg.tap("#bSave");
  await pg.waitForTimeout(300);
  h = await hash();
  const saved = await pg.evaluate(() => JSON.parse(localStorage.getItem("ccv-mylens")).find((x) => x.name === "テスト軸"));
  ok(!!saved && saved.items.length === 3 && saved.r === 500, "端末（localStorage）に保存");
  ok(h.p === "find" && h.l === "my-" + saved.id, "保存するとそのマイレンズが選ばれ、さがすに戻る");
  // 反映：カードの数字がブラウザ外の計算と一致
  const E = ML.Engine(ING), want = E.compute(saved).scores;
  await pg.fill("#q", ""); await pg.dispatchEvent("#q", "input"); await pg.waitForTimeout(150);
  const cardVals = await pg.$$eval("#cards .card", (cs) => cs.map((c) => [+c.dataset.card, c.querySelector("tr.on td.v").textContent.trim(), c.querySelector("tr.on td.l").textContent.trim()]));
  ok(cardVals.every(([, , l]) => l.includes("テスト軸")), "カードの1行目がマイレンズになる");
  const mism = cardVals.filter(([i, v]) => !(v === String(want[i]) || v.endsWith("軒") || v.endsWith("か所")));
  ok(mism.length === 0, `カードの数字＝計算の値（78枚、不一致${mism.length}）`);
  await shot("f5-find-mylens");
  // 地図・比較に反映
  await pg.tap('#tabbar [data-page=map]'); await pg.waitForTimeout(400);
  ok((await pg.textContent("#maphead")).includes("テスト軸"), "地図の見出しがマイレンズ");
  await pg.tap('#tabbar [data-page=cmp]'); await pg.waitForTimeout(200);
  ok((await pg.textContent("#pgCmp")).includes("テスト軸"), "比較表にマイレンズの行");
  await shot("f6-cmp");
  // 5 作れない軸 → 代わりの材料で作る
  await pg.tap('#tabbar [data-page=my]'); await pg.waitForTimeout(200);
  ok((await pg.$$(".clist li")).length === ING.cannot.length, `作れない軸 ${ING.cannot.length}件`);
  await pg.tap('[data-alt=wage]'); await pg.waitForTimeout(200);
  const items = await pg.$$eval(".items .iname", (x) => x.map((e) => e.textContent));
  ok(items.length === 2 && items[0].includes("バイト先候補"), "「バイトの時給」→ 代わりの材料（バイト先候補・駅の乗降客数）で作成画面が開く");
  await shot("f7-alt");
  await pg.tap("#bCancel");
  // 要望（計算しない）
  await pg.fill("#wishIn", "自転車置き場の多さ"); await pg.tap("#wishAdd"); await pg.waitForTimeout(100);
  const w = await pg.evaluate(() => JSON.parse(localStorage.getItem("ccv-wishes") || "[]"));
  ok(w.length === 1 && w[0].text === "自転車置き場の多さ", "自由記述は要望として端末に記録されるだけ");
  ok(!(await pg.evaluate(() => JSON.parse(localStorage.getItem("ccv-mylens")).some((x) => x.name === "自転車置き場の多さ"))), "要望はマイレンズにならない（計算しない）");
  // 0軒の表示
  await pg.evaluate(() => { location.hash = "#p=find&l=cafe"; });
  await pg.reload(); await pg.waitForFunction(() => window.__ready);
  const zeroCards = await pg.$$eval("#cards .card tr.on td.v", (x) => x.filter((e) => e.textContent.includes("0か所")).length);
  ok(zeroCards > 0, `カフェ勉で数えるものが0のキャンパスは「0か所」と書く（${zeroCards}枚）`);
  ok(errs.length === 0, "ページのエラー0件" + (errs.length ? "：" + errs.join(" | ") : ""));
  console.log(fail ? `NG ${fail}/${n}` : `すべて ok（${n}項目）`);
  await b.close(); srv.close();
  process.exit(fail ? 1 : 0);
})();
