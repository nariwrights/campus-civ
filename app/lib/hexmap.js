/* フェーズ0モック共通：六角形の描画・ズーム・当たり判定だけを受け持つ。
   見た目（色・線・旗・UI）は各案のHTML側で決める。
   データ：app/data/cells.json（pipeline/05_mesh_to_h3.py・07_export.py の出力）。osaka-civ フェーズ0 の hexmap.js を流用（この行の注記と、大きさ0のときに描かない1行だけ変更） */
(function () {
  const K = { h3: 0, kind: 1, x: 2, y: 3, pop: 4, dens: 5, verts: 6 };

  function HexMap(opt) {
    const data = opt.data;
    const canvas = opt.canvas;
    const ctx = canvas.getContext("2d");
    const cells = data.cells.map((r) => ({
      h3: r[K.h3], kind: r[K.kind], x: r[K.x], y: r[K.y], pop: r[K.pop], dens: r[K.dens], v: r[K.verts],
    }));
    const o = data.outside;
    if (o) for (const [key, kind] of [["sea", 0], ["land", 2]]) {
      const a = o[key];
      for (let i = 0; i < a.length; i += 2) cells.push({ kind, x: a[i], y: a[i + 1], pop: 0, dens: 0, v: o.tpl });
    }
    const land = cells.filter((c) => c.kind === 1);
    const bbox = land.reduce(
      (b, c) => [Math.min(b[0], c.x), Math.min(b[1], c.y), Math.max(b[2], c.x), Math.max(b[3], c.y)],
      [1e9, 1e9, -1e9, -1e9]
    );
    // 当たり判定用の格子（50 = 500m 四方）
    const G = 50, grid = new Map();
    for (const c of cells) {
      const k = Math.floor(c.x / G) + "," + Math.floor(c.y / G);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(c);
    }
    const view = { s: 1, tx: 0, ty: 0, w: 0, h: 0, dpr: 1 };
    let hover = null, selected = null;

    function resize() {
      const r = canvas.getBoundingClientRect();
      view.dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.w = r.width; view.h = r.height;
      canvas.width = Math.round(r.width * view.dpr);
      canvas.height = Math.round(r.height * view.dpr);
    }
    function fit() {
      const ins = (opt.insets && opt.insets()) || { t: 0, r: 0, b: 0, l: 0 };
      const aw = view.w - ins.l - ins.r, ah = view.h - ins.t - ins.b;
      const bw = bbox[2] - bbox[0] + 80, bh = bbox[3] - bbox[1] + 80;
      view.s = Math.min(aw / bw, ah / bh);
      view.tx = ins.l + aw / 2 - ((bbox[0] + bbox[2]) / 2) * view.s;
      view.ty = ins.t + ah / 2 - ((bbox[1] + bbox[3]) / 2) * view.s;
      view.s0 = view.s;
    }
    const toScreen = (x, y) => [x * view.s + view.tx, y * view.s + view.ty];
    const toWorld = (sx, sy) => [(sx - view.tx) / view.s, (sy - view.ty) / view.s];

    function hexPathOn(g, c, scale) {
      const k = scale == null ? 1 : scale;
      g.moveTo(c.x + c.v[0] * k, c.y + c.v[1] * k);
      for (let i = 2; i < c.v.length; i += 2) g.lineTo(c.x + c.v[i] * k, c.y + c.v[i + 1] * k);
      g.closePath();
    }
    const hexPath = (c, scale) => hexPathOn(ctx, c, scale);

    // 六角形は重いので、描いた結果を layer に取っておく。
    // ズーム・ドラッグ・ホバー中は layer を伸縮して貼るだけにし、手が止まってから描き直す。
    const layer = document.createElement("canvas"), lctx = layer.getContext("2d");
    let lv = null, idle = 0;
    function fullRender() {
      const d = view.dpr, c2 = lctx;
      layer.width = canvas.width; layer.height = canvas.height;
      c2.setTransform(d, 0, 0, d, 0, 0);
      c2.clearRect(0, 0, view.w, view.h);
      opt.background && opt.background(c2, view);
      c2.setTransform(view.s * d, 0, 0, view.s * d, view.tx * d, view.ty * d);
      const [x0, y0] = toWorld(-60, -60), [x1, y1] = toWorld(view.w + 60, view.h + 60);
      const vis = cells.filter((c) => c.x > x0 && c.x < x1 && c.y > y0 && c.y < y1);
      const api = { cells: vis, land: vis.filter((c) => c.kind === 1), hexPath: (c, k) => hexPathOn(c2, c, k) };
      opt.beforeCells && opt.beforeCells(c2, view, api);
      const groups = new Map();
      for (const c of vis) {
        const st = opt.cellStyle(c);
        if (!st) continue;
        const key = st.fill + "|" + (st.scale || 1) + "|" + !!st.seam;
        if (!groups.has(key)) groups.set(key, { st, list: [] });
        groups.get(key).list.push(c);
      }
      for (const { st, list } of groups.values()) {
        c2.beginPath();
        for (const c of list) hexPathOn(c2, c, st.scale);
        c2.fillStyle = st.fill;
        c2.fill();
        if (st.seam) { c2.strokeStyle = st.fill; c2.lineWidth = 0.6 / view.s; c2.stroke(); }
      }
      opt.afterCells && opt.afterCells(c2, view, api);
      lv = { s: view.s, tx: view.tx, ty: view.ty };
    }
    function compose() {
      const d = view.dpr;
      if (!canvas.width || !canvas.height) return; // 360°大学選択フェーズ2：地図タブが隠れている間（大きさ0）は描かない
      if (!lv) fullRender();
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, view.w, view.h);
      opt.background && opt.background(ctx, view);
      const k = view.s / lv.s;
      ctx.setTransform(k, 0, 0, k, (view.tx - lv.tx * k) * d, (view.ty - lv.ty * k) * d);
      ctx.drawImage(layer, 0, 0);
      if (hover) {
        ctx.setTransform(view.s * d, 0, 0, view.s * d, view.tx * d, view.ty * d);
        ctx.beginPath(); hexPath(hover, opt.hoverScale || 1);
        ctx.strokeStyle = opt.hoverStroke || "#fff";
        ctx.lineWidth = (opt.hoverWidth || 1.5) / view.s;
        ctx.stroke();
      }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      opt.overlay && opt.overlay(ctx, view);
      opt.onRender && opt.onRender(view);
      if (lv.s !== view.s || lv.tx !== view.tx || lv.ty !== view.ty) {
        clearTimeout(idle);
        idle = setTimeout(() => { fullRender(); compose(); }, 160);
      }
    }
    const render = () => { fullRender(); compose(); };

    let raf = 0;
    const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; compose(); }); };

    function pick(sx, sy) {
      const [x, y] = toWorld(sx, sy);
      let best = null, bd = 1e18;
      const gx = Math.floor(x / G), gy = Math.floor(y / G);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const l = grid.get(gx + i + "," + (gy + j));
        if (!l) continue;
        for (const c of l) { const dd = (c.x - x) ** 2 + (c.y - y) ** 2; if (dd < bd) { bd = dd; best = c; } }
      }
      return bd < 60 * 60 ? best : null;
    }

    function zoomAt(sx, sy, f) {
      const ns = Math.max(view.s0 * 0.8, Math.min(view.s0 * 12, view.s * f));
      const k = ns / view.s;
      view.tx = sx - (sx - view.tx) * k; view.ty = sy - (sy - view.ty) * k; view.s = ns;
      draw();
    }

    // マウス・タッチ
    let drag = null, moved = false;
    const pts = new Map();
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty }; moved = false;
    });
    canvas.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      if (pts.has(e.pointerId)) {
        const prev = pts.get(e.pointerId);
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          const other = [...pts.entries()].find(([id]) => id !== e.pointerId)[1];
          const d0 = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
          const d1 = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (d0 > 0) zoomAt((a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top, d1 / d0);
          moved = true; return;
        }
        if (drag && pts.size === 1) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
          if (moved) { view.tx = drag.tx + dx; view.ty = drag.ty + dy; draw(); }
        }
      }
      if (e.pointerType === "mouse") {
        const c = pick(e.clientX - r.left, e.clientY - r.top);
        const h = c && c.kind === 1 ? c : null;
        if (h !== hover) { hover = h; opt.onHover && opt.onHover(hover); draw(); }
      }
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      if (pts.size === 0 && drag && !moved) {
        const r = canvas.getBoundingClientRect();
        const c = pick(e.clientX - r.left, e.clientY - r.top);
        const h = c && c.kind === 1 ? c : null;
        if (e.pointerType !== "mouse") { hover = h; opt.onHover && opt.onHover(hover); }
        opt.onClick && opt.onClick(h); draw();
      }
      if (pts.size === 0) drag = null;
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse" && hover) { hover = null; opt.onHover && opt.onHover(null); draw(); }
    });
    window.addEventListener("resize", () => { resize(); fit(); render(); });

    resize(); fit(); render();
    const P = data.meta.proj, KX = 111320 * Math.cos(P.lat0 * Math.PI / 180) / P.unit_m, KY = 110574 / P.unit_m;
    const toLatLng = (x, y) => [P.lat0 - y / KY, P.lon0 + x / KX];
    const fromLatLng = (lat, lon) => [(lon - P.lon0) * KX, (P.lat0 - lat) * KY];
    return {
      cells, land, view, toScreen, toWorld, toLatLng, fromLatLng, pick, draw, fit: () => { fit(); render(); }, redraw: render,
      zoomBy: (f) => zoomAt(view.w / 2, view.h / 2, f),
      setHover: (c) => { hover = c; draw(); },
    };
  }

  // 共通の数値ユーティリティ
  const fmt = (n) => Math.round(n).toLocaleString("ja-JP");
  const lerp = (a, b, t) => a + (b - a) * t;
  function ramp(stops) { // stops: ["#hex", ...] 等間隔
    const rgb = stops.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    return (t) => {
      t = Math.max(0, Math.min(1, t));
      const p = t * (rgb.length - 1), i = Math.min(rgb.length - 2, Math.floor(p)), f = p - i;
      const c = rgb[i].map((v, k) => Math.round(lerp(v, rgb[i + 1][k], f)));
      return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
    };
  }
  // 人口密度 → 0..1（対数、lo〜hi人/km²）
  const logT = (d, lo, hi) => (d <= 0 ? -1 : (Math.log10(Math.max(d, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)));
  // 区まで出すときに大阪市・堺市を外す
  function cityList(data, mode) {
    if (mode === "munis") return data.munis.map((m) => ({ ...m, label: m.name }));
    return data.wards.map((w) => ({ ...w, label: w.name.replace(/^(大阪市|堺市)/, "") || w.name }));
  }

  window.HexMap = HexMap;
  window.HM = { fmt, ramp, logT, cityList };
})();
