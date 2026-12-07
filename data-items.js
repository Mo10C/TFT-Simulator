/* ============================================================
   データ: アイテム（素材・完成品・消費アイテム・アーティファクト）── Set 19（tftips.app SET19 より）
   ── 画像は imgUrl で直接指定（img.tftips.app）。id は tftips のファイル名にそろえてある。
   ============================================================ */

const TFTIPS_ITEM_IMG = (slug) => `https://img.tftips.app/item/${slug}.avif?v=3`;

/* ── 素材アイテム ── */
const ITEMS=[
  {id:'bfsword', name:'B.F. Sword', jaName: 'B.F.ソード', icon:'⚔️', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_bfsword')},
  {id:'recurvebow', name:'Recurve Bow', jaName: 'リカーブ ボウ', icon:'🏹', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_recurvebow')},
  {id:'needlesslylargerod', name:'Needlessly Large Rod', jaName: 'ムダニ デカイ ロッド', icon:'🔮', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_needlesslylargerod')},
  {id:'tearofthegoddess', name:'Tear of the Goddess', jaName: '女神の涙', icon:'💧', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_tearofthegoddess')},
  {id:'chainvest', name:'Chain Vest', jaName: 'チェイン ベスト', icon:'🛡️', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_chainvest')},
  {id:'negatroncloak', name:'Negatron Cloak', jaName: 'ネガトロン クローク', icon:'🧥', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_negatroncloak')},
  {id:'giantsbelt', name:"Giant's Belt", jaName: 'ジャイアント ベルト', icon:'💖', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_giantsbelt')},
  {id:'sparringgloves', name:'Sparring Gloves', jaName: 'スパーリング グローブ', icon:'🥊', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_sparringgloves')},
  {id:'spatula', name:'Spatula', jaName: '黄金のへら', icon:'🍳', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_spatula')},
  {id:'fryingpan', name:'Frying Pan', jaName: 'フライパン', icon:'🥘', type:'comp', imgUrl: TFTIPS_ITEM_IMG('component_fryingpan')}
];

/* ── 完成アイテムのレシピ（キー: 素材A_素材B） ── */
const ITEM_RECIPES = {
  'bfsword_bfsword':{id:'deathblade', name:'Deathblade', jaName: 'デスブレード', icon:'🗡️', imgUrl: TFTIPS_ITEM_IMG('deathblade')},
  'bfsword_recurvebow':{id:'giantslayer', name:'Giant Slayer', jaName: 'ジャイアント スレイヤー', icon:'🪚', imgUrl: TFTIPS_ITEM_IMG('giantslayer')},
  'bfsword_needlesslylargerod':{id:'hextechgunblade', name:'Hextech Gunblade', jaName: 'ヘクステック ガンブレード', icon:'🔫', imgUrl: TFTIPS_ITEM_IMG('hextechgunblade')},
  'bfsword_tearofthegoddess':{id:'spearofshojin', name:'Spear of Shojin', jaName: 'ショウジンの矛', icon:'🔱', imgUrl: TFTIPS_ITEM_IMG('spearofshojin')},
  'bfsword_chainvest':{id:'edgeofnight', name:'Edge of Night', jaName: 'ナイト エッジ', icon:'🌑', imgUrl: TFTIPS_ITEM_IMG('edgeofnight')},
  'bfsword_negatroncloak':{id:'bloodthirster', name:'Bloodthirster', jaName: 'ブラッドサースター', icon:'🧛', imgUrl: TFTIPS_ITEM_IMG('bloodthirster')},
  'bfsword_giantsbelt':{id:'steraksgage', name:"Sterak's Gage", jaName: 'ステラックの篭手', icon:'💪', imgUrl: TFTIPS_ITEM_IMG('steraksgage')},
  'bfsword_sparringgloves':{id:'infinityedge', name:'Infinity Edge', jaName: 'インフィニティ エッジ', icon:'✨', imgUrl: TFTIPS_ITEM_IMG('infinityedge')},
  'recurvebow_recurvebow':{id:'redbuff', name:'Red Buff', jaName: 'レッドバフ', icon:'🔥', imgUrl: TFTIPS_ITEM_IMG('redbuff')},
  'recurvebow_needlesslylargerod':{id:'guinsoosrageblade', name:"Guinsoo's Rageblade", jaName: 'グインソー レイジブレード', icon:'☄️', imgUrl: TFTIPS_ITEM_IMG('guinsoosrageblade')},
  'recurvebow_tearofthegoddess':{id:'voidstaff', name:'Void Staff', jaName: 'ヴォイド スタッフ', icon:'⚡', imgUrl: TFTIPS_ITEM_IMG('voidstaff')},
  'recurvebow_chainvest':{id:'titansresolve', name:"Titan's Resolve", jaName: '巨人の誓い', icon:'🗿', imgUrl: TFTIPS_ITEM_IMG('titansresolve')},
  'recurvebow_negatroncloak':{id:'krakensfury', name:"Kraken's Fury", jaName: 'クラーケンの怒り', icon:'🌪️', imgUrl: TFTIPS_ITEM_IMG('krakensfury')},
  'recurvebow_giantsbelt':{id:'nashorstooth', name:"Nashor's Tooth", jaName: 'ナッシャー トゥース', icon:'🦷', imgUrl: TFTIPS_ITEM_IMG('nashorstooth')},
  'recurvebow_sparringgloves':{id:'lastwhisper', name:'Last Whisper', jaName: 'ラスト ウィスパー', icon:'🏹', imgUrl: TFTIPS_ITEM_IMG('lastwhisper')},
  'needlesslylargerod_needlesslylargerod':{id:'rabadonsdeathcap', name:"Rabadon's Deathcap", jaName: 'ラバドン デスキャップ', icon:'🎩', imgUrl: TFTIPS_ITEM_IMG('rabadonsdeathcap')},
  'needlesslylargerod_tearofthegoddess':{id:'archangelsstaff', name:"Archangel's Staff", jaName: 'アークエンジェル スタッフ', icon:'👼', imgUrl: TFTIPS_ITEM_IMG('archangelsstaff')},
  'needlesslylargerod_chainvest':{id:'crownguard', name:'Crownguard', jaName: 'クラウンガード', icon:'👑', imgUrl: TFTIPS_ITEM_IMG('crownguard')},
  'needlesslylargerod_negatroncloak':{id:'ionicspark', name:'Ionic Spark', jaName: 'アイオニック スパーク', icon:'🌩️', imgUrl: TFTIPS_ITEM_IMG('ionicspark')},
  'needlesslylargerod_giantsbelt':{id:'morellonomicon', name:'Morellonomicon', jaName: 'モレロノミコン', icon:'📜', imgUrl: TFTIPS_ITEM_IMG('morellonomicon')},
  'needlesslylargerod_sparringgloves':{id:'jeweledgauntlet', name:'Jeweled Gauntlet', jaName: 'ジュエル ガントレット', icon:'💎', imgUrl: TFTIPS_ITEM_IMG('jeweledgauntlet')},
  'tearofthegoddess_tearofthegoddess':{id:'bluebuff', name:'Blue Buff', jaName: 'ブルーバフ', icon:'🟦', imgUrl: TFTIPS_ITEM_IMG('bluebuff')},
  'tearofthegoddess_chainvest':{id:'protectorsvow', name:"Protector's Vow", jaName: 'プロテクターの誓い', icon:'🤝', imgUrl: TFTIPS_ITEM_IMG('protectorsvow')},
  'tearofthegoddess_negatroncloak':{id:'adaptivehelm', name:'Adaptive Helm', jaName: 'アダプティブ ヘルム', icon:'🪖', imgUrl: TFTIPS_ITEM_IMG('adaptivehelm')},
  'tearofthegoddess_giantsbelt':{id:'spiritvisage', name:'Spirit Visage', jaName: 'スピリット ビサージュ', icon:'😇', imgUrl: TFTIPS_ITEM_IMG('spiritvisage')},
  'tearofthegoddess_sparringgloves':{id:'handofjustice', name:'Hand of Justice', jaName: 'ハンド オブ ジャスティス', icon:'⚖️', imgUrl: TFTIPS_ITEM_IMG('handofjustice')},
  'chainvest_chainvest':{id:'bramblevest', name:'Bramble Vest', jaName: 'ブランブル ベスト', icon:'🌵', imgUrl: TFTIPS_ITEM_IMG('bramblevest')},
  'chainvest_negatroncloak':{id:'gargoylestoneplate', name:'Gargoyle Stoneplate', jaName: 'ガーゴイル ストーンプレート', icon:'🗿', imgUrl: TFTIPS_ITEM_IMG('gargoylestoneplate')},
  'chainvest_giantsbelt':{id:'sunfirecape', name:'Sunfire Cape', jaName: 'サンファイア ケープ', icon:'☀️', imgUrl: TFTIPS_ITEM_IMG('sunfirecape')},
  'chainvest_sparringgloves':{id:'steadfastheart', name:'Steadfast Heart', jaName: '揺るがぬ心', icon:'❤️', imgUrl: TFTIPS_ITEM_IMG('steadfastheart')},
  'negatroncloak_negatroncloak':{id:'dragonsclaw', name:"Dragon's Claw", jaName: 'ドラゴン クロウ', icon:'🐉', imgUrl: TFTIPS_ITEM_IMG('dragonsclaw')},
  'negatroncloak_giantsbelt':{id:'evenshroud', name:'Evenshroud', jaName: 'イーブンシュラウド', icon:'🦇', imgUrl: TFTIPS_ITEM_IMG('evenshroud')},
  'negatroncloak_sparringgloves':{id:'quicksilver', name:'Quicksilver', jaName: 'クイックシルバー', icon:'🧣', imgUrl: TFTIPS_ITEM_IMG('quicksilver')},
  'giantsbelt_giantsbelt':{id:'warmogsarmor', name:"Warmog's Armor", jaName: 'ワーモグ アーマー', icon:'🌿', imgUrl: TFTIPS_ITEM_IMG('warmogsarmor')},
  'giantsbelt_sparringgloves':{id:'strikersflail', name:"Striker's Flail", jaName: 'ストライカー フレイル', icon:'🔨', imgUrl: TFTIPS_ITEM_IMG('strikersflail')},
  'sparringgloves_sparringgloves':{id:'thiefsgloves', name:"Thief's Gloves", jaName: '盗賊のグローブ', icon:'🧤', imgUrl: TFTIPS_ITEM_IMG('thiefsgloves')},

  // --- へら（Spatula）合成 ---
  'spatula_bfsword': { id: 'emblem_pentakill', name: 'Pentakill Emblem', jaName: 'Pentakillの紋章', icon: '🎸', grantedTrait: 'Pentakill', imgUrl: TFTIPS_ITEM_IMG('pentakill19_emblem') },
  'spatula_recurvebow': { id: 'emblem_virtuosos', name: 'Virtuosos Emblem', jaName: 'クラシックの紋章', icon: '🎻', grantedTrait: 'Virtuosos', imgUrl: TFTIPS_ITEM_IMG('virtuosos19_emblem') },
  'spatula_needlesslylargerod': { id: 'emblem_kda', name: 'K/DA Emblem', jaName: 'K/DAの紋章', icon: '🎤', grantedTrait: 'KDA', imgUrl: TFTIPS_ITEM_IMG('kda19_emblem') },
  'spatula_tearofthegoddess': { id: 'emblem_oceansong', name: 'Oceansong Emblem', jaName: 'ビーチポップの紋章', icon: '🏖️', grantedTrait: 'Oceansong', imgUrl: TFTIPS_ITEM_IMG('oceansong19_emblem') },
  'spatula_chainvest': { id: 'emblem_heartsteel', name: 'Heartsteel Emblem', jaName: 'Heartsteelの紋章', icon: '💗', grantedTrait: 'Heartsteel', imgUrl: TFTIPS_ITEM_IMG('heartsteel19_emblem') },
  'spatula_negatroncloak': { id: 'emblem_ionicspark', name: 'Ionic Spark Emblem', jaName: 'Ionic Sparkの紋章', icon: '⚡', grantedTrait: 'IonicSpark', imgUrl: TFTIPS_ITEM_IMG('ionicspark19_emblem') },
  'spatula_giantsbelt': { id: 'emblem_illbeats', name: 'ILLBEATS Emblem', jaName: 'ILLBEATSの紋章', icon: '🥁', grantedTrait: 'ILLBEATS', imgUrl: TFTIPS_ITEM_IMG('illbeats19_emblem') },
  'spatula_sparringgloves': { id: 'emblem_demonvision', name: 'Rock Emblem', jaName: 'ロックの紋章', icon: '🤘', grantedTrait: 'Demonvision', imgUrl: TFTIPS_ITEM_IMG('demonvision19_emblem') },
  'spatula_spatula':{id:'tacticians_crown', name:"Tactician's Crown", jaName: 'タクティシャンの王冠', icon:'👑', teamSizeBonus: 1, imgUrl: TFTIPS_ITEM_IMG('tacticianscrown')},
  'spatula_fryingpan': { id: 'tacticians_cape', name: "Tactician's Cape", jaName: 'タクティシャンのケープ', icon: '🧥', teamSizeBonus: 1, imgUrl: TFTIPS_ITEM_IMG('tacticianscape') },

  // --- フライパン（Frying Pan）合成 ---
  'fryingpan_bfsword': { id: 'emblem_hitmaker', name: 'Hitmaker Emblem', jaName: 'ヒットメーカーの紋章', icon: '🎯', grantedTrait: 'Hitmaker', imgUrl: TFTIPS_ITEM_IMG('hitmaker19_emblem') },
  'fryingpan_recurvebow': { id: 'emblem_swiftstriker', name: 'Swiftstriker Emblem', jaName: '早業の紋章', icon: '💨', grantedTrait: 'Swiftstriker', imgUrl: TFTIPS_ITEM_IMG('swiftstriker19_emblem') },
  'fryingpan_needlesslylargerod': { id: 'emblem_arcanist', name: 'Arcanist Emblem', jaName: 'アルカニストの紋章', icon: '✨', grantedTrait: 'Arcanist', imgUrl: TFTIPS_ITEM_IMG('arcanist19_emblem') },
  'fryingpan_tearofthegoddess': { id: 'emblem_prodigy', name: 'Prodigy Emblem', jaName: 'プロディジーの紋章', icon: '🌟', grantedTrait: 'Prodigy', imgUrl: TFTIPS_ITEM_IMG('tft_emblem_changeme') },
  'fryingpan_chainvest': { id: 'emblem_bodyguard', name: 'Bodyguard Emblem', jaName: 'ボディーガードの紋章', icon: '🛡️', grantedTrait: 'Bodyguard', imgUrl: TFTIPS_ITEM_IMG('bodyguard19_emblem') },
  'fryingpan_negatroncloak': { id: 'emblem_mosher', name: 'Mosher Emblem', jaName: 'スレイヤーの紋章', icon: '💀', grantedTrait: 'Mosher', imgUrl: TFTIPS_ITEM_IMG('mosher19_emblem') },
  'fryingpan_giantsbelt': { id: 'emblem_frontman', name: 'Frontman Emblem', jaName: 'フロントマンの紋章', icon: '🎙️', grantedTrait: 'Frontman', imgUrl: TFTIPS_ITEM_IMG('frontman19_emblem') },
  'fryingpan_sparringgloves': { id: 'emblem_renegade', name: 'Renegade Emblem', jaName: '反逆者の紋章', icon: '🃏', grantedTrait: 'Renegade', imgUrl: TFTIPS_ITEM_IMG('renegade19_emblem') },
  'fryingpan_fryingpan': { id: 'tacticians_shield', name: "Tactician's Shield", jaName: 'タクティシャンの盾', icon: '🛡️', teamSizeBonus: 1, imgUrl: TFTIPS_ITEM_IMG('tacticiansshield') },

  // --- 合成不可の紋章 ---
  'unbuildable_truedamage': { id: 'emblem_truedamage', name: 'True Damage Emblem', jaName: 'True Damageの紋章', icon: '💿', grantedTrait: 'TrueDamage', imgUrl: TFTIPS_ITEM_IMG('truedamage19_emblem') },
  'unbuildable_choreographer': { id: 'emblem_choreographer', name: 'Choreographer Emblem', jaName: 'コレオグラファーの紋章', icon: '💃', grantedTrait: 'Choreographer', imgUrl: TFTIPS_ITEM_IMG('choreographer19_emblem') },
  'unbuildable_juggernaut': { id: 'emblem_juggernaut', name: 'Juggernaut Emblem', jaName: 'ジャガーノートの紋章', icon: '🦏', grantedTrait: 'Juggernaut', imgUrl: TFTIPS_ITEM_IMG('juggernaut19_emblem') },
  'unbuildable_jazz': { id: 'emblem_jazz', name: 'Jazz Emblem', jaName: 'ジャズの紋章', icon: '🎷', grantedTrait: 'Jazz', imgUrl: TFTIPS_ITEM_IMG('jazz19_emblem') },
  'unbuildable_glitterbomb': { id: 'emblem_glitterbomb', name: 'Hyper Pop Emblem', jaName: 'ハイパーポップの紋章', icon: '🎆', grantedTrait: 'Glitterbomb', imgUrl: TFTIPS_ITEM_IMG('glitterbomb19_emblem') },
  'unbuildable_manager': { id: 'emblem_manager', name: 'Manager Emblem', jaName: 'マネージャーの紋章', icon: '📋', grantedTrait: 'Manager', imgUrl: TFTIPS_ITEM_IMG('manager19_emblem') },
};


/* ── 消費アイテム（キー名は app.js / オーグメントが参照するので変えない） ── */
const CONSUMABLES = {
  TINY_DUPE: { id: 'championduplicator_i', name: 'Tiny Champion Duplicator', jaName: '小さなチャンピオン複製器', icon: '🔹', type:'consumable', imgUrl: TFTIPS_ITEM_IMG('tft_consumable_championduplicator_i') },
  LESSER_DUPE: { id: 'championduplicator_iii', name: 'Lesser Champion Duplicator', jaName: '小型チャンピオン複製器', icon: '🔹', type:'consumable', imgUrl: TFTIPS_ITEM_IMG('consumable_lesserchampionduplicator') },
  CHAMP_DUPE: { id: 'neekoshelp', name: 'Champion Duplicator', jaName: 'チャンピオン複製器', icon: '🔸', type:'consumable', imgUrl: TFTIPS_ITEM_IMG('consumable_championduplicator') },
  REFORGER: { id: 'itemreroller', name: 'Reforger', jaName: '再合成装置', icon: '🔨', type:'consumable', imgUrl: TFTIPS_ITEM_IMG('reforger') },
  REMOVER: { id: 'itemremover', name: 'Magnetic Remover', jaName: '磁力式除去装置', icon: '🧲', type:'consumable', imgUrl: TFTIPS_ITEM_IMG('consumable_itemremover') }
};

/* ── アーティファクト ── */
const ARTIFACTS = [
  { id: 'infinityforce', name: 'Infinity Force', jaName: 'インフィニティ フォース', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_infinityforce') },
  { id: 'witsend', name: "Wit's End", jaName: 'ウィッツ エンド', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_witsend') },
  { id: 'voidgauntlet', name: 'Void Gauntlet', jaName: 'ヴォイド ガントレット', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_voidgauntlet') },
  { id: 'gamblersblade', name: "Gambler's Blade", jaName: 'ギャンブラーの剣', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_gamblersblade') },
  { id: 'goldcollector', name: 'The Collector', jaName: 'ゴールド コレクター', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_goldcollector') },
  { id: 'seekersarmguard', name: "Seeker's Armguard", jaName: 'シーカー アームガード', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_seekersarmguard') },
  { id: 'silvermeredawn', name: 'Silvermere Dawn', jaName: 'シルバーミアの夜明け', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_silvermeredawn') },
  { id: 'statikkshiv_artifact', name: 'Statikk Shiv', jaName: 'スタティック シヴ', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_statikkshiv') },
  { id: 'zhonyasparadox', name: "Zhonya's Paradox", jaName: 'ゾーニャの遡時計', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_zhonyasparadox') },
  { id: 'titanichydra', name: 'Titanic Hydra', jaName: 'タイタン ハイドラ', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_titanichydra') },
  { id: 'deathsdefiance', name: "Death's Defiance", jaName: 'デス ディファイアンス', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_deathsdefiance') },
  { id: 'dawncore', name: 'Dawncore', jaName: 'ドーンコア', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_dawncore') },
  { id: 'hullcrusher', name: 'Hullcrusher', jaName: 'ハルクラッシャー', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_hullcrusher') },
  { id: 'fishbones', name: 'Fishbones', jaName: 'フィッシュボーン', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_fishbones') },
  { id: 'forbiddenidol', name: 'Forbidden Idol', jaName: 'フォビドゥン アイドル', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_forbiddenidol') },
  { id: 'navoriflickerblade', name: 'Flickerblade', jaName: 'フリッカーブレード', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_navoriflickerblade') },
  { id: 'horizonfocus', name: 'Horizon Focus', jaName: 'ホライゾン フォーカス', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_horizonfocus') },
  { id: 'manazane', name: 'Manazane', jaName: 'マナザネ', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_manazane') },
  { id: 'mittens', name: 'Mittens', jaName: 'ミトン', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_mittens') },
  { id: 'mogulsmail', name: "Mogul's Mail", jaName: 'モーグル メイル', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_mogulsmail') },
  { id: 'lightshieldcrest', name: 'Lightshield Crest', jaName: 'ライトシールドのクレスト', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_lightshieldcrest') },
  { id: 'rapidfirecannon_artifact', name: 'Rapid Firecannon', jaName: 'ラピッド ファイアキャノン', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_rapidfirecannon') },
  { id: 'lichbane', name: 'Lich Bane', jaName: 'リッチ ベイン', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_lichbane') },
  { id: 'ludenstempest', name: "Luden's Tempest", jaName: 'ルーデン テンペスト', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_ludenstempest') },
  { id: 'theindomitable', name: 'The Indomitable', jaName: '不屈', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_theindomitable') },
  { id: 'eternalpact', name: 'Eternal Pact', jaName: '不滅の協定', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_eternalpact') },
  { id: 'aegisofdusk', name: "Dusk's Blessing", jaName: '夕闇の加護', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_aegisofdusk') },
  { id: 'aegisofdawn', name: "Dawn's Blessing", jaName: '夜明けの加護', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_aegisofdawn') },
  { id: 'cappajuice', name: 'Hat Juice', jaName: '帽子ジュース', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_cappajuice') },
  { id: 'blightingjewel', name: 'Blighting Jewel', jaName: '枯死の宝石', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_blightingjewel') },
  { id: 'hellfirehatchet', name: 'Hellfire Hatchet', jaName: '獄炎のハチェット', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('artifact_hellfirehatchet') },
  { id: 'talismanofascension', name: 'Talisman of Ascension', jaName: '超越のタリスマン', type: 'artifact', imgUrl: TFTIPS_ITEM_IMG('item_artifact_talismanofascension') },
  // ── サポートアイテム（金床には出さない。オーグメントで配布するときだけ使う） ──
  { id: 'zzrotportal', name: "Zz'Rot Portal", jaName: 'ジ＝ロット・ポータル', type: 'artifact', hidden: true, imgUrl: TFTIPS_ITEM_IMG('zzrotportal') },
];

/* ── レディアントアイテム（id: r_<完成アイテムid>） ── */
const RADIANT_ITEMS = [
  { id: 'r_deathblade', name: 'Radiant Deathblade', jaName: 'レディアント デスブレード', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('deathbladeradiant') },
  { id: 'r_giantslayer', name: 'Radiant Giant Slayer', jaName: 'レディアント ジャイアント スレイヤー', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('giantslayer_radiant') },
  { id: 'r_hextechgunblade', name: 'Radiant Hextech Gunblade', jaName: 'レディアント ヘクステック ガンブレード', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('hextechgunbladeradiant') },
  { id: 'r_spearofshojin', name: 'Radiant Spear of Shojin', jaName: 'レディアント ショウジンの矛', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('spearofshojinradiant') },
  { id: 'r_edgeofnight', name: 'Radiant Edge of Night', jaName: 'レディアント ナイト エッジ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('edgeofnightradiant') },
  { id: 'r_bloodthirster', name: 'Radiant Bloodthirster', jaName: 'レディアント ブラッドサースター', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('bloodthirsterradiant') },
  { id: 'r_steraksgage', name: "Radiant Sterak's Gage", jaName: 'レディアント ステラックの篭手', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('steraksgageradiant') },
  { id: 'r_infinityedge', name: 'Radiant Infinity Edge', jaName: 'レディアント インフィニティ エッジ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('infinityedgeradiant') },
  { id: 'r_redbuff', name: 'Radiant Red Buff', jaName: 'レディアント レッドバフ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('redbuffradiant') },
  { id: 'r_guinsoosrageblade', name: "Radiant Guinsoo's Rageblade", jaName: 'レディアント グインソー レイジブレード', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('guinsoosragebladeradiant') },
  { id: 'r_voidstaff', name: 'Radiant Void Staff', jaName: 'レディアント ヴォイド スタッフ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('voidstaffradiant') },
  { id: 'r_titansresolve', name: "Radiant Titan's Resolve", jaName: 'レディアント 巨人の誓い', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('titansresolve_radiant') },
  { id: 'r_krakensfury', name: "Radiant Kraken's Fury", jaName: 'レディアント クラーケンの怒り', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('krakensfury_radiant') },
  { id: 'r_nashorstooth', name: "Radiant Nashor's Tooth", jaName: 'レディアント ナッシャー トゥース', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('nashorstoothradiant') },
  { id: 'r_lastwhisper', name: 'Radiant Last Whisper', jaName: 'レディアント ラスト ウィスパー', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('lastwhisperradiant') },
  { id: 'r_rabadonsdeathcap', name: "Radiant Rabadon's Deathcap", jaName: 'レディアント ラバドン デスキャップ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('rabadonsdeathcap_radiant') },
  { id: 'r_archangelsstaff', name: "Radiant Archangel's Staff", jaName: 'レディアント アークエンジェル スタッフ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('archangelsstaffradiant') },
  { id: 'r_crownguard', name: 'Radiant Crownguard', jaName: 'レディアント クラウンガード', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('crownguardradiant') },
  { id: 'r_ionicspark', name: 'Radiant Ionic Spark', jaName: 'レディアント アイオニック スパーク', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('ionicsparkradiant') },
  { id: 'r_morellonomicon', name: 'Radiant Morellonomicon', jaName: 'レディアント モレロノミコン', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('morellonomiconradiant') },
  { id: 'r_jeweledgauntlet', name: 'Radiant Jeweled Gauntlet', jaName: 'レディアント ジュエル ガントレット', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('jeweledgauntletradiant') },
  { id: 'r_bluebuff', name: 'Radiant Blue Buff', jaName: 'レディアント ブルーバフ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('bluebuffradiant') },
  { id: 'r_protectorsvow', name: "Radiant Protector's Vow", jaName: 'レディアント プロテクターの誓い', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('protectorsvowradiant') },
  { id: 'r_adaptivehelm', name: 'Radiant Adaptive Helm', jaName: 'レディアント アダプティブ ヘルム', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('adaptivehelm_radiant') },
  { id: 'r_spiritvisage', name: 'Radiant Spirit Visage', jaName: 'レディアント スピリット ビサージュ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('spiritvisage_radiant') },
  { id: 'r_handofjustice', name: 'Radiant Hand of Justice', jaName: 'レディアント ハンド オブ ジャスティス', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('handofjusticeradiant') },
  { id: 'r_bramblevest', name: 'Radiant Bramble Vest', jaName: 'レディアント ブランブル ベスト', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('bramblevestradiant') },
  { id: 'r_gargoylestoneplate', name: 'Radiant Gargoyle Stoneplate', jaName: 'レディアント ガーゴイル ストーンプレート', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('gargoylestoneplate_radiant') },
  { id: 'r_sunfirecape', name: 'Radiant Sunfire Cape', jaName: 'レディアント サンファイア ケープ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('sunfirecape_radiant') },
  { id: 'r_steadfastheart', name: 'Radiant Steadfast Heart', jaName: 'レディアント 揺るがぬ心', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('steadfastheartradiant') },
  { id: 'r_dragonsclaw', name: "Radiant Dragon's Claw", jaName: 'レディアント ドラゴン クロウ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('dragonsclawradiant') },
  { id: 'r_evenshroud', name: 'Radiant Evenshroud', jaName: 'レディアント イーブンシュラウド', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('evenshroudradiant') },
  { id: 'r_quicksilver', name: 'Radiant Quicksilver', jaName: 'レディアント クイックシルバー', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('quicksilverradiant') },
  { id: 'r_warmogsarmor', name: "Radiant Warmog's Armor", jaName: 'レディアント ワーモグ アーマー', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('warmogsarmorradiant') },
  { id: 'r_strikersflail', name: "Radiant Striker's Flail", jaName: 'レディアント ストライカー フレイル', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('strikersflailradiant') },
  { id: 'r_thiefsgloves', name: "Radiant Thief's Gloves", jaName: 'レディアント 盗賊のグローブ', type: 'radiant', imgUrl: TFTIPS_ITEM_IMG('thiefsglovesradiant') }
];


/* ═══ SIM-EDITOR MANAGED BLOCK START（自動生成・手動で編集しない） ═══ */
(function(){
  const HIDDEN = [];
  const TAGS = {};
  const ADDED = [];
  const ADDED_JA = {};
  const EDITS = {};
  const mark = (it) => { if (!it || !it.id) return;
    if (HIDDEN.includes(it.id)) it.hidden = true;
    if (TAGS[it.id]) it.setTag = TAGS[it.id]; };
  (typeof ITEMS !== 'undefined' ? ITEMS : []).forEach(mark);
  Object.values(typeof ITEM_RECIPES !== 'undefined' ? ITEM_RECIPES : {}).forEach(mark);
  (typeof ARTIFACTS !== 'undefined' ? ARTIFACTS : []).forEach(mark);
  // 日本語名は各アイテムの jaName に直接反映する（ITEM_JA は旧形式のデータ用）
  const setJa = (it) => { if (it && it.name && ADDED_JA[it.name]) it.jaName = ADDED_JA[it.name]; };
  (typeof ITEMS !== 'undefined' ? ITEMS : []).forEach(setJa);
  Object.values(typeof ITEM_RECIPES !== 'undefined' ? ITEM_RECIPES : {}).forEach(setJa);
  Object.values(typeof CONSUMABLES !== 'undefined' ? CONSUMABLES : {}).forEach(setJa);
  (typeof ARTIFACTS !== 'undefined' ? ARTIFACTS : []).forEach(setJa);
  (typeof RADIANT_ITEMS !== 'undefined' ? RADIANT_ITEMS : []).forEach(setJa);
  if (typeof ITEM_JA !== 'undefined') Object.assign(ITEM_JA, ADDED_JA);
  // エディタで変更した id / 日本語名 / 種類を元データへ反映する（画像URLは id と種類から作られる）
  const applyEdit = (it) => { if (!it || !it.id) return; const e = EDITS[it.id]; if (!e) return;
    if (e.jaName) it.jaName = e.jaName;
    if (e.type) it.type = e.type;
    if (e.imgUrl) it.imgUrl = e.imgUrl;   // 画像URLの例外指定（規則から外れるものはこれで上書き）
    if (e.id && e.id !== it.id) it.id = e.id; };
  (typeof ITEMS !== 'undefined' ? ITEMS : []).forEach(applyEdit);
  Object.values(typeof ITEM_RECIPES !== 'undefined' ? ITEM_RECIPES : {}).forEach(applyEdit);
  Object.values(typeof CONSUMABLES !== 'undefined' ? CONSUMABLES : {}).forEach(applyEdit);
  (typeof ARTIFACTS !== 'undefined' ? ARTIFACTS : []).forEach(applyEdit);
  (typeof RADIANT_ITEMS !== 'undefined' ? RADIANT_ITEMS : []).forEach(applyEdit);
  ADDED.forEach(it => { if (it.type === 'comp' && typeof ITEMS !== 'undefined') ITEMS.push(it);
    else if (it.type === 'artifact' && typeof ARTIFACTS !== 'undefined') ARTIFACTS.push(it);
    else if (it.type === 'radiant' && typeof RADIANT_ITEMS !== 'undefined') RADIANT_ITEMS.push(it); });
})();
/* ═══ SIM-EDITOR MANAGED BLOCK END ═══ */
