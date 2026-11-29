"""マイレンズの材料（フェーズ2）。画面の材料リスト・作れない軸・初期プリセットはここの文字列をそのまま出す

材料＝キャンパスごとに既存データから数えられる量。1つの材料は「キャンパス×範囲（500m・1km）」の数、
または範囲に関係しない数（駅までの道のりなど、fixed）を持つ。
計算（ブラウザ内、app/lib/mylens.js）：
  マイレンズ ＝ Σ(重み×分位(材料)) ÷ Σ重み を整数に丸めたもの。重みは 1・2・3。
  分位は既存のレンズと同じ（府内のキャンパスのうち、その値以下の割合。同値は平均順位。0〜100）。
  dir=-1 の材料（駅までの道のり等）は「少ないほど高い」。利用者は向きを逆にもできる。
"""
from __future__ import annotations

MESHI = ["飲食店", "和食", "ラーメン", "うどん・そば", "寿司", "中華", "カレー", "イタリアン", "焼肉・韓国", "粉もん",
         "カフェ", "ファストフード", "フードコート", "居酒屋・バー"]

# (id, 名前, 群, 単位, 向き, 中身) 中身：("cats", [カテゴリ…]) は範囲内の学外の軒数、("col", "列名{R}") は 04 の列、
# ("fix", "列名") は範囲に関係しない値。rev は向きを逆にしたときの名前
G_EAT, G_BUY, G_FUN, G_STUDY, G_LIFE, G_BODY, G_MOVE, G_TOWN = "食べる", "買う", "遊ぶ・推し", "勉強", "暮らし・医療", "体を動かす・休む", "移動", "まち・人"
INGREDIENTS = [
    dict(id="meshi", name="ごはん屋（全部）", group=G_EAT, unit="軒", src=("cats", MESHI),
         note="飲食店・カフェ・ファストフード・フードコート・居酒屋・バーの合計"),
    dict(id="cafe", name="カフェ", group=G_EAT, unit="軒", src=("cats", ["カフェ"])),
    dict(id="ff", name="ファストフード・フードコート", group=G_EAT, unit="軒", src=("cats", ["ファストフード", "フードコート"])),
    dict(id="ramen", name="ラーメン", group=G_EAT, unit="軒", src=("cats", ["ラーメン"]),
         note="OSM で料理の種類がラーメンになっている店だけ"),
    dict(id="teishoku", name="定食・和食・うどん・丼", group=G_EAT, unit="軒", src=("cats", ["和食", "うどん・そば"])),
    dict(id="izakaya", name="居酒屋・バー", group=G_EAT, unit="軒", src=("cats", ["居酒屋・バー"])),
    dict(id="super", name="スーパー", group=G_BUY, unit="軒", src=("cats", ["スーパー"])),
    dict(id="conv", name="コンビニ", group=G_BUY, unit="軒", src=("cats", ["コンビニ"])),
    dict(id="drug", name="ドラッグストア", group=G_BUY, unit="軒", src=("cats", ["ドラッグストア"])),
    dict(id="hyakkin", name="100円ショップ", group=G_BUY, unit="軒", src=("cats", ["100円ショップ"])),
    dict(id="books", name="書店", group=G_BUY, unit="軒", src=("cats", ["書店"])),
    dict(id="shops", name="服・雑貨・家電などの店", group=G_BUY, unit="軒", src=("cats", ["その他の店"]),
         note="服・靴・雑貨・家電・パン屋・美容室など、ほかの材料に入らない店"),
    dict(id="karaoke", name="カラオケ", group=G_FUN, unit="軒", src=("cats", ["カラオケ"])),
    dict(id="cinema", name="映画館", group=G_FUN, unit="か所", src=("cats", ["映画館"])),
    dict(id="live", name="ライブハウス・劇場", group=G_FUN, unit="か所", src=("cats", ["ライブハウス", "劇場"])),
    dict(id="anime", name="アニメ・ゲーム・ホビーの店", group=G_FUN, unit="軒", src=("cats", ["アニメ・ホビー"])),
    dict(id="arcade", name="ゲームセンター・ボウリング", group=G_FUN, unit="か所", src=("cats", ["ゲームセンター", "ボウリング"])),
    dict(id="netcafe", name="ネットカフェ", group=G_FUN, unit="軒", src=("cats", ["ネットカフェ"])),
    dict(id="library", name="図書館", group=G_STUDY, unit="か所", src=("cats", ["図書館"])),
    dict(id="community", name="公民館", group=G_STUDY, unit="か所", src=("cats", ["公民館"])),
    dict(id="clinic", name="病院・診療所", group=G_LIFE, unit="か所", src=("cats", ["病院", "診療所"]),
         note="歯科を含む"),
    dict(id="pharmacy", name="薬局", group=G_LIFE, unit="軒", src=("cats", ["薬局"])),
    dict(id="laundry", name="コインランドリー・クリーニング", group=G_LIFE, unit="軒", src=("cats", ["コインランドリー"])),
    dict(id="police", name="交番・警察", group=G_LIFE, unit="か所", src=("cats", ["交番・警察"])),
    dict(id="townhall", name="役所", group=G_LIFE, unit="か所", src=("cats", ["役所"])),
    dict(id="gym", name="ジム", group=G_BODY, unit="軒", src=("cats", ["ジム"])),
    dict(id="bath", name="銭湯・サウナ", group=G_BODY, unit="軒", src=("cats", ["銭湯・サウナ"])),
    dict(id="park", name="公園の広さ", group=G_BODY, unit="ha", src=("col", "park_ha_{R}"),
         note="OSM の公園の面を、半径の円で切って測った面積"),
    dict(id="water", name="川・池・海の広さ", group=G_BODY, unit="ha", src=("col", "water_ha_{R}"),
         note="OSM の水面の面を、半径の円で切って測った面積"),
    dict(id="station", name="駅までの近さ", group=G_MOVE, unit="m", dir=-1, src=("fix", "route_len"), rev="駅からの遠さ",
         note="最寄り駅からキャンパスまで、道路に沿った道のり。短いほど高い"),
    dict(id="st_riders", name="最寄り駅の大きさ（乗降客数）", group=G_MOVE, unit="人/日", src=("fix", "st_riders"),
         note="2023年の乗降客数（目安）。事業者ごとの集計を足したもの"),
    dict(id="st_lines", name="最寄り駅の路線の数", group=G_MOVE, unit="路線", src=("fix", "st_lines")),
    dict(id="riders", name="駅の乗降客数（合計）", group=G_MOVE, unit="人/日", src=("col", "riders_{R}")),
    dict(id="bus", name="バス停", group=G_MOVE, unit="か所", src=("col", "bus_{R}"), note="同じ名前のバス停は1か所と数える"),
    dict(id="hub", name="繁華駅までの近さ", group=G_MOVE, unit="m", dir=-1, src=("fix", "hub_dist"), rev="繁華駅からの遠さ",
         note="繁華駅（式は「？」）までの直線距離。短いほど高い"),
    dict(id="umeda", name="梅田までの近さ", group=G_MOVE, unit="m", dir=-1, src=("fix", "to_umeda"), rev="梅田からの遠さ",
         note="大阪駅までの直線距離。短いほど高い"),
    dict(id="flat", name="坂の少なさ", group=G_MOVE, unit="m", dir=-1, src=("fix", "climb"), rev="坂の多さ",
         note="最寄り駅からキャンパスまでの道の累積上り（坂道しんどさと同じ値）。少ないほど高い"),
    dict(id="late", name="深夜営業の店", group=G_TOWN, unit="軒", src=("col", "late_{R}"), rev="深夜営業の店の少なさ",
         note="LATE_RULE"),
    dict(id="night_people", name="深夜に外から来ている人", group=G_TOWN, unit="人", src=("fix", "night_outside"),
         rev="深夜に外から来ている人の少なさ",
         note="人流オープンデータ（2019年・平日・深夜1〜4時）の1kmメッシュの滞在人口から、同じメッシュの常住人口（2020年国勢調査）を引いた数。"
              "マイナスと、人流の値が無い（10人未満）メッシュは0。キャンパスのある1kmメッシュの値で、範囲は選べない"),
    dict(id="pop", name="住んでいる人の多さ", group=G_TOWN, unit="人", src=("col", "pop_{R}"), rev="住んでいる人の少なさ",
         note="範囲内に代表点がある町丁・字の人口の合計（2020年国勢調査）"),
    dict(id="r20s", name="20代の割合", group=G_TOWN, unit="%", src=("col", "r20s_{R}"),
         note="範囲内に代表点がある町丁・字の20〜29歳の割合（2020年国勢調査）"),
    dict(id="single20", name="20代の一人暮らし世帯の割合", group=G_TOWN, unit="%", src=("col", "single20_{R}"),
         note="範囲内に中心がある500mメッシュで、一般世帯のうち世帯主20〜29歳の1人世帯の割合（2020年国勢調査）"),
    dict(id="others", name="近くの他大学のキャンパス", group=G_TOWN, unit="か所", src=("fix", "others2k"),
         note="2km内にある、ほかの大学のキャンパスの数（範囲は2kmで固定）"),
    dict(id="baito", name="バイト先候補の店・施設", group=G_TOWN, unit="か所", src=("col", "baito_{R}"),
         note="範囲内の店・施設の数（公園・バス停・交番・役所・公民館・図書館を除く）。求人の数ではない"),
]

# 作れない軸（核）：理由1〜2文と、代わりに近い材料。代案は「そのまま材料として選べる」形（材料の id と向き）
CANNOT = [
    dict(id="shuden", name="終電の本数・終電を逃しても平気か",
         why="終電の時刻のデータが手元に無く、店の営業時間も対象の業態で29%しか登録されていません。数えると「登録されているか」を測ってしまいます。",
         alt=[dict(id="late", w=3, label="深夜営業の店（業態からの推定）"), dict(id="station", w=2, label="駅までの近さ"),
              dict(id="st_lines", w=1, label="最寄り駅の路線の数")],
         alt_note="終電そのものではなく「駅が近く、夜に開いている店がありそうか」なら作れます"),
    dict(id="rent", name="家賃の相場",
         why="家賃の実勢を、公開データとして使える形で持っていません。このアプリは家賃の数字を出しません。",
         alt=[dict(id="single20", w=3, label="20代の一人暮らし世帯の割合"), dict(id="super", w=1, label="スーパー")],
         alt_note="家賃ではなく「一人暮らしの若い人が多い地域か」なら作れます（安いかどうかは分かりません）"),
    dict(id="safety", name="治安の実感",
         why="犯罪の件数のデータを入れておらず、件数があっても「実感」とは別のものです。周りの店や施設からは測れません。",
         alt=[dict(id="police", w=2, label="交番・警察"), dict(id="late", w=1, label="深夜営業の店")],
         alt_note="安全かどうかではなく「困ったときに駆け込める場所が近いか」なら作れます"),
    dict(id="circle", name="サークルの活発さ",
         why="大学の中のことで、キャンパスの周りのデータには現れません。",
         alt=[dict(id="others", w=2, label="近くの他大学のキャンパス"), dict(id="r20s", w=1, label="20代の割合")],
         alt_note="サークルではなく「周りに学生や20代が多いか」なら作れます"),
    dict(id="vibe", name="授業や学生の雰囲気",
         why="このアプリは大学の中身（授業・学生・入試・就職）を扱いません。",
         alt=[], alt_note="代わりになる材料はありません"),
    dict(id="wage", name="バイトの時給",
         why="求人や時給のデータがありません。",
         alt=[dict(id="baito", w=3, label="バイト先候補の店・施設"), dict(id="riders", w=1, label="駅の乗降客数（合計）")],
         alt_note="時給ではなく「バイト先の選択肢の多さ」なら作れます"),
    dict(id="quiet", name="静かさ（騒音）",
         why="騒音を測ったデータがありません。",
         alt=[dict(id="late", w=2, rev=True, label="深夜営業の店の少なさ"), dict(id="pop", w=1, label="住んでいる人の多さ")],
         alt_note="音そのものではなく「夜の店が少なく、住宅が多いところか」なら近い形で作れます"),
]

# 初期プリセット（旧「タイプ別診断」の6種）。材料・重み・範囲は利用者が変えられる
PRESETS = [
    dict(id="p_setsuyaku", name="節約派", r=1000,
         items=[dict(id="super", w=3), dict(id="hyakkin", w=2), dict(id="drug", w=2), dict(id="ff", w=1), dict(id="park", w=1)],
         note="自炊と日用品で節約する人向けの材料。物価や家賃は入っていません"),
    dict(id="p_baito", name="バイト派", r=1000,
         items=[dict(id="baito", w=3), dict(id="riders", w=2), dict(id="meshi", w=2), dict(id="conv", w=1)],
         note="バイト先の候補の多さ。求人の数や時給ではありません"),
    dict(id="p_hitori", name="一人暮らし初めて派", r=1000,
         items=[dict(id="super", w=3), dict(id="conv", w=2), dict(id="clinic", w=2), dict(id="laundry", w=1), dict(id="pharmacy", w=1)],
         note="買い物・病院・洗濯がそろっているか"),
    dict(id="p_oshi", name="推し活派", r=1000,
         items=[dict(id="hub", w=3), dict(id="live", w=2), dict(id="cinema", w=2), dict(id="anime", w=2), dict(id="karaoke", w=1)],
         note="繁華駅までの近さと、ライブ・映画・グッズの場所"),
    dict(id="p_yoru", name="夜型派", r=500,
         items=[dict(id="late", w=3), dict(id="izakaya", w=2), dict(id="karaoke", w=1), dict(id="netcafe", w=1), dict(id="bath", w=1)],
         note="深夜営業の店は業態からの推定です（終電は作れない軸）"),
    dict(id="p_benkyo", name="勉強集中派", r=1000,
         items=[dict(id="cafe", w=3), dict(id="library", w=3), dict(id="books", w=2), dict(id="late", w=1, rev=True)],
         note="カフェと図書館と書店。夜の店が少ない方を少しだけ高くする"),
]
