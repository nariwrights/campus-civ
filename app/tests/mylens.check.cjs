// マイレンズの計算（app/lib/mylens.js）が pipeline の分位と同じ数を出すかを確かめる。使い方：node app/tests/mylens.check.cjs
// 既存レンズのうち、材料の重み付き和で書けるもの（坂道・通いやすさ・夜の明るさ）を材料から作り直して、pipeline の値と比べる
const fs = require("fs"), path = require("path");
const ML = require("../lib/mylens.js");
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/campuses.json")));
const ING = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/ingredients.json")));
const E = ML.Engine(ING);
let fail = 0;
const ok = (c, m) => { console.log((c ? "ok  " : "NG  ") + m); if (!c) fail++; };
const same = (lensId, L) => {
  const r = E.compute(L, { loose: true }), want = D.campuses.map((c) => c.scores[lensId]);
  const d = want.map((w, i) => Math.abs(w - r.scores[i])), exact = d.filter((x) => x === 0).length;
  return { exact, max: Math.max(...d) };
};
ok(JSON.stringify(ING.meta.ids) === JSON.stringify(D.campuses.map((c) => c.id)), "キャンパスの並びが campuses.json と同じ");
let s = same("saka", { name: "t", r: 500, items: [{ id: "flat", w: 1, rev: true }] });
ok(s.exact === 78, `坂道しんどさ ＝ 分位(坂の多さ)：78中${s.exact}一致`);
s = same("kayoi", { name: "t", r: 500, items: [{ id: "station", w: 5 }, { id: "st_riders", w: 3 }, { id: "st_lines", w: 2 }] });
ok(s.max <= 1, `通いやすさ ＝ (5×駅の近さ＋3×乗降客数＋2×路線)÷10：78中${s.exact}一致・最大差${s.max}（0.5の丸めの順番の差だけ許す）`);
s = same("yoru", { name: "t", r: 500, items: [{ id: "late", w: 7 }, { id: "night_people", w: 3 }] });
ok(s.max <= 1, `夜の明るさ ＝ (7×深夜営業の店＋3×深夜の外来)÷10：78中${s.exact}一致・最大差${s.max}`);
ok(E.validate({ name: "", r: 300, items: [] }).length === 3, "名前なし・範囲違い・材料なしを止める");
ok(E.validate({ name: "x", r: 500, items: Array(6).fill(0).map((_, i) => ({ id: ING.ingredients[i].id, w: 1 })) }).some((e) => e.includes("5つ")), "材料6つを止める");
ok(E.validate({ name: "x", r: 500, items: [{ id: "cafe", w: 4 }] }).length === 1, "重み4を止める");
ok(E.validate({ name: "x", r: 500, items: [{ id: "rent_real", w: 1 }] }).length === 1, "データに無い材料を止める");
for (const p of ML.initial(ING)) {
  const r = E.compute(p);
  ok(r.ok && r.scores.every((x) => x >= 0 && x <= 100), `プリセット「${p.name}」：${r.formula}`);
}
const f = E.compute({ name: "x", r: 1000, items: [{ id: "super", w: 3 }, { id: "flat", w: 1 }] });
ok(f.formula === "(3×分位(1km内のスーパー)＋1×分位(坂の少なさ))÷4", "式の文字列：" + f.formula);
const z = ING.values.cafe["500"].map((v, i) => [v, i]).filter(([v]) => v === 0).map(([, i]) => i);
const one = E.compute({ name: "x", r: 500, items: [{ id: "cafe", w: 1 }] });
ok(z.length === 0 || E.parts({ name: "x", r: 500, items: [{ id: "cafe", w: 1 }] }, one, z[0]).allZero, `カフェ0軒のキャンパス${z.length}か所は allZero（「0軒」を併記する）`);
for (const c of ING.cannot) for (const a of c.alt) ok(!!E.byId[a.id], `作れない軸「${c.name}」の代案「${a.label}」は材料にある`);
console.log(fail ? `NG ${fail}件` : "すべて ok");
process.exit(fail ? 1 : 0);
