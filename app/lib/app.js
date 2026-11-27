/* 360°大学選択 フェーズ1 本実装（B案「受験生の指令室」）
   データ：data/campuses.json・places.json・cells.json（pipeline/07_export.py の出力）
   画面：左＝レンズ、中央＝報告書（A4縦・主）、右＝地図（従）。スマホは地図全面＋下端のレンズ＋下からの報告書シート */
(async function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (n) => (n == null ? "—" : Math.round(n).toLocaleString("ja-JP"));
  const km = (m) => (m == null ? "—" : m >= 1000 ? (m / 1000).toFixed(1) + "km" : Math.round(m) + "m");
  const pad = (n) => String(n).padStart(2, "0");
  const mobile = () => matchMedia("(max-width:760px)").matches;

  const [D, PL, CELLS] = await Promise.all(["campuses", "places", "cells"].map((f) => fetch(`data/${f}.json`).then((r) => r.json())));
  const M = D.meta, LENSES = D.lenses, C = D.campuses;
  const lensById = Object.fromEntries(LENSES.map((L) => [L.id, L]));
  const NOT_BAITO = new Set(["公園", "バス停", "交番・警察", "役所", "公民館", "図書館"]);
  const STATUS = { "正式": "", "保留": "式見直し中" };
  const GROUPS = ["基本", "追加", "変わり種"];
  const short = (c) => (c.campus ? c.univ + "・" + c.campus.replace(/キャンパス.*$/, "") : c.univ);
  const full = (c) => c.univ + (c.campus ? " " + c.campus : "");
  const step = (s) => (s == null ? -1 : s < 20 ? 0 : s < 40 ? 1 : s < 60 ? 2 : s < 80 ? 3 : 4);
  const SPK = ["#5d636c", "#7e858e", "#a3a9b1", "#c9cdd3", "#eef0f3"];

  // 地域（一覧の並び。順位ではない）
  const REGION = [
    ["大阪市", /^大阪市/], ["北摂", /^(豊中|池田|吹田|高槻|茨木|箕面|摂津|三島郡|豊能郡)/],
    ["北河内", /^(守口|枚方|寝屋川|大東|門真|四條畷|交野)/], ["中河内", /^(八尾|柏原|東大阪)/],
    ["南河内", /^(富田林|河内長野|松原|羽曳野|藤井寺|大阪狭山|南河内郡)/], ["堺・泉州", /./],
  ];
  const regionOf = (c) => REGION.find(([, re]) => re.test(c.city))[0];

  // 状態
  let lens = lensById.meshi, sel = null;
  let compare = [];
  try { compare = JSON.parse(localStorage.getItem("ccv-compare") || "[]").filter((i) => C[i]); } catch (e) { compare = []; }
  const saveCompare = () => { try { localStorage.setItem("ccv-compare", JSON.stringify(compare)); } catch (e) { /* 保存できなくても動く */ } };

  // ---------- 地図 ----------
  const cellIdx = new Map(CELLS.cells.map((r, i) => [r[0], i]));
  const GREY = ["#23262b", "#2c2f35", "#373b42", "#464b53", "#5a6069"];
    function cellStyle(cell) {
    if (cell.kind === 0) return null;
    if (cell.kind === 2) return { fill: "#141518", scale: 0.92 };
    const i = cellIdx.get(cell.h3);
    let k;
    if (lens.id === "saka") {
      const z = CELLS.elev[i]; k = z == null ? 0 : z >= 150 ? 4 : z >= 70 ? 3 : z >= 30 ? 2 : z >= 10 ? 1 : 0;
    } else if (CELLS.counts[lens.id]) {
      const n = CELLS.counts[lens.id][i], th = ["meshi", "baito", "hitori"].includes(lens.id) ? [1, 4, 12, 36] : [1, 2, 4, 8];
      k = n >= th[3] ? 4 : n >= th[2] ? 3 : n >= th[1] ? 2 : n >= th[0] ? 1 : 0;
    } else {
      const d = cell.dens; k = d > 10000 ? 4 : d > 5000 ? 3 : d > 2000 ? 2 : d > 300 ? 1 : 0;
    }
    // 寄ったとき（キャンパスの輪を見ているとき）は六角形を沈めて、数えた点を前に出す
    if (closeView()) return { fill: "#17191c", scale: 0.97 };
    return { fill: GREY[k], scale: 0.9 };
  }
  const closeView = () => hm && hm.view.s0 && hm.view.s / hm.view.s0 > 4;
  function bgNote() {
    if (sel && closeView()) return "寄ると六角形の濃淡を消し、店・施設を点で描く";
    if (lens.id === "saka") return "六角形＝標高（10・30・70・150m）";
    if (CELLS.counts[lens.id]) return "六角形＝このレンズで数える店・施設の数";
    return "六角形＝人口密度（2020年）";
  }

  // 店・施設の点（選んだキャンパスの1km以内）
  const P = PL.p.map((r) => ({ lon: r[0], lat: r[1], cat: PL.cats[r[2]], name: r[3], inc: r[4] }));
  const dist = (a, lon, lat) => Math.hypot((lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), (lat - a.lat) * 110950);
  let near = [];
  function counts(c) { near = P.map((p) => ({ p, d: dist(c, p.lon, p.lat) })).filter((x) => x.d <= 1000 && x.p.cat !== "バス停"); }
  // そのレンズで数える店・施設か（距離は別に見る）
  function counted(L, p) {
    if (!L.r || !L.cats || (Array.isArray(L.cats) && !L.cats.length)) return false;
    return L.cats === "BAITO" ? !NOT_BAITO.has(p.cat) : L.cats.includes(p.cat);
  }

  const canvas = $("#map");
  let hm, hover = null, lastClose = null;
  const pos = (c) => hm.toScreen(...hm.fromLatLng(c.lat, c.lon));
  function overlay(ctx, view) {
    if (!hm) return;
    const m2px = view.s / 10; // 1単位＝10m
    if (sel) drawSelection(ctx, sel, m2px);
    drawNumbers(ctx, view);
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
    // 敷地（学内の範囲）
    if (c.ground.ring) {
      ctx.strokeStyle = "#5d636c"; ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
      for (const ring of c.ground.ring) {
        ctx.beginPath();
        ring.forEach(([lo, la], i) => { const [px, py] = hm.toScreen(...hm.fromLatLng(la, lo)); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // 1km内の店・施設：数えないものは暗い小点、数えたものは明るい点、学内は白抜き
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
    // 経路（通いやすさ・坂道）
    if ((lens.id === "kayoi" || lens.id === "saka") && c.slope.route) {
      ctx.strokeStyle = "#e3b341"; ctx.lineWidth = 2; ctx.lineJoin = "round";
      ctx.beginPath();
      c.slope.route.forEach(([lo, la], i) => { const [px, py] = hm.toScreen(...hm.fromLatLng(la, lo)); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.stroke();
      const [lo, la] = c.slope.route[0], [sx, sy] = hm.toScreen(...hm.fromLatLng(la, lo));
      ctx.fillStyle = "#111214"; ctx.fillRect(sx - 4, sy - 4, 8, 8); ctx.strokeRect(sx - 4, sy - 4, 8, 8);
      ctx.font = "500 11px 'IBM Plex Sans JP'"; ctx.fillStyle = "#e3b341";
      // 駅名はキャンパスと反対側に置き、キャンパスの名札と重ねない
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
    const sc = (c) => c.scores[lens.id];
    const order = [...C].sort((a, b) => (b === sel) - (a === sel) || compare.includes(b.id) - compare.includes(a.id) || a.id - b.id);
    placed = [];
    const boxes = [];
    for (const c of order) {
      const [x, y] = pos(c);
      if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
      const s = sc(c), t = s == null ? "—" : String(s);
      ctx.font = `${c === sel ? 600 : 500} ${c === sel ? fs + 3 : fs}px 'IBM Plex Mono'`;
      const w = ctx.measureText(t).width + 4, h = (c === sel ? fs + 3 : fs) + 2;
      const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      const hitBox = boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
      if (hitBox && c !== sel) {
        ctx.fillStyle = s == null ? "#3a3d43" : SPK[step(s)]; ctx.fillRect(x - 1, y - 1, 2, 2);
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
      ctx.fillStyle = s == null ? "#5d636c" : SPK[step(s)];
      ctx.fillText(t, x, y + 0.5);
      if (compare.includes(c.id)) { ctx.fillStyle = "#7a6228"; ctx.fillRect(box[0] + 1, box[3] + 1, w - 2, 1.5); }
    }
    ctx.restore();
  }
  hm = new HexMap({
    data: CELLS, canvas,
    insets: () => (mobile() ? { t: 16, r: 12, b: 16, l: 12 } : { t: 24, r: 20, b: 20, l: 20 }),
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
    const c = nearestCampus(e); if (c) select(c, { focus: false });
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const c = nearestCampus(e), t = $("#tip");
    if (c !== hover) { hover = c; canvas.style.cursor = c ? "pointer" : "grab"; hm.draw(); }
    if (!c) { t.style.display = "none"; return; }
    const r = canvas.getBoundingClientRect();
    t.textContent = `${short(c)}　${lens.name} ${c.scores[lens.id] ?? "—"}`;
    t.style.left = e.clientX - r.left + "px"; t.style.top = e.clientY - r.top + "px"; t.style.display = "block";
  });
  canvas.addEventListener("pointerleave", () => { $("#tip").style.display = "none"; hover = null; hm.draw(); });
  function focus(c) {
    const v = hm.view, [x, y] = hm.fromLatLng(c.lat, c.lon);
    const want = (Math.min(v.w, v.h) * 0.36) / 100; // 1km（100単位）が短辺の36%
    // スマホは報告書のシートが下から被さるので、見えている上の帯の中央に寄せる
    const cy = mobile() ? Math.max(60, 46 + innerHeight * 0.22 - canvas.getBoundingClientRect().top) / 2 : v.h / 2;
    const s = mobile() ? Math.min(want, (cy * 2 * 0.8) / 200) : want;
    v.s = Math.max(s, v.s0 * 2.5); v.tx = v.w / 2 - x * v.s; v.ty = cy - y * v.s; hm.redraw();
  }
  $("#zin").onclick = () => hm.zoomBy(1.5);
  $("#zout").onclick = () => hm.zoomBy(1 / 1.5);
  $("#zfit").onclick = () => hm.fit();

  // ---------- レンズ ----------
  const shown = LENSES; // 終電逃し耐性はフェーズ2送りで、データにも入れていない
  function renderLenses() {
    $("#lensList").innerHTML = GROUPS.map((g) => `<div class="grp">${g}</div>` + shown.filter((L) => L.group === g).map((L) =>
      `<button type="button" class="lens ${L.id === lens.id ? "on" : ""} ${L.status === "保留" ? "held" : ""}" data-lens="${L.id}" aria-pressed="${L.id === lens.id}">
        <span class="no">${pad(L.no)}</span><span>${L.name}${L.reverse ? ' <span class="rev">↑注意</span>' : ""}</span><span class="st">${STATUS[L.status]}</span></button>`).join("")).join("");
    $("#lensbar").innerHTML = GROUPS.map((g) => `<span class="g">${g}</span>` + shown.filter((L) => L.group === g).map((L) =>
      `<button type="button" class="${L.id === lens.id ? "on" : ""} ${L.status === "保留" ? "held" : ""}" data-lens="${L.id}" aria-pressed="${L.id === lens.id}"><small>${pad(L.no)}${L.status === "保留" ? " 見直し中" : L.reverse ? " ↑注意" : ""}</small>${L.name}</button>`).join("")).join("");
    document.querySelectorAll("[data-lens]").forEach((b) => (b.onclick = () => setLens(b.dataset.lens)));
    const on = $("#lensbar button.on"); if (on && mobile()) on.scrollIntoView({ inline: "nearest", block: "nearest" });
  }
  // 左下：78キャンパスの位置（1本＝1キャンパス）。選んだキャンパスは琥珀、比較表のものは下に印。順位ではなく分布を見る凡例
  function renderRailFoot() {
    const v = C.map((c) => [c, c.scores[lens.id]]).filter(([, x]) => x != null);
    const first = lens.formula.split("。")[0] + "。";
    if (!v.length) {
      $("#railFoot").innerHTML = `<h4><span>78キャンパスの位置</span><span class="mono">—</span></h4><p>${esc(first)} <a href="#" class="lk" data-help="${lens.id}">式の全文</a></p>`;
    } else {
      const ticks = v.map(([c, x]) => `<line x1="${(x * 1.9 + 5).toFixed(1)}" x2="${(x * 1.9 + 5).toFixed(1)}" y1="${c === sel ? 4 : 10}" y2="${c === sel ? 34 : 30}" stroke="${c === sel ? "#e3b341" : SPK[step(x)]}" stroke-width="${c === sel ? 2 : 1}" opacity="${c === sel ? 1 : 0.75}"/>` +
        (compare.includes(c.id) ? `<rect x="${(x * 1.9 + 3.5).toFixed(1)}" y="34" width="3" height="3" fill="#7a6228"/>` : "")).join("");
      const md = lens.median != null ? `<line x1="${lens.median * 1.9 + 5}" x2="${lens.median * 1.9 + 5}" y1="2" y2="38" stroke="#8a9099" stroke-dasharray="2 2"/>` : "";
      $("#railFoot").innerHTML = `<h4><span>78キャンパスの位置（${esc(lens.name)}）</span><span class="mono">n=${v.length}</span></h4>
        <svg viewBox="0 0 200 48" aria-hidden="true">${md}${ticks}<line x1="5" x2="195" y1="30.5" y2="30.5" stroke="#3a3d43"/><text x="5" y="46" fill="#5d636c" font-size="8" font-family="IBM Plex Mono">0</text><text x="${lens.median * 1.9 + 5}" y="46" fill="#8a9099" font-size="8" text-anchor="middle" font-family="IBM Plex Mono">中央値</text><text x="195" y="46" fill="#5d636c" font-size="8" text-anchor="end" font-family="IBM Plex Mono">100</text></svg>
        <p>${sel ? `<b style="color:var(--amb)">${esc(short(sel))}</b> は ${sel.scores[lens.id] ?? "—"}。` : ""}${esc(first)} <a href="#" class="lk" data-help="${lens.id}">式の全文</a></p>`;
    }
    $("#railFoot [data-help]").onclick = (e) => { e.preventDefault(); openHelp(lens.id); };
  }
  function renderMapHead() {
    const held = lens.status === "保留";
    $("#maphead").innerHTML = `<b>${pad(lens.no)} ${lens.name}</b>${held ? '<span class="rev">式見直し中：数字は出していません</span>' : lens.reverse ? '<span class="rev">数字が大きいほど上りがきつい（向きが逆）</span>' : "数字＝府内" + C.length + "キャンパス中の分位"}`;
    const steps = [10, 30, 50, 70, 90].map((v) => `<span style="color:${SPK[step(v)]}">${v}</span>`).join("");
    const r = lens.r ? (lens.r >= 1000 ? lens.r / 1000 + "km" : lens.r + "m") : null;
    $("#mapkey").innerHTML = `<span class="steps" aria-label="明るさの段階">${steps}</span><span>${bgNote()}</span>` +
      (sel && closeView() ? (r && lens.cats && lens.cats.length !== 0 ? `<span><i class="cnt"></i>${r}内で数えた</span><span><i class="in"></i>学内（数えない）</span>` : "") +
        `<span><i class="ctx"></i>その他の店・施設</span>` + (sel.ground.ring ? `<span><i class="gd"></i>敷地（OSM）</span>` : "") : "") +
      (sel && (lens.id === "kayoi" || lens.id === "saka") ? `<span><i class="rt"></i>駅からの道のり（OSM の道路）</span>` : "");
  }
  function setLens(id) {
    lens = lensById[id];
    renderLenses(); renderRailFoot(); renderMapHead(); renderSheet(); hm.redraw(); syncHash();
  }

  // ---------- 報告書 ----------
  function bar(s, med, on) {
    if (s == null) return `<div class="bar na"></div>`;
    return `<div class="bar ${on ? "on" : ""}"><i style="width:${s}%"></i>${med != null ? `<span class="md" style="left:${med}%"></span>` : ""}</div>`;
  }
  function fields(extra) {
    return `<div class="hd"><div class="t"><b>${extra.title}</b>360°大学選択｜大阪府</div><div class="no">${extra.no}</div></div>
      <div class="fields">
        <div><span class="lbl">範囲</span><span class="v">半径500m・1km（直線）</span><span class="v">駅まで：道路の道のり</span></div>
        <div><span class="lbl">出典（全文は末尾）</span><span class="v">OSM ${esc(M.osm_date)}・国土数値情報</span><span class="v">地理院DEM・国勢調査2020</span></div>
        <div><span class="lbl">作成日</span><span class="v">${esc(M.generated)}</span><span class="v">フェーズ1</span></div>
        <div><span class="lbl">分位の母数</span><span class="v">n=${C.length}</span><span class="v">順位ではない</span></div>
      </div>`;
  }
  function footer(page) {
    return `<div class="foot"><p class="notice">${esc(M.notice)}</p>
      <p>出典：${esc(M.source_line)}</p>
      <div class="pg"><span>${esc(M.scope)}</span><span>${page}</span></div></div>`;
  }
  function renderIndex() {
    const by = {};
    for (const c of C) (by[regionOf(c)] ||= []).push(c);
    const html = REGION.map(([r]) => {
      const list = (by[r] || []).sort((a, b) => b.lat - a.lat);
      return `<h3>${r}（${list.length}）</h3>` + list.map((c) => {
        const s = c.scores[lens.id];
        return `<button type="button" data-c="${c.id}" class="${compare.includes(c.id) ? "cmp" : ""}"><span class="nmx">${esc(c.univ)} <span class="c">${esc((c.campus || "").replace(/キャンパス.*$/, ""))}</span></span>${bar(s, lens.median, false)}<span class="s">${s ?? "—"}</span></button>`;
      }).join("");
    }).join("");
    $("#sheet").innerHTML = fields({ title: "キャンパス一覧", no: "INDEX" }) +
      `<div class="lead"><h1>キャンパスを選んでください</h1><p>地図の数字か下の行を押すと、そのキャンパスの報告書になります。並びは地域ごとに北から南で、順位ではありません。数字は「${pad(lens.no)} ${esc(lens.name)}」の分位${lens.status === "保留" ? "（式見直し中のため数字なし）" : ""}。</p></div>
      <div class="idx">${html}</div>` + footer("一覧");
    $("#sheet").querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => select(C[+b.dataset.c], { focus: true })));
    $("#tools").innerHTML = `<span>${mobile() ? "下のレンズで数字が変わります" : "左のレンズを切り替えると、一覧の数字と地図が変わります"}</span><span class="sp">${C.length}キャンパス・${esc(M.osm_date)}時点</span>` +
      (mobile() ? `<button type="button" class="close" id="tClose">地図に戻る</button>` : "");
    if ($("#tClose")) $("#tClose").onclick = () => { listOpen = false; $("#desk").classList.remove("open"); syncHash(); };
  }
  function profileSvg(c) {
    const pr = c.slope.profile; if (!pr || pr.length < 2) return "";
    const W = 600, H = 44, d1 = pr[pr.length - 1][0] || 1;
    const zs = pr.map((p) => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), span = Math.max(20, z1 - z0);
    const pts = pr.map(([d, z]) => `${((d / d1) * W).toFixed(1)},${(H - 4 - ((z - z0) / span) * (H - 12)).toFixed(1)}`).join(" ");
    return `<svg class="prof" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="駅からキャンパスまでの標高の断面"><polygon class="pf" points="0,${H} ${pts} ${W},${H}"/><polyline class="pl" points="${pts}" fill="none" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>
      <div class="prof-l"><span>${esc(c.station.name)}駅 ${c.slope.z_from.toFixed(0)}m</span><span>道のり ${km(c.station.route_m)}・縦は${span.toFixed(0)}m幅</span><span>キャンパス ${c.slope.z_to.toFixed(0)}m</span></div>`;
  }
  // 図：1km内の店・施設（報告書に刷る位置図。印刷しても地図が残るように）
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
  function renderSheet() {
    const c = sel;
    if (!c) { renderIndex(); return; }
    const inCmp = compare.includes(c.id);
    $("#tools").innerHTML = `<button type="button" id="tCmp" aria-pressed="${inCmp}" ${!inCmp && compare.length >= 6 ? "disabled" : ""}>${inCmp ? "比較表に入れた<span class=\"ext\">（外す）</span>" : compare.length >= 6 ? "比較表は6件まで" : "比較表に入れる"}<span class="mono">${compare.length}/6</span></button><button type="button" id="tPrint">印刷<span class="ext">（A4縦1枚）</span></button><button type="button" class="close" id="tClose">閉じる</button>`;
    $("#tCmp").onclick = () => toggleCompare(c.id);
    $("#tPrint").onclick = () => window.print();
    $("#tClose").onclick = () => select(null);
    const s = c.scores[lens.id];
    const rows = shown.map((L) => {
      const v = c.scores[L.id], held = L.status === "保留";
      const tag = held ? "<small>見直し中</small>" : L.reverse ? "<small>↑注意</small>" : "";
      return `<tr class="${L.id === lens.id ? "on" : ""} ${held ? "held" : ""}" data-l="${L.id}" title="${esc(L.name)}：${esc(c.facts[L.id])}"><td class="n">${pad(L.no)}</td><td class="l">${L.name}${tag}</td><td class="b">${bar(v, L.median, L.id === lens.id)}</td><td class="s">${held ? "—" : v}</td><td class="f">${esc(c.facts[L.id])}</td></tr>`;
    }).join("");
    const pp = c.parts[lens.id], head = pp.length > 9 ? pp.slice(0, 3) : pp, rest = pp.length > 9 ? pp.slice(3) : [];
    const parts = `<div class="dt">${head.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>` +
      (rest.length ? `<p class="inl">内訳 ${rest.map(([k, v]) => `${esc(k)} <b>${esc(v)}</b>`).join("・")}</p>` : "");
    const nearRows = c.near.map((n) => `<tr><td>${esc(n.name)}</td><td>${esc(n.cat)}</td><td>${km(n.d)}</td></tr>`).join("") || `<tr><td colspan="3">1km内に名前つきの登録なし</td></tr>`;
    const groundLine = c.ground.osm ? `学内の店・施設 ${c.in_campus_n}件は数えていません（敷地：OSM「${esc(c.ground.name || "名前なし")}」${c.ground.ha}ha）` : "OSM に敷地の面が無いため、学内の判定はしていません";
    $("#sheet").innerHTML = fields({ title: "生活環境報告書", no: "No." + String(c.id + 1).padStart(3, "0") }) +
      `<div class="place"><h1>${esc(c.univ)}</h1><div class="sub">${esc(c.campus || "（キャンパス名なし）")}　<span class="mono">${esc(c.address)}</span></div>
        <div class="grade"><span class="lbl">地図のレンズ</span><span class="g">${pad(lens.no)} ${esc(lens.name)}</span><b>${lens.status === "保留" ? "見直し中" : s}</b></div></div>
      <div class="kv">
        <div><span class="lbl">最寄り駅（道のり）</span><b>${esc(c.station.name)} <span class="mono">${km(c.station.route_m)}</span></b></div>
        <div><span class="lbl">乗降客数（目安・2023）</span><b class="mono">${fmt(c.station.riders)}<span style="font-size:11px;color:var(--tx2)">人/日</span></b></div>
        <div><span class="lbl">路線</span><b class="mono">${c.station.lines}</b></div>
        <div><span class="lbl">繁華駅（直線）</span><b>${esc(c.hub.name)} <span class="mono">${km(c.hub.dist)}</span></b></div>
        <div><span class="lbl">学内（数えない）</span><b class="mono">${c.ground.osm ? c.in_campus_n + "件" : "判定なし"}</b></div>
      </div>
      <section class="sec"><h2><span><span class="n">1</span>レンズ（府内分位・目盛り＝中央値）</span><span>根拠の数字</span></h2><table class="lt">${rows}</table></section>
      <section class="sec bd"><h2><span><span class="n">2</span>内訳：${pad(lens.no)} ${esc(lens.name)}</span><span>${lens.r ? "半径" + km(lens.r) : lens.id === "kayoi" || lens.id === "saka" ? "駅からの道のり" : ""}</span></h2>
        ${parts}${lens.id === "saka" ? profileSvg(c) : ""}
        <p class="formula">式：${esc(lens.formula)} <a href="#" data-help="${lens.id}">「？」で全文</a></p>${figSvg(c)}</section>
      <div class="two">
        <section class="sec"><h2><span><span class="n">3</span>バッジ（事実）</span></h2><table class="bt">${c.badges.map((b) => `<tr><td>${b.name}</td><td>${esc(b.text)}<small>${esc(b.note)}</small></td></tr>`).join("")}</table></section>
        <section class="sec"><h2><span><span class="n">4</span>近くの店・施設（距離順・最大8）</span><span>学外のみ</span></h2><table class="nt">${nearRows}<tr><td colspan="3" class="x">${groundLine}</td></tr></table></section>
      </div>` + footer("1/1");
    fitSheet();
    $("#sheet").querySelectorAll("tr[data-l]").forEach((r) => (r.onclick = () => setLens(r.dataset.l)));
    $("#sheet [data-help]").onclick = (e) => { e.preventDefault(); openHelp(lens.id); };
  }

  // A4縦（210:297）に収まらないときだけ詰める。画面幅が狭い（シート表示）ときは何もしない
  function fitSheet() {
    const s = $("#sheet"); s.classList.remove("dense");
    if (mobile()) return;
    if (s.scrollHeight > Math.round(s.offsetWidth * 297 / 210) + 2) s.classList.add("dense");
  }

  // ---------- 選択・比較 ----------
  function select(c, o = {}) {
    sel = c;
    if (c) { counts(c); if (o.focus !== false || mobile()) focus(c); }
    $("#desk").classList.toggle("open", !!c || listOpen);
    if (!c) listOpen = false, $("#desk").classList.remove("open");
    renderSheet(); renderMapHead(); renderRailFoot(); hm.draw(); syncHash();
    $("#desk").scrollTop = 0;
  }
  let listOpen = false;
  $("#listBtn").onclick = () => { if (sel) { sel = null; renderSheet(); hm.draw(); } listOpen = !listOpen || !$("#desk").classList.contains("open"); $("#desk").classList.toggle("open", listOpen); syncHash(); };
  function toggleCompare(id) {
    const i = compare.indexOf(id);
    if (i >= 0) compare.splice(i, 1); else if (compare.length < 6) compare.push(id);
    saveCompare(); renderCmpBtn(); renderSheet(); renderRailFoot(); hm.draw();
    if ($("#compare").open) renderCompare();
  }
  function renderCmpBtn() { $("#cmpN").textContent = compare.length + "/6"; $("#cmpBtn").classList.toggle("has", compare.length > 0); }
  function renderCompare() {
    const d = $("#compare"), cs = compare.map((i) => C[i]);
    const head = `<div class="dh"><h2>比較表（${cs.length}/6）</h2>${cs.length ? '<button type="button" id="cmpClear">すべて外す</button>' : ""}<button type="button" id="cmpClose" autofocus>閉じる</button></div>`;
    if (!cs.length) {
      d.innerHTML = head + `<div class="empty">まだ何も入っていません。報告書の上の「＋ 比較表に入れる」で、最大6キャンパスまで横に並べて比べられます。</div>`;
    } else {
      const th = cs.map((c) => `<th>${esc(c.univ)}<small>${esc(c.campus || "—")}・${esc(c.city)}</small><button type="button" data-rm="${c.id}">外す</button></th>`).join("");
      const row = (label, f, cls = "") => `<tr class="${cls}"><td>${label}</td>${cs.map((c) => `<td>${f(c)}</td>`).join("")}</tr>`;
      const grp = (t) => `<tr class="grp"><td>${t}</td>${cs.map(() => "<td></td>").join("")}</tr>`;
      const body = [
        grp("場所"),
        row("最寄り駅", (c) => `${esc(c.station.name)}<span class="f">道のり ${km(c.station.route_m)}・${c.station.lines}路線・${fmt(c.station.riders)}人/日</span>`),
        row("繁華駅", (c) => `${esc(c.hub.name)}<span class="f">直線 ${km(c.hub.dist)}</span>`),
        row("学内（数えない）", (c) => (c.ground.osm ? c.in_campus_n + "件" : "判定なし")),
        ...GROUPS.flatMap((g) => [grp("レンズ（" + g + "）"), ...shown.filter((L) => L.group === g).map((L) =>
          row(`${pad(L.no)} ${L.name}${L.reverse ? " ↑注意" : ""}`, (c) => L.status === "保留"
            ? `<span class="f">式見直し中</span>`
            : `<div class="sc"><b>${c.scores[L.id]}</b>${bar(c.scores[L.id], L.median, L.id === lens.id)}</div><span class="f">${esc(c.facts[L.id])}</span>`, L.id === lens.id ? "on" : ""))]),
        grp("バッジ（事実）"),
        ...["kisei", "shukatsu", "ame", "komatta", "uchiage"].map((id) => row(cs[0].badges.find((b) => b.id === id).name, (c) => esc(c.badges.find((b) => b.id === id).text))),
      ].join("");
      d.innerHTML = head + `<div class="cmpwrap"><table class="ct"><thead><tr><th>キャンパス</th>${th}</tr></thead><tbody>${body}</tbody></table></div>
        <p class="cmpnote">数字は府内${C.length}キャンパス中の分位（順位ではありません）。どれが良いかはレンズの組み合わせと、暮らし方で変わります。総合点は作っていません。式は「？」。</p>`;
      d.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => toggleCompare(+b.dataset.rm)));
      $("#cmpClear").onclick = () => { compare = []; saveCompare(); renderCmpBtn(); renderSheet(); hm.draw(); renderCompare(); };
    }
    $("#cmpClose").onclick = () => d.close();
  }
  $("#cmpBtn").onclick = () => { renderCompare(); $("#compare").showModal(); };

  // ---------- 式と出典（？） ----------
  function openHelp(id) {
    const d = $("#help");
    const lensRows = shown.map((L) => `<tr class="${L.id === id ? "on" : ""}" id="h-${L.id}"><td>${pad(L.no)} ${L.name}</td><td class="st">${L.group}・${L.status === "保留" ? "保留（式見直し中）" : "正式"}</td><td>${esc(L.formula)}</td></tr>`).join("");
    const corr = M.corrections.map((r) => `<tr><td>${{ rename: "読み替え", exclude: "除外", add: "追加", move: "移転" }[r.action]}</td><td>${esc(r.p29_name ? r.p29_name + " " + r.p29_campus : "（P29 に無し）")}${r.new_univ ? " → " + esc(r.new_univ + " " + r.new_campus) : ""}</td><td>${esc(r.reason)}</td></tr>`).join("");
    d.innerHTML = `<div class="dh"><h2>式と出典</h2><button type="button" autofocus onclick="this.closest('dialog').close()">閉じる</button></div><div class="db">
      <p>${esc(M.scope)}。キャンパスの周りの店・施設・駅・坂を数え、府内${C.length}キャンパスの中での位置（分位）で示します。総合点・総合順位は作りません。偏差値・入試・就職などの教育情報は扱いません。</p>
      <h3>分位の読み方</h3><p>${esc(M.pct_rule)}。報告書の棒の細い縦線は、${C.length}キャンパスの中央値です。</p>
      <h3>レンズの式</h3><table>${lensRows}</table>
      <h3>画面に出していないレンズ</h3><table>${M.held.map((h) => `<tr><td>${esc(h.name)}</td><td class="st">フェーズ2送り</td><td>${esc(h.why)}</td></tr>`).join("")}</table>
      <h3>学内の店・施設</h3><p>${esc(M.in_campus_rule)}。</p>
      <h3>繁華駅の式（打ち上げ・推し活）</h3><p>${esc(M.hub_rule)}。</p>
      <h3>キャンパス一覧の補正</h3><p>国土数値情報 P29（2023年）の大学84行を土台に、下の補正だけを当てて${C.length}キャンパスにしています（pipeline/campus_corrections.csv）。</p><table>${corr}</table>
      <h3>出典</h3><ul class="src">${M.sources.map((s) => `<li><b>${esc(s.k)}</b>　${esc(s.text)}</li>`).join("")}</ul>
      <p><small>注意：${esc(M.notice)}</small></p></div>`;
    d.showModal();
    if (id) { const r = $("#h-" + id, d); if (r) r.scrollIntoView({ block: "center" }); }
  }
  $("#helpBtn").onclick = () => openHelp(lens.id);
  $("#home").onclick = (e) => { e.preventDefault(); select(null); hm.fit(); };

  // ---------- URL ----------
  function syncHash() {
    const h = `#l=${lens.id}` + (sel ? `&c=${sel.id}` : "") + (listOpen && !sel ? "&list=1" : "");
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  $("#scope").textContent = M.scope;
  $("#nCampus").textContent = C.length;
  renderCmpBtn();
  const q = new URLSearchParams(location.hash.slice(1));
  if (q.get("l") && lensById[q.get("l")]) lens = lensById[q.get("l")];
  renderLenses(); renderRailFoot(); renderMapHead();
  if (q.get("c") && C[+q.get("c")]) select(C[+q.get("c")], { focus: true });
  else { renderSheet(); if (q.get("list")) { listOpen = true; $("#desk").classList.add("open"); } }
  if (q.get("cmp")) { renderCompare(); $("#compare").showModal(); }
  if (q.get("help")) openHelp(lens.id);
  window.__ready = true;
})();
