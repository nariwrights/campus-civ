/* マイレンズの計算（ブラウザ内）。式は data/ingredients.json の meta.rule と同じ。画面には依存しない
   - 分位：pipeline/lenses.py の pct() と同じ（その値以下の割合、同値は平均順位、×100 を偶数丸め）
   - マイレンズ＝Σ(重み×分位(材料))÷Σ重み を偶数丸め。材料ごとの分位は先に整数にする（内訳に出す数字と式を一致させる）
   - 値が無いキャンパスは、その材料だけ府内の中央値で埋める（lenses.py の 20代の割合と同じ扱い）
   保存：localStorage "ccv-mylens"（マイレンズの配列）・"ccv-wishes"（作れない軸の要望）。保存できない環境でも計算は動く */
(function (root) {
  const KEY = "ccv-mylens", WKEY = "ccv-wishes";
  const MAX_ITEMS = 5, RADII = [500, 1000];

  // numpy の round（偶数丸め）と同じ
  function rint(x) {
    const f = Math.floor(x), d = x - f;
    if (d > 0.5) return f + 1;
    if (d < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
  }
  function median(xs) {
    const v = xs.filter((x) => x != null).sort((a, b) => a - b);
    if (!v.length) return 0;
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }
  // pandas: s.rank(pct=True, method="average") * 100 → round(0)
  function pct(values) {
    const n = values.length;
    const idx = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const out = new Array(n);
    for (let i = 0; i < n;) {
      let j = i;
      while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++;
      const avg = (i + 1 + j + 1) / 2;
      for (let k = i; k <= j; k++) out[idx[k][1]] = rint((avg / n) * 100);
      i = j + 1;
    }
    return out;
  }

  function Engine(ING) {
    const byId = Object.fromEntries(ING.ingredients.map((g) => [g.id, g]));
    const raw = (id, r) => {
      const v = ING.values[id];
      return v.fix || v[String(r)];
    };
    const label = (g, rev, r) => {
      const nm = rev ? g.rev : g.name;
      return g.fixed ? nm : `${r >= 1000 ? r / 1000 + "km" : r + "m"}内の${nm}`;
    };
    // 1つの材料の分位（向きを反映）。結果は78キャンパス分
    const cache = new Map();
    function ingPct(id, r, rev) {
      const g = byId[id], k = [id, g.fixed ? "fix" : r, rev ? 1 : 0].join("|");
      if (cache.has(k)) return cache.get(k);
      const v = raw(id, r), md = median(v), sign = g.dir * (rev ? -1 : 1);
      const p = pct(v.map((x) => sign * (x == null ? md : x)));
      cache.set(k, p);
      return p;
    }
    function validate(L) {
      const err = [];
      if (!L || typeof L !== "object") return ["形が正しくありません"];
      if (!String(L.name || "").trim()) err.push("名前を付けてください");
      if (String(L.name || "").length > 24) err.push("名前は24文字まで");
      if (!RADII.includes(+L.r)) err.push("範囲は500mか1km");
      const items = L.items || [];
      if (!items.length) err.push("材料を1つ以上選んでください");
      if (items.length > MAX_ITEMS) err.push(`材料は${MAX_ITEMS}つまで`);
      const seen = new Set();
      for (const it of items) {
        if (!byId[it.id]) err.push("材料がデータにありません：" + it.id);
        if (![1, 2, 3].includes(+it.w)) err.push("重みは1〜3");
        if (seen.has(it.id)) err.push("同じ材料が2回入っています");
        seen.add(it.id);
      }
      return err;
    }
    // 式の文字列（画面にそのまま出す）
    function formula(L) {
      const W = L.items.reduce((s, it) => s + +it.w, 0);
      const t = L.items.map((it) => `${it.w}×分位(${label(byId[it.id], it.rev, L.r)})`).join("＋");
      return L.items.length === 1 && +L.items[0].w === 1 ? t : `(${t})÷${W}`;
    }
    // 全キャンパスのスコアと内訳
    function compute(L, opt = {}) {
      const err = validate(L);
      if (err.length && !opt.loose) return { ok: false, err };
      const W = L.items.reduce((s, it) => s + +it.w, 0);
      const ps = L.items.map((it) => ingPct(it.id, L.r, it.rev));
      const n = ING.meta.n;
      const scores = [];
      for (let i = 0; i < n; i++) {
        let s = 0;
        L.items.forEach((it, k) => { s += +it.w * ps[k][i]; });
        scores.push(rint(s / W));
      }
      const v = scores.slice().sort((a, b) => a - b);
      return { ok: true, scores, median: v[v.length >> 1], formula: formula(L), W, ps };
    }
    // 1キャンパスの内訳（実数・分位・重み）。allZero：数える材料がすべて0軒
    function parts(L, res, i) {
      const rows = L.items.map((it, k) => {
        const g = byId[it.id], x = raw(it.id, L.r)[i];
        return { id: it.id, label: label(g, it.rev, L.r), w: +it.w, value: x, unit: g.unit, pct: res.ps[k][i], count: g.count, missing: x == null };
      });
      const counts = rows.filter((r) => r.count);
      return { rows, allZero: counts.length > 0 && counts.length === rows.length && counts.every((r) => r.value === 0) };
    }
    return { byId, raw, label, ingPct, validate, formula, compute, parts, pct, rint };
  }

  // 保存（端末内）
  const store = {
    load() { try { const a = JSON.parse(localStorage.getItem(KEY) || "null"); return Array.isArray(a) ? a : null; } catch (e) { return null; } },
    save(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { return false; } },
    wishes() { try { const a = JSON.parse(localStorage.getItem(WKEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
    saveWishes(a) { try { localStorage.setItem(WKEY, JSON.stringify(a)); return true; } catch (e) { return false; } },
  };
  // 初期プリセットを「自分のマイレンズ」として最初に1回だけ入れる（消しても再び入れない）
  function initial(ING) {
    return ING.presets.map((p) => ({ id: p.id, name: p.name, r: p.r, items: p.items.map((it) => ({ id: it.id, w: it.w, rev: !!it.rev })), preset: true, note: p.note }));
  }

  const api = { Engine, store, initial, pct, rint, MAX_ITEMS, RADII };
  if (typeof module !== "undefined") module.exports = api; else root.MyLens = api;
})(typeof window !== "undefined" ? window : globalThis);
