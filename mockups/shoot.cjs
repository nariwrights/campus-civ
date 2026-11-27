// 3案を 1440×900 と 375×812 で撮る（通常・キャンパス選択）。使い方: node mockups/shoot.cjs [案のファイル名の頭]
const { chromium } = require("playwright");
const path = require("path");
const HERE = __dirname;
const only = process.argv[2];
const PAGES = ["a-seikatsu-board", "b-shireishitsu", "c-chousa-note"].filter((p) => !only || p.startsWith(only));
const SEL = 22; // 関西大学 千里山キャンパス（campus_sample.js の並び）
(async () => {
  const b = await chromium.launch();
  for (const p of PAGES) {
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      for (const hash of ["", "#c=" + SEL]) {
        const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 500, isMobile: w < 500 });
        const pg = await ctx.newPage();
        const errs = [];
        pg.on("pageerror", (e) => errs.push(e.message));
        pg.on("console", (m) => m.type() === "error" && errs.push(m.text()));
        await pg.goto("file://" + path.join(HERE, p + ".html") + hash);
        await pg.waitForTimeout(1500);
        const out = path.join(HERE, "shots", `${p}-${w}${hash ? "-campus" : ""}.png`);
        await pg.screenshot({ path: out });
        console.log(out, errs.length ? "ERR " + errs.join(" | ") : "ok");
        await ctx.close();
      }
    }
  }
  await b.close();
})();
