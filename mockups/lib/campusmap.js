/* 360°大学選択 モック共通：osaka-civ の HexMap（六角形の盤）にキャンパスを載せる。
   色・形・文字は各案が opt で渡す。 */
(function () {
  function CampusMap(opt) {
    const { C } = window.CAMPUS;
    let lens = opt.lens, sel = null, hoverC = null;
    let hm;
    const pos = (c) => hm.toScreen(...hm.fromLatLng(c.lat, c.lon));
    hm = new HexMap({
      data: window.OSAKA, canvas: opt.canvas, insets: opt.insets,
      background: opt.background,
      cellStyle: (cell) => opt.cellStyle(cell, lens),
      afterCells: opt.afterCells,
      hoverStroke: "rgba(0,0,0,0)",
      overlay: (ctx, view) => {
        if (!hm) return; // 生成中の最初の描画
        const sc = view.s;
        if (sel) {
          const [x, y] = pos(sel);
          opt.drawRings && opt.drawRings(ctx, x, y, 50 * sc, 100 * sc, sel);
        }
        // 低い順に描くと高いコマが手前に来る（南＝下ほど手前）
        const list = C.map((c) => ({ c, p: pos(c), s: lens.scores[c.i] })).sort((a, b) => a.p[1] - b.p[1]);
        for (const it of list) opt.drawCampus(ctx, it.c, it.p[0], it.p[1], it.s, it.c === sel, it.c === hoverC, view);
        opt.drawLabels && opt.drawLabels(ctx, list, sel, view);
      },
    });
    hm.redraw();
    if (document.fonts) document.fonts.ready.then(() => hm.redraw()); // 書体が届いてから描き直す
    // キャンパスの当たり判定（コマの根元から 16px 以内）
    const cv = opt.canvas;
    let down = null;
    function nearest(e) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      let best = null, bd = 18 * 18;
      for (const c of C) {
        const [px, py] = pos(c);
        const h = opt.hitHeight ? opt.hitHeight(lens.scores[c.i]) : 0;
        const dy = y > py ? y - py : y < py - h ? py - h - y : 0;
        const d = (px - x) ** 2 + dy * dy;
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    }
    cv.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
    cv.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const c = nearest(e);
      if (c) select(c); else if (opt.clearOnEmpty) select(null);
    });
    cv.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const c = nearest(e);
      if (c !== hoverC) { hoverC = c; cv.style.cursor = c ? "pointer" : "grab"; hm.draw(); opt.onHover && opt.onHover(c, e); }
    });
    function select(c) { sel = c; hm.draw(); opt.onSelect && opt.onSelect(c); }
    return {
      hm,
      setLens(l) { lens = l; hm.redraw(); },
      select,
      get selected() { return sel; },
      focus(c, k) { // キャンパスを画面の中央付近に寄せる
        const v = hm.view, [x, y] = hm.fromLatLng(c.lat, c.lon);
        const s = Math.max(v.s, v.s0 * (k || 3));
        const f = opt.focusPoint ? opt.focusPoint() : [v.w / 2, v.h / 2];
        v.s = s; v.tx = f[0] - x * s; v.ty = f[1] - y * s; hm.redraw();
      },
      reset() { hm.fit(); },
    };
  }
  window.CampusMap = CampusMap;
})();
