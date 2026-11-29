/* 360°大学選択 フェーズ2（S案「指令室・ポケット版」。DESIGN.md §7 が正）
   データ：data/campuses.json・places.json・cells.json・ingredients.json・lines.json（pipeline/07・08 の出力）
   画面（page）：find＝さがす（カード）／map＝地図（スマホ）／report＝報告書（A4縦）／my＝マイレンズ／cmp＝比較
   PC（761px以上）は左＝レンズ、中央＝page、右＝地図。スマホは下部タブで page を切り替える */
(async function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (n) => (n == null ? "—" : Math.round(n).toLocaleString("ja-JP"));
  const km = (m) => (m == null ? "—" : m >= 1000 ? (m / 1000).toFixed(1) + "km" : Math.round(m) + "m");
  const pad = (n) => String(n).padStart(2, "0");
  const mobile = () => matchMedia("(max-width:760px)").matches;

  const [D, PL, CELLS, ING] = await Promise.all(["campuses", "places", "cells", "ingredients"].map((f) => fetch(`data/${f}.json`).then((r) => r.json())));
  const M = D.meta, C = D.campuses, BASE = D.lenses;
  const E = MyLens.Engine(ING);
  const NOT_BAITO = new Set(["公園", "バス停", "交番・警察", "役所", "公民館", "図書館"]);
  const GROUPS = ["基本", "追加", "変わり種"];
  const TAG = { "正式": "", "概算": "推定を含む", "保留": "式見直し中" };
  const short = (c) => (c.campus ? c.univ + "・" + c.campus.replace(/キャンパス.*$/, "") : c.univ);
  const campusName = (c) => (c.campus || "").replace(/キャンパス$/, "");
  const step = (s) => (s == null ? -1 : s < 20 ? 0 : s < 40 ? 1 : s < 60 ? 2 : s < 80 ? 3 : 4);
  const SPK = ["#5d636c", "#7e858e", "#a3a9b1", "#c9cdd3", "#eef0f3"];

  // 地域（並びの1つ。順位ではない）
  const REGION = [
    ["大阪市", /^大阪市/], ["北摂", /^(豊中|池田|吹田|高槻|茨木|箕面|摂津|三島郡|豊能郡)/],
    ["北河内", /^(守口|枚方|寝屋川|大東|門真|四條畷|交野)/], ["中河内", /^(八尾|柏原|東大阪)/],
    ["南河内", /^(富田林|河内長野|松原|羽曳野|藤井寺|大阪狭山|南河内郡)/], ["堺・泉州", /./],
  ];
  const regionOf = (c) => REGION.find(([, re]) => re.test(c.city))[0];
  // 五十音の行（あ・か・さ…）
  const GYO = ["あ", "か", "さ", "た", "な", "は", "ま", "や", "ら", "わ"];
  const GYO_END = "かさたなはまやらわん";
  const gyoOf = (y) => { const k = y.normalize("NFKD")[0]; for (let i = 0; i < GYO.length; i++) if (k < GYO_END[i]) return GYO[i]; return "わ"; };
  const kata2hira = (s) => s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));

  // ---------- レンズ（既存14＋マイレンズ） ----------
  const store = MyLens.store;
  let mine = store.load();
  if (!mine) { mine = MyLens.initial(ING); store.save(mine); }
  let wishes = store.wishes();
  function myLens(L) {
    const r = E.compute(L, { loose: true });
    const cats = new Set(); let late = false;
    for (const it of L.items) { const g = E.byId[it.id]; if (g && g.cats) g.cats.forEach((k) => cats.add(k)); if (it.id === "late") late = true; }
    return { id: "my-" + L.id, my: true, src: L, name: L.name, group: "マイレンズ", status: "マイ", reverse: false, r: L.r,
      formula: r.ok ? r.formula : "（材料がそろっていません）", median: r.ok ? r.median : null, scores: r.ok ? r.scores : C.map(() => null),
      cats: [...cats], late, count: null };
  }
  let LENSES = [];
  let lensById = {};
  function rebuildLenses() {
    LENSES = [...BASE, ...mine.map(myLens)];
    lensById = Object.fromEntries(LENSES.map((L) => [L.id, L]));
  }
  rebuildLenses();
  const sc = (c, L) => (L.my ? L.scores[c.id] : c.scores[L.id]);
  const noTxt = (L) => (L.my ? "マイ" : pad(L.no));
  // 0軒：その数え方で数えるものが1つも無く、そのせいで分位が同じ値（平均順位）に並ぶキャンパス。数字の代わりに「0軒」を出す。
  // 推し活・金欠時の逃げ場・夜の明るさのように、ほかの材料で分位に差が付くレンズは数字のまま（軒数は根拠の数字に出る）
  const tiedZero = new Map();
  function zeroTied(L) {
    if (tiedZero.has(L.id)) return tiedZero.get(L.id);
    const v = new Set(C.filter((c) => c.n && c.n[L.id] === 0).map((c) => c.scores[L.id]));
    tiedZero.set(L.id, v.size === 1);
    return v.size === 1;
  }
  function zeroOf(c, L) {
    if (L.my) {
      const r = E.compute(L.src, { loose: true });
      if (!r.ok) return null;
      const p = E.parts(L.src, r, c.id);
      return p.allZero ? "0軒" : null;
    }
    if (!L.count || !c.n || c.n[L.id] !== 0 || !zeroTied(L)) return null;
    return "0" + L.count.unit;
  }
  const zeroCount = (L) => C.filter((c) => zeroOf(c, L)).length;
  // カードの数字の横に置く短い実数
  function shortFact(c, L) {
    if (L.my) {
      const r = E.compute(L.src, { loose: true }); if (!r.ok) return "";
      const p = E.parts(L.src, r, c.id).rows[0];
      return p ? `${p.label.replace(/^\d+k?m内の/, "")} ${val(p.value, p.unit)}` : "";
    }
    const n = c.n && c.n[L.id] != null ? c.n[L.id] : null;
    switch (L.id) {
      case "kayoi": return `道のり${km(c.station.route_m)}`;
      case "saka": return `上り${Math.round(c.slope.climb)}m`;
      case "gakusei": return (c.facts.gakusei.match(/20代 [\d.]+%/) || [""])[0];
      case "kuruma": return (c.facts.kuruma.match(/^\d\/5/) || [""])[0] + "を満たす";
      case "refresh": return (c.facts.refresh.match(/公園と水辺\d+ha/) || [""])[0];
      default: return n != null ? `${L.r >= 1000 ? "1km" : "500m"}内${n}${L.count.unit}` : "";
    }
  }
  function val(v, unit) {
    if (v == null) return "—";
    if (unit === "m") return km(v);
    if (unit === "ha") return v.toFixed(1) + "ha";
    if (unit === "%") return v.toFixed(1) + "%";
    return fmt(v) + unit;
  }

  // ---------- 状態 ----------
  let lens = lensById.meshi, sel = null, page = mobile() ? "find" : "report", back = "find";
  let sortMode = "kana", query = "";
  let compare = [];
  try { compare = JSON.parse(localStorage.getItem("ccv-compare") || "[]").filter((i) => C[i]); } catch (e) { compare = []; }
  const saveCompare = () => { try { localStorage.setItem("ccv-compare", JSON.stringify(compare)); } catch (e) { /* 保存できなくても動く */ } };
  let editing = null; // マイレンズの作成中（下書き）

  // ---------- 地図 ----------
  const cellIdx = new Map(CELLS.cells.map((r, i) => [r[0], i]));
  const GREY = ["#23262b", "#2c2f35", "#373b42", "#464b53", "#5a6069"];
  const P = PL.p.map((r) => ({ lon: r[0], lat: r[1], cat: PL.cats[r[2]], name: r[3], inc: r[4], late: r[5] === 1 }));
  // 六角形ごとの件数（マイレンズは数える材料のカテゴリで数え直す）
  // マイレンズは材料の組み合わせが自由なので、六角形の府全体の件数を持っていない。六角形は人口密度で塗る（寄れば数えた点を描く）
  const cellCounts = (L) => (L.my ? null : CELLS.counts[L.id]);
  function cellStyle(cell) {
    if (cell.kind === 0) return null;
    if (cell.kind === 2) return { fill: "#141518", scale: 0.92 };
    if (closeView()) return { fill: "#17191c", scale: 0.97 };
    const i = cellIdx.get(cell.h3);
    let k;
    const cc = cellCounts(lens);
    if (lens.id === "saka") {
      const z = CELLS.elev[i]; k = z == null ? 0 : z >= 150 ? 4 : z >= 70 ? 3 : z >= 30 ? 2 : z >= 10 ? 1 : 0;
    } else if (cc) {
      const n = cc[i], th = ["meshi", "baito", "hitori"].includes(lens.id) ? [1, 4, 12, 36] : [1, 2, 4, 8];
      k = n >= th[3] ? 4 : n >= th[2] ? 3 : n >= th[1] ? 2 : n >= th[0] ? 1 : 0;
    } else {
      const d = cell.dens; k = d > 10000 ? 4 : d > 5000 ? 3 : d > 2000 ? 2 : d > 300 ? 1 : 0;
    }
    return { fill: GREY[k], scale: 0.9 };
  }
  const closeView = () => hm && hm.view.s0 && hm.view.s / hm.view.s0 > 4;
  function bgNote() {
    if (sel && closeView()) return "寄ると六角形の濃淡を消し、店・施設を点で、道路・鉄道を細い線で描く";
    if (lens.id === "saka") return "六角形＝標高（10・30・70・150m）";
    if (cellCounts(lens)) return "六角形＝このレンズで数える店・施設の数";
    return "六角形＝人口密度（2020年）";
  }
  const dist = (a, lon, lat) => Math.hypot((lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), (lat - a.lat) * 110950);
  let near = [];
  function counts(c) { near = P.map((p) => ({ p, d: dist(c, p.lon, p.lat) })).filter((x) => x.d <= 1000 && x.p.cat !== "バス停"); }
  // そのレンズで数える店・施設か（距離は別に見る）
  function counted(L, p) {
    if (!L.r) return false;
    if (L.my) return L.cats.includes(p.cat) || (L.late && p.late);
    if (L.cats === "BAITO") return !NOT_BAITO.has(p.cat);
    if (L.cats === "LATE") return p.late;
    return Array.isArray(L.cats) && L.cats.includes(p.cat);
  }
  // 道路・鉄道の線（寄ったときだけ読む）
  let LINES = null, linesLoading = false;
  function loadLines() {
    if (LINES || linesLoading) return; linesLoading = true;
    fetch("data/lines.json").then((r) => r.json()).then((j) => { LINES = j; hm.redraw(); }).catch(() => { linesLoading = false; });
  }

  const canvas = $("#map");
  let hm, hover = null, lastClose = null;
  const pos = (c) => hm.toScreen(...hm.fromLatLng(c.lat, c.lon));
  function overlay(ctx, view) {
    if (!hm) return;
    const m2px = view.s / 10; // 1単位＝10m
    if (closeView()) drawLines(ctx, view);
    if (sel) drawSelection(ctx, sel, m2px);
    drawNumbers(ctx, view);
  }
  const LINE_STYLE = { hw: ["#30343a", 2.2, []], major: ["#2b2e33", 1.8, []], minor: ["#24272b", 1, []], rail: ["#4a4f57", 1.2, [5, 3]] };
  function drawLines(ctx, view) {
    if (!LINES) { loadLines(); return; }
    ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
    const [x0, y0] = [-20, -20], [x1, y1] = [view.w + 20, view.h + 20];
    for (const kind of ["minor", "major", "hw", "rail"]) {
      const [col, w, dash] = LINE_STYLE[kind];
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash);
      ctx.beginPath();
      for (const [k, pts] of LINES.lines) {
        if (k !== kind) continue;
        let inView = false;
        const sp = pts.map(([lo, la]) => { const p = hm.toScreen(...hm.fromLatLng(la, lo)); if (p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1) inView = true; return p; });
        if (!inView) continue;
        sp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // 駅名
    ctx.font = "500 10px 'IBM Plex Sans JP'"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    for (const [name, lo, la] of LINES.stations) {
      const [x, y] = hm.toScreen(...hm.fromLatLng(la, lo));
      if (x < 0 || y < 0 || x > view.w || y > view.h) continue;
      ctx.fillStyle = "#111214"; ctx.strokeStyle = "#6b717a"; ctx.lineWidth = 1;
      ctx.fillRect(x - 3, y - 3, 6, 6); ctx.strokeRect(x - 2.5, y - 2.5, 5, 5);
      ctx.fillStyle = "#6b717a"; ctx.fillText(name, x + 6, y);
    }
    ctx.restore();
  }
  function drawSelection(ctx, c, m2px) {
    const [x, y] = pos(c);
    ctx.save();
    const r = lens.r;
    const rings = lens.id === "gakusei" ? [2000] : [500, 1000];
    ctx.strokeStyle = "#e3b341"; ctx.lineWidth = 1;
    rings.forEach((rr, i) => {
      ctx.setLineDash(rr === r || (r == null && i === 0) || lens.id === "gakusei" ? [] : [3, 3]);
      ctx.globalAlpha = rr === r || lens.id === "gakusei" ? 0.95 : 0.5;
      ctx.beginPath(); ctx.arc(x, y, rr * m2px, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    ctx.font = "500 10px 'IBM Plex Mono'"; ctx.fillStyle = "#e3b341"; ctx.textAlign = "left";
    rings.forEach((rr) => { if (rr * m2px > 24) ctx.fillText(rr >= 1000 ? rr / 1000 + "km" : rr + "m", x + rr * m2px * 0.72 + 3, y - rr * m2px * 0.72 - 2); });
    if (c.ground.ring) {
      ctx.strokeStyle = "#5d636c"; ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
      for (const ring of c.ground.ring) {
        ctx.beginPath();
        ring.forEach(([lo, la], i) => { const [px, py] = hm.toScreen(...hm.fromLatLng(la, lo)); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (closeView()) {
      const dotR = Math.max(1.6, Math.min(3, m2px * 16));
      const hits = [];
      ctx.fillStyle = "#3d4248";
      for (const x of near) {
        const [px, py] = hm.toScreen(...hm.fromLatLng(x.p.lat, x.p.lon));
        if (counted(lens, x.p) && x.d <= lens.r) { hits.push([px, py, x.p.inc >= 0]); continue; }
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }
      for (const [px, py, inc] of hits) {
        ctx.beginPath(); ctx.arc(px, py, dotR, 0, Math.PI * 2);
        if (inc) { ctx.strokeStyle = "#8a9099"; ctx.lineWidth = 1; ctx.stroke(); } else { ctx.fillStyle = "#c9cdd3"; ctx.fill(); }
      }
    }
    if ((lens.id === "kayoi" || lens.id === "saka" || (lens.my && lens.src.items.some((i) => i.id === "station" || i.id === "flat"))) && c.slope.route) {
      ctx.strokeStyle = "#e3b341"; ctx.lineWidth = 2; ctx.lineJoin = "round";
      ctx.beginPath();
      c.slope.route.forEach(([lo, la], i) => { const [px, py] = hm.toScreen(...hm.fromLatLng(la, lo)); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.stroke();
      const [lo, la] = c.slope.route[0], [sx, sy] = hm.toScreen(...hm.fromLatLng(la, lo));
      ctx.fillStyle = "#111214"; ctx.fillRect(sx - 4, sy - 4, 8, 8); ctx.strokeRect(sx - 4, sy - 4, 8, 8);
      ctx.font = "500 11px 'IBM Plex Sans JP'"; ctx.fillStyle = "#e3b341";
      const t = c.station.name + "駅", [cx0, cy0] = pos(c);
      ctx.textAlign = sx < cx0 ? "right" : "left";
      ctx.fillText(t, sx + (sx < cx0 ? -8 : 8), sy + (sy < cy0 ? -8 : 15));
    }
    ctx.restore();
  }
  let placed = [];
  function drawNumbers(ctx, view) {
    const z = view.s / view.s0;
    const fs = z > 3 ? 12 : z > 1.6 ? 11 : 10;
    ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const order = [...C].sort((a, b) => (b === sel) - (a === sel) || compare.includes(b.id) - compare.includes(a.id) || a.id - b.id);
    placed = [];
    const boxes = [];
    for (const c of order) {
      const [x, y] = pos(c);
      if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
      const s = sc(c, lens), zero = zeroOf(c, lens);
      const t = s == null ? "—" : zero || String(s);
      const f = c === sel ? fs + 3 : zero ? fs - 2 : fs;
      ctx.font = `${c === sel ? 600 : 500} ${f}px 'IBM Plex Mono','IBM Plex Sans JP'`;
      const w = ctx.measureText(t).width + 4, h = f + 2;
      const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      const hitBox = boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
      if (hitBox && c !== sel) {
        ctx.fillStyle = s == null || zero ? "#3a3d43" : SPK[step(s)]; ctx.fillRect(x - 1, y - 1, 2, 2);
        placed.push({ c, x, y, r: 5 });
        continue;
      }
      boxes.push(box);
      placed.push({ c, x, y, r: Math.max(w, h) / 2 + 2 });
      if (c === sel) {
        ctx.fillStyle = "#111214"; ctx.fillRect(box[0] - 3, box[1] - 2, w + 6, h + 4);
        ctx.strokeStyle = "#e3b341"; ctx.lineWidth = 1; ctx.strokeRect(box[0] - 3 + 0.5, box[1] - 2 + 0.5, w + 5, h + 3);
        ctx.fillStyle = "#e3b341"; ctx.fillText(t, x, y + 0.5);
        ctx.font = "600 11.5px 'IBM Plex Sans JP'"; ctx.textAlign = "left";
        const label = short(c), lw = ctx.measureText(label).width;
        const lx = box[2] + 8 + lw > view.w - 8 ? box[0] - 10 - lw : box[2] + 8;
        ctx.fillStyle = "rgba(17,18,20,.86)"; ctx.fillRect(lx - 3, y - 9, lw + 6, 18);
        ctx.fillStyle = "#e3b341"; ctx.fillText(label, lx, y + 0.5); ctx.textAlign = "center";
        continue;
      }
      ctx.fillStyle = c === hover ? "#3a3d43" : "rgba(15,16,18,.82)"; ctx.fillRect(box[0] - 1, box[1], w + 2, h);
      ctx.fillStyle = s == null ? "#5d636c" : zero ? "#7e858e" : SPK[step(s)];
      ctx.fillText(t, x, y + 0.5);
      if (compare.includes(c.id)) { ctx.fillStyle = "#7a6228"; ctx.fillRect(box[0] + 1, box[3] + 1, w - 2, 1.5); }
    }
    ctx.restore();
  }
  const carH = () => (mobile() && page === "map" ? ($("#carousel").offsetHeight || 0) : 0);
  hm = new HexMap({
    data: CELLS, canvas,
    insets: () => (mobile() ? { t: 12, r: 12, b: 12 + carH(), l: 12 } : { t: 24, r: 20, b: 20, l: 20 }),
    background: (g, v) => { g.fillStyle = "#0f1012"; g.fillRect(0, 0, v.w, v.h); },
    cellStyle, hoverStroke: "rgba(0,0,0,0)", overlay,
    onRender: () => { const cv = closeView(); if (cv !== lastClose) { lastClose = cv; renderMapHead(); } },
  });
  hm.redraw();
  let lastSize = "";
  new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect(), k = Math.round(r.width) + "x" + Math.round(r.height);
    if (k === lastSize || !r.width) return; lastSize = k;
    window.dispatchEvent(new Event("resize")); // hexmap.js が大きさを測り直して全体に合わせる
    if (sel) focus(sel);
  }).observe(canvas);
  if (document.fonts) document.fonts.ready.then(() => hm.redraw());
  function nearestCampus(e) {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 1e9;
    for (const p of placed) { const d = Math.hypot(p.x - x, p.y - y); if (d < Math.max(p.r, mobile() ? 16 : 11) && d < bd) { bd = d; best = p.c; } }
    return best;
  }
  let down = null;
  canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const c = nearestCampus(e);
    if (c) { select(c, { focus: false, from: "map" }); if (mobile()) scrollCarouselTo(c); }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const c = nearestCampus(e), t = $("#tip");
    if (c !== hover) { hover = c; canvas.style.cursor = c ? "pointer" : "grab"; hm.draw(); }
    if (!c) { t.style.display = "none"; return; }
    const r = canvas.getBoundingClientRect(), z = zeroOf(c, lens);
    t.textContent = `${short(c)}　${lens.name} ${sc(c, lens) ?? "—"}${z ? "（" + z + "）" : ""}`;
    t.style.left = e.clientX - r.left + "px"; t.style.top = e.clientY - r.top + "px"; t.style.display = "block";
  });
  canvas.addEventListener("pointerleave", () => { $("#tip").style.display = "none"; hover = null; hm.draw(); });
  function focus(c) {
    const v = hm.view, [x, y] = hm.fromLatLng(c.lat, c.lon);
    const vis = v.h - carH();
    const want = (Math.min(v.w, vis) * 0.36) / 100; // 1km（100単位）が短辺の36%
    v.s = Math.max(want, v.s0 * 2.5); v.tx = v.w / 2 - x * v.s; v.ty = vis / 2 - y * v.s; hm.redraw();
  }
  $("#zin").onclick = () => hm.zoomBy(1.5);
  $("#zout").onclick = () => hm.zoomBy(1 / 1.5);
  $("#zfit").onclick = () => hm.fit();

  // ---------- レンズの切り替え ----------
  function lensButtons(kind) {
    const groups = [...GROUPS, "マイレンズ"];
    return groups.map((g) => {
      const ls = LENSES.filter((L) => L.group === g);
      const head = kind === "rail" ? `<div class="grp">${g}</div>` : kind === "bar" ? `<span class="g">${g}</span>` : "";
      const items = ls.map((L) => {
        const tag = L.my ? "" : TAG[L.status] || (L.reverse ? "↑注意" : "");
        if (kind === "rail") return `<button type="button" class="lens ${L.id === lens.id ? "on" : ""}" data-lens="${L.id}" aria-pressed="${L.id === lens.id}"><span class="no">${noTxt(L)}</span><span>${esc(L.name)}${L.reverse ? ' <span class="rev">↑注意</span>' : ""}</span><span class="st">${L.reverse ? "" : tag}</span></button>`;
        return `<button type="button" class="${L.id === lens.id ? "on" : ""}" data-lens="${L.id}" aria-pressed="${L.id === lens.id}"><small>${noTxt(L)}${tag ? " " + tag : ""}</small>${esc(L.name)}</button>`;
      }).join("");
      const add = g === "マイレンズ" ? (kind === "rail" ? `<button type="button" class="lens add" data-go="my-new"><span class="no">＋</span><span>マイレンズを作る</span><span></span></button>` : `<button type="button" class="add" data-go="my-new"><small>＋</small>作る</button>`) : "";
      return head + items + add;
    }).join("");
  }
  function renderLenses() {
    $("#lensList").innerHTML = lensButtons("rail");
    $("#lensbar").innerHTML = lensButtons("bar");
    $("#mapChips").innerHTML = lensButtons("chip");
    const fc = $("#findChips"); if (fc) fc.innerHTML = lensButtons("chip");
    bindLensButtons(document);
    scrollChips();
  }
  // 横に並んだレンズの帯で、選んでいるレンズが見える位置まで送る（ページ全体は動かさない）
  function scrollChips() {
    for (const box of [$("#mapChips"), $("#findChips"), $("#lensbar")]) {
      const on = box && $("button.on", box);
      if (!on || !box.clientWidth) continue;
      if (on.offsetLeft < box.scrollLeft || on.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = on.offsetLeft - 24;
    }
  }
  function bindLensButtons(root) {
    $$("[data-lens]", root).forEach((b) => (b.onclick = () => setLens(b.dataset.lens)));
    $$("[data-go=my-new]", root).forEach((b) => (b.onclick = () => { startEdit(null); go("my"); }));
  }
  function renderRailFoot() {
    const v = C.map((c) => [c, sc(c, lens)]).filter(([, x]) => x != null);
    const first = lens.formula.split("。")[0] + (lens.my ? "" : "。");
    if (!v.length) {
      $("#railFoot").innerHTML = `<h4><span>78キャンパスの位置</span><span class="mono">—</span></h4><p>${esc(first)}</p>`;
      return;
    }
    const ticks = v.map(([c, x]) => `<line x1="${(x * 1.9 + 5).toFixed(1)}" x2="${(x * 1.9 + 5).toFixed(1)}" y1="${c === sel ? 4 : 10}" y2="${c === sel ? 34 : 30}" stroke="${c === sel ? "#e3b341" : SPK[step(x)]}" stroke-width="${c === sel ? 2 : 1}" opacity="${c === sel ? 1 : 0.75}"/>` +
      (compare.includes(c.id) ? `<rect x="${(x * 1.9 + 3.5).toFixed(1)}" y="34" width="3" height="3" fill="#7a6228"/>` : "")).join("");
    const md = lens.median != null ? `<line x1="${lens.median * 1.9 + 5}" x2="${lens.median * 1.9 + 5}" y1="2" y2="38" stroke="#8a9099" stroke-dasharray="2 2"/>` : "";
    const zc = zeroCount(lens);
    $("#railFoot").innerHTML = `<h4><span>78キャンパスの位置（${esc(lens.name)}）</span><span class="mono">n=${v.length}</span></h4>
      <svg viewBox="0 0 200 48" aria-hidden="true">${md}${ticks}<line x1="5" x2="195" y1="30.5" y2="30.5" stroke="#3a3d43"/><text x="5" y="46" fill="#5d636c" font-size="8" font-family="IBM Plex Mono">0</text><text x="${lens.median * 1.9 + 5}" y="46" fill="#8a9099" font-size="8" text-anchor="middle" font-family="IBM Plex Mono">中央値</text><text x="195" y="46" fill="#5d636c" font-size="8" text-anchor="end" font-family="IBM Plex Mono">100</text></svg>
      <p>${sel ? `<b style="color:var(--amb)">${esc(short(sel))}</b> は ${zeroOf(sel, lens) || sc(sel, lens) || "—"}。` : ""}${zc ? `0軒のキャンパス${zc}か所は同じ値になるため「0軒」と書いています。` : ""}${esc(first)} <a href="#" class="lk" data-help="${lens.id}">式の全文</a></p>`;
    $("#railFoot [data-help]").onclick = (e) => { e.preventDefault(); openHelp(lens.id); };
  }
  function renderMapHead() {
    const r = lens.r ? (lens.r >= 1000 ? lens.r / 1000 + "km" : lens.r + "m") : null;
    $("#maphead").innerHTML = `<b>${noTxt(lens)} ${esc(lens.name)}</b>${lens.reverse ? '<span class="rev">数字が大きいほど上りがきつい（向きが逆）</span>' : "数字＝府内" + C.length + "キャンパス中の分位（順位ではない）"}`;
    const steps = [10, 30, 50, 70, 90].map((v) => `<span style="color:${SPK[step(v)]}">${v}</span>`).join("");
    $("#mapkey").innerHTML = `<span class="steps" aria-label="明るさの段階">${steps}</span><span>${bgNote()}</span>` +
      (sel && closeView() ? (r && (lens.my ? lens.cats.length || lens.late : lens.cats && lens.cats.length !== 0) ? `<span><i class="cnt"></i>${r}内で数えた</span><span><i class="in"></i>学内（数えない）</span>` : "") +
        `<span><i class="ctx"></i>その他の店・施設</span>` + (sel.ground.ring ? `<span><i class="gd"></i>敷地（OSM）</span>` : "") +
        `<span><i class="rd"></i>道路</span><span><i class="rl"></i>鉄道</span>` : "") +
      (sel && (lens.id === "kayoi" || lens.id === "saka") ? `<span><i class="rt"></i>駅からの道のり（OSM の道路）</span>` : "");
  }
  function setLens(id) {
    if (!lensById[id]) return;
    lens = lensById[id];
    renderLenses(); renderRailFoot(); renderMapHead(); renderPage(); renderCarousel(); hm.redraw(); syncHash();
  }

  // ---------- カード（さがす・地図の横スワイプで共通） ----------
  const CARD_DEFAULT = ["meshi", "kayoi", "saka"];
  function cardLenses() {
    const rest = CARD_DEFAULT.filter((id) => id !== lens.id).map((id) => lensById[id]);
    return [lens, ...rest].slice(0, 3);
  }
  function cardRow(c, L) {
    const s = sc(c, L), z = zeroOf(c, L), on = L === lens;
    const label = `${L.my ? "" : `<span class="no">${pad(L.no)}</span>`}${esc(L.name)}${L.reverse ? "↑" : ""}`;
    if (z) return `<tr class="${on ? "on" : ""}"><td class="l">${label}</td><td class="f"><span>分位${s}（0は${zeroCount(L)}か所）</span></td><td class="v z">${z}</td></tr>`;
    return `<tr class="${on ? "on" : ""}"><td class="l">${label}</td><td class="f">${on ? bar(s, L.median, on) : ""}<span>${esc(shortFact(c, L))}</span></td><td class="v">${s ?? "—"}</td></tr>`;
  }
  function cardHTML(c, o = {}) {
    const inCmp = compare.includes(c.id);
    return `<article class="card ${c === sel ? "on" : ""}" data-card="${c.id}">
      <h3>${esc(c.univ)}</h3><div class="cp">${esc(campusName(c) || "　")}<span>${esc(c.city)}</span></div>
      <div class="st"><b>${esc(c.station.name)}</b>駅から歩いて<b class="mono">${c.walk_min}</b>分<span class="mono">（${km(c.station.route_m)}）</span></div>
      <table>${cardLenses().map((L) => cardRow(c, L)).join("")}</table>
      <p class="sum">${esc(c.summary)}</p>
      <div class="act">${o.map ? "" : `<button type="button" data-act="map">地図で見る</button>`}<button type="button" data-act="cmp" aria-pressed="${inCmp}" ${!inCmp && compare.length >= 6 ? "disabled" : ""}>${inCmp ? "比較に入れた" : compare.length >= 6 ? "比較は6件まで" : "＋比較"}</button><button type="button" data-act="report" class="go">詳しく見る →</button></div>
    </article>`;
  }
  function bindCards(root) {
    $$("[data-card]", root).forEach((el) => {
      const c = C[+el.dataset.card];
      $$("[data-act]", el).forEach((b) => (b.onclick = (e) => {
        e.stopPropagation();
        const a = b.dataset.act;
        if (a === "map") { select(c, { focus: true }); go("map"); scrollCarouselTo(c, true); }
        else if (a === "cmp") toggleCompare(c.id);
        else if (a === "report") { select(c, { focus: !mobile() }); openReport(); }
      }));
    });
  }
  function sortedCampuses() {
    const cs = [...C];
    if (sortMode === "kana") cs.sort((a, b) => a.yomi.localeCompare(b.yomi, "ja") || (a.campus || "").localeCompare(b.campus || "", "ja"));
    else { const ri = (c) => REGION.findIndex(([r]) => r === regionOf(c)); cs.sort((a, b) => ri(a) - ri(b) || b.lat - a.lat); }
    return cs;
  }
  function matches(c, q) {
    if (!q) return true;
    const h = kata2hira([c.univ, c.campus, c.yomi, c.station.name, c.city].join(" ")).toLowerCase();
    return kata2hira(q).toLowerCase().split(/\s+/).every((w) => h.includes(w));
  }

  // ---------- さがす ----------
  function renderFind() {
    const el = $("#pgFind");
    if (!$("#findHead", el)) {
      el.innerHTML = `<div class="fhead" id="findHead">
          <p class="lead2">${esc(M.scope)}。数字は府内${C.length}キャンパスの中での位置（分位）で、順位ではありません。</p>
          <div class="frow"><input type="search" id="q" placeholder="大学名・駅名で探す" aria-label="大学名・駅名・市町村で探す" enterkeyhint="search">
          <div class="seg" role="group" aria-label="並び"><button type="button" data-sort="kana">五十音</button><button type="button" data-sort="region">地域</button></div></div>
          <div class="chips" id="findChips" aria-label="レンズ"></div>
          <nav class="jump" id="jump" aria-label="行へ移動"></nav>
        </div><div class="cards" id="cards"></div>`;
      $("#q").oninput = (e) => { query = e.target.value.trim(); renderFindList(); };
      $$("[data-sort]", el).forEach((b) => (b.onclick = () => { sortMode = b.dataset.sort; renderFind(); renderCarousel(); syncHash(); }));
      $("#findChips").innerHTML = lensButtons("chip"); bindLensButtons($("#findChips")); requestAnimationFrame(scrollChips);
    }
    $$("[data-sort]", el).forEach((b) => b.setAttribute("aria-pressed", b.dataset.sort === sortMode));
    renderFindList();
  }
  function renderFindList() {
    const list = sortedCampuses().filter((c) => matches(c, query));
    let html = "", head = "";
    for (const c of list) {
      const h = sortMode === "kana" ? gyoOf(c.yomi) + "行" : regionOf(c);
      if (h !== head) { head = h; html += `<h3 class="ghead">${h}</h3>`; }
      html += cardHTML(c);
    }
    const heads = [...new Set(list.map((c) => (sortMode === "kana" ? gyoOf(c.yomi) + "行" : regionOf(c))))];
    $("#jump").innerHTML = heads.map((h) => `<button type="button" data-jump="${h}">${sortMode === "kana" ? h[0] : h}</button>`).join("");
    $$("#jump [data-jump]").forEach((b) => (b.onclick = () => {
      const t = $$("#cards .ghead").find((x) => x.textContent === b.dataset.jump);
      if (t) $("#desk").scrollTo({ top: t.offsetTop - $("#findHead").offsetHeight - 4, behavior: "smooth" });
    }));
    $("#cards").innerHTML = html || `<p class="empty">「${esc(query)}」に当たるキャンパスはありません。大学名・キャンパス名・駅名・市町村・読み（ひらがな）で探せます。</p>`;
    bindCards($("#cards"));
  }

  // ---------- 地図タブの横スワイプ ----------
  let carList = [], carSilent = false;
  function renderCarousel() {
    if (!mobile()) { $("#carousel").innerHTML = ""; return; }
    carList = sortedCampuses();
    $("#carousel").innerHTML = carList.map((c) => cardHTML(c, { map: true })).join("");
    bindCards($("#carousel"));
    if (sel) scrollCarouselTo(sel, true);
  }
  function scrollCarouselTo(c, instant) {
    const el = $(`#carousel [data-card="${c.id}"]`); if (!el) return;
    carSilent = true;
    const box = $("#carousel");
    box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: instant ? "auto" : "smooth" });
    clearTimeout(scrollCarouselTo.t); scrollCarouselTo.t = setTimeout(() => (carSilent = false), instant ? 80 : 600);
  }
  let carT = 0;
  $("#carousel").addEventListener("scroll", () => {
    clearTimeout(carT);
    carT = setTimeout(() => {
      if (carSilent) return;
      const box = $("#carousel"), mid = box.scrollLeft + box.clientWidth / 2;
      let best = null, bd = 1e9;
      for (const el of box.children) { const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = el; } }
      if (best && (!sel || +best.dataset.card !== sel.id)) select(C[+best.dataset.card], { focus: true, from: "carousel" });
    }, 140);
  }, { passive: true });

  // ---------- 報告書 ----------
  function bar(s, med, on) {
    if (s == null) return `<div class="bar na"></div>`;
    return `<div class="bar ${on ? "on" : ""}"><i style="width:${s}%"></i>${med != null ? `<span class="md" style="left:${med}%"></span>` : ""}</div>`;
  }
  function fields(extra) {
    return `<div class="hd"><div class="t"><b>${extra.title}</b>360°大学選択｜大阪府</div><div class="no">${extra.no}</div></div>
      <div class="fields">
        <div><span class="lbl">範囲</span><span class="v">半径500m・1km（直線）</span><span class="v">駅まで：道路の道のり</span></div>
        <div><span class="lbl">出典（全文は末尾）</span><span class="v">OSM ${esc(M.osm_date)}・国土数値情報</span><span class="v">地理院DEM・国勢調査2020・人流2019</span></div>
        <div><span class="lbl">作成日</span><span class="v">${esc(M.generated)}</span><span class="v">フェーズ2</span></div>
        <div><span class="lbl">分位の母数</span><span class="v">n=${C.length}</span><span class="v">順位ではない</span></div>
      </div>`;
  }
  function footer(pg) {
    return `<div class="foot"><p class="notice">${esc(M.notice)}</p>
      <p>出典：${esc(M.source_line)}</p>
      <div class="pg"><span>${esc(M.scope)}</span><span>${pg}</span></div></div>`;
  }
  function renderIndex() {
    const by = {};
    for (const c of C) (by[regionOf(c)] ||= []).push(c);
    const html = REGION.map(([r]) => {
      const list = (by[r] || []).sort((a, b) => b.lat - a.lat);
      return `<h3>${r}（${list.length}）</h3>` + list.map((c) => {
        const s = sc(c, lens), z = zeroOf(c, lens);
        return `<button type="button" data-c="${c.id}" class="${compare.includes(c.id) ? "cmp" : ""}"><span class="nmx">${esc(c.univ)} <span class="c">${esc(campusName(c).replace(/キャンパス.*$/, ""))}</span></span>${bar(s, lens.median, false)}<span class="s ${z ? "z" : ""}">${z || (s ?? "—")}</span></button>`;
      }).join("");
    }).join("");
    $("#sheet").innerHTML = fields({ title: "キャンパス一覧", no: "INDEX" }) +
      `<div class="lead"><h1>キャンパスを選んでください</h1><p>地図の数字か下の行を押すと、そのキャンパスの報告書になります。並びは地域ごとに北から南で、順位ではありません。数字は「${noTxt(lens)} ${esc(lens.name)}」の分位。「0軒」は数える店が1軒も無いキャンパス（分位は同じ値になる）。</p></div>
      <div class="idx">${html}</div>` + footer("一覧");
    $$("#sheet [data-c]").forEach((b) => (b.onclick = () => select(C[+b.dataset.c], { focus: true })));
    $("#tools").innerHTML = `<span>左のレンズを切り替えると、一覧の数字と地図が変わります</span><span class="sp">${C.length}キャンパス・${esc(M.osm_date)}時点</span>`;
  }
  function profileSvg(c) {
    const pr = c.slope.profile; if (!pr || pr.length < 2) return "";
    const W = 600, H = 44, d1 = pr[pr.length - 1][0] || 1;
    const zs = pr.map((p) => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), span = Math.max(20, z1 - z0);
    const pts = pr.map(([d, z]) => `${((d / d1) * W).toFixed(1)},${(H - 4 - ((z - z0) / span) * (H - 12)).toFixed(1)}`).join(" ");
    return `<svg class="prof" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="駅からキャンパスまでの標高の断面"><polygon class="pf" points="0,${H} ${pts} ${W},${H}"/><polyline class="pl" points="${pts}" fill="none" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>
      <div class="prof-l"><span>${esc(c.station.name)}駅 ${c.slope.z_from.toFixed(0)}m</span><span>道のり ${km(c.station.route_m)}・縦は${span.toFixed(0)}m幅</span><span>キャンパス ${c.slope.z_to.toFixed(0)}m</span></div>`;
  }
  function figSvg(c) {
    const S = 132, R = 60, k = R / 1000, cx = S / 2, cy = S / 2;
    const xy = (lon, lat) => [cx + (lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180) * k, cy - (lat - c.lat) * 110950 * k];
    let g = "";
    if (c.ground.ring) g += c.ground.ring.map((ring) => `<polyline class="gd" points="${ring.map(([lo, la]) => xy(lo, la).map((v) => v.toFixed(1)).join(",")).join(" ")}"/>`).join("");
    const dots = [], hits = [];
    for (const x of near) {
      const [px, py] = xy(x.p.lon, x.p.lat);
      if (counted(lens, x.p) && x.d <= lens.r) hits.push(`<circle class="${x.p.inc >= 0 ? "in" : "hit"}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="1.6"/>`);
      else dots.push(`<rect class="ctx" x="${(px - 0.6).toFixed(1)}" y="${(py - 0.6).toFixed(1)}" width="1.2" height="1.2"/>`);
    }
    let route = "";
    if ((lens.id === "kayoi" || lens.id === "saka") && c.slope.route) {
      route = `<polyline class="rt" points="${c.slope.route.map(([lo, la]) => xy(lo, la).map((v) => Math.max(-4, Math.min(S + 4, v)).toFixed(1)).join(",")).join(" ")}"/>`;
    }
    const n = hits.filter((h) => h.includes('class="hit"')).length;
    return `<figure class="fig"><svg viewBox="0 0 ${S} ${S}" role="img" aria-label="キャンパスから1km内の店・施設の位置図">
        <defs><clipPath id="fc"><circle cx="${cx}" cy="${cy}" r="${R + 2}"/></clipPath></defs>
        <circle class="r1" cx="${cx}" cy="${cy}" r="${R}"/><circle class="r5" cx="${cx}" cy="${cy}" r="${R / 2}"/>
        <g clip-path="url(#fc)">${g}${dots.join("")}${route}${hits.join("")}</g>
        <path class="cx" d="M${cx - 4} ${cy}h8M${cx} ${cy - 4}v8"/>
        <text x="${cx + R * 0.71 + 2}" y="${cy - R * 0.71}" class="tl">1km</text><text x="${cx + R * 0.36 + 1}" y="${cy - R * 0.36}" class="tl">500m</text>
      </svg><figcaption>図 1km内${lens.r && n ? `・数えた${n}件` : ""}<br>●数えた ○学内 ·その他</figcaption></figure>`;
  }
  // レンズの行（報告書・比較表）：既存14＋いま選んでいるマイレンズ
  const reportLenses = () => [...BASE, ...(lens.my ? [lens] : [])];
  const factOf = (c, L) => {
    if (!L.my) return c.facts[L.id];
    const r = E.compute(L.src, { loose: true }); if (!r.ok) return "";
    return E.parts(L.src, r, c.id).rows.map((p) => `${p.label.replace(/^\d+k?m内の/, "")} ${val(p.value, p.unit)}`).join("・");
  };
  function partsOf(c, L) {
    if (!L.my) return c.parts[L.id];
    const r = E.compute(L.src, { loose: true }); if (!r.ok) return [];
    return E.parts(L.src, r, c.id).rows.map((p) => [`${p.label.replace(/^\d+k?m内の/, "")} ×${p.w}`, `${val(p.value, p.unit)}・分位${p.pct}`]);
  }
  function renderSheet() {
    const c = sel;
    if (!c) { renderIndex(); return; }
    const inCmp = compare.includes(c.id);
    $("#tools").innerHTML = (mobile() ? `<button type="button" class="back" id="tBack">← 戻る</button>` : "") +
      `<button type="button" id="tCmp" aria-pressed="${inCmp}" ${!inCmp && compare.length >= 6 ? "disabled" : ""}>${inCmp ? "比較に入れた<span class=\"ext\">（外す）</span>" : compare.length >= 6 ? "比較は6件まで" : "比較に入れる"}<span class="mono">${compare.length}/6</span></button><button type="button" id="tPrint">印刷<span class="ext">（A4縦1枚）</span></button>` +
      (mobile() ? "" : `<button type="button" class="close" id="tClose">一覧に戻る</button>`);
    $("#tCmp").onclick = () => toggleCompare(c.id);
    $("#tPrint").onclick = () => window.print();
    if ($("#tClose")) $("#tClose").onclick = () => select(null);
    if ($("#tBack")) $("#tBack").onclick = () => go(back);
    const s = sc(c, lens), z = zeroOf(c, lens);
    const rows = reportLenses().map((L) => {
      const v = sc(c, L), zz = zeroOf(c, L);
      const tag = L.my ? "<small>マイ</small>" : TAG[L.status] ? `<small>${TAG[L.status]}</small>` : L.reverse ? "<small>↑注意</small>" : "";
      return `<tr class="${L.id === lens.id ? "on" : ""}" data-l="${L.id}" title="${esc(L.name)}：${esc(factOf(c, L))}"><td class="n">${noTxt(L)}</td><td class="l">${esc(L.name)}${tag}</td><td class="b">${bar(v, L.median, L.id === lens.id)}</td><td class="s ${zz ? "z" : ""}">${zz || (v ?? "—")}</td><td class="f">${zz ? `分位${v}（0軒は同値）・` : ""}${esc(factOf(c, L))}</td></tr>`;
    }).join("");
    const pp = partsOf(c, lens), head = pp.length > 9 ? pp.slice(0, 3) : pp, rest = pp.length > 9 ? pp.slice(3) : [];
    const parts = `<div class="dt ${lens.my ? "my" : ""}">${head.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>` +
      (rest.length ? `<p class="inl">内訳 ${rest.map(([k, v]) => `${esc(k)} <b>${esc(v)}</b>`).join("・")}</p>` : "");
    const nearRows = c.near.map((n) => `<tr><td>${esc(n.name)}</td><td>${esc(n.cat)}</td><td>${km(n.d)}</td></tr>`).join("") || `<tr><td colspan="3">1km内に名前つきの登録なし</td></tr>`;
    const groundLine = c.ground.osm ? `学内の店・施設 ${c.in_campus_n}件は数えていません（敷地：OSM「${esc(c.ground.name || "名前なし")}」${c.ground.ha}ha）` : "OSM に敷地の面が無いため、学内の判定はしていません";
    $("#sheet").innerHTML = fields({ title: "生活環境報告書", no: "No." + String(c.id + 1).padStart(3, "0") }) +
      `<div class="place"><h1>${esc(c.univ)}</h1><div class="sub">${esc(c.campus || "（キャンパス名なし）")}　<span class="mono">${esc(c.address)}</span></div>
        <div class="grade"><span class="lbl">地図のレンズ</span><span class="g">${noTxt(lens)} ${esc(lens.name)}</span><b>${z ? `<span class="zb">${z}</span>` : s ?? "—"}</b></div></div>
      <div class="kv">
        <div><span class="lbl">最寄り駅（道のり）</span><b>${esc(c.station.name)} <span class="mono">${km(c.station.route_m)}・歩いて${c.walk_min}分</span></b></div>
        <div><span class="lbl">乗降客数（目安・2023）</span><b class="mono">${fmt(c.station.riders)}<span style="font-size:11px;color:var(--tx2)">人/日</span></b></div>
        <div><span class="lbl">路線</span><b class="mono">${c.station.lines}</b></div>
        <div><span class="lbl">繁華駅（直線）</span><b>${esc(c.hub.name)} <span class="mono">${km(c.hub.dist)}</span></b></div>
        <div><span class="lbl">学内（数えない）</span><b class="mono">${c.ground.osm ? c.in_campus_n + "件" : "判定なし"}</b></div>
      </div>
      <section class="sec"><h2><span><span class="n">1</span>レンズ（府内分位・目盛り＝中央値）</span><span>根拠の数字</span></h2><table class="lt">${rows}</table></section>
      <section class="sec bd"><h2><span><span class="n">2</span>内訳：${noTxt(lens)} ${esc(lens.name)}</span><span>${lens.r ? "半径" + km(lens.r) : lens.id === "kayoi" || lens.id === "saka" ? "駅からの道のり" : ""}</span></h2>
        ${parts}${lens.id === "saka" ? profileSvg(c) : ""}
        <p class="formula">式：${esc(lens.my ? lens.formula + "。" + ING.meta.rule.split("。")[1] + "。" : lens.formula)}${z ? ` このキャンパスは数えるものが0軒のため、分位${s}は0軒のキャンパス${zeroCount(lens)}か所と同じ値です。` : ""} <a href="#" data-help="${lens.id}">「？」で全文</a></p>${figSvg(c)}</section>
      <div class="two">
        <section class="sec"><h2><span><span class="n">3</span>バッジ（事実）</span></h2><table class="bt">${c.badges.map((b) => `<tr><td>${b.name}</td><td>${esc(b.text)}<small>${esc(b.note)}</small></td></tr>`).join("")}</table></section>
        <section class="sec"><h2><span><span class="n">4</span>近くの店・施設（距離順・最大8）</span><span>学外のみ</span></h2><table class="nt">${nearRows}<tr><td colspan="3" class="x">${groundLine}</td></tr></table></section>
      </div>` + footer("1/1");
    fitSheet();
    $$("#sheet tr[data-l]").forEach((r) => (r.onclick = () => setLens(r.dataset.l)));
    $("#sheet [data-help]").onclick = (e) => { e.preventDefault(); openHelp(lens.id); };
  }
  function fitSheet() {
    const s = $("#sheet"); s.classList.remove("dense");
    if (mobile()) return;
    if (s.scrollHeight > Math.round(s.offsetWidth * 297 / 210) + 2) s.classList.add("dense");
  }
  function openReport() { if (page !== "report") back = page; go("report"); }

  // ---------- マイレンズ ----------
  const WN = ING.meta.weights; // {1:すこし,2:わりと,3:とても}
  function startEdit(L, preset) {
    const src = L || preset;
    editing = src ? { id: L ? L.id : null, name: src.name, r: src.r, items: src.items.map((it) => ({ ...it })) } : { id: null, name: "", r: 1000, items: [] };
    renderMy();
    requestAnimationFrame(() => { const el = $("#pgMy .builder"); if (el) el.scrollIntoView({ block: "start" }); });
  }
  function renderMy() {
    const el = $("#pgMy");
    const list = mine.map((L) => {
      const ml = lensById["my-" + L.id], on = lens.id === ml.id;
      return `<li class="${on ? "on" : ""}"><div class="mh"><b>${esc(L.name)}</b><span class="mono">${L.r >= 1000 ? "1km" : "500m"}・材料${L.items.length}</span></div>
        <p class="fx">${esc(ml.formula)}</p>${L.note ? `<p class="nt2">${esc(L.note)}</p>` : ""}
        <div class="act"><button type="button" data-my-show="${esc(L.id)}" aria-pressed="${on}">${on ? "地図とカードに出している" : "地図とカードに出す"}</button><button type="button" data-my-edit="${esc(L.id)}">直す</button><button type="button" data-my-del="${esc(L.id)}">消す</button></div></li>`;
    }).join("");
    el.innerHTML = `<div class="myhead"><h2>マイレンズ</h2><p>材料を選んで、自分の軸を作れます（最大5つ・重み3段・範囲500m／1km）。計算はこの画面の中だけで行い、作ったものはこの端末にだけ保存されます。結果は既存のレンズと同じ分位で、総合点や順位は作りません。</p>
      <button type="button" class="outline" id="myNew">＋ 新しく作る</button></div>
      ${editing ? builderHTML() : ""}
      <ul class="mylist">${list || '<li class="empty">まだありません。</li>'}</ul>
      <p class="mini"><button type="button" id="myReset">最初の6つ（節約派・バイト派・一人暮らし初めて派・推し活派・夜型派・勉強集中派）を戻す</button></p>
      ${cannotHTML()}`;
    $("#myNew").onclick = () => startEdit(null);
    $("#myReset").onclick = () => {
      const have = new Set(mine.map((L) => L.id));
      MyLens.initial(ING).forEach((p) => { if (!have.has(p.id)) mine.push(p); });
      saveMine(); renderMy();
    };
    $$("[data-my-show]", el).forEach((b) => (b.onclick = () => { setLens("my-" + b.dataset.myShow); renderMy(); if (mobile()) go("find"); }));
    $$("[data-my-edit]", el).forEach((b) => (b.onclick = () => startEdit(mine.find((L) => L.id === b.dataset.myEdit))));
    $$("[data-my-del]", el).forEach((b) => (b.onclick = () => {
      const L = mine.find((x) => x.id === b.dataset.myDel);
      if (!confirm(`「${L.name}」を消します。この端末からなくなります。`)) return;
      mine = mine.filter((x) => x !== L);
      if (lens.id === "my-" + L.id) lens = lensById.meshi;
      saveMine(); renderMy();
    }));
    if (editing) bindBuilder(el);
    bindCannot(el);
  }
  function builderHTML() {
    const L = editing, n = L.items.length, full = n >= MyLens.MAX_ITEMS;
    const res = n ? E.compute({ ...L, name: L.name || "x" }, { loose: true }) : null;
    const errs = E.validate(L);
    const sel_ = new Set(L.items.map((i) => i.id));
    const items = L.items.map((it, k) => {
      const g = E.byId[it.id];
      const note = g.id === "late" ? "業態からの推定を含む（式は「？」）" : g.note && g.note.length <= 60 ? g.note : g.fixed ? "範囲に関係なし" : "";
      return `<li><div class="iname">${esc(E.label(g, it.rev, L.r))}${note ? `<small>${esc(note)}</small>` : ""}</div>
        <div class="seg w" role="group" aria-label="重み">${[1, 2, 3].map((w) => `<button type="button" data-w="${k}:${w}" aria-pressed="${+it.w === w}">${WN[w]}</button>`).join("")}</div>
        <div class="iops"><button type="button" data-rev="${k}" aria-pressed="${!!it.rev}">${it.rev ? "少ないほど高い" : g.dir < 0 ? "近い・少ないほど高い" : "多いほど高い"}<span>（逆にする）</span></button><button type="button" data-rm="${k}" aria-label="外す">外す</button></div></li>`;
    }).join("");
    const groups = [...new Set(ING.ingredients.map((g) => g.group))];
    const pal = groups.map((gr) => `<h4>${gr}</h4><div class="pal">${ING.ingredients.filter((g) => g.group === gr).map((g) =>
      `<button type="button" data-add="${g.id}" ${sel_.has(g.id) ? 'aria-pressed="true" disabled' : full ? "disabled" : ""} title="${esc(g.note || "")}">${esc(g.name)}</button>`).join("")}</div>`).join("");
    return `<section class="builder" aria-label="マイレンズを作る">
      <div class="bhead"><h3>${L.id ? "マイレンズを直す" : "マイレンズを作る"}</h3><button type="button" id="bCancel">やめる</button></div>
      <label class="f1"><span class="lbl">名前</span><input id="bName" maxlength="24" value="${esc(L.name)}" placeholder="例：自炊で節約" autocomplete="off"></label>
      <div class="f1"><span class="lbl">範囲（店・施設を数える半径）</span><div class="seg" role="group" aria-label="範囲">${MyLens.RADII.map((r) => `<button type="button" data-r="${r}" aria-pressed="${+L.r === r}">${r >= 1000 ? "1km（自転車）" : "500m（歩いて6分）"}</button>`).join("")}</div></div>
      <div class="f1"><span class="lbl">選んだ材料 ${n}/${MyLens.MAX_ITEMS}</span>${n ? `<ol class="items">${items}</ol>` : '<p class="hint">下の材料から選んでください。</p>'}</div>
      <div class="fxbox"><span class="lbl">式（このまま保存されます）</span><p class="mono">${n ? esc(E.formula({ ...L })) : "—"}</p>
        ${res && res.ok ? `<p class="prev">府内${C.length}キャンパスの中央値は${res.median}。${sel ? `${esc(short(sel))}は${res.scores[sel.id]}。` : ""}</p>` : ""}</div>
      <div class="bsave"><button type="button" class="primary" id="bSave" ${errs.length ? "disabled" : ""}>保存して地図とカードに出す</button><span class="err">${errs.length && (n || L.name) ? esc(errs[0]) : ""}</span></div>
      <div class="pals"><span class="lbl">材料（押すと入る・${full ? "5つ選んだので、外すと選べます" : "中身の説明は選ぶと出ます"}）</span>${pal}</div>
    </section>`;
  }
  function bindBuilder(el) {
    const b = $(".builder", el);
    const keep = () => { const y = $("#desk").scrollTop; renderMy(); $("#desk").scrollTop = y; };
    $("#bCancel", b).onclick = () => { editing = null; renderMy(); };
    $("#bName", b).oninput = (e) => { editing.name = e.target.value; const errs = E.validate(editing); $("#bSave").disabled = !!errs.length; $(".bsave .err").textContent = errs.length ? errs[0] : ""; };
    $$("[data-r]", b).forEach((x) => (x.onclick = () => { editing.r = +x.dataset.r; keep(); }));
    $$("[data-w]", b).forEach((x) => (x.onclick = () => { const [k, w] = x.dataset.w.split(":"); editing.items[+k].w = +w; keep(); }));
    $$("[data-rev]", b).forEach((x) => (x.onclick = () => { const it = editing.items[+x.dataset.rev]; it.rev = !it.rev; keep(); }));
    $$("[data-rm]", b).forEach((x) => (x.onclick = () => { editing.items.splice(+x.dataset.rm, 1); keep(); }));
    $$("[data-add]", b).forEach((x) => (x.onclick = () => { if (editing.items.length < MyLens.MAX_ITEMS) { editing.items.push({ id: x.dataset.add, w: 2, rev: false }); keep(); } }));
    $("#bSave", b).onclick = () => {
      if (E.validate(editing).length) return;
      const L = { id: editing.id || "u" + Date.now().toString(36), name: editing.name.trim(), r: editing.r, items: editing.items.map((i) => ({ id: i.id, w: +i.w, rev: !!i.rev })) };
      const i = mine.findIndex((x) => x.id === L.id);
      if (i >= 0) mine[i] = { ...mine[i], ...L, preset: false }; else mine.push(L);
      editing = null; saveMine(); setLens("my-" + L.id); renderMy();
      if (mobile()) go("find");
    };
  }
  function saveMine() {
    const ok = store.save(mine);
    rebuildLenses();
    if (!lensById[lens.id]) lens = lensById.meshi; else lens = lensById[lens.id];
    renderLenses(); renderRailFoot(); renderMapHead(); renderCarousel(); hm.redraw();
    if (!ok) alert("この端末では保存できませんでした（プライベートブラウズなど）。ページを閉じるまでは使えます。");
  }
  function cannotHTML() {
    const cards = ING.cannot.map((x) => `<li><div class="ch"><span class="no-tag">作れない</span><b>${esc(x.name)}</b></div><p>${esc(x.why)}</p>
      <p class="alt">${esc(x.alt_note)}${x.alt.length ? "：" + x.alt.map((a) => `<span class="ing">${esc(a.label)}</span>`).join("＋") : ""}</p>
      ${x.alt.length ? `<button type="button" data-alt="${x.id}">この材料で作る</button>` : ""}</li>`).join("");
    const ws = wishes.map((w, i) => `<li><span>${esc(w.text)}</span><span class="mono">${esc(w.at)}</span><button type="button" data-wdel="${i}">消す</button></li>`).join("");
    return `<section class="cannot" aria-label="作れない軸"><h2>作れない軸</h2>
      <p>材料が無いものは、計算するふりをしません。代わりに近い材料なら作れるものは、ボタンでその材料を入れた作成画面を開きます。</p>
      <ul class="clist">${cards}</ul>
      <div class="wish"><h3>ほかに欲しい軸（要望のメモ）</h3>
        <p>${esc(ING.meta.wish_rule)}。どこにも送信されません。</p>
        <div class="frow"><input id="wishIn" maxlength="40" placeholder="例：自転車置き場の多さ" autocomplete="off"><button type="button" id="wishAdd">記録する</button></div>
        ${ws ? `<ul class="wlist">${ws}</ul>` : ""}</div></section>`;
  }
  function bindCannot(el) {
    $$("[data-alt]", el).forEach((b) => (b.onclick = () => {
      const x = ING.cannot.find((y) => y.id === b.dataset.alt);
      startEdit(null, { name: ("代わり：" + x.name).slice(0, 24), r: 1000, items: x.alt.map((a) => ({ id: a.id, w: a.w, rev: !!a.rev })) });
    }));
    const add = () => {
      const t = $("#wishIn").value.trim(); if (!t) return;
      wishes.push({ text: t, at: new Date().toISOString().slice(0, 10) }); store.saveWishes(wishes); renderMy();
    };
    $("#wishAdd").onclick = add;
    $("#wishIn").onkeydown = (e) => { if (e.key === "Enter") add(); };
    $$("[data-wdel]", el).forEach((b) => (b.onclick = () => { wishes.splice(+b.dataset.wdel, 1); store.saveWishes(wishes); renderMy(); }));
  }

  // ---------- 比較 ----------
  function toggleCompare(id) {
    const i = compare.indexOf(id);
    if (i >= 0) compare.splice(i, 1); else if (compare.length < 6) compare.push(id);
    saveCompare(); renderTabs(); renderRailFoot(); hm.draw();
    if (page === "report") renderSheet();
    if (page === "cmp") renderCompare();
    for (const box of [$("#cards"), $("#carousel")]) if (box) {
      const y = box.scrollLeft;
      $$("[data-card]", box).forEach((el) => { const c = C[+el.dataset.card]; const t = document.createElement("div"); t.innerHTML = cardHTML(c, { map: box.id === "carousel" }); el.replaceWith(t.firstElementChild); });
      bindCards(box); box.scrollLeft = y;
    }
  }
  function renderCompare() {
    const d = $("#pgCmp"), cs = compare.map((i) => C[i]);
    const head = `<div class="dh"><h2>比較（${cs.length}/6）</h2>${cs.length ? '<button type="button" id="cmpClear">すべて外す</button>' : ""}</div>`;
    if (!cs.length) {
      d.innerHTML = head + `<div class="empty">まだ何も入っていません。カードの「＋比較」か報告書の「比較に入れる」で、最大6キャンパスまで横に並べて比べられます。</div>`;
      return;
    }
    const th = cs.map((c) => `<th>${esc(c.univ)}<small>${esc(c.campus || "—")}・${esc(c.city)}</small><button type="button" data-rm="${c.id}">外す</button><button type="button" data-open="${c.id}">報告書</button></th>`).join("");
    const row = (label, f, cls = "") => `<tr class="${cls}"><td>${label}</td>${cs.map((c) => `<td>${f(c)}</td>`).join("")}</tr>`;
    const grp = (t) => `<tr class="grp"><td>${t}</td>${cs.map(() => "<td></td>").join("")}</tr>`;
    const cell = (L) => (c) => {
      const v = sc(c, L), z = zeroOf(c, L);
      return `<div class="sc"><b class="${z ? "z" : ""}">${z || (v ?? "—")}</b>${bar(v, L.median, L.id === lens.id)}</div><span class="f">${z ? `分位${v}（0軒は同値）・` : ""}${esc(factOf(c, L))}</span>`;
    };
    const body = [
      grp("場所"),
      row("最寄り駅", (c) => `${esc(c.station.name)}<span class="f">歩いて${c.walk_min}分（${km(c.station.route_m)}）・${c.station.lines}路線・${fmt(c.station.riders)}人/日</span>`),
      row("繁華駅", (c) => `${esc(c.hub.name)}<span class="f">直線 ${km(c.hub.dist)}</span>`),
      row("ひとこと", (c) => `<span class="f">${esc(c.summary)}</span>`),
      ...[...GROUPS, "マイレンズ"].flatMap((g) => {
        const ls = LENSES.filter((L) => L.group === g);
        return ls.length ? [grp("レンズ（" + g + "）"), ...ls.map((L) => row(`${noTxt(L)} ${esc(L.name)}${L.reverse ? " ↑注意" : ""}`, cell(L), L.id === lens.id ? "on" : ""))] : [];
      }),
      grp("バッジ（事実）"),
      ...["kisei", "shukatsu", "ame", "komatta", "uchiage"].map((id) => row(cs[0].badges.find((b) => b.id === id).name, (c) => esc(c.badges.find((b) => b.id === id).text))),
    ].join("");
    d.innerHTML = head + `<div class="cmpwrap"><table class="ct"><thead><tr><th>キャンパス</th>${th}</tr></thead><tbody>${body}</tbody></table></div>
      <p class="cmpnote">数字は府内${C.length}キャンパス中の分位（順位ではありません）。いちばん良いものに印は付けていません。どれが合うかはレンズの組み合わせと暮らし方で変わります。総合点は作っていません。式は「？」。</p>`;
    $$("[data-rm]", d).forEach((b) => (b.onclick = () => toggleCompare(+b.dataset.rm)));
    $$("[data-open]", d).forEach((b) => (b.onclick = () => { select(C[+b.dataset.open], { focus: !mobile() }); openReport(); }));
    $$(".ct tr", d).forEach((r, i) => { const L = LENSES.find((x) => r.firstElementChild && r.firstElementChild.textContent.startsWith(noTxt(x) + " " + x.name)); if (L) { r.style.cursor = "pointer"; r.onclick = () => setLens(L.id); } });
    $("#cmpClear").onclick = () => { compare = []; saveCompare(); renderTabs(); hm.draw(); renderCompare(); };
  }

  // ---------- 式と出典（？） ----------
  function openHelp(id) {
    const d = $("#help");
    const lensRows = LENSES.map((L) => `<tr class="${L.id === id ? "on" : ""}" id="h-${L.id}"><td>${noTxt(L)} ${esc(L.name)}</td><td class="st">${L.my ? "マイレンズ（この端末）" : L.group + "・" + (L.status === "概算" ? "概算（推定を含む）" : L.status)}</td><td>${esc(L.formula)}${!L.my && L.count ? `<br><small>0軒の扱い：${zeroTied(L) ? `${esc(L.count.label)}が0のキャンパス（${zeroCount(L)}か所）は分位が同じ値になるため、数字の代わりに「0${L.count.unit}」と書く` : `${esc(L.count.label)}が0でも、ほかの材料で分位に差が付くので数字のまま出す（0の数は根拠の数字に書く）`}</small>` : ""}</td></tr>`).join("");
    const corr = M.corrections.map((r) => `<tr><td>${{ rename: "読み替え", exclude: "除外", add: "追加", move: "移転" }[r.action]}</td><td>${esc(r.p29_name ? r.p29_name + " " + r.p29_campus : "（P29 に無し）")}${r.new_univ ? " → " + esc(r.new_univ + " " + r.new_campus) : ""}</td><td>${esc(r.reason)}</td></tr>`).join("");
    const ings = ING.ingredients.map((g) => `<tr><td>${esc(g.name)}</td><td class="st">${esc(g.group)}・${g.fixed ? "範囲に関係なし" : "500m／1km"}・${g.unit}</td><td>${esc(g.note || (g.cats ? "学外の " + g.cats.join("・") + " の数" : ""))}</td></tr>`).join("");
    d.innerHTML = `<div class="dh"><h2>式と出典</h2><button type="button" autofocus onclick="this.closest('dialog').close()">閉じる</button></div><div class="db">
      <p>${esc(M.scope)}。キャンパスの周りの店・施設・駅・坂を数え、府内${C.length}キャンパスの中での位置（分位）で示します。総合点・総合順位は作りません。偏差値・入試・就職などの教育情報は扱いません。</p>
      <h3>分位の読み方</h3><p>${esc(M.pct_rule)}。棒の細い縦線は、${C.length}キャンパスの中央値です。数える店が0軒のキャンパスはどれも同じ分位になるので、画面では数字の代わりに「0軒」と書き、分位は横に小さく添えます（推し活など、ほかの材料で差が付くレンズは数字のまま）。</p>
      <h3>レンズの式</h3><table>${lensRows}</table>
      <h3>マイレンズの計算</h3><p>${esc(ING.meta.rule)}。</p>
      <h3>マイレンズの材料（${ING.ingredients.length}種）</h3><table>${ings}</table>
      <h3>深夜営業の店（夜の明るさ・材料）</h3><p>${esc(M.late_rule)}。</p>
      <h3>作れない軸</h3><table>${ING.cannot.map((x) => `<tr><td>${esc(x.name)}</td><td class="st">作れない</td><td>${esc(x.why)} ${esc(x.alt_note)}</td></tr>`).join("")}${M.held.map((h) => `<tr><td>${esc(h.name)}（レンズ）</td><td class="st">画面に出さない</td><td>${esc(h.why)}</td></tr>`).join("")}</table>
      <h3>カードの一言・歩いて○分</h3><p>${esc(M.summary_rule)}。</p>
      <h3>学内の店・施設</h3><p>${esc(M.in_campus_rule)}。</p>
      <h3>繁華駅の式（打ち上げ・推し活）</h3><p>${esc(M.hub_rule)}。</p>
      <h3>キャンパス一覧の補正</h3><p>国土数値情報 P29（2023年）の大学84行を土台に、下の補正だけを当てて${C.length}キャンパスにしています（pipeline/campus_corrections.csv）。</p><table>${corr}</table>
      <h3>寄った地図の線</h3><p>OSM の高速道路・国道・県道など（tertiary 以上）と鉄道を、キャンパスから1.5km以内だけ細く描いています。駅は国土数値情報 S12 の駅。</p>
      <h3>出典</h3><ul class="src">${M.sources.map((s) => `<li><b>${esc(s.k)}</b>　${esc(s.text)}</li>`).join("")}</ul>
      <p><small>注意：${esc(M.notice)}</small></p></div>`;
    d.showModal();
    if (id) { const r = $("#h-" + id, d); if (r) r.scrollIntoView({ block: "center" }); }
  }
  $("#helpBtn").onclick = () => openHelp(lens.id);
  $("#home").onclick = (e) => { e.preventDefault(); select(null); hm.fit(); go(mobile() ? "find" : "report"); };

  // ---------- 画面の切り替え ----------
  const TABS = [["map", "地図"], ["find", "さがす"], ["my", "マイレンズ"], ["cmp", "比較"]];
  function renderTabs() {
    const cur = page === "report" ? (mobile() ? back : "report") : page;
    const lab = (k, t) => (k === "cmp" ? `${t} <b class="mono">${compare.length}/6</b>` : t);
    $("#tabbar").innerHTML = TABS.map(([k, t]) => `<button type="button" data-page="${k}" aria-current="${cur === k ? "page" : "false"}">${lab(k, t)}</button>`).join("");
    const ptabs = [["report", "報告書と地図"], ["find", "さがす"], ["my", "マイレンズ"], ["cmp", "比較"]];
    $("#ptabs").innerHTML = ptabs.map(([k, t]) => `<button type="button" class="tb" data-page="${k}" aria-current="${cur === k ? "page" : "false"}">${lab(k, t)}</button>`).join("");
    $$("[data-page]", $("#app")).forEach((b) => { if (b.tagName === "BUTTON") b.onclick = () => go(b.dataset.page); });
  }
  const scrollMem = {};
  function go(p) {
    if (p === "map" && !mobile()) p = "report";
    scrollMem[page] = $("#desk").scrollTop;
    page = p;
    $("#app").dataset.page = p;
    renderTabs(); renderPage();
    $("#desk").scrollTop = p === "report" ? 0 : scrollMem[p] || 0;
    requestAnimationFrame(scrollChips);
    if (p === "map") { renderCarousel(); requestAnimationFrame(() => { window.dispatchEvent(new Event("resize")); if (sel) { focus(sel); scrollCarouselTo(sel, true); } }); }
    syncHash();
  }
  function renderPage() {
    if (page === "report") renderSheet();
    else if (page === "find") renderFind();
    else if (page === "my") renderMy();
    else if (page === "cmp") renderCompare();
    if (!mobile() && page !== "report") $("#tools").innerHTML = "";
  }

  // ---------- 選択 ----------
  function select(c, o = {}) {
    sel = c;
    if (c) { counts(c); if (o.focus !== false) focus(c); }
    if (page === "report" || (!mobile() && c && o.from === "map")) { if (!mobile() && page !== "report") go("report"); else renderSheet(); }
    renderMapHead(); renderRailFoot(); hm.draw(); syncHash();
    for (const box of [$("#cards"), $("#carousel")]) if (box) $$("[data-card]", box).forEach((el) => el.classList.toggle("on", c && +el.dataset.card === c.id));
    if (page === "my" && editing) { const y = $("#desk").scrollTop; renderMy(); $("#desk").scrollTop = y; }
  }

  // ---------- URL ----------
  function syncHash() {
    const h = `#p=${page}&l=${encodeURIComponent(lens.id)}` + (sel ? `&c=${sel.id}` : "") + (sortMode !== "kana" ? "&sort=" + sortMode : "");
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  $("#scope").textContent = M.scope;
  $("#nCampus").textContent = C.length;
  const q = new URLSearchParams(location.hash.slice(1));
  if (q.get("l") && lensById[q.get("l")]) lens = lensById[q.get("l")];
  if (q.get("sort") === "region") sortMode = "region";
  renderLenses(); renderRailFoot(); renderMapHead();
  let p0 = q.get("p") || (q.get("cmp") ? "cmp" : q.get("list") ? "find" : null);
  if (q.get("c") && C[+q.get("c")]) { sel = C[+q.get("c")]; counts(sel); if (!p0) p0 = mobile() ? "report" : "report"; }
  if (p0 === "report" && mobile()) back = "find";
  go(p0 && ["map", "find", "report", "my", "cmp"].includes(p0) ? p0 : mobile() ? "find" : "report");
  if (sel) focus(sel);
  if (q.get("help")) openHelp(lens.id);
  if (q.get("new")) startEdit(null);
  matchMedia("(max-width:760px)").addEventListener("change", () => { renderTabs(); renderPage(); renderCarousel(); });
  if ("serviceWorker" in navigator && /^(https:|http:\/\/(localhost|127\.0\.0\.1))/.test(location.href) && !navigator.webdriver) navigator.serviceWorker.register("sw.js").catch(() => {});
  window.__ready = true;
})();
