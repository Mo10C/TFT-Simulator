/* ============================================================
   データ: 遭遇（Opening Encounter） ── Set 19（tftips.app SET19 遭遇一覧 25種）
   ── ゲーム開始時に prob で1つだけ加重抽選される。id は案内役のチャンピオンID（画像・3Dモデルに使う）。
   ── 効果の発動タイミング別フィールド（このシムは 1-1〜2-1 が範囲）:
        effect(state,rng,h) ... 開始時(1-1→1-2)に1回発動
        augmentForceTier .... 2-1のオーグメントのティアを強制 ('silver'|'gold'|'prismatic')
        augmentRerollBonus .. 2-1のオーグメント再抽選回数を+N
        freeRerollsAt21 ..... 2-1到達時に無料リロールを+N
        displayOnly: true ... 2-1より後に発動する等で、表示のみ（効果なし）
        img ................. 案内役がチャンピオンでないときの画像URL
   ── helpers(h): addGold/addXp/addItem/addChampToBench(cost,count,rng)/
                  addChampToBenchDirect/setXpCostReduction/showMsg など
   ── prob は出現確率(%)。合計≒100。
   ── ランダム配布は champPool(cost)（未解除のチャンピオンとコスト7を除いたプール）から選ぶ。
   ============================================================ */
const ENC_START_CHAMP = (cost, star, msg) => (s, rng, h) => {
  const pool = champPool(cost);
  const natural = pool[Math.floor(rng() * pool.length)];
  const pin = (s.encChamps && s.encChamps[0]) ? CHAMPS.find(c => c.id === s.encChamps[0]) : null;
  const c = pin || natural;
  const unit = { ...c, star, uid: rng(), items: [] };
  if (h.addChampToBoardDirect) { h.addChampToBoardDirect(unit); } else { h.addChampToBenchDirect(unit); }
  h.showMsg(msg(c));
};

const ENCOUNTERS = [
  { id:"malzahar", champ:"マルザハール", jaName:"オーグメント クレッシェンド", prob:6, desc:"この試合のオーグメントがシルバー、ゴールド、その後プリズムティアになる。", icon:"🎼", color:"#b07cff", augmentForceTier:"silver" },
  { id:"janna", champ:"ジャンナ", jaName:"お得なレベル", prob:6, desc:"各レベルで必要な経験値が2減少する。", icon:"🎵", color:"#7fe0d0", effect:(s,rng,h)=>{ h.setXpCostReduction(2); h.showMsg('🎵 お得なレベル: 必要経験値 -2！'); } },
  { id:"yuumi", champ:"ユーミ", jaName:"偵察部隊", prob:6, desc:"この試合ではオーグメントのリロールを+1獲得する。", icon:"🔭", color:"#9aa7b5", augmentRerollBonus:1 },
  { id:"mel", champ:"メル", jaName:"黄金の祭典", prob:6, desc:"この試合で提示されるオーグメントがすべてゴールドティアになる。", icon:"🪙", color:"#ffcc44", augmentForceTier:"gold" },
  { id:"alune", champ:"アルーン", jaName:"アイテムの鍛冶場", prob:4.5, desc:"ステージ3-3で、すべてのプレイヤーがランダムな完成アイテム2個と「再合成装置」2個を獲得する。", icon:"⚒️", color:"#d9a05b", displayOnly:true },
  { id:"gwen", champ:"グウェン", jaName:"グウェンの贈り物", prob:4.5, desc:"最初の2回のドラフト終了後、素材アイテムを1個とアイテムを分解する消費アイテムを1個獲得する。", icon:"✂️", color:"#ff9ad5", effect:(s,rng,h)=>{
      const comps = ITEMS.filter(x => x.type === 'comp' && x.id !== 'spatula' && x.id !== 'fryingpan' && !x.hidden);
      const it = comps[Math.floor(rng() * comps.length)];
      h.addItem({ ...it });
      h.showMsg(`✂️ グウェンの贈り物: ${it.jaName}を獲得！（分解アイテムはこのシムでは省略）`);
    } },
  { id:"rell", champ:"レル", jaName:"ゴールド フィナーレ", prob:4.5, desc:"この試合で最後に提示されるオーグメントがゴールドティアになる。", icon:"🏅", color:"#ffcc44", displayOnly:true },
  { id:"ahri", champ:"アーリ", jaName:"ゴールド プレリュード", prob:4.5, desc:"この試合で最初に提示されるオーグメントがゴールドティアになる。", icon:"🥇", color:"#ffd76e", augmentForceTier:"gold" },
  { id:"illaoi", champ:"イラオイ", jaName:"ゴールドのサブスク", prob:4.5, desc:"毎ステージ、ランダムな量のゴールドを獲得する。全プレイヤーが同じ量のゴールドを獲得する。", icon:"💳", color:"#ffd76e", effect:(s,rng,h)=>{ h.addPassiveBuff({ type: 'gold_subscription' }); h.showMsg('💳 ゴールドのサブスクが有効になりました！'); } },
  { id:"scuttleparty", champ:"スカトル", jaName:"スカトルパーティー", prob:4.5, desc:"非対人戦のラウンドが、追加の戦利品をドロップするカニに置き換わる。", icon:"🦀", color:"#5fd6c6", displayOnly:true, img:"https://img.tftips.app/encounter/19_scuttleparty.avif?v=3" },
  { id:"teemo", champ:"ティーモ", jaName:"リロールのサブスク", prob:4.5, desc:"各ステージ開始時、ショップの無料リロールを獲得する。", icon:"🔄", color:"#7fd0ff", effect:(s,rng,h)=>{ h.addPassiveBuff({ type: 'reroll_subscription', amount: 1 }); h.showMsg('🔄 リロールのサブスクが有効になりました！'); } },
  { id:"ekko", champ:"エコー", jaName:"完成アイテムの金床", prob:4.5, desc:"「完成アイテムの金床」を1個所持して試合を開始する。", icon:"⚒️", color:"#d4af37", effect:(s,rng,h)=>{ h.addAnvilToBench('completed', 1); h.showMsg('⚒️ 完成アイテムの金床を1個獲得！'); } },
  { id:"jinx", champ:"ジンクス", jaName:"素材アイテムの金床", prob:4.5, desc:"「素材アイテムの金床」を2個所持して試合を開始する。", icon:"🛠️", color:"#ff9f43", effect:(s,rng,h)=>{ h.addAnvilToBench('component', 2); h.showMsg('🛠️ 素材アイテムの金床を2個獲得！'); } },
  { id:"kobuko", champ:"コブコ", jaName:"アップグレードスタート", prob:3.8, desc:"★2のチャンピオン1体で試合を開始する。", icon:"⚙️", color:"#7fd0ff", effect: ENC_START_CHAMP(1, 2, (c) => `★★${c.jaName} を獲得！`) },
  { id:"qiyana", champ:"キヤナ", jaName:"コスト2スタート", prob:3.8, desc:"ランダムなコスト2のチャンピオン1体で試合を開始する。", icon:"⭐", color:"#44cc66", effect: ENC_START_CHAMP(2, 1, (c) => `${c.jaName}（コスト2）を獲得！`) },
  { id:"seraphine", champ:"セラフィーン", jaName:"コスト3スタート", prob:3.8, desc:"ランダムなコスト3のチャンピオン1体で試合を開始する。", icon:"🌟", color:"#3399ff", effect: ENC_START_CHAMP(3, 1, (c) => `${c.jaName}（コスト3）を獲得！`) },
  { id:"leesin", champ:"リー・シン", jaName:"スターの魅力", prob:3, desc:"おすすめアイテムを装備したコスト5のチャンピオンを1体獲得する。このチャンピオンはステージ4-6まで配置できない。", icon:"💫", color:"#ffcc44", effect:(s,rng,h)=>{
      // ベンチ左の待機枠（配置不可）に置く
      const pool = champPool(5);
      const natural = pool[Math.floor(rng() * pool.length)];
      const pin = (s.encChamps && s.encChamps[0]) ? CHAMPS.find(c => c.id === s.encChamps[0]) : null;
      const c = pin || natural;
      // おすすめアイテム（CHAMPS の idealItems）の中からランダムに1個だけ持たせる
      const cands = (c.idealItems || []).map(iid => Object.values(ITEM_RECIPES).find(r => r.id === iid)).filter(Boolean);
      const items = cands.length ? [{ ...cands[Math.floor(rng() * cands.length)], type: 'completed' }] : [];
      const unit = { ...c, star: 1, uid: rng(), items, lockedUntil: '4-6' };
      if (h.addAuraTrainingUnit) h.addAuraTrainingUnit(unit); else h.addChampToBenchDirect(unit);
      h.showMsg(`💫 スターの魅力: ${c.jaName}（${items[0] ? items[0].jaName : 'アイテムなし'}付き）を獲得！ 4-6まで配置できません`);
    } },
  { id:"braum", champ:"ブラウム", jaName:"ビートドロップ", prob:3, desc:"プレイヤー体力が40になると、強力な戦利品のオーブを獲得する。", icon:"🥁", color:"#ff7a59", displayOnly:true },
  { id:"nunu", champ:"ヌヌ＆ウィルンプ", jaName:"プリズム フィナーレ", prob:3, desc:"最後のオーグメントラウンドがプリズムティアになる。", icon:"💎", color:"#ff7ad9", displayOnly:true },
  { id:"rakan", champ:"ラカン", jaName:"プリズムパーティー", prob:3, desc:"この試合で提示されるオーグメントがすべてプリズムティアになる。", icon:"💜", color:"#c46bff", augmentForceTier:"prismatic" },
  { id:"akalikda", champ:"アカリ(K/DA)", jaName:"最初がプリズム", prob:3, desc:"この試合で最初に提示されるオーグメントがプリズムティアになる。", icon:"💠", color:"#7ad9ff", augmentForceTier:"prismatic" },
  { id:"smeech", champ:"スミーチ", jaName:"紋章アンサンブル", prob:3, desc:"ランダムな紋章を3つ所持して試合を開始する。", icon:"🔰", color:"#66e0a0", effect:(s,rng,h)=>{
      const temp = Object.values(ITEM_RECIPES).filter(r => r.grantedTrait && !r.hidden);
      for (let i = 0; i < 3 && temp.length; i++) {
        const emblem = temp.splice(Math.floor(rng() * temp.length), 1)[0];
        h.addItem({ ...emblem, type: 'completed' });
      }
      h.showMsg('🔰 紋章アンサンブル: 異なる紋章を3個獲得しました！');
    } },
  { id:"sona", champ:"ソナ", jaName:"プリズムツアー", prob:2.3, desc:"この試合で提示されるオーグメントがすべてプリズムティアになる。異なる3体のコスト1の「プリズムツアー」メンバーで開始する。", icon:"🎪", color:"#c46bff", augmentForceTier:"prismatic", effect:(s,rng,h)=>{
      // プリズムツアーのバンド（Heartsteel / Ionic Spark / K/DA / Pentakill）のコスト1から異なる3体
      const bands = ['Heartsteel', 'IonicSpark', 'KDA', 'Pentakill'];
      const pool = champPool(1).filter(c => (c.traits || []).some(t => bands.includes(t)));
      const got = [];
      for (let i = 0; i < 3 && pool.length; i++) got.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      got.forEach((c, i) => {
        const unit = { ...c, star: 1, uid: rng(), items: [] };
        if (i === 0 && h.addChampToBoardDirect) h.addChampToBoardDirect(unit); else h.addChampToBenchDirect(unit);
      });
      h.showMsg(`🎪 プリズムツアー: ${got.map(c => c.jaName).join('・')} を獲得！`);
    } },
  { id:"drmundo", champ:"ドクター・ムンド", jaName:"幸運の宝物", prob:2.3, desc:"ステージ3-5では、全プレイヤーがレディアント 幸運のアイテムチェスト1個を獲得する。", icon:"🎁", color:"#e0a060", displayOnly:true },
  { id:"xayah", champ:"ザヤ", jaName:"スーパースター", prob:1.5, desc:"2回戦闘するごとに、最初のチャンピオンのコピーをもう1体獲得する。", icon:"🌠", color:"#ff6fae", effect:(s,rng,h)=>{ h.addPassiveBuff({ type: 'superstar' }); h.showMsg('🌠 スーパースター: 2回戦闘するごとに最初のチャンピオンのコピーを獲得します！'); } },
];
