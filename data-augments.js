/* ============================================================
   データ: オーグメント ── Set 19（tftips.app SET19 オーグメント一覧のうち 2-1 で提示されるもの）
   シルバー45 / ゴールド75 / プリズム56
   ── このシムは 2-1 で終わるので、即時に得られるもの（ゴールド・XP・アイテム・チャンピオン・リロール）を実装。
      戦闘中の効果や 2-1 より後に発動する効果は表示のみ（passiveBuff に記録だけする）。
   ── noEnc: その遭遇（ENCOUNTERS の id）の試合では提示されない（tftips の注記より）。
   ── ⚠ エディタは「id: ＋シングルクォート」を手がかりに読むので、効果のコード内の id はダブルクォートで書く。
   ============================================================ */

/* ── オーグメントのカラー定義 ── */
const TIER_LABELS = { silver: '銀', gold: '金', prismatic: '虹' };
const TIER_COLORS = { silver: 'var(--silver)', gold: 'var(--gold2)', prismatic: 'var(--prismatic)' };

/* ── 抽選用の共通プール ──
   クラス: 「〜のクラスに対応する紋章」系で使う。タンク: 「タンク／タンク以外」の判定に使う。 */
const AUG_CLASS_TRAITS = ['Arcanist', 'Encore', 'Collab', 'Choreographer', 'Juggernaut', 'Mosher', 'Trickshot', 'Hitmaker', 'Prodigy', 'Frontman', 'Bodyguard', 'Manager', 'Renegade', 'Swiftstriker'];
const AUG_TANK_TRAITS = ['Frontman', 'Bodyguard', 'Juggernaut'];
const augEmblemPool = () => Object.values(ITEM_RECIPES).filter(r => r.grantedTrait && !r.hidden
  && (typeof TRAIT_JA === 'undefined' || TRAIT_JA[r.grantedTrait]));
const augComponentPool = () => ITEMS.filter(x => x.type === 'comp' && x.id !== 'spatula' && x.id !== 'fryingpan' && !x.hidden);
const augCompletedPool = () => Object.values(ITEM_RECIPES).filter(r => !r.hidden && !r.grantedTrait
  && !(typeof isTacticianItem === 'function' ? isTacticianItem(r) : r.teamSizeBonus));
const augPickOne = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const augUnitOf = (c, rng, star = 1) => ({ ...c, star, uid: rng(), items: [] });
const augRecipeById = (rid) => Object.values(ITEM_RECIPES).find(r => r.id === rid);
const augEmblemOf = (trait) => Object.values(ITEM_RECIPES).find(r => r.grantedTrait === trait);
const augIsTank = (c) => String((c && c.role) || '').includes('タンク') || (c && (c.traits || []).some(t => AUG_TANK_TRAITS.includes(t)) && String(c.role || '') === '');

/* アイテム（素材 or 完成品）を id で渡す */
const augGiveItem = (helpers, iid) => {
  const comp = ITEMS.find(x => x.id === iid);
  if (comp) { helpers.addItem({ ...comp }); return comp; }
  const rec = augRecipeById(iid);
  if (rec) { helpers.addItem({ ...rec, type: 'completed' }); return rec; }
  const art = (typeof ARTIFACTS !== 'undefined' ? ARTIFACTS : []).find(x => x.id === iid);
  if (art) { helpers.addItem({ ...art }); return art; }
  return null;
};
/* 指定IDのチャンピオンを1体ずつ（ベンチへ） */
const augGiveChampIds = (ids, rng, helpers, star = 1) => {
  const got = ids.map(cid => CHAMPS.find(c => c.id === cid)).filter(Boolean);
  helpers.addPendingUnits(got.map(c => augUnitOf(c, rng, star)));
  return got;
};
/* 🦸 ヒーローオーグメント: そのチャンピオンを1体（強化は戦闘効果なので記録のみ） */
const augHero = (cid, emoji, label) => (state, rng, helpers) => {
  const got = augGiveChampIds([cid], rng, helpers);
  helpers.addPassiveBuff({ type: 'hero_' + cid });
  helpers.showMsg(`${emoji} ${label}: ${got[0] ? got[0].jaName : cid}を獲得！（強化は戦闘効果のため表示のみ）`);
};
/* 🎸 特性オーグメント: 指定チャンピオンを1体ずつ（効果は戦闘中なので記録のみ） */
const augTraitChamps = (ids, emoji, label, buffType) => (state, rng, helpers) => {
  const got = augGiveChampIds(ids, rng, helpers);
  helpers.addPassiveBuff({ type: buffType });
  helpers.showMsg(`${emoji} ${label}: ${got.map(c => c.jaName).join('・')}を獲得！`);
};
/* 👑 クラウン: 紋章1個＋アイテム1個＋チャンピオン1体 */
const augCrown = (trait, iid, cid, emoji, label) => (state, rng, helpers) => {
  const em = augEmblemOf(trait);
  if (em) helpers.addItem({ ...em, type: 'completed' });
  const it = augGiveItem(helpers, iid);
  const got = augGiveChampIds([cid], rng, helpers);
  helpers.showMsg(`${emoji} ${label}: ${em ? em.jaName : ''}・${it ? it.jaName : ''}・${got[0] ? got[0].jaName : ''}を獲得！`);
};
/* 🎪 プリズムツアー: その特性のチャンピオン3体（コスト1〜3・異なる3体）＋ボーナス */
const augTourChamps = (trait, rng, helpers) => {
  const pool = [1, 2, 3].flatMap(cost => champPool(cost)).filter(c => (c.traits || []).includes(trait));
  const got = [];
  for (let i = 0; i < 3 && pool.length; i++) got.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  helpers.addPendingUnits(got.map(c => augUnitOf(c, rng)));
  return got;
};
/* 🎁 幸運のアイテムチェスト（このシムでは「ランダムな完成アイテム1個」として扱う） */
const augLuckyChest = (rng, helpers) => {
  const it = augPickOne(augCompletedPool(), rng);
  helpers.addItem({ ...it, type: 'completed' });
  return it;
};
/* 💊 ステータスを強化する消費アイテム（使うとそのチャンピオンのステータスが恒久的に上がる） */
const AUG_STAT_CHARMS = [
  { id:"charm19_as", name:"Energetic Charm", jaName:"元気いっぱいのチャーム", type:"booster", imgUrl:"https://img.tftips.app/item/ionicspark19_smallasconsumable.avif?v=3" },
  { id:"charm19_hp", name:"Joyful Charm", jaName:"喜びのチャーム", type:"booster", imgUrl:"https://img.tftips.app/item/ionicspark19_smallhpconsumable.avif?v=3" },
  { id:"charm19_ad", name:"Fearless Charm", jaName:"恐れ知らずのチャーム", type:"booster", imgUrl:"https://img.tftips.app/item/ionicspark19_smalladconsumable.avif?v=3" },
  { id:"charm19_ap", name:"Passionate Charm", jaName:"情熱のチャーム", type:"booster", imgUrl:"https://img.tftips.app/item/ionicspark19_smallapconsumable.avif?v=3" },
];
const augGiveCharms = (n, rng, helpers) => {
  const got = [];
  for (let i = 0; i < n; i++) { const c = { ...augPickOne(AUG_STAT_CHARMS, rng) }; helpers.addItem(c); got.push(c); }
  return got;
};
/* 🍄 どっさりキノコ: 1個ごとに「リロール1回 / 2XP / タクティシャン体力3」のどれか。まれに巨大キノコ（2倍） */
const augMushrooms = (n, rng, helpers, label) => {
  let rr = 0, xp = 0, hp = 0, giant = 0;
  for (let i = 0; i < n; i++) {
    const mul = rng() < 0.1 ? 2 : 1; if (mul === 2) giant++;
    const r = rng();
    if (r < 1 / 3) rr += 1 * mul; else if (r < 2 / 3) xp += 2 * mul; else hp += 3 * mul;
  }
  if (rr) helpers.addFreeRerolls(rr);
  if (xp) helpers.addXp(xp);
  helpers.showMsg(`🍄 ${label}: リロール${rr}回・${xp}XP・体力${hp}${giant ? `（巨大キノコ×${giant}）` : ''}`);
};
/* 🎲 運命・ブラインドボックス: 別のオーグメントを1個発動して、発動したものを返す（サイドバーに表示） */
const augChain = (tier, selfIds, label, state, rng, helpers) => {
  const pool = (AUGMENTS_DATA[tier] || []).filter(a => !selfIds.includes(a.id)
    && !/destiny|blindbox/.test(String(a.id)) && !a.hidden && typeof a.effect === 'function');
  if (!pool.length) return undefined;
  const picked = augPickOne(pool, rng);
  helpers.showMsg(`🎁 ${label}: 「${picked.name}」を獲得！`);
  try { picked.effect(state, rng, helpers); } catch (e) { console.error(label + ' chain error', e); }
  return { chained: picked };
};

/* ── 前衛の礎の公式テーブル（チャンピオンID: もらえる紋章の特性）。6通りから均等に1つ ──
   セットが変わったらここを公式テーブルに合わせて書き換える。 */
const AUG_FRONTLINE_TABLE = {
  elise: 'Frontman',
  olaf: 'Juggernaut',
  kennen: 'Bodyguard',
  sett: 'Frontman',
  taric: 'Juggernaut',
  lillia: 'Bodyguard',
};

/* ── 後衛の設計図の公式テーブル（チャンピオンID: もらえる紋章の特性）。7通りから均等に1つ ──
   イブリンは未解除でもこのオーグメントからは出る（公式テーブルどおり）。 */
const AUG_BACKLINE_TABLE = {
  evelynn: 'Renegade',
  viego: 'Mosher',
  syndra: 'Choreographer',
  senna: 'Hitmaker',
  bard: 'Swiftstriker',
  briar: 'Mosher',
  malzahar: 'Prodigy',
};

/* ── オーグメントデータ本体 ── */
const AUGMENTS_DATA = {
  silver: [
    { id: 'elise19_heroaugment', name: 'Bite Marks', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_elise19_heroaugment.avif?v=3', noEnc: ['janna'],
      desc: 'エリスを1体獲得する。最も強いエリスが魔力アサシンになり、体力が低い敵をキルするとその敵に再使用する強力な一撃を放つ。',
      icon: '🕷️', effect: augHero('elise', '🕷️', 'Bite Marks') },
    { id: 'itemgrabbag', name: 'アイテム福袋', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_itemgrabbag.avif?v=3',
      desc: 'ランダムな完成アイテム1個を獲得する。',
      icon: '🎁',
      effect: (state, rng, helpers) => {
        const it = augPickOne(augCompletedPool(), rng);
        helpers.addItem({ ...it, type: 'completed' });
        helpers.showMsg(`🎁 アイテム福袋: ${it.jaName}を獲得！`);
      } },
    { id: 'olaf19_heroaugment', name: 'アックス クレッシェンド', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_olaf19_heroaugment.avif?v=3', noEnc: ['janna'],
      desc: 'オラフを1体獲得する。最も強力なオラフが攻撃力マークスマンになり、スキルを発動するたびに強化される単体対象スキルを獲得する。',
      icon: '🪓', effect: augHero('olaf', '🪓', 'アックス クレッシェンド') },
    { id: 'expedition', name: 'エクスペディション', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_expedition.avif?v=3',
      desc: '各ラウンドの開始時、ベンチの一番右にいるチャンピオンを失う。この方法で33ゴールド分のチャンピオンを失うと、強力な報酬を獲得する。即座にコスト3のチャンピオンを1体獲得する。',
      icon: '🧭',
      effect: (state, rng, helpers) => {
        const c = augPickOne(champPool(3), rng);
        helpers.addPendingUnits([augUnitOf(c, rng)]);
        helpers.addPassiveBuff({ type: 'expedition' });
        helpers.showMsg(`🧭 エクスペディション: ${c.jaName}を獲得！`);
      } },
    { id: 'backupbows', name: '援護の弓', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_backupbows.avif?v=3',
      desc: '「リカーブ ボウ」を1個獲得する。味方チャンピオンが通常攻撃を1000回行うと、さらに2個獲得する。',
      icon: '🏹',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'recurvebow'); helpers.addPassiveBuff({ type: 'backupbows' }); } },
    { id: 'kingslayer', name: '王殺し', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_kingslayer.avif?v=3',
      desc: '対人戦に勝利すると、1ゴールドを獲得する。相手プレイヤーの体力が自身よりも多かった場合は、代わりに6ゴールドを獲得する。1ゴールドを獲得する。',
      icon: '👑',
      effect: (state, rng, helpers) => { helpers.addGold(1); helpers.addPassiveBuff({ type: 'kingslayer' }); } },
    { id: 'ironassets', name: 'カナとカネ', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_ironassets.avif?v=3',
      desc: '「素材アイテムの金床」を1個と3ゴールドを獲得する。',
      icon: '⚒️',
      effect: (state, rng, helpers) => { helpers.addAnvilToBench('component', 1); helpers.addGold(3); } },
    { id: 'kickstart', name: 'キックスタート', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_kickstart.avif?v=3',
      desc: 'ランダムな★2のコスト2チャンピオンを1体と、1ゴールドを獲得する。',
      icon: '🚀',
      effect: (state, rng, helpers) => {
        const c = augPickOne(champPool(2), rng);
        helpers.addGold(1);
        helpers.addPendingUnits([augUnitOf(c, rng, 2)]);
        helpers.showMsg(`🚀 キックスタート: ★★${c.jaName}と1Gを獲得！`);
      } },
    { id: 'capitalgainsi', name: 'キャピタルゲイン', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_capitalgainsi.avif?v=3',
      desc: '獲得した利子に等しいゴールドを蓄える。3-3で、獲得した利子の100%に等しいゴールドを蓄える。即座に1ゴールドを獲得する。',
      icon: '📈',
      effect: (state, rng, helpers) => { helpers.addGold(1); helpers.addPassiveBuff({ type: 'capital_gain1' }); } },
    { id: 'silverspoon', name: '銀の匙', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_silverspoon.avif?v=3',
      desc: '経験値を10XP獲得する。',
      icon: '🥄',
      effect: (state, rng, helpers) => { helpers.addXp(10); helpers.showMsg('🥄 銀の匙: 10XP獲得！'); } },
    { id: 'quickstreaks', name: 'クイックストリーク', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_quickstreaks.avif?v=3',
      desc: '連勝および連敗のカウントが2倍になる。2ゴールドを獲得する。',
      icon: '⚡',
      effect: (state, rng, helpers) => { helpers.addGold(2); helpers.addPassiveBuff({ type: 'quick_streak' }); } },
    { id: 'critquintessence', name: 'クリティカルルーン', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_critquintessence.avif?v=3',
      desc: '8ゴールドを獲得する。味方チームのクリティカル率が1%増加する。',
      icon: '💥',
      effect: (state, rng, helpers) => { helpers.addGold(8); helpers.addPassiveBuff({ type: 'crit_rune', value: 1 }); } },
    { id: 'branchingout', name: '構成拡大', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_branchingout.avif?v=3', noEnc: ['braum', 'smeech'],
      desc: 'ランダムな紋章を1個獲得する。',
      icon: '🌿',
      effect: (state, rng, helpers) => {
        const em = augPickOne(augEmblemPool(), rng);
        helpers.addItem({ ...em, type: 'completed' });
        helpers.showMsg(`🌿 構成拡大: ${em.jaName}を獲得！`);
      } },
    { id: 'calledshot', name: 'コールショット', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_calledshot.avif?v=3',
      desc: '連勝数を+4に設定する。4ゴールドを獲得する。',
      icon: '🎯',
      effect: (state, rng, helpers) => { helpers.addGold(4); helpers.addPassiveBuff({ type: 'call_shot' }); } },
    { id: 'thetower', name: 'ザ・タワー', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_thetower.avif?v=3',
      desc: '巨大な「ダミー」を獲得する。4秒ごとに、最も近くにいる敵3体に対して電撃を放ち、それぞれに最大体力の5%にあたる確定ダメージを与える。',
      icon: '🗼',
      effect: (state, rng, helpers) => {
        augGiveChampIds(['trainingdummy'], rng, helpers);
        helpers.addPassiveBuff({ type: 'the_tower' });
        helpers.showMsg('🗼 ザ・タワー: 巨大な「ダミー」を獲得！');
      } },
    { id: 'threefourtime', name: '3/4拍子', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_threefourtime.avif?v=3',
      desc: '3ゴールド、プレイヤー体力3、3回のリロールを即座に獲得する。さらに、4ラウンド後、コスト3のランダムなチャンピオン1体を獲得する。',
      icon: '🎶',
      effect: (state, rng, helpers) => {
        helpers.addGold(3); helpers.addFreeRerolls(3);
        helpers.addPassiveBuff({ type: 'three_four_time' });
        helpers.showMsg('🎶 3/4拍子: 3G・体力3・リロール3回を獲得！');
      } },
    { id: 'youngandwildandfree', name: '自由奔放', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_youngandwildandfree.avif?v=3',
      desc: 'ドラフトラウンドで常に自由に移動できる。5ゴールドを獲得する。',
      icon: '🕊️',
      effect: (state, rng, helpers) => { helpers.addGold(5); } },
    { id: 'silverdestiny', name: 'シルバーの運命', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_silverdestiny.avif?v=3',
      desc: 'ランダムなシルバーオーグメントを1個と2ゴールドを獲得する。',
      icon: '🎁',
      effect: (state, rng, helpers) => { helpers.addGold(2); return augChain('silver', ['silverdestiny'], 'シルバーの運命', state, rng, helpers); } },
    { id: 'statsonstats', name: 'ステータス上のステータス！', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_statsonstats.avif?v=3',
      desc: '即座に、および5ラウンドごとに、ステータスを強化する消費アイテムを2個獲得する。',
      icon: '📊',
      effect: (state, rng, helpers) => {
        const got = augGiveCharms(2, rng, helpers);
        helpers.showMsg(`📊 ステータス上のステータス！: ${got.map(c => c.jaName).join('・')}を獲得！（チャンピオンに使うと恒久強化）`);
      } },
    { id: 'champdelivery', name: '宅配チャンピオン', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_champdelivery.avif?v=3',
      desc: 'コスト2のチャンピオンを3体獲得する。6ラウンド後、さらに3体獲得する。',
      icon: '📦',
      effect: (state, rng, helpers) => {
        const units = Array.from({ length: 3 }, () => augUnitOf(augPickOne(champPool(2), rng), rng));
        helpers.addPendingUnits(units);
        helpers.addPassiveBuff({ type: 'delivery_champ' });
        helpers.showMsg(`📦 宅配チャンピオン: ${units.map(u => u.jaName).join('・')}を獲得！`);
      } },
    { id: 'craftedcrafting', name: '巧みなクラフト', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_craftedcrafting.avif?v=3', noEnc: ['gwen', 'scuttleparty'],
      desc: '完成アイテムを作成するたびに、リロールを2回分獲得する。',
      icon: '🛠️',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'masterful_crafting' }); } },
    { id: 'cheatcode', name: 'チートコード', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_cheatcode.avif?v=3',
      desc: '即座に、そして各ステージの開始時に、新たなチートコードを獲得する。この一連の行動を初めて達成すると、報酬を獲得できる。',
      icon: '🎮',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'cheat_code', tier: 1 }); helpers.showMsg('🎮 チートコード: コマンド達成の報酬は表示のみ（このシムでは判定しません）'); } },
    { id: 'teambuilding', name: 'チーム構築', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_teambuilding.avif?v=3',
      desc: '「小型チャンピオン複製器」を1個獲得する。対人戦を5回行うと、さらにもう1個獲得する。 このアイテムを使うとコスト3以下のチャンピオンを1体獲得できる。',
      icon: '👥',
      effect: (state, rng, helpers) => { helpers.addItem({ ...CONSUMABLES.LESSER_DUPE }); } },
    { id: 'slightlymagicroll', name: 'ちょっとだけ魔法のダイス', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_slightlymagicroll.avif?v=3',
      desc: 'ダイスを振る。出た目に応じて報酬を獲得する。',
      icon: '🎲',
      effect: (state, rng, helpers) => {
        // Set 18 の公式テーブル（6つの目が各1/6）を流用
        const roll = 1 + Math.floor(rng() * 6);
        const msg = (t) => helpers.showMsg(`🎲 ちょっとだけ魔法のダイス: ${roll}の目で${t}`);
        if (roll === 1) { helpers.addGold(10); msg('10G獲得！'); }
        else if (roll === 2) { helpers.addPassiveBuff({ type: 'dice_of_fortune_hp', value: 160 }); msg('全ユニットの体力+160！（戦闘効果）'); }
        else if (roll === 3) {
          const c = augPickOne(champPool(2), rng);
          helpers.addGold(3); helpers.addPendingUnits([augUnitOf(c, rng, 2)]);
          msg(`3Gと★2${c.jaName}獲得！`);
        } else if (roll === 4) {
          const em = augPickOne(augEmblemPool(), rng);
          helpers.addItem({ ...em, type: 'completed' }); msg(`${em.jaName}獲得！`);
        } else if (roll === 5) {
          const it = augPickOne(augCompletedPool(), rng);
          helpers.addItem({ ...it, type: 'completed' }); helpers.addItem({ ...CONSUMABLES.REFORGER });
          msg(`${it.jaName}と再合成装置獲得！`);
        } else { helpers.addFreeRerolls(6); msg('無料リロール6回獲得！'); }
      } },
    { id: 'extrabuckles', name: '追加のバックル', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_extrabuckles.avif?v=3',
      desc: '「ジャイアント ベルト」を1個獲得する。味方チャンピオンが75000ダメージを受けると、さらに2個獲得する。',
      icon: '🪢',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'giantsbelt'); helpers.addPassiveBuff({ type: 'extra_buckle' }); } },
    { id: 'kennen19_heroaugment', name: '電撃のような彼', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_kennen19_heroaugment.avif?v=3', noEnc: ['janna'],
      desc: 'ケネンを1体獲得する。最も強力なケネンが魔力アサシンになり、キルを獲得するたびにスキルに確定ダメージを恒久的に追加する。',
      icon: '⚡', effect: augHero('kennen', '⚡', '電撃のような彼') },
    { id: 'keepingtempo', name: 'テンポキープ', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_keepingtempo.avif?v=3',
      desc: '対人戦に勝利すると、ショップの無料リロールを1回分獲得する。',
      icon: '🥁',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'keeping_tempo' }); } },
    { id: 'bandofthieves', name: '盗賊団', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_bandofthieves.avif?v=3',
      desc: '「盗賊のグローブ」1個を獲得する。',
      icon: '🧤',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'thiefsgloves'); } },
    { id: 'bundleoshroomssilver', name: 'どっさりキノコ', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_bundleoshroomssilver.avif?v=3',
      desc: '6個のキノコを獲得する。キノコからは1回分のリロール、2の経験値、または3のタクティシャンの体力のいずれかが得られる。 稀に発生する巨大なキノコからは、2倍の戦利品が得られる。',
      icon: '🍄',
      effect: (state, rng, helpers) => { augMushrooms(6, rng, helpers, 'どっさりキノコ'); } },
    { id: 'flowingtears', name: '流れる涙', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_flowingtears.avif?v=3',
      desc: '「女神の涙」を1個獲得する。味方チャンピオンが7000マナを使用すると、さらに2個獲得する。',
      icon: '💧',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'tearofthegoddess'); helpers.addPassiveBuff({ type: 'flowing_tears' }); } },
    { id: 'patienceisavirtue', name: '忍耐の美徳', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_patienceisavirtue.avif?v=3', noEnc: ['teemo'],
      desc: '即座に5回分のリロールを獲得する。直前のラウンドでチャンピオンを購入していない場合、毎ラウンド1回分のリロールを無料で獲得する。',
      icon: '⏳',
      effect: (state, rng, helpers) => { helpers.addFreeRerolls(5); helpers.addPassiveBuff({ type: 'virtue_of_patience' }); } },
    { id: 'lillia19_heroaugment', name: 'はっちゃけダンス', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_lillia19_heroaugment.avif?v=3', noEnc: ['janna'],
      desc: 'リリアを1体獲得する。味方の最も強いリリアが魔力ファイターとなり、ボード内を飛び跳ねて継続的にスタックする魔法ダメージを与える。',
      icon: '🦌', effect: augHero('lillia', '🦌', 'はっちゃけダンス') },
    { id: 'sett19_heroaugment', name: 'パンチライン', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_sett19_heroaugment.avif?v=3', noEnc: ['janna'],
      desc: 'セトを1体獲得する。最も強力なセトが攻撃力ファイターとなり、敵をキルして吹き飛ばすパンチを繰り出す。',
      icon: '👊', effect: augHero('sett', '👊', 'パンチライン') },
    { id: 'pandorasitemsi', name: 'パンドラのアイテム', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_pandorasitemsi.avif?v=3', noEnc: ['smeech'],
      desc: 'ラウンド開始時: ベンチのアイテムがランダムに変更される。 ランダムな素材アイテムを1個獲得する。',
      icon: '🎰',
      effect: (state, rng, helpers) => {
        const it = augPickOne(augComponentPool(), rng);
        helpers.addItem({ ...it }); helpers.addPassiveBuff({ type: 'pandoras_items1' });
        helpers.showMsg(`🎰 パンドラのアイテム: ${it.jaName}を獲得！`);
      } },
    { id: 'pandorasbench', name: 'パンドラのベンチ', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_pandorasbench.avif?v=3',
      desc: '各ラウンドの開始時に、ベンチの右側3スロットにいるチャンピオンが、同じコストのランダムなチャンピオンに変化する。1ゴールドを獲得する。',
      icon: '🎰',
      effect: (state, rng, helpers) => { helpers.addGold(1); helpers.addPassiveBuff({ type: 'pandoras_bench' }); } },
    { id: 'caretakersally', name: '庇護者のお供', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_caretakersally.avif?v=3',
      desc: '今すぐランダムなコスト2のチャンピオンを1体獲得する。レベルアップするごとに同じユニットをもう1体獲得する。',
      icon: '🤝',
      effect: (state, rng, helpers) => {
        const c = augPickOne(champPool(2), rng);
        helpers.addPendingUnits([augUnitOf(c, rng)]);
        helpers.addPassiveBuff({ type: 'protectors_pact', champId: c.id });
        helpers.showMsg(`🤝 庇護者のお供: ${c.jaName}を獲得！レベルアップごとに追加で獲得します。`);
      } },
    { id: 'sliceoflife', name: '普通の日々', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_sliceoflife.avif?v=3',
      desc: 'ステージごとに2回、ランダムなチャンピオンを1体獲得する。そのコストはステージごとに増加する。この効果はコスト5のチャンピオンを1体入手すると終了する。',
      icon: '☕',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'ordinary_days' }); } },
    { id: 'blindbox', name: 'ブラインドボックス', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_blindbox.avif?v=3',
      desc: 'ランダムなゴールドオーグメントを1個獲得するが、5ゴールドを失う。',
      icon: '📦',
      effect: (state, rng, helpers) => {
        helpers.addGold(-Math.min(5, Math.max(0, (state && state.gold) || 0)));
        return augChain('gold', [], 'ブラインドボックス', state, rng, helpers);
      } },
    { id: 'electrochargei', name: '放電', tier: 'silver', category: 'combat', imgName: 'https://img.tftips.app/aug/19_electrochargei.avif?v=3',
      desc: '味方が4回攻撃を受けるたびに、周囲の敵に25-80(現在のステージに応じて)の魔法ダメージを与える(クールダウン1秒)。',
      icon: '⚡',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'discharge_1' }); } },
    { id: 'carveapath', name: '道を切り拓け', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_carveapath.avif?v=3',
      desc: '「B.F.ソード」を1個獲得する。味方チャンピオンが65000の物理ダメージを与えると、さらに2個獲得する。',
      icon: '🗡️',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'bfsword'); helpers.addPassiveBuff({ type: 'pave_the_way' }); } },
    { id: 'futurefocused', name: '未来に集中', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_futurefocused.avif?v=3',
      desc: 'タクティシャンは体力を20失うが、対人戦を5回行うと、コスト4のチャンピオン3体と5ゴールドを獲得する。',
      icon: '🔮',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'focus_on_future' }); } },
    { id: 'latentforge', name: '未来の鍛冶場', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_latentforge.avif?v=3', noEnc: ['alune', 'drmundo'],
      desc: '対人戦を8回終えると、「アーティファクトの金床」を1個獲得する。',
      icon: '🔨',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'future_forge' }); } },
    { id: 'goodforsomethingi', name: '有効活用', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_goodforsomethingi.avif?v=3',
      desc: 'アイテムを装備していないチャンピオンは、倒された時に45%の確率で1ゴールドをドロップする。',
      icon: '💰',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'well_earned_1' }); } },
    { id: 'worldtour', name: 'ワールドツアー', tier: 'silver', category: 'item', imgName: 'https://img.tftips.app/aug/19_worldtour.avif?v=3',
      desc: '対人戦を7回行うたびに、「完成アイテムの金床」を1個を獲得する。',
      icon: '🌍',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'world_tour' }); } },
    { id: 'onetwosthree', name: 'ワン、ツーツー、スリー', tier: 'silver', category: 'economy', imgName: 'https://img.tftips.app/aug/19_onetwosthree.avif?v=3',
      desc: 'コスト1のチャンピオンを2体、コスト2のチャンピオンを2体、コスト3のチャンピオンを1体獲得する。',
      icon: '🔢',
      effect: (state, rng, helpers) => {
        const units = [1, 1, 2, 2, 3].map(cost => augUnitOf(augPickOne(champPool(cost), rng), rng));
        helpers.addPendingUnits(units);
        helpers.showMsg(`🔢 ワン、ツーツー、スリー: ${units.map(u => u.jaName).join('・')}を獲得！`);
      } },
  ],
  gold: [
    { id: 'armorstand', name: 'アーマースタンド', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_armorstand.avif?v=3',
      desc: '「盗賊のグローブ」を装備したダミーを1体獲得する。必ずタンクアイテムが出現する。',
      icon: '🛡️',
      effect: (state, rng, helpers) => {
        const d = CHAMPS.find(c => c.id === 'trainingdummy');
        const glove = augRecipeById('thiefsgloves');
        if (d) helpers.addPendingUnits([{ ...augUnitOf(d, rng), items: glove ? [{ ...glove, type: 'completed' }] : [] }]);
        helpers.showMsg('🛡️ アーマースタンド: 「盗賊のグローブ」を装備したダミーを獲得！');
      } },
    { id: 'omelas', name: '生贄のダミー', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_omelas.avif?v=3',
      desc: '耐久力60%のダミーを1体獲得する。ダミーは生存している限り、味方チャンピオンが受けるダメージをすべて肩代わりする。',
      icon: '🪆',
      effect: (state, rng, helpers) => { augGiveChampIds(['trainingdummy'], rng, helpers); helpers.addPassiveBuff({ type: 'omelas' }); helpers.showMsg('🪆 生贄のダミー: ダミーを獲得！'); } },
    { id: 'soloplate', name: '一人前プレート', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_soloplate.avif?v=3',
      desc: '「ガーゴイル ストーンプレート」を1個獲得する。戦闘開始時に「ガーゴイル ストーンプレート」を装備している味方の列に他のユニットがいない場合、最大体力が17%増加する。',
      icon: '🍽️',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'gargoylestoneplate'); helpers.addPassiveBuff({ type: 'single_plate' }); helpers.showMsg('🍽️ 一人前プレート: 「ガーゴイル ストーンプレート」を獲得！'); } },
    { id: 'infinityprotection', name: 'インフィニティの守護', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_infinityprotection.avif?v=3',
      desc: '即座に5ゴールドを獲得する。ステージ3-7で「インフィニティ フォース」を1個獲得する。「インフィニティ フォース」は同じ列の味方に、体力の15%にあたる耐久値を持つシールドを付与する。',
      icon: '♾️',
      effect: (state, rng, helpers) => { helpers.addGold(5); helpers.addPassiveBuff({ type: 'infinity_guardian' }); } },
    { id: 'warpath', name: 'ウォーパス', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_warpath.avif?v=3',
      desc: '★2のコスト2チャンピオンを1体獲得する。プレイヤーに80ダメージを与えると、高コストのチャンピオンとアイテムが入ったチェストを1個獲得する。',
      icon: '⚔️',
      effect: (state, rng, helpers) => {
        const c = augPickOne(champPool(2), rng);
        helpers.addPendingUnits([augUnitOf(c, rng, 2)]);
        helpers.addPassiveBuff({ type: 'war_path' });
        helpers.showMsg(`⚔️ ウォーパス: ★★${c.jaName}を獲得！`);
      } },
    { id: 'ionicspark19_foreverburningbrighter', name: '永遠に強く輝き続ける', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_ionicspark19_foreverburningbrighter.avif?v=3',
      desc: '「Ionic Spark」チャンピオンは5%の攻撃力と魔力を獲得する。この効果はファンからギフトを50個受け取るたびに、恒久的に1%増加する。エリス、ユナラ、アニーを1体ずつ獲得する。',
      icon: '⚡', effect: augTraitChamps(['elise', 'yunara', 'annie'], '⚡', '永遠に強く輝き続ける', 'forever_burning_brighter') },
    { id: 'heroicgrabbag', name: '英雄のラッキーバッグ', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_heroicgrabbag.avif?v=3',
      desc: '「小型チャンピオン複製器」を2個獲得する。6ゴールドを獲得する。',
      icon: '🛍️',
      effect: (state, rng, helpers) => {
        helpers.addItem({ ...CONSUMABLES.LESSER_DUPE }); helpers.addItem({ ...CONSUMABLES.LESSER_DUPE }); helpers.addGold(6);
        helpers.showMsg('🛍️ 英雄のラッキーバッグ: 小型複製器2個と6Gを獲得！');
      } },
    { id: 'thatsthatespresso', name: 'エスプレッソ', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_thatsthatespresso.avif?v=3',
      desc: '「リカーブ ボウ」を1個獲得する。味方チームの攻撃速度が10%増加する。戦闘開始から12秒後にこの効果は30%になる。',
      icon: '☕',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'recurvebow'); helpers.addPassiveBuff({ type: 'espresso' }); } },
    { id: 'epoch', name: 'エポック', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_epoch.avif?v=3',
      desc: 'このオーグメント獲得時、および各ステージ開始時に4XPの経験値を獲得する。また、2回分の無料リロールを獲得する。',
      icon: '⏰',
      effect: (state, rng, helpers) => { helpers.addXp(4); helpers.addFreeRerolls(2); helpers.addPassiveBuff({ type: 'epoch' }); } },
    { id: 'allthatshimmers', name: '黄金の輝き', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_allthatshimmers.avif?v=3',
      desc: 'ゴールド生成アーティファクトを1個選択する。「磁力式除去装置」を1個獲得する。',
      icon: '✨',
      effect: (state, rng, helpers) => {
        const pool = ['goldcollector', 'gamblersblade', 'mogulsmail'].map(aid => ARTIFACTS.find(a => a.id === aid)).filter(Boolean);
        helpers.triggerAnvilChoice('artifact', pool.length, pool);
        helpers.addItem({ ...CONSUMABLES.REMOVER, count: 1 });
        helpers.showMsg('✨ 黄金の輝き: ゴールド生成アーティファクトを1つ選択してください！');
      } },
    { id: 'sololeveling', name: '俺だけレベルアップ', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_sololeveling.avif?v=3',
      desc: '次の5回の対人戦で、味方チームのサイズが1になるが、ボードに配置したチャンピオンはステータスが大幅に増加する。そのチャンピオンがキルを獲得するたびに1 XPの経験値を獲得する。その後、素材アイテムを2個獲得する。',
      icon: '🧗',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'solo_leveling' }); helpers.showMsg('🧗 俺だけレベルアップ: チームサイズが1になります！'); } },
    { id: 'salvagebin', name: '回収箱', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_salvagebin.avif?v=3', noEnc: ['alune', 'braum'],
      desc: '即座にランダムな完成アイテムを1個獲得する。また、対人戦を8回行うと、素材アイテムを1個獲得する。チャンピオンを売却すると、完成アイテムが素材に解体される(タクティシャンアイテムと紋章は除く)。',
      icon: '♻️',
      effect: (state, rng, helpers) => {
        const it = augPickOne(augCompletedPool(), rng);
        helpers.addItem({ ...it, type: 'completed' }); helpers.addPassiveBuff({ type: 'salvage_bin' });
        helpers.showMsg(`♻️ 回収箱: ${it.jaName}を獲得！`);
      } },
    { id: 'promisedprotection', name: '確約された守護', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_promisedprotection.avif?v=3',
      desc: '「プロテクターの誓い」を1個獲得する。「プロテクターの誓い」の装備者は、あらゆるソースから獲得するマナが20%、最大体力が175増加する。',
      icon: '🤝',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'protectorsvow'); helpers.addPassiveBuff({ type: 'guaranteed_protection' }); } },
    { id: 'capitalgainsii', name: 'キャピタルゲイン II', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_capitalgainsii.avif?v=3',
      desc: '獲得した利子に等しいゴールドを蓄える。3-3で、獲得した利子の125%に等しいゴールドを蓄える。即座に3ゴールドを獲得する。',
      icon: '📈',
      effect: (state, rng, helpers) => { helpers.addGold(3); helpers.addPassiveBuff({ type: 'capital_gain2' }); } },
    { id: 'renegade19_highrolling', name: 'ギャンブラー', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_renegade19_highrolling.avif?v=3',
      desc: '「反逆者」が敵をキルすると一定確率で戦利品がドロップする。クリティカル率に応じて出現率が上がる。戦利品の価値にもクリティカル判定があり、より多くの戦利品を獲得できる。キヤナを1体獲得する。',
      icon: '🃏', effect: augTraitChamps(['qiyana'], '🃏', 'ギャンブラー', 'high_rolling') },
    { id: 'moneyhungry_notbroken', name: '金に飢えし者', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_moneyhungry_notbroken.avif?v=3',
      desc: '即座に7ゴールドを獲得し、その後は各ステージ開始時に7ゴールドを獲得する。ゴールドを拾うとタクティシャンが大きくなる。',
      icon: '🤑',
      effect: (state, rng, helpers) => { helpers.addGold(7); helpers.addPassiveBuff({ type: 'money_hungry' }); helpers.showMsg('🤑 金に飢えし者: 7Gを獲得！'); } },
    { id: 'classical19_combataugment', name: '劇場で不滅に', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_classical19_combataugment.avif?v=3',
      desc: '戦闘ごとに最初に倒された3体の味方が像になる。像が破壊されると、隣接する敵を4秒間「魅了」状態にする。カタリナとレナータ・グラスクを1体ずつ獲得する。',
      icon: '🎭', effect: augTraitChamps(['katarina', 'renataglasc'], '🎭', '劇場で不滅に', 'immortal_theater') },
    { id: 'patientstudy', name: '研究熱心', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_patientstudy.avif?v=3',
      desc: '対人戦ラウンドに勝利すると経験値を2XP、敗北すると経験値を3XP獲得する。',
      icon: '📚',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'studious' }); } },
    { id: 'backlineblueprint', name: '後衛の設計図', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_backlineblueprint.avif?v=3',
      desc: 'タンク以外のコスト3チャンピオン1体と、そのチャンピオンのクラスに対応する紋章を1個獲得する。',
      icon: '📜',
      effect: (state, rng, helpers) => {
        const entries = Object.entries(AUG_BACKLINE_TABLE)
          .map(([cid, trait]) => ({ champ: CHAMPS.find(c => c.id === cid), emblem: augEmblemOf(trait) }))
          .filter(x => x.champ && x.emblem);
        if (!entries.length) return;
        const pick = augPickOne(entries, rng);
        helpers.addPendingUnits([augUnitOf(pick.champ, rng)]);
        helpers.addItem({ ...pick.emblem, type: 'completed' });
        helpers.showMsg(`📜 後衛の設計図: ${pick.champ.jaName} と ${pick.emblem.jaName} を獲得！`);
      } },
    { id: 'speedydoublekill', name: '高速ダブルキル', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_speedydoublekill.avif?v=3',
      desc: '「グインソー レイジブレード」を1個獲得する。2人のプレイヤーが敗退すると、40ゴールドを獲得する。',
      icon: '⚔️',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'guinsoosrageblade'); helpers.showMsg('⚔️ 高速ダブルキル: 「グインソー レイジブレード」を獲得！'); } },
    { id: 'golddestiny', name: 'ゴールドの運命', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_golddestiny.avif?v=3',
      desc: 'ランダムなゴールドオーグメントを1個と3ゴールドを獲得する。',
      icon: '🎁',
      effect: (state, rng, helpers) => { helpers.addGold(3); return augChain('gold', ['golddestiny'], 'ゴールドの運命', state, rng, helpers); } },
    { id: 'jazz19_digonthis', name: 'これでも食らえ', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_jazz19_digonthis.avif?v=3',
      desc: '「ジャズ」チャンピオンは、「ジャズ」の特性によって体力とダメージ増加効果が150%増加する。ルシアンとガリオを1体ずつ獲得する。',
      icon: '🎷', effect: augTraitChamps(['lucian', 'galio'], '🎷', 'これでも食らえ', 'dig_on_this') },
    { id: 'legionofthrees', name: '3の軍団', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_legionofthrees.avif?v=3', noEnc: ['smeech'],
      desc: 'ランダムな紋章を1個獲得する。味方のコスト3チャンピオンと紋章アイテムを装備したすべての味方の体力が150、攻撃速度が12%増加する。',
      icon: '3️⃣',
      effect: (state, rng, helpers) => {
        const em = augPickOne(augEmblemPool(), rng);
        helpers.addItem({ ...em, type: 'completed' }); helpers.addPassiveBuff({ type: 'legion_of_three' });
        helpers.showMsg(`3️⃣ 3の軍団: ${em.jaName}を獲得！`);
      } },
    { id: 'zzrotaugment', name: 'ジ＝ロット ポータル', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_zzrotaugment.avif?v=3',
      desc: '巨大なヴォイドスポーンを召喚するアイテム「ジ＝ロット・ポータル」を獲得する。',
      icon: '🌀',
      effect: (state, rng, helpers) => { const it = augGiveItem(helpers, 'zzrotportal'); helpers.showMsg(`🌀 ${it ? it.jaName : 'ジ＝ロット・ポータル'}を獲得！`); } },
    { id: 'timeskip', name: '時間スキップ', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_timeskip.avif?v=3',
      desc: '次の3ラウンドの間、自分のショップが無効になる。その後、32XPを獲得する。',
      icon: '⏭️',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'time_skip' }); } },
    { id: 'demonvision19_deathbringer', name: '死兆', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_demonvision19_deathbringer.avif?v=3',
      desc: '「ロック」チャンピオンまたは「インファーナルアイドル」でキル/アシストを2回奪うたびに、恒久的に体力が15、攻撃力と魔力が2%増加する。ヴァルス、オラフ、カミールを1体ずつ獲得する。',
      icon: '💀', effect: augTraitChamps(['varus', 'olaf', 'camille'], '💀', '死兆', 'deathbringer') },
    { id: 'crymeariver', name: '好きなだけ泣くがいい', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_crymeariver.avif?v=3',
      desc: '「女神の涙」を1個獲得する。味方チームが1のマナ自動回復を獲得する。戦闘開始から12秒後にこの効果は3になる。',
      icon: '😭',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'tearofthegoddess'); helpers.addPassiveBuff({ type: 'cry_all_you_want' }); helpers.showMsg('😭 好きなだけ泣くがいい: 「女神の涙」を獲得！'); } },
    { id: 'kda19_starpower', name: 'スターパワー', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_kda19_starpower.avif?v=3',
      desc: '「K/DA」チャンピオンを★2にすると、「K/DA」チャンピオンを1体無料で獲得する。リリアとニーコを1体ずつ獲得する。',
      icon: '⭐', effect: augTraitChamps(['lillia', 'neeko'], '⭐', 'スターパワー', 'kda_starpower') },
    { id: 'statsonstatsii', name: 'ステータス上のステータスII', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_statsonstatsii.avif?v=3',
      desc: '即座に、および5ラウンドごとに、ステータスを強化する消費アイテムを3個獲得する。',
      icon: '📊',
      effect: (state, rng, helpers) => {
        const got = augGiveCharms(3, rng, helpers);
        helpers.showMsg(`📊 ステータス上のステータスII: ${got.map(c => c.jaName).join('・')}を獲得！（チャンピオンに使うと恒久強化）`);
      } },
    { id: 'augment19_heartsteel_smallsquad', name: 'スモールスクワッド', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_augment19_heartsteel_smallsquad.avif?v=3',
      desc: '3体以下の「Heartsteel」チャンピオンを戦闘に出すと、そのチャンピオンのボーナスが125%増加する。セトとエズリアルを1体ずつ獲得する。',
      icon: '💗', effect: augTraitChamps(['sett', 'ezreal'], '💗', 'スモールスクワッド', 'small_squad') },
    { id: 'seraphimsstaff', name: 'セラフィムの杖', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_seraphimsstaff.avif?v=3',
      desc: '「アークエンジェル スタッフ」を1個獲得する。装備者の魔力が110%以上だった場合、「アークエンジェル スタッフ」から2のマナ自動回復を追加で獲得する。',
      icon: '👼',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'archangelsstaff'); helpers.addPassiveBuff({ type: 'seraphims_staff' }); } },
    { id: 'frontlinefoundation', name: '前衛の礎', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_frontlinefoundation.avif?v=3',
      desc: '★2のコスト1タンクチャンピオン1体と、そのチャンピオンのクラスに対応する紋章を1個獲得する。',
      icon: '🛡️',
      effect: (state, rng, helpers) => {
        const entries = Object.entries(AUG_FRONTLINE_TABLE)
          .map(([cid, trait]) => ({ champ: CHAMPS.find(c => c.id === cid), emblem: augEmblemOf(trait) }))
          .filter(x => x.champ && x.emblem);
        if (!entries.length) return;
        const pick = augPickOne(entries, rng);
        helpers.addPendingUnits([augUnitOf(pick.champ, rng, 2)]);
        helpers.addItem({ ...pick.emblem, type: 'completed' });
        helpers.showMsg(`🛡️ 前衛の礎: ★★${pick.champ.jaName} と ${pick.emblem.jaName} を獲得！`);
      } },
    { id: 'calculatedloss', name: '戦略的敗北', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_calculatedloss.avif?v=3', noEnc: ['teemo'],
      desc: '戦闘に敗北すると、2ゴールドとショップの無料リロール1回分を獲得する。',
      icon: '📉',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'strategic_loss' }); } },
    { id: 'earlylearnings', name: '早期教育', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_earlylearnings.avif?v=3',
      desc: '味方チームの攻撃力と魔力が3%増加する。この効果は各対人戦終了後に1%増加する。コスト1のチャンピオンは2倍の効果を得る。',
      icon: '🎓',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'early_education' }); } },
    { id: 'ionicspark19_lightupthesky', name: '空に明かりを灯そう', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_ionicspark19_lightupthesky.avif?v=3',
      desc: '3秒ごとに、体力が最も高い敵3体に、自身が配置している「Ionic Spark」チャンピオン1体につき1%の魔法ダメージと、対象の最大体力の5%にあたる魔法ダメージを与える。エリス、ユナラ、アニーを1体ずつ獲得する。',
      icon: '🎆', effect: augTraitChamps(['elise', 'yunara', 'annie'], '🎆', '空に明かりを灯そう', 'light_up_the_sky') },
    { id: 'slammin', name: '叩きつけ', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_slammin.avif?v=3',
      desc: '3ゴールドを獲得する。対人戦ラウンドが終了するたび、ベンチに消費アイテム以外のアイテムがなければ、2XPの経験値を獲得する。',
      icon: '🏀',
      effect: (state, rng, helpers) => { helpers.addGold(3); helpers.addPassiveBuff({ type: 'slam_dunk' }); } },
    { id: 'doubletrouble', name: 'ダブルトラブル', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_doubletrouble.avif?v=3',
      desc: 'フィールド上にまったく同じチャンピオンを2体配置すると、両者の攻撃力と魔力が30%、物理防御と魔法防御が30増加する。★3にアップグレードすると、★2のコピーを1体獲得する。',
      icon: '👯',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'double_trouble' }); } },
    { id: 'cheatcodegold', name: 'チートコード II', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_cheatcodegold.avif?v=3',
      desc: '即座に、そして各ステージの開始時に、新たなチートコードを獲得する。この一連の行動を初めて達成すると、報酬を獲得できる。',
      icon: '🎮',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'cheat_code', tier: 2 }); helpers.showMsg('🎮 チートコード II: コマンド達成の報酬は表示のみ（このシムでは判定しません）'); } },
    { id: 'championairdrop', name: 'チャンピオン投下', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_championairdrop.avif?v=3',
      desc: 'コスト2のチャンピオンを即座に3体獲得し、5ラウンド後に追加で3体獲得する。空中投下のたびに、ラウンドのディレイとチャンピオンの数が1ずつ増加する。',
      icon: '🪂',
      effect: (state, rng, helpers) => {
        const units = Array.from({ length: 3 }, () => augUnitOf(augPickOne(champPool(2), rng), rng));
        helpers.addPendingUnits(units); helpers.addPassiveBuff({ type: 'champion_airdrop' });
        helpers.showMsg(`🪂 チャンピオン投下: ${units.map(u => u.jaName).join('・')}を獲得！`);
      } },
    { id: 'wovenmagic', name: '紡がれし魔法', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_wovenmagic.avif?v=3',
      desc: 'ランダムな素材アイテムを1個獲得する。味方チャンピオンが2200マナを消費するごとに、追加の素材アイテムを獲得する。',
      icon: '🪄',
      effect: (state, rng, helpers) => {
        const it = augPickOne(augComponentPool(), rng);
        helpers.addItem({ ...it }); helpers.addPassiveBuff({ type: 'spun_magic' });
        helpers.showMsg(`🪄 紡がれし魔法: ${it.jaName}を獲得！`);
      } },
    { id: 'pentakill19_gatheringstorm', name: '強まる嵐', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_pentakill19_gatheringstorm.avif?v=3',
      desc: '「Pentakill」チャンピオンは、特性「Pentakill」で敵をキルするたびに、恒久的に体力が8増加する。オラフ、ナー、カーサスを1体ずつ獲得する。',
      icon: '🌩️', effect: augTraitChamps(['olaf', 'gnar', 'karthus'], '🌩️', '強まる嵐', 'gathering_storm') },
    { id: 'noscoutnopivot', name: '偵察なし、変更なし', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_noscoutnopivot.avif?v=3',
      desc: '対人戦に参加するチャンピオンはベンチに戻すことも、売却することもできない。対人戦後、味方チャンピオンの体力が1%、攻撃力と魔力が1%増加する。',
      icon: '🙈',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'no_scouting_no_pivoting' }); } },
    { id: 'annie19_heroaugment', name: 'ティバーズ！ステージが見えない', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_annie19_heroaugment.avif?v=3',
      desc: 'アニーを1体獲得してティバーズを解除する。最も強いアニーが魔力キャスターとなり、戦闘開始時に最も強い「ティバーズ」に飛び乗る',
      icon: '🧸',
      effect: (state, rng, helpers) => {
        augGiveChampIds(['annie'], rng, helpers);
        helpers.addPassiveBuff({ type: 'hero_annie' });
        if (helpers.unlockChamp) helpers.unlockChamp('tibbers');   // 🔓 ティバーズを解除（次のショップの右端に出る）
        helpers.showMsg('🧸 ティバーズ！ステージが見えない: アニーを獲得し、ティバーズを解除！');
      } },
    { id: 'investmentstrategyi', name: '投資戦略', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_investmentstrategyi.avif?v=3',
      desc: '獲得した利子1ゴールドにつき、味方チャンピオンの最大体力が8恒久的に増加する。即座に3ゴールドを獲得する。',
      icon: '💹',
      effect: (state, rng, helpers) => { helpers.addGold(3); helpers.addPassiveBuff({ type: 'investment_strategy1' }); } },
    { id: 'bundleoshroomsgold', name: 'どっさりキノコ II', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_bundleoshroomsgold.avif?v=3',
      desc: '11個のキノコを獲得する。キノコからは1回分のリロール、2の経験値、または3のタクティシャンの体力のいずれかが得られる。 稀に発生する巨大なキノコからは、2倍の戦利品が得られる。',
      icon: '🍄',
      effect: (state, rng, helpers) => { augMushrooms(11, rng, helpers, 'どっさりキノコ II'); } },
    { id: 'tradesector', name: 'トレードセクター', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_tradesector.avif?v=3',
      desc: '毎ラウンド、ショップのリロール1回分を獲得する。2ゴールドを獲得する。',
      icon: '🔄',
      effect: (state, rng, helpers) => { helpers.addGold(2); helpers.addPassiveBuff({ type: 'trade_sector' }); } },
    { id: 'hardbargain', name: '値切り上手', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_hardbargain.avif?v=3',
      desc: 'ドラフトの報酬を選択できなくなる。ドラフトラウンドごとに、プレイヤー体力が6増加し、8ゴールドを獲得する。 ドラフト報酬を選択しなかった場合、ピックされなかったチャンピオンとそれが所有するアイテムを獲得する。',
      icon: '🤝',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'haggling_expert' }); } },
    { id: 'birthdayreunion', name: 'バースデー リユニオン', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_birthdayreunion.avif?v=3',
      desc: 'ランダムな★2のコスト2チャンピオンを1体獲得する。レベル6でランダムな素材アイテムを1個獲得する。レベル9に到達すると、ランダムな★2のコスト5チャンピオンを1体獲得する。',
      icon: '🎉',
      effect: (state, rng, helpers) => {
        const c = augPickOne(champPool(2), rng);
        helpers.addPendingUnits([augUnitOf(c, rng, 2)]);
        helpers.addPassiveBuff({ type: 'birthday_reunion' });
        helpers.showMsg(`🎉 バースデー リユニオン: ★★${c.jaName}を獲得！レベル6で素材アイテム`);
      } },
    { id: 'heartofsteel', name: '鋼の心', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_heartofsteel.avif?v=3',
      desc: '「揺るがぬ心」を1個獲得する。戦闘で装備者が10秒生存するごとに、「揺るがぬ心」が最大体力を恒久的に18追加で獲得する。',
      icon: '❤️',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'steadfastheart'); helpers.addPassiveBuff({ type: 'heart_of_steel' }); helpers.showMsg('❤️ 鋼の心: 「揺るがぬ心」を獲得！'); } },
    { id: 'hustler', name: 'ハスラー', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_hustler.avif?v=3',
      desc: '利子を獲得できなくなる代わりに、対人戦ラウンドの開始時に毎回3ゴールドを獲得する。即座に3ゴールドを獲得する。 利子とは10ゴールド残しておくごとに獲得できる追加のゴールドのこと。',
      icon: '🎲',
      effect: (state, rng, helpers) => { helpers.addGold(3); helpers.addPassiveBuff({ type: 'hustler' }); helpers.showMsg('🎲 ハスラー: 3Gを獲得！'); } },
    { id: 'pandorasitemsiiminus', name: 'パンドラのアイテム II', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_pandorasitemsiiminus.avif?v=3', noEnc: ['smeech'],
      desc: 'ラウンド開始時: ベンチのアイテムがランダムに変更される。 ランダムな素材アイテムを2個と1ゴールドを獲得する。',
      icon: '🎰',
      effect: (state, rng, helpers) => {
        const a = augPickOne(augComponentPool(), rng), b = augPickOne(augComponentPool(), rng);
        helpers.addItem({ ...a }); helpers.addItem({ ...b }); helpers.addGold(1);
        helpers.addPassiveBuff({ type: 'pandoras_items' });
        helpers.showMsg(`🎰 パンドラのアイテム II: ${a.jaName}・${b.jaName}と1Gを獲得！`);
      } },
    { id: 'caretakersfavor', name: '庇護者の祝福', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_caretakersfavor.avif?v=3',
      desc: 'レベル5、6、7、8に到達した際に「素材アイテムの金床」を1個獲得する。 「素材アイテムの金床」を使うと4つのアイテムから1つ選ぶことができる。',
      icon: '🙏',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'guardians_blessing' }); } },
    { id: 'augment19_heartsteel_bigsolo', name: 'ビッグソロ', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_augment19_heartsteel_bigsolo.avif?v=3',
      desc: '「Heartsteel」の推しがすべての発動中の「Heartsteel」のボーナスをさらに150%多く獲得する。セト、ケイン、エズリアルを1体ずつ獲得する。',
      icon: '🎤', effect: augTraitChamps(['sett', 'kayn', 'ezreal'], '🎤', 'ビッグソロ', 'big_solo') },
    { id: 'pinata', name: 'ピニャータ', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_pinata.avif?v=3',
      desc: '「ジャイアント ベルト」を3個所持した「ダミー」を1体獲得する。「ダミー」は700ダメージを受けるごとに1ゴールドをドロップする。',
      icon: '🪅',
      effect: (state, rng, helpers) => {
        const d = CHAMPS.find(c => c.id === 'trainingdummy');
        const belt = ITEMS.find(x => x.id === 'giantsbelt');
        if (d) helpers.addPendingUnits([{ ...augUnitOf(d, rng), items: belt ? [{ ...belt }, { ...belt }, { ...belt }] : [] }]);
        helpers.addPassiveBuff({ type: 'pinata' });
        helpers.showMsg('🪅 ピニャータ: 「ジャイアント ベルト」を3個持ったダミーを獲得！');
      } },
    { id: 'spreadingroots', name: '広がる根', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_spreadingroots.avif?v=3', noEnc: ['alune', 'braum', 'smeech'],
      desc: 'ランダムな紋章を1個獲得する。戦闘を3回行ったあとに、もう1個獲得する。',
      icon: '🌱',
      effect: (state, rng, helpers) => {
        const em = augPickOne(augEmblemPool(), rng);
        helpers.addItem({ ...em, type: 'completed' }); helpers.addPassiveBuff({ type: 'spreading_roots' });
        helpers.showMsg(`🌱 広がる根: ${em.jaName}を獲得！`);
      } },
    { id: 'boosterpack', name: 'ブースターパック', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_boosterpack.avif?v=3',
      desc: 'ランダムなチャンピオンを合計12ゴールド分獲得する(コスト3が1体以上確定！)。',
      icon: '🎴',
      effect: (state, rng, helpers) => {
        // Set 18 の公式テーブル（10パターン）を流用。c: コスト / s: ★ / n: 体数。どれも合計12G分
        const patterns = [
          { w: 13.5, l: [{c:3,s:1,n:3}, {c:1,s:1,n:1}, {c:2,s:1,n:1}] },
          { w: 13.5, l: [{c:1,s:1,n:2}, {c:2,s:1,n:2}, {c:3,s:1,n:1}, {c:1,s:2,n:1}] },
          { w: 13.5, l: [{c:1,s:1,n:2}, {c:2,s:1,n:2}, {c:3,s:1,n:2}] },
          { w: 13.5, l: [{c:1,s:1,n:3}, {c:3,s:1,n:2}, {c:1,s:2,n:1}] },
          { w: 13.5, l: [{c:1,s:1,n:2}, {c:3,s:1,n:2}, {c:2,s:1,n:2}] },
          { w: 13.5, l: [{c:3,s:1,n:1}, {c:1,s:1,n:1}, {c:1,s:2,n:2}, {c:2,s:1,n:1}] },
          { w: 8.0,  l: [{c:3,s:1,n:1}, {c:1,s:1,n:1}, {c:2,s:2,n:1}, {c:2,s:1,n:1}] },
          { w: 8.0,  l: [{c:3,s:1,n:1}, {c:1,s:1,n:1}, {c:2,s:2,n:1}, {c:2,s:1,n:1}] },
          { w: 1.5,  l: [{c:1,s:1,n:1}, {c:3,s:2,n:1}, {c:2,s:1,n:1}] },
          { w: 1.5,  l: [{c:1,s:1,n:3}, {c:3,s:1,n:1}, {c:4,s:1,n:1}, {c:2,s:1,n:1}] }
        ];
        let roll = rng() * patterns.reduce((sum, p) => sum + p.w, 0);
        let chosen = patterns[patterns.length - 1].l;
        for (const p of patterns) { roll -= p.w; if (roll <= 0) { chosen = p.l; break; } }
        const units = [];
        for (const g of chosen) {
          const pool = champPool(g.c);
          for (let i = 0; i < g.n; i++) units.push(augUnitOf(augPickOne(pool, rng), rng, g.s));
        }
        helpers.addPendingUnits(units);
        helpers.showMsg('🎴 ブースターパック: 12G分のチャンピオンを獲得！');
      } },
    { id: 'replication', name: '複製', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_replication.avif?v=3',
      desc: '3つの素材アイテムから1つを選択。次の2ラウンドの間、その素材アイテムのコピーを1個獲得する。',
      icon: '👯',
      effect: (state, rng, helpers) => { helpers.triggerAnvilChoice('duplication'); helpers.showMsg('👯 複製: 複製する素材アイテムを選択してください！'); } },
    { id: 'armedandgenerous', name: '武装し、気前よく', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_armedandgenerous.avif?v=3',
      desc: '「ヘクステック ガンブレード」を1個獲得する。「ガンブレード」による味方への体力回復効果が、75%の効果で2体目の対象にも付与される。',
      icon: '🔫',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'hextechgunblade'); helpers.addPassiveBuff({ type: 'armed_and_generous' }); } },
    { id: 'blindboxii', name: 'ブラインドボックス II', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_blindboxii.avif?v=3',
      desc: 'ランダムなプリズムオーグメントを1個獲得するが、8ゴールドを失う。',
      icon: '📦',
      effect: (state, rng, helpers) => {
        helpers.addGold(-Math.min(8, Math.max(0, (state && state.gold) || 0)));
        return augChain('prismatic', [], 'ブラインドボックス II', state, rng, helpers);
      } },
    { id: 'electrochargeii', name: '放電 II', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_electrochargeii.avif?v=3',
      desc: '味方が4回攻撃を受けるたびに、周囲の敵に55-110(現在のステージに応じて)の魔法ダメージを与える(クールダウン1秒)。',
      icon: '⚡',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'discharge_2' }); helpers.showMsg('⚡ 放電 II: 味方が攻撃を受けると魔法ダメージを放ちます！'); } },
    { id: 'portableforge', name: 'ポータブル フォージ', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_portableforge.avif?v=3', noEnc: ['alune', 'drmundo'],
      desc: '4つのアーティファクトから1つを選択。アーティファクトは独自の効果を持つ強力なアイテム。',
      icon: '🔨',
      effect: (state, rng, helpers) => { helpers.triggerAnvilChoice('artifact'); helpers.showMsg('🔨 ポータブル フォージ: アーティファクトを1つ選択してください！'); } },
    { id: 'bonusgift', name: 'ボーナスギフト', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_bonusgift.avif?v=3',
      desc: '戦利品オーブを開けるたびに、35%の確率でグレーの戦利品オーブを1個獲得する。グレーの戦利品オーブを1個獲得する。',
      icon: '🎁',
      effect: (state, rng, helpers) => {
        const roll = rng() * 100;
        const unitsOf = (cost, count) => Array.from({ length: count }, () => augUnitOf(augPickOne(champPool(cost), rng), rng));
        let got;
        if (roll < 48)      { const u = unitsOf(1, 2); helpers.addPendingUnits(u); got = `${u[0].jaName}・${u[1].jaName}`; }
        else if (roll < 95) { const u = unitsOf(2, 1); helpers.addPendingUnits(u); got = u[0].jaName; }
        else if (roll < 98) { helpers.addItem({ ...CONSUMABLES.REFORGER }); helpers.addGold(2); got = '再合成装置 + 2G'; }
        else if (roll < 99) { helpers.addItem({ ...CONSUMABLES.REMOVER }); helpers.addGold(2); got = '除去装置 + 2G'; }
        else                { helpers.addItem({ ...CONSUMABLES.LESSER_DUPE }); got = '小型チャンピオン複製器'; }
        helpers.showMsg(`🎁 ボーナスギフト: グレーのオーブから ${got}！`);
        helpers.addPassiveBuff({ type: 'bonus_gift' });
      } },
    { id: 'bodyguardtraining', name: 'ボディーガードの訓練', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_bodyguardtraining.avif?v=3',
      desc: '味方の物理防御と魔法防御が15増加し、プレイヤーレベル1ごとに2ずつ増加する。',
      icon: '🛡️',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'bodyguard_training' }); } },
    { id: 'advancedloan', name: '前借り', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_advancedloan.avif?v=3',
      desc: '24ゴールドを獲得する。次のオーグメントのティアが1つ低くなる。',
      icon: '💸',
      effect: (state, rng, helpers) => { helpers.addGold(24); helpers.showMsg('💸 前借り: 24Gを獲得！'); } },
    { id: 'worththewait', name: '待つ価値あり', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_worththewait.avif?v=3', noEnc: ['xayah'],
      desc: 'ランダムなコスト1のチャンピオンを1体獲得する。試合終了まで各ラウンドの開始時にそのユニットのコピーを1体得る。',
      icon: '⌛',
      effect: (state, rng, helpers) => {
        const c = augPickOne(champPool(1), rng);
        helpers.addChampToBenchDirect(augUnitOf(c, rng));
        helpers.addPassiveBuff({ type: 'worth_the_wait', champId: c.id });
        helpers.showMsg(`⌛ 待つ価値あり: ${c.jaName}を獲得！`);
      } },
    { id: 'swiftstriker19_deathbyathousandcuts', name: 'みじん切り', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_swiftstriker19_deathbyathousandcuts.avif?v=3',
      desc: '「早業」で通常攻撃を250回行った後と1000回行った後、「完成アイテムの金床」を1個と12ゴールドを獲得する。ジグスとユナラを1体ずつ獲得する。',
      icon: '🔪', effect: augTraitChamps(['ziggs', 'yunara'], '🔪', 'みじん切り', 'thousand_cuts') },
    { id: 'clutteredmind', name: '乱れる思考', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_clutteredmind.avif?v=3',
      desc: '即座にコスト1のチャンピオンを4体獲得する。対人戦ラウンド終了時にベンチが満員の場合、3XPの経験値を獲得する。',
      icon: '🧠',
      effect: (state, rng, helpers) => {
        const pool = [...champPool(1)];
        const units = [];
        for (let i = 0; i < 4 && pool.length; i++) units.push(augUnitOf(pool.splice(Math.floor(rng() * pool.length), 1)[0], rng));
        helpers.addPendingUnits(units); helpers.addPassiveBuff({ type: 'cluttered_mind' });
        helpers.showMsg('🧠 乱れる思考: 異なるコスト1チャンピオンを4体獲得！');
      } },
    { id: 'clearmind', name: '明鏡止水', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_clearmind.avif?v=3',
      desc: '対人戦ラウンド終了時、ベンチにチャンピオンがいない場合は経験値を3XP獲得する。',
      icon: '🧘',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'clear_mind_2' }); helpers.showMsg('🧘 明鏡止水: ベンチを空にしてXPを獲得しましょう！'); } },
    { id: 'urf', name: 'U.R.F.', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_urf.avif?v=3', noEnc: ['smeech'],
      desc: '「へら」を1個獲得する。「へら」および「フライパン」アイテムが攻撃速度を20%、マナ自動回復を3増加させる。',
      icon: '🍳',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'spatula'); helpers.addPassiveBuff({ type: 'urf' }); } },
    { id: 'renekton19_heroaugment', name: 'ライフガード勤務中', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_renekton19_heroaugment.avif?v=3',
      desc: 'レネクトンを1体獲得する。最も強いレネクトンが攻撃力ファイターになる。戦闘開始時は日光浴をしているが、味方が危険になると参戦する。',
      icon: '🐊', effect: augHero('renekton', '🐊', 'ライフガード勤務中') },
    { id: 'spiritofredemption', name: 'リデンプションの魂', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_spiritofredemption.avif?v=3',
      desc: '「スピリット ビサージュ」を1個獲得する。5秒ごとに、「スピリット ビサージュ」が1マス以内の味方を、減少体力の8%回復する。',
      icon: '😇',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'spiritvisage'); helpers.addPassiveBuff({ type: 'redemption_soul' }); } },
    { id: 'cookingpot', name: '料理鍋', tier: 'gold', category: 'item', imgName: 'https://img.tftips.app/aug/19_cookingpot.avif?v=3', noEnc: ['braum', 'smeech'],
      desc: '各ラウンド開始時に、「フライパン」か「へら」アイテムを装備したすべての味方が最も近くにいるチャンピオンの体力を恒久的に70増加させる。「フライパン」を1個獲得する。',
      icon: '🍲',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'fryingpan'); helpers.addPassiveBuff({ type: 'cooking_pot' }); } },
    { id: 'glitterbomb19_rerollexe', name: 'リロール.exe', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_glitterbomb19_rerollexe.avif?v=3',
      desc: 'このステージを含む各ステージの開始時に、2回の無料リロールを獲得する。さらに、所持している「ハイパーポップ」のハイプ250個ごとに1回のリロールを獲得する。★2のジグスを1体獲得。',
      icon: '💻',
      effect: (state, rng, helpers) => {
        helpers.addFreeRerolls(2);
        augGiveChampIds(['ziggs'], rng, helpers, 2);
        helpers.addPassiveBuff({ type: 'reroll_exe' });
        helpers.showMsg('💻 リロール.exe: 無料リロール2回と★★ジグスを獲得！');
      } },
    { id: 'lategamescaling', name: 'レイトゲーム スケーリング', tier: 'gold', category: 'economy', imgName: 'https://img.tftips.app/aug/19_lategamescaling.avif?v=3',
      desc: '対人戦ラウンド開始時に、2XPの経験値を獲得する。味方のコスト5チャンピオンの体力が12%、攻撃速度が12%増加する。',
      icon: '📈',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'lategame_scaling' }); helpers.showMsg('📈 レイトゲーム スケーリング: 対人戦ラウンドごとにXP獲得＆コスト5強化！'); } },
    { id: 'demonvision19_rockallnite', name: 'ロックンロール ナイト', tier: 'gold', category: 'combat', imgName: 'https://img.tftips.app/aug/19_demonvision19_rockallnite.avif?v=3',
      desc: '「ロック」チャンピオンが攻撃力と魔力を10%獲得する。「インファーナルアイドル」が2秒生存するごとに、獲得量が1%増加する。ヴァルス、オラフ、カミールを1体ずつ獲得する。',
      icon: '🤘', effect: augTraitChamps(['varus', 'olaf', 'camille'], '🤘', 'ロックンロール ナイト', 'rock_all_nite') },
  ],
  prismatic: [
    { id: 'heartsteelprismatictour', name: 'Heartsteel プリズムツアー', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_heartsteelprismatictour.avif?v=3',
      desc: '「Heartsteel」のプリズムクエスト、「Heartsteel」チャンピオンを3体、幸運のアイテムチェストを1個、7ゴールドを獲得する。 「Heartsteel」(7)発動中に、「Heartsteel」の味方がダメージを与え、ダメージをブロックし、体力を回復する！',
      icon: '💗',
      effect: (state, rng, helpers) => {
        const got = augTourChamps('Heartsteel', rng, helpers); const it = augLuckyChest(rng, helpers); helpers.addGold(7);
        helpers.showMsg(`💗 Heartsteel プリズムツアー: ${got.map(c => c.jaName).join('・')}・${it.jaName}（幸運のチェスト）・7Gを獲得！`);
      } },
    { id: 'heartsteelcrown', name: 'Heartsteelの王冠', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_heartsteelcrown.avif?v=3',
      desc: '「Heartsteelの紋章」を1個、「揺るがぬ心」を1個、カ・サンテを1体獲得する。',
      icon: '👑', effect: augCrown('Heartsteel', 'steadfastheart', 'ksante', '👑', 'Heartsteelの王冠') },
    { id: 'illbeatscrown', name: 'ILLBEATSの王冠', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_illbeatscrown.avif?v=3',
      desc: '「Illbeatsの紋章」を1個、「ショウジンの矛」を1個、ドレイヴンを1体獲得する。',
      icon: '👑', effect: augCrown('ILLBEATS', 'spearofshojin', 'draven', '👑', 'ILLBEATSの王冠') },
    { id: 'ionicsparkprismatictour', name: 'Ionic Spark プリズムツアー', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_ionicsparkprismatictour.avif?v=3',
      desc: '「Ionic Spark」のプリズムクエスト、「Ionic Spark」チャンピオンを3体、幸運のアイテムチェストを1個、7ゴールドを獲得する。 「Ionic Spark」が7体アクティブな状態で、10ラウンドにわたってアルバムのサインを集めた後、「Ionic Spark」を10体ボードに配置する！',
      icon: '⚡',
      effect: (state, rng, helpers) => {
        const got = augTourChamps('IonicSpark', rng, helpers); const it = augLuckyChest(rng, helpers); helpers.addGold(7);
        helpers.showMsg(`⚡ Ionic Spark プリズムツアー: ${got.map(c => c.jaName).join('・')}・${it.jaName}（幸運のチェスト）・7Gを獲得！`);
      } },
    { id: 'ionicsparkcrown', name: 'Ionic Sparkのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_ionicsparkcrown.avif?v=3',
      desc: '「Ionic Sparkの紋章」を1個、「ネガトロン クローク」を1個、エリスを1体獲得する。',
      icon: '👑', effect: augCrown('IonicSpark', 'negatroncloak', 'elise', '👑', 'Ionic Sparkのクラウン') },
    { id: 'kdaprismatictour', name: 'K/DA プリズムツアー', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_kdaprismatictour.avif?v=3',
      desc: '「K/DA」のプリズム クエスト、「K/DA」チャンピオンを3体、小さな複製器を2個、小型チャンピオン複製器を1個、10ゴールドを獲得する。 「K/DA」チャンピオンのスターレベルを21にする！',
      icon: '🎤',
      effect: (state, rng, helpers) => {
        const got = augTourChamps('KDA', rng, helpers);
        helpers.addItem({ ...CONSUMABLES.TINY_DUPE }); helpers.addItem({ ...CONSUMABLES.TINY_DUPE }); helpers.addItem({ ...CONSUMABLES.LESSER_DUPE });
        helpers.addGold(10);
        helpers.showMsg(`🎤 K/DA プリズムツアー: ${got.map(c => c.jaName).join('・')}・複製器3個・10Gを獲得！`);
      } },
    { id: 'kdacrown', name: 'K/DAの王冠', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_kdacrown.avif?v=3',
      desc: '「K/DAの紋章」を1個、「ムダニ デカイ ロッド」を1個、ニーコを1体獲得する。',
      icon: '👑', effect: augCrown('KDA', 'needlesslylargerod', 'neeko', '👑', 'K/DAの王冠') },
    { id: 'pentakillprismatictour', name: 'Pentakill プリズムツアー', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_pentakillprismatictour.avif?v=3',
      desc: '「Pentakill」のプリズムクエスト、「Pentakill」チャンピオンを3体、「幸運のアイテムチェスト」を1個、7ゴールドを獲得する。 「Pentakill」7体がアクティブな状態で「ライトブリンガー」がキルを獲得してレベル7に到達する！',
      icon: '🎸',
      effect: (state, rng, helpers) => {
        const got = augTourChamps('Pentakill', rng, helpers); const it = augLuckyChest(rng, helpers); helpers.addGold(7);
        helpers.showMsg(`🎸 Pentakill プリズムツアー: ${got.map(c => c.jaName).join('・')}・${it.jaName}（幸運のチェスト）・7Gを獲得！`);
      } },
    { id: 'pentakillcrown', name: 'Pentakillの王冠', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_pentakillcrown.avif?v=3',
      desc: '「Pentakillの紋章」を1個、「リカーブ ボウ」を1個、ナーを1体獲得する。',
      icon: '👑', effect: augCrown('Pentakill', 'recurvebow', 'gnar', '👑', 'Pentakillの王冠') },
    { id: 'truedamagecrown', name: 'True Damageのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_truedamagecrown.avif?v=3',
      desc: '「True Damageの紋章」を1個、「インフィニティ エッジ」を1個、セナを1体獲得する。',
      icon: '👑', effect: augCrown('TrueDamage', 'infinityedge', 'senna', '👑', 'True Damageのクラウン') },
    { id: 'arcanistcrown', name: 'アルカニストのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_arcanistcrown.avif?v=3',
      desc: '「アルカニストの紋章」を1個、「ジュエル ガントレット」を1個、スウェインを1体獲得する。',
      icon: '👑', effect: augCrown('Arcanist', 'jeweledgauntlet', 'swain', '👑', 'アルカニストのクラウン') },
    { id: 'livingforge', name: '歩く鍛冶場', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_livingforge.avif?v=3', noEnc: ['alune', 'drmundo'],
      desc: '「アーティファクトの金床」を即座に1個獲得し、その後は対人戦ラウンドを10回終えるたびに1個獲得する。',
      icon: '🔨',
      effect: (state, rng, helpers) => { helpers.addAnvilToBench('artifact', 1); helpers.showMsg('🔨 歩く鍛冶場: アーティファクトの金床を獲得！'); } },
    { id: 'truedamage19_painintopassion', name: '痛みを情熱に', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_truedamage19_painintopassion.avif?v=3',
      desc: 'Aサイドでは、「True Damage」チャンピオンはアクセサリーを30個集めるごとに、攻撃速度が1%、体力が10増加する。Bサイドでは、戦闘に負けると3ゴールドを獲得する。 ケネン、キヤナ、セナを1体ずつ獲得する。',
      icon: '💿', effect: augTraitChamps(['kennen', 'qiyana', 'senna'], '💿', '痛みを情熱に', 'pain_into_passion') },
    { id: 'westicktogether', name: 'いつでも一緒', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_westicktogether.avif?v=3', noEnc: ['smeech'],
      desc: 'ランダムな特性の紋章1つと「完成アイテムの金床」1つを獲得する。その特性を持つ味方は攻撃速度が25%増加する。',
      icon: '💞',
      effect: (state, rng, helpers) => {
        const em = augPickOne(augEmblemPool(), rng);
        helpers.addItem({ ...em, type: 'completed' }); helpers.addAnvilToBench('completed', 1);
        helpers.showMsg(`💞 いつでも一緒: ${em.jaName}と完成アイテムの金床を獲得！`);
      } },
    { id: 'buriedtreasuresiii', name: '埋もれた宝物 III', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_buriedtreasuresiii.avif?v=3',
      desc: '即座にランダムな素材アイテムを1個獲得し、次の6ラウンド開始時にも、それぞれ1個ずつ獲得する。',
      icon: '🏴‍☠️',
      effect: (state, rng, helpers) => {
        const it = augPickOne(augComponentPool(), rng);
        helpers.addItem({ ...it }); helpers.addPassiveBuff({ type: 'buried_treasures' });
        helpers.showMsg(`🏴‍☠️ 埋もれた宝物 III: ${it.jaName}を獲得！`);
      } },
    { id: 'goldengamble', name: '黄金の博打', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_goldengamble.avif?v=3',
      desc: '2ゴールドを獲得してコインを投げる。表が出た場合、「レディアント 幸運のアイテムチェスト」を1個獲得する。裏が出た場合、「完成アイテムの金床」を2個獲得する。',
      icon: '🪙',
      effect: (state, rng, helpers) => {
        helpers.addGold(2);
        if (rng() < 0.5) {
          // レディアント 幸運のアイテムチェスト → このシムではランダムなレディアントアイテム1個として扱う
          const r = augPickOne(RADIANT_ITEMS.filter(x => !x.hidden), rng);
          helpers.addItem({ ...r });
          helpers.showMsg(`🪙 黄金の博打: 表！2Gと${r.jaName}（レディアント 幸運のチェスト）を獲得！`);
        } else {
          helpers.addAnvilToBench('completed', 2);
          helpers.showMsg('🪙 黄金の博打: 裏！2Gと完成アイテムの金床を2個獲得！');
        }
      } },
    { id: 'cursedcrown', name: 'カースドのクラウン', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_cursedcrown.avif?v=3', noEnc: ['braum', 'smeech'],
      desc: 'チームサイズの上限が2増加するが、対人戦に敗北した際に受けるダメージが上昇する。',
      icon: '👑',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'cursed_crown', teamSizeBonus: 2 }); } },
    { id: 'shoppingspree', name: '買い物三昧', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_shoppingspree.avif?v=3',
      desc: 'レベルアップした際、自身のレベル+1と同じ数のショップのリロールを獲得する。7ゴールドを獲得する。',
      icon: '🛍️',
      effect: (state, rng, helpers) => { helpers.addGold(7); helpers.addPassiveBuff({ type: 'shopping_spree' }); } },
    { id: 'comebackstory', name: '逆転劇', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_comebackstory.avif?v=3',
      desc: 'プレイヤーの体力が減少するごとに、味方チームの体力が4、攻撃速度が0.4%増加する。',
      icon: '🔥',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'last_stand' }); } },
    { id: 'virtuososcrown', name: 'クラシックの王冠', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_virtuososcrown.avif?v=3',
      desc: '「クラシックの紋章」を1個、「ガーゴイル ストーンプレート」を1個、ナサスを1体獲得する。',
      icon: '👑', effect: augCrown('Virtuosos', 'gargoylestoneplate', 'nasus', '👑', 'クラシックの王冠') },
    { id: 'cloning', name: 'クローン', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_cloning.avif?v=3',
      desc: '対人戦が終了するたびに、自分のボードにいるランダムなチャンピオンをもう1体獲得する。 異なるチャンピオンの数が3体未満の場合、代わりにゴールドを獲得できる。',
      icon: '🧬',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'cloning' }); } },
    { id: 'choreographercrown', name: 'コレオグラファーのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_choreographercrown.avif?v=3',
      desc: '「コレオグラファーの紋章」を1個、「アダプティブ ヘルム」を1個、シンドラを1体獲得する。',
      icon: '👑', effect: augCrown('Choreographer', 'adaptivehelm', 'syndra', '👑', 'コレオグラファーのクラウン') },
    { id: 'shimmerscaleessence', name: 'シマースケールのエッセンス', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_shimmerscaleessence.avif?v=3',
      desc: '「ギャンブラーの剣」を1個獲得する。対人戦を6回行うと、「モーグル メイル」を1個獲得する。',
      icon: '🪙',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'gamblersblade'); helpers.addPassiveBuff({ type: 'shimmerscale_essence' }); helpers.showMsg('🪙 シマースケールのエッセンス: 「ギャンブラーの剣」を獲得！'); } },
    { id: 'jazzcrown', name: 'ジャズのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_jazzcrown.avif?v=3',
      desc: '「ジャズの紋章」を1個、「スピリット ビサージュ」を1個、ガリオを1体獲得する。',
      icon: '👑', effect: augCrown('Jazz', 'spiritvisage', 'galio', '👑', 'ジャズのクラウン') },
    { id: 'flexible', name: '柔軟性', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_flexible.avif?v=3', noEnc: ['alune', 'smeech'],
      desc: 'ランダムな紋章を1個獲得する。毎ステージ開始時、ランダムな紋章を1個獲得する。装備している紋章1個につき、味方チームの体力が18増加する。',
      icon: '🤸',
      effect: (state, rng, helpers) => {
        const em = augPickOne(augEmblemPool(), rng);
        helpers.addItem({ ...em, type: 'completed' }); helpers.addPassiveBuff({ type: 'flexibility' });
        helpers.showMsg(`🤸 柔軟性: ${em.jaName}を獲得！`);
      } },
    { id: 'upwardmobility', name: '上方移動', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_upwardmobility.avif?v=3',
      desc: '経験値の購入コストが1低下する。レベルアップするたびに体力が2増加し、ショップのリロールを2回分獲得する。',
      icon: '📈',
      effect: (state, rng, helpers) => { helpers.setXpCostReduction(1); helpers.addPassiveBuff({ type: 'upward_mobility' }); } },
    { id: 'staroftheshow', name: 'ショーのスター', tier: 'prismatic', category: 'combat', imgName: 'https://img.tftips.app/aug/19_staroftheshow.avif?v=3',
      desc: '★2でコスト1のタンク以外のチャンピオン1体と、そのチャンピオンが持ついずれかの特性の紋章1つを獲得する。ステージ3-1で、そのチャンピオンを6体追加で獲得する。',
      icon: '🌟',
      effect: (state, rng, helpers) => {
        const cands = champPool(1).filter(c => !augIsTank(c) && (c.traits || []).some(t => augEmblemOf(t)));
        if (!cands.length) return;
        const c = augPickOne(cands, rng);
        const em = augEmblemOf(augPickOne((c.traits || []).filter(t => augEmblemOf(t)), rng));
        helpers.addPendingUnits([augUnitOf(c, rng, 2)]);
        helpers.addItem({ ...em, type: 'completed' });
        helpers.addPassiveBuff({ type: 'star_of_the_show', champId: c.id });
        helpers.showMsg(`🌟 ショーのスター: ★★${c.jaName}と${em.jaName}を獲得！`);
      } },
    { id: 'moshercrown', name: 'スレイヤーのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_moshercrown.avif?v=3',
      desc: '「スレイヤーの紋章」を1個、「巨人の誓い」を1個、カミールを1体獲得する。',
      icon: '👑', effect: augCrown('Mosher', 'titansresolve', 'camille', '👑', 'スレイヤーのクラウン') },
    { id: 'expectedunexpectedness', name: '想定内の意外性', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_expectedunexpectedness.avif?v=3',
      desc: '即座に、および次の2ステージの開始時に、3個のダイスを振る。その合計に応じて様々な報酬を獲得する。',
      icon: '🎲',
      effect: (state, rng, helpers) => {
        // Set 18 の公式テーブル（ステージ2）を流用: 36% / 32% / 25% / 4.2% / 2.8%
        const roll = rng() * 100;
        if (roll < 36) {
          const units = [0, 1].map(() => augUnitOf(augPickOne(champPool(4), rng), rng));
          helpers.addPendingUnits(units);
          helpers.showMsg('🎲 想定内の意外性: ランダムなコスト4を2体獲得！');
        } else if (roll < 68) {
          helpers.addAnvilToBench('component', 2);
          for (let i = 0; i < 3; i++) helpers.addItem({ ...CONSUMABLES.REFORGER });
          helpers.showMsg('🎲 想定内の意外性: 素材アイテムの金床2個と再合成装置3個を獲得！');
        } else if (roll < 93) {
          helpers.addGold(9); helpers.showMsg('🎲 想定内の意外性: 9Gを獲得！');
        } else if (roll < 97.2) {
          helpers.addAnvilToBench('artifact', 1); helpers.showMsg('🎲 想定内の意外性: アーティファクトの金床を獲得！');
        } else {
          helpers.addItem({ ...ITEM_RECIPES['spatula_spatula'], type: 'completed' }); helpers.showMsg('🎲 想定内の意外性: タクティシャンの王冠を獲得！');
        }
      } },
    { id: 'componentquest', name: '素材アイテムクエスト', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_componentquest.avif?v=3',
      desc: 'ランダムな素材アイテムを1個と1ゴールドを獲得する。対人戦で勝利するたびに、異なるランダムな素材アイテムを1個獲得する(最大7回)。その後、1ゴールドを獲得する。',
      icon: '🧩',
      effect: (state, rng, helpers) => {
        const it = augPickOne(augComponentPool(), rng);
        helpers.addItem({ ...it }); helpers.addGold(1); helpers.addPassiveBuff({ type: 'component_quest' });
        helpers.showMsg(`🧩 素材アイテムクエスト: ${it.jaName}と1Gを獲得！`);
      } },
    { id: 'tacticianskitchen', name: 'タクティシャンの台所', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_tacticianskitchen.avif?v=3',
      desc: 'ランダムな紋章を1個獲得する。3ラウンド終了後に「タクティシャンのケープ」を1個獲得する。',
      icon: '🍳',
      effect: (state, rng, helpers) => {
        const em = augPickOne(augEmblemPool(), rng);
        helpers.addItem({ ...em, type: 'completed' }); helpers.addPassiveBuff({ type: 'tacticians_kitchen' });
        helpers.showMsg(`🍳 タクティシャンの台所: ${em.jaName}を獲得！`);
      } },
    { id: 'cheatcodeprismatic', name: 'チートコード III', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_cheatcodeprismatic.avif?v=3',
      desc: '即座に、そして各ステージの開始時に、新たなチートコードを獲得する。この一連の行動を初めて達成すると、報酬を獲得できる。',
      icon: '🎮',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'cheat_code', tier: 3 }); helpers.showMsg('🎮 チートコード III: コマンド達成の報酬は表示のみ（このシムでは判定しません）'); } },
    { id: 'forgedinstrength', name: '力に鍛えられしもの', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_forgedinstrength.avif?v=3', noEnc: ['alune', 'drmundo'],
      desc: 'ランダムなアーティファクトを1個獲得する。体力が35を下回ると、追加でランダムなアーティファクトを1個、ランダムな完成アイテムを1個、ランダムな素材アイテムを3個獲得する。',
      icon: '🛡️',
      effect: (state, rng, helpers) => {
        const a = augPickOne(ARTIFACTS.filter(x => !x.hidden), rng);
        helpers.addItem({ ...a }); helpers.addPassiveBuff({ type: 'forged_in_force' });
        helpers.showMsg(`🛡️ 力に鍛えられしもの: ${a.jaName}を獲得！`);
      } },
    { id: 'deadlierblades', name: 'デッドリアー ブレード', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_deadlierblades.avif?v=3',
      desc: '「デスブレード」を1個獲得する。「デスブレード」の装備者がキルまたはアシストを獲得するたび、攻撃力が恒久的に1%増加する。',
      icon: '🗡️',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'deathblade'); helpers.addPassiveBuff({ type: 'deadlier_blade' }); } },
    { id: 'investmentstrategy', name: '投資戦略 II', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_investmentstrategy.avif?v=3',
      desc: '獲得した利子1ゴールドにつき、味方チャンピオンの最大体力が10恒久的に増加する。最大利子が2増加する。即座に6ゴールドを獲得する。',
      icon: '💹',
      effect: (state, rng, helpers) => { helpers.addGold(6); helpers.setMaxInterest(7); helpers.addPassiveBuff({ type: 'investment_strategy2' }); } },
    { id: 'bandofthievesii', name: '盗賊団 II', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_bandofthievesii.avif?v=3',
      desc: '「盗賊のグローブ」2個を獲得する。対人戦を5回行うと、もう1個獲得する。',
      icon: '🧤',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'thiefsgloves'); augGiveItem(helpers, 'thiefsgloves'); helpers.addPassiveBuff({ type: 'thieves_guild2' }); } },
    { id: 'thetraittree', name: '特性の木', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_thetraittree.avif?v=3', noEnc: ['alune', 'braum', 'smeech'],
      desc: 'ランダムな紋章3個と2ゴールドを獲得する。',
      icon: '🌳',
      effect: (state, rng, helpers) => {
        helpers.addGold(2);
        const pool = [...augEmblemPool()];
        const got = [];
        for (let i = 0; i < 3 && pool.length; i++) got.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
        got.forEach(em => helpers.addItem({ ...em, type: 'completed' }));
        helpers.showMsg(`🌳 特性の木: ${got.map(e => e.jaName).join('・')}と2Gを獲得！`);
      } },
    { id: 'traitladder', name: '特性ラダー', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_traitladder.avif?v=3', noEnc: ['smeech'],
      desc: 'ランダムな紋章を1個獲得する。プレイヤーとの戦闘で2種類の重複しない特性を発動させると、報酬を獲得する。その後、必要な特性の数と報酬の量が増加する。',
      icon: '🪜',
      effect: (state, rng, helpers) => {
        const em = augPickOne(augEmblemPool(), rng);
        helpers.addItem({ ...em, type: 'completed' }); helpers.addPassiveBuff({ type: 'trait_ladder' });
        helpers.showMsg(`🪜 特性ラダー: ${em.jaName}を獲得！`);
      } },
    { id: 'buildabud', name: '仲間を作ろう', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_buildabud.avif?v=3',
      desc: 'ランダムな★3のコスト1チャンピオンを1体獲得する。9ゴールドを獲得する。',
      icon: '🧸',
      effect: (state, rng, helpers) => {
        helpers.addGold(9);
        const c = augPickOne(champPool(1), rng);
        helpers.addPendingUnits([augUnitOf(c, rng, 3)]);
        helpers.showMsg(`🧸 仲間を作ろう: ★★★${c.jaName} と 9G を獲得！`);
      } },
    { id: 'birthdaypresent', name: 'バースデープレゼント', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_birthdaypresent.avif?v=3',
      desc: 'レベルアップするたびに、★2のチャンピオン1体と1ゴールドを獲得する。プレイヤーのレベルから4を引いた値が、獲得できるチャンピオンのコストティアになる(上限: コスト5)。',
      icon: '🎂',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'birthday_gift' }); } },
    { id: 'oceansong19_econaugment', name: '発掘された原石', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_oceansong19_econaugment.avif?v=3',
      desc: '対人戦の後、「ビーチポップ」の楽器で強化された「ビーチポップ」チャンピオン1種類につき、一定の確率で戦利品を発見できる！タリック、ゾーイ、レネクトンを1体ずつ獲得する。',
      icon: '💎', effect: augTraitChamps(['taric', 'zoe', 'renekton'], '💎', '発掘された原石', 'unearthed_gem') },
    { id: 'swiftstrikercrown', name: '早業のクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_swiftstrikercrown.avif?v=3',
      desc: '「早業の紋章」を1個、「ラバドン デスキャップ」を1個、バードを1体獲得する。',
      icon: '👑', effect: augCrown('Swiftstriker', 'rabadonsdeathcap', 'bard', '👑', '早業のクラウン') },
    { id: 'renegadecrown', name: '反逆者のクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_renegadecrown.avif?v=3',
      desc: '「反逆者の紋章」を1個、「ハンド オブ ジャスティス」を1個、キヤナを1体獲得する。',
      icon: '👑', effect: augCrown('Renegade', 'handofjustice', 'qiyana', '👑', '反逆者のクラウン') },
    { id: 'pandorasitemsiii', name: 'パンドラのアイテム III', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_pandorasitemsiii.avif?v=3', noEnc: ['smeech', 'drmundo'],
      desc: 'ラウンド開始時: ベンチのアイテムがランダムに変更される。 1個の「レディアント」アイテムを獲得する。',
      icon: '🎰',
      effect: (state, rng, helpers) => {
        const r = augPickOne(RADIANT_ITEMS.filter(x => !x.hidden), rng);
        helpers.addItem({ ...r }); helpers.addPassiveBuff({ type: 'pandoras_items_3' });
        helpers.showMsg(`🎰 パンドラのアイテム III: ${r.jaName}を獲得！`);
      } },
    { id: 'oceansongcrown', name: 'ビーチポップのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_oceansongcrown.avif?v=3',
      desc: '「ビーチポップの紋章」を1個、「ブルーバフ」を1個、シンドラを1体獲得する。',
      icon: '👑', effect: augCrown('Oceansong', 'bluebuff', 'syndra', '👑', 'ビーチポップのクラウン') },
    { id: 'hitmakercrown', name: 'ヒットメーカーのクラウン', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_hitmakercrown.avif?v=3',
      desc: '「ヒットメーカーの紋章」を1個、「インフィニティ エッジ」を1個、セナを1体獲得する。',
      icon: '👑', effect: augCrown('Hitmaker', 'infinityedge', 'senna', '👑', 'ヒットメーカーのクラウン') },
    { id: 'boosterbox', name: 'ブースターボックス', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_boosterbox.avif?v=3',
      desc: '即座に、および次の2ステージの開始時に、チャンピオンのパックを獲得する。(ホログラフィックが1枚以上確定！)',
      icon: '📦',
      effect: (state, rng, helpers) => {
        // 公式テーブル（ステージ2のパック）。c: コスト / s: ★ / n: 体数。合計100%
        // ※「ホログラフィック1枚以上確定」は3パックのうちどれか1パックだけ。このシムは2-1で終わるので最初のパックのみ
        const patterns = [
          { w: 16,   l: [{c:3,s:1,n:1}, {c:1,s:1,n:1}, {c:2,s:2,n:1}] },
          { w: 13.5, l: [{c:3,s:1,n:3}, {c:1,s:1,n:1}] },
          { w: 13.5, l: [{c:2,s:1,n:2}, {c:3,s:1,n:1}, {c:1,s:2,n:1}] },
          { w: 13.5, l: [{c:1,s:1,n:2}, {c:2,s:1,n:1}, {c:3,s:1,n:2}] },
          { w: 13.5, l: [{c:1,s:1,n:1}, {c:3,s:1,n:2}, {c:1,s:2,n:1}] },
          { w: 13.5, l: [{c:1,s:1,n:2}, {c:3,s:1,n:2}, {c:2,s:1,n:2}] },
          { w: 13.5, l: [{c:1,s:1,n:2}, {c:1,s:2,n:2}, {c:2,s:1,n:1}] },
          { w: 1.5,  l: [{c:1,s:1,n:1}, {c:3,s:2,n:1}] },
          { w: 1.5,  l: [{c:1,s:1,n:1}, {c:3,s:1,n:1}, {c:4,s:1,n:1}, {c:2,s:1,n:1}] },
        ];
        let roll = rng() * patterns.reduce((sum, p) => sum + p.w, 0);
        let chosen = patterns[patterns.length - 1].l;
        for (const p of patterns) { roll -= p.w; if (roll <= 0) { chosen = p.l; break; } }
        const units = [];
        for (const g of chosen) {
          const pool = champPool(g.c);
          for (let i = 0; i < g.n; i++) units.push(augUnitOf(augPickOne(pool, rng), rng, g.s));
        }
        helpers.addPendingUnits(units); helpers.addPassiveBuff({ type: 'booster_box' });
        helpers.showMsg(`📦 ブースターボックス: ${units.map(u => (u.star === 2 ? '★★' : '') + u.jaName).join('・')}を獲得！`);
      } },
    { id: 'prismaticticket', name: 'プリズムチケット', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_prismaticticket.avif?v=3', noEnc: ['teemo'],
      desc: 'ショップをリロールするたびに、45%の確率で無料リロール1回分を獲得する。',
      icon: '🎟️',
      effect: (state, rng, helpers) => { helpers.addPassiveBuff({ type: 'prism_ticket' }); } },
    { id: 'prismaticdestiny', name: 'プリズムの運命', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_prismaticdestiny.avif?v=3',
      desc: 'ランダムなプリズムオーグメントを1個と2ゴールドを獲得する。',
      icon: '🎁',
      effect: (state, rng, helpers) => { helpers.addGold(2); return augChain('prismatic', ['prismaticdestiny'], 'プリズムの運命', state, rng, helpers); } },
    { id: 'hedgefund', name: 'ヘッジファンド', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_hedgefund.avif?v=3',
      desc: '22ゴールドを獲得する。最大利子が10に増加する。',
      icon: '🏦',
      effect: (state, rng, helpers) => { helpers.addGold(22); helpers.setMaxInterest(10); } },
    { id: 'worththewaitii', name: '待つ価値あり II', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_worththewaitii.avif?v=3', noEnc: ['xayah'],
      desc: 'ランダムなコスト2のチャンピオンを2体獲得する。試合終了まで各ラウンドの開始時にそのユニットのコピーを1体得る。',
      icon: '⌛',
      effect: (state, rng, helpers) => {
        const c = augPickOne(champPool(2), rng);
        helpers.addChampToBenchDirect(augUnitOf(c, rng)); helpers.addChampToBenchDirect(augUnitOf(c, rng));
        helpers.addPassiveBuff({ type: 'worth_the_wait2', champId: c.id });
        helpers.showMsg(`⌛ 待つ価値あり II: ${c.jaName}を2体獲得！`);
      } },
    { id: 'deadliercaps', name: 'もっと怖いキャップ', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_deadliercaps.avif?v=3',
      desc: '「ラバドン デスキャップ」を1個獲得する。「ラバドン デスキャップ」の装備者は、キルまたはアシストを獲得するたびに、1のマナ自動回復が付与され、恒久的に1%の魔力を獲得する。',
      icon: '🎩',
      effect: (state, rng, helpers) => { augGiveItem(helpers, 'rabadonsdeathcap'); helpers.addPassiveBuff({ type: 'scarier_cap' }); } },
    { id: 'luckygloves', name: 'ラッキーグローブ', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_luckygloves.avif?v=3',
      desc: '「盗賊のグローブ」が毎回、そのチャンピオンにとって理想的なアイテムを付与するようになる。「スパーリング グローブ」を2個と4ゴールドを獲得する。',
      icon: '🍀',
      effect: (state, rng, helpers) => {
        augGiveItem(helpers, 'sparringgloves'); augGiveItem(helpers, 'sparringgloves'); helpers.addGold(4);
        helpers.addPassiveBuff({ type: 'lucky_gloves' });
        helpers.showMsg('🍀 ラッキーグローブ: スパーリング グローブ2個と4Gを獲得！');
      } },
    { id: 'radiantrelic', name: 'レディアントの遺物', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_radiantrelic.avif?v=3', noEnc: ['drmundo'],
      desc: '5個のレディアントアイテムの中から1個を選択する。「磁力式除去装置」を1個獲得する。',
      icon: '💎',
      effect: (state, rng, helpers) => {
        helpers.triggerAnvilChoice('radiant', 5);   // ランダムな5個から選択
        helpers.addItem({ ...CONSUMABLES.REMOVER, count: 1 });
        helpers.showMsg('💎 レディアントの遺物: レディアントアイテムを1つ選択してください！');
      } },
    { id: 'levelup', name: 'レベルアップ！', tier: 'prismatic', category: 'economy', imgName: 'https://img.tftips.app/aug/19_levelup.avif?v=3',
      desc: '経験値を購入する際、追加で経験値を2XP獲得する。即座に経験値を10XP獲得する。',
      icon: '⬆️',
      effect: (state, rng, helpers) => { helpers.addXp(10); helpers.addPassiveBuff({ type: 'level_up_aug' }); } },
    { id: 'demonvisioncrown', name: 'ロックの王冠', tier: 'prismatic', category: 'item', imgName: 'https://img.tftips.app/aug/19_demonvisioncrown.avif?v=3',
      desc: '「ロックの紋章」を1個、「ハンド オブ ジャスティス」を1個、カミールを1体獲得する。',
      icon: '👑', effect: augCrown('Demonvision', 'handofjustice', 'camille', '👑', 'ロックの王冠') },
  ]
};


/* ═══ SIM-EDITOR MANAGED BLOCK START（自動生成・手動で編集しない） ═══ */
(function(){
  const HIDDEN = [];
  const TAGS = {};
  const ADDED = [];
  const ADDED_JA = {};
  const EDITS = {};
  ['silver','gold','prismatic'].forEach(t => (AUGMENTS_DATA[t] || []).forEach(a => {
    if (HIDDEN.includes(a.id)) a.hidden = true;
    if (TAGS[a.id]) a.setTag = TAGS[a.id];
    // エディタで変更した画像をここで確実に反映する（本体の差し替えが効かなくても効く保険）
    const e = EDITS[a.id];
    if (e && e.imgName !== undefined) a.imgName = e.imgName;
  }));
  ADDED.forEach(a => { if (AUGMENTS_DATA[a.tier]) AUGMENTS_DATA[a.tier].push(a); });
})();
/* ═══ SIM-EDITOR MANAGED BLOCK END ═══ */
