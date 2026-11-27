/* 360°大学選択 フェーズ0モック共通：レンズの計算・パネルの中身・バッジ。見た目は各HTML。
   データ：window.CAMPUS_DATA（phase0/campus_sample.py + mock_extras.py の実測値）
   ここの式はモック用の仮の式。全文は各案の「？」に出す。 */
(function () {
  const D = window.CAMPUS_DATA;
  const C = D.campuses.map((c, i) => ({ ...c, i, near: D.near[String(i)] || [] }));
  const get = (o, ks) => ks.reduce((s, k) => s + ((o && o[k]) || 0), 0);
  const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);

  // 分位（0〜100）：同値は平均順位。値が無いキャンパスは null
  function pct(vals) {
    const idx = vals.map((v, i) => [v, i]).filter(([v]) => v != null && !Number.isNaN(v)).sort((a, b) => a[0] - b[0]);
    const out = new Array(vals.length).fill(null);
    let k = 0;
    while (k < idx.length) {
      let j = k;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[k][0]) j++;
      const r = ((k + j) / 2 + 1) / idx.length * 100;
      for (let m = k; m <= j; m++) out[idx[m][1]] = Math.round(r);
      k = j + 1;
    }
    return out;
  }
  const P = (f) => pct(C.map(f));
  const mix = (parts) => C.map((_, i) => {
    let s = 0;
    for (const [w, arr] of parts) { if (arr[i] == null) return null; s += w * arr[i]; }
    return Math.round(s);
  });
  const fmt = (n) => (n == null ? "—" : Math.round(n).toLocaleString("ja-JP"));
  const km = (m) => (m == null ? "—" : m >= 1000 ? (m / 1000).toFixed(1) + "km" : Math.round(m) + "m");

  const HITORI = ["スーパー", "コンビニ", "コインランドリー", "病院・診療所", "薬局"];
  const pStation = P((c) => c.st_p2023), pDist = P((c) => -c.st_dist), pLines = P((c) => c.st_lines);
  const pR20 = P((c) => c.r20s);

  // status: "実測"（OSM等の実数から計算）/ "一部"（カテゴリが足りない）/ "見直し"（値はあるが式を作り直す）/ "保留"（作らない）
  const LENSES = [
    { id: "meshi", no: 1, name: "めし", status: "実測", scores: C.map((c) => c.meshi_score),
      fact: (c) => `500m内の飲食 ${fmt(c.meshi_n)}軒・${Object.keys(c.meshi_genres || {}).length}ジャンル`,
      formula: "0.7×（500m内の飲食店・カフェ・ファストフード・居酒屋の軒数の分位）＋0.3×（ジャンル多様度〈シンプソン指数〉の分位）。5軒未満は多様度0" },
    { id: "yasu", no: 2, name: "安く済む", status: "実測", scores: C.map((c) => c.yasu_score),
      fact: (c) => `500m内 ファストフード${c.yasu["ファストフード"]}・スーパー${c.yasu["スーパー"]}・ドラッグ${c.yasu["ドラッグストア"]}・100円${c.yasu["100円ショップ"]}`,
      formula: "500m内のファストフード＋スーパー＋ドラッグストア＋100円ショップの軒数の分位。物価ではなく「安い選択肢の多さ」の代理" },
    { id: "cafe", no: 3, name: "カフェ勉", status: "実測", scores: P((c) => get(c.c500, ["カフェ", "図書館", "書店"])),
      fact: (c) => `500m内 カフェ${get(c.c500, ["カフェ"])}・図書館${get(c.c500, ["図書館"])}・書店${get(c.c500, ["書店"])}`,
      formula: "500m内のカフェ＋図書館＋書店の軒数の分位" },
    { id: "baito", no: 4, name: "バイト", status: "実測", scores: P((c) => Math.log1p(sum(c.c1000)) + Math.log1p(c.st_p2023 || 0)),
      fact: (c) => `1km内の店・施設 ${fmt(sum(c.c1000))}・最寄り駅 ${fmt(c.st_p2023)}人/日`,
      formula: "log(1＋1km内の店・施設数)＋log(1＋最寄り駅の乗降客数) の分位。求人数ではなく「バイト先の候補の多さ」の代理" },
    { id: "hitori", no: 5, name: "一人暮らし", status: "実測", scores: mix([[0.7, P((c) => get(c.c1000, HITORI))], [0.3, pR20]]),
      fact: (c) => `1km内 スーパー${get(c.c1000, ["スーパー"])}・コンビニ${get(c.c1000, ["コンビニ"])}・ランドリー${get(c.c1000, ["コインランドリー"])}・医療${get(c.c1000, ["病院・診療所", "薬局"])}`,
      formula: "0.7×（1km内のスーパー＋コンビニ＋コインランドリー＋病院・診療所＋薬局の分位）＋0.3×（1km内の20代比率の分位）" },
    { id: "asobi", no: 6, name: "遊び", status: "一部", scores: P((c) => get(c.c1000, ["カラオケ", "映画館", "居酒屋・バー"])),
      fact: (c) => `1km内 カラオケ${get(c.c1000, ["カラオケ"])}・映画館${get(c.c1000, ["映画館"])}・バー${get(c.c1000, ["居酒屋・バー"])}`,
      formula: "1km内のカラオケ＋映画館＋居酒屋・バーの分位（ゲームセンターは未集計）" },
    { id: "kayoi", no: 7, name: "通いやすさ", status: "実測", scores: mix([[0.5, pDist], [0.3, pStation], [0.2, pLines]]),
      fact: (c) => `${c.station}駅まで${km(c.st_dist)}・${c.st_lines}路線`,
      formula: "0.5×（最寄り駅までの近さの分位）＋0.3×（乗降客数の分位）＋0.2×（路線数の分位）。距離は直線" },
    { id: "yoru", no: 8, name: "夜の明るさ", status: "見直し", scores: P((c) => c.night_ratio),
      fact: (c) => `深夜/昼 ${c.night_ratio == null ? "—" : c.night_ratio.toFixed(2)}（2019年平日）`,
      formula: "人流データ（2019年・平日）の深夜（1〜4時）÷昼（11〜14時）。深夜には自宅の住民が入るため式を見直し中" },
    { id: "shuden", no: 9, name: "終電逃し", status: "保留", scores: C.map(() => null),
      fact: () => "opening_hours 充足率 29% のため判定保留",
      formula: "フェーズ2送りを提案（DATA_CHECK §2-2）" },
    { id: "saka", no: 10, name: "坂道しんどさ", status: "実測", reverse: true, scores: C.map((c) => c.saka_score),
      fact: (c) => `駅→キャンパス 上り${fmt(c.climb)}m・標高差${c.dz > 0 ? "+" : ""}${c.dz}m`,
      formula: "最寄り駅→キャンパスの直線上の累積上り（20m刻み、地理院DEM10B）の分位。高いほどしんどい（他レンズと向きが逆）" },
    { id: "gakusei", no: 11, name: "学生街", status: "実測", scores: mix([[0.5, P((c) => c.others2k)], [0.5, pR20]]),
      fact: (c) => `2km内の他大学 ${c.others2k}・20代 ${c.r20s ?? "—"}%`,
      formula: "0.5×（2km内の他大学キャンパス数の分位）＋0.5×（1km内の20代比率の分位）" },
    { id: "kuruma", no: 12, name: "車なし度", status: "実測", scores: C.map((c) => Math.round(carless(c).filter((x) => x.ok).length / 4 * 100)),
      fact: (c) => carless(c).map((x) => (x.ok ? "◯" : "×") + x.k).join(" "),
      formula: "4要素（駅800m以内・500m内にスーパー・病院診療所・飲食5軒以上）のうち満たす数×25。分位ではない合成" },
    { id: "refresh", no: 13, name: "リフレッシュ", status: "一部", scores: P((c) => get(c.c1000, ["公園"])),
      fact: (c) => `1km内の公園 ${get(c.c1000, ["公園"])}か所`,
      formula: "1km内の公園（OSM）の数の分位。面積・川や海・ジム・銭湯は未集計" },
    { id: "oshi", no: 14, name: "推し活", status: "一部", scores: P((c) => get(c.c1000, ["映画館"]) * 3 + get(c.c1000, ["カラオケ"])),
      fact: (c) => `1km内 映画館${get(c.c1000, ["映画館"])}（ライブハウス等は未集計）`,
      formula: "3×映画館＋カラオケ（1km内）の分位。ライブハウス・劇場・ショップと繁華駅圏は未集計" },
    { id: "kinketsu", no: 15, name: "金欠の逃げ場", status: "実測", scores: P((c) => get(c.c1000, ["図書館", "公園"])),
      fact: (c) => `1km内 図書館${get(c.c1000, ["図書館"])}・公園${get(c.c1000, ["公園"])}`,
      formula: "1km内の図書館＋公園の分位" },
  ];
  function carless(c) {
    return [
      { k: "駅", ok: c.st_dist <= 800 },
      { k: "スーパー", ok: get(c.c500, ["スーパー"]) > 0 },
      { k: "病院", ok: get(c.c500, ["病院・診療所"]) > 0 },
      { k: "飲食", ok: c.meshi_n >= 5 },
    ];
  }
  for (const L of LENSES) {
    const v = L.scores.filter((x) => x != null).sort((a, b) => a - b);
    L.median = v.length ? v[Math.floor(v.length / 2)] : null;
  }

  const SHIN_OSAKA = [135.50047, 34.73364], UMEDA = [135.49807, 34.70456], NAMBA = [135.49986, 34.66569];
  const dist = (c, p) => Math.hypot((p[0] - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), (p[1] - c.lat) * 110950);
  function badges(c) {
    const med = get(c.c500, ["病院・診療所"]), ph = get(c.c500, ["薬局"]), lib = get(c.c500, ["図書館"]);
    return [
      { id: "kisei", name: "帰省しやすさ", text: `新大阪まで ${km(dist(c, SHIN_OSAKA))}（直線）`, note: "空港・高速バスは未集計" },
      { id: "shukatsu", name: "就活出撃", text: `梅田まで ${km(dist(c, UMEDA))}・難波まで ${km(dist(c, NAMBA))}`, note: "乗り換えなしの判定は未計測" },
      { id: "ame", name: "雨の日", text: `駅から ${km(c.st_dist)}`, note: "バス・アーケードは未集計" },
      { id: "komatta", name: "困ったとき", text: `500m内 病院・診療所${med}・薬局${ph}・図書館${lib}`, note: "交番・役所は未集計" },
      { id: "uchiage", name: "打ち上げ", text: `繁華駅 ${c.hub}（${km(c.hub_dist)}）`, note: "繁華駅圏の店数はダミー", dummy: true },
    ];
  }
  const name = (c) => c.univ + (c.campus ? " " + c.campus : "");
  const short = (c) => (c.campus ? c.univ + "・" + c.campus.replace(/キャンパス.*$/, "") : c.univ);
  // 段階（5段）
  const step = (s) => (s == null ? -1 : s < 20 ? 0 : s < 40 ? 1 : s < 60 ? 2 : s < 80 ? 3 : 4);

  window.CAMPUS = {
    D, C, LENSES, badges, name, short, step, fmt, km, sum, get,
    lens: (id) => LENSES.find((l) => l.id === id),
    NOTICE: "店舗・施設情報はOpenStreetMapの登録状況に基づきます。登録漏れや閉店済みの店舗が含まれる場合があります。このアプリはキャンパス周辺の生活環境を見る補助であり、大学の教育内容・入試難易度・就職実績は扱っていません",
    SCOPE: "このアプリは大学の中身ではなく、周りの暮らしだけを見るものです",
    SOURCE: "© OpenStreetMap contributors（ODbL 1.0, 2026-11-27）／国土数値情報（学校 2023・駅別乗降客数 2023・行政区域）を加工（CC BY 4.0）／国土地理院 数値標高モデルを加工／e-Stat「令和2年国勢調査」を加工／「全国の人流オープンデータ」（国土交通省, 2019年）を加工",
    STATUS: { "実測": "実測", "一部": "一部のみ", "見直し": "式見直し中", "保留": "判定保留" },
  };
})();
