/* フェーズ2 モック共通：campuses.json からカードの中身を作る（3案とも同じ中身・違う見せ方）
   ?s=cards|build|cant で画面を切り替える。数字は実データ、マイレンズの材料名はモック用の見本 */
window.MOCK = (async function () {
  const D = await fetch("../../app/data/campuses.json").then((r) => r.json());
  const C = D.campuses;
  const walk = (m) => Math.max(1, Math.round(m / 80)); // 不動産表示の基準 80m/分
  const km = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + "km" : Math.round(m) + "m");
  const c500 = (c, k) => (c.parts.meshi.find((p) => p[0] === k) || [0, "0"])[1];
  function summary(c) {
    const meshi = +c.facts.meshi.match(/(\d+)軒/)[1];
    const climb = c.slope.climb;
    const a = [];
    a.push(meshi ? `500m内にごはん屋${meshi}軒` : "500m内にごはん屋の登録なし");
    a.push(climb < 5 ? "駅からほぼ平ら" : `駅から上り${Math.round(climb)}m`);
    return a.join("・");
  }
  const cards = C.map((c) => ({
    id: c.id, univ: c.univ, campus: (c.campus || "").replace(/キャンパス$/, ""), city: c.city,
    st: c.station.name, min: walk(c.station.route_m), route: km(c.station.route_m),
    meshi: c.scores.meshi, kayoi: c.scores.kayoi, saka: c.scores.saka,
    meshiN: +c.facts.meshi.match(/(\d+)軒/)[1], climb: Math.round(c.slope.climb),
    sum: summary(c), lat: c.lat, lon: c.lon,
  }));
  const pick = [70, 18, 29, 26, 41, 5, 60, 33].map((i) => cards[i]).filter(Boolean);
  const ING = [
    ["食べる", ["ごはん屋（全部）", "カフェ", "ファストフード", "ラーメン", "居酒屋・バー"]],
    ["買う", ["スーパー", "コンビニ", "ドラッグストア", "100円ショップ", "書店"]],
    ["遊ぶ・推し", ["カラオケ", "映画館", "ライブハウス", "アニメ・ホビー", "ゲームセンター"]],
    ["暮らす", ["病院・診療所", "薬局", "コインランドリー", "公園の広さ", "図書館"]],
    ["移動・まち", ["駅までの近さ", "繁華駅までの近さ", "坂の少なさ", "20代の割合", "深夜営業の店"]],
  ];
  const CANT = [
    ["終電の本数・終電逃し耐性", "終電の時刻のデータが無く、店の営業時間も29%しか登録されていないため。", ["深夜営業の店", "駅までの近さ", "繁華駅までの近さ"]],
    ["家賃の実勢", "使える公開データが無いため。家賃の数字は出せません。", ["20代の一人暮らし世帯の割合"]],
    ["治安の実感", "犯罪の件数も『実感』も、周りの店や施設からは測れないため。", ["交番までの近さ"]],
    ["サークルの活発さ", "大学の中のことで、周辺のデータには現れないため。", ["他大学のキャンパス数", "20代の割合"]],
    ["授業・学生の雰囲気", "このアプリは大学の中身を扱わないため。代わりの材料もありません。", []],
    ["バイトの時給", "求人のデータが無いため。", ["バイト先候補の店・施設"]],
  ];
  return { D, C, cards, pick, ING, CANT, km, screen: new URLSearchParams(location.search).get("s") || "cards" };
})();
