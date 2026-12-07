/* ============================================================
   TFT Simulator - アプリ本体（React / JSX）
   データは data-champions.js / data-items.js / data-augments.js
   から読み込まれるグローバル変数を参照しています。
   ============================================================ */

const {useState,useEffect,useRef,useMemo,useCallback}=React;

// 🌟 ============ キーボードショートカット（キー割り当て） ============
//   設定画面で変更でき、localStorage に保存される。
const DEFAULT_KEYBINDINGS = { buyXp: 'f', reroll: 'd', sell: 'e' };
const ACTION_LABELS = { buyXp: '経験値購入', reroll: 'リロール', sell: '駒の売却' };
const ACTION_ORDER = ['buyXp', 'reroll', 'sell'];
// 🏷️ セット識別子（sim-config.js の set が唯一のソース）。
//    セットを切り替えるときは sim-config.js の set を変えるだけ。ここは触らない。
const SET_ID = (typeof window !== 'undefined' && window.SIM_CONFIG && window.SIM_CONFIG.set) || 'set18';
const SET_NO = String(SET_ID).replace(/[^0-9]/g, '') || '18';
if (typeof document !== 'undefined') document.title = `TFT Set ${SET_NO} - 1 Stage Simulator`;

/* 🧊 3D盤面（Board3D / CHAMP_MODELS3D）は board3d.js に分離。index.html で app.js より前に読み込む。 */
const KEYBIND_STORAGE_KEY = `tft_${SET_ID}_keybindings_v1`;

function loadKeyBindings() {
  try {
    // セットを切り替えた直後は、前のセット（例: set18）のキー設定を引き継ぐ
    const prevKey = `tft_set${Number(SET_NO) - 1}_keybindings_v1`;
    const raw = localStorage.getItem(KEYBIND_STORAGE_KEY) || localStorage.getItem(prevKey);
    if (raw) return { ...DEFAULT_KEYBINDINGS, ...JSON.parse(raw) };
  } catch (e) { /* file:// 等で使えない場合は既定値 */ }
  return { ...DEFAULT_KEYBINDINGS };
}
function saveKeyBindings(kb) {
  try { localStorage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(kb)); } catch (e) {}
}
// キーの表示用整形（' '→Space, 'arrowup'→↑ など）
function fmtKey(k) {
  if (!k) return '—';
  const map = { ' ': 'Space', space: 'Space', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', escape: 'Esc', enter: 'Enter' };
  if (map[k]) return map[k];
  return k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1);
}

// 🌟 ============ ゲーム内設定（手動セットアップのオーバーライド） ============
//   null = ランダム（従来通り）。設定すると固定される。localStorage に保存。
const DEFAULT_OVERRIDES = {
  encounter: null,    // ENCOUNTERS の id
  augmentTier: null,  // 'silver' | 'gold' | 'prismatic'
  dropPlanIndex: null,// DROP_PLANS の index
  // 🌟 ドロップ設定：オーブごとのラウンド指定・内容指定
  //   { planIndex, orbs:[{ round, outcome, champs:[champId...], compId }] }
  //   orbs の並びは comp×n → GRAY×n → BLUE×n（選択中プランの構成と同順）
  //   planIndex が dropPlanIndex と一致する時のみ有効。
  dropConfig: null,
  // 🌟 ショップ指定：各ラウンド開始時のショップ5枠を固定
  //   { '1-2':[champId|null ×5], '1-3':[...], '1-4':[...], '2-1':[...] }
  //   null枠はランダム（従来通り）。リロール後のショップには適用されない。
  shopPicks: null,
  // 🌟 チート：2-1で提示されるオーグメントを任意指定
  //   { initial:[id|null,id|null,id|null], reroll:[id|null,id|null,id|null] }
  //   initial = 最初に出る3枠 / reroll = 各枠を再抽選したとき最初に出る3枠。
  //   null または各要素null＝その枠はランダム（従来通り）。ティアはまたいで指定可。
  augmentPicks: null,
  // 🎁 配布チャンピオン指定：遭遇でもらえる駒を固定する
  //   { [遭遇id]: [champId|null ×配布数] }。ENC_CHAMP_SPECS にある遭遇のみ有効。
  //   固定した遭遇（overrides.encounter）に対してのみ意味を持つ。null枠はランダム（従来通り）。
  encounterChamps: null,
  // 🎯 開始時デフォルト1コス指定：遭遇に関係なく1-1で配られる1コス駒を固定する（champId）。
  //   null＝ランダム（従来通り）。※駒を配る遭遇（ビクター/ミィプシー/ミスフォーチュン/リサンドラ）
  //   の時はデフォルト配布自体が無いため適用されない。
  startChamp: null
};
const OVERRIDE_STORAGE_KEY = `tft_${SET_ID}_overrides_v1`;
function loadOverrides() {
  try {
    const raw = localStorage.getItem(OVERRIDE_STORAGE_KEY);
    if (raw) return { ...DEFAULT_OVERRIDES, ...JSON.parse(raw) };
  } catch (e) {}
  return { ...DEFAULT_OVERRIDES };
}

/* ── 🔗 ゲーム内設定（オーバーライド）の共有 ──
   設定を base64url にエンコードして共有URLの ?ov= に埋め込む。
   同じ seed + 同じ ov なら誰が開いても完全に同じ初期セットアップになる。
   統計は「seed~設定ハッシュ」を統計用シードとして別枠で集計するため、
   設定変更ありのゲーム同士でだけ結果が比較される（素のシードは汚れない）。 */
function cleanOverrides(o) {
  const out = {};
  if (!o) return out;
  Object.keys(DEFAULT_OVERRIDES).forEach(k => { if (o[k] != null) out[k] = o[k]; });
  return out;
}
function encodeOverrides(o) {
  try {
    const c = cleanOverrides(o);
    if (Object.keys(c).length === 0) return '';
    const json = JSON.stringify(c);
    // UTF-8 → base64url（+ / = をURLセーフに置換）
    const b64 = btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch (e) { return ''; }
}
function decodeOverrides(code) {
  try {
    if (!code) return null;
    let b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const json = decodeURIComponent(escape(atob(b64)));
    const c = JSON.parse(json);
    if (!c || typeof c !== 'object') return null;
    return { ...DEFAULT_OVERRIDES, ...c };
  } catch (e) { return null; }
}
function overridesHash(code) {
  let h = 5381;
  for (let i = 0; i < code.length; i++) h = ((h * 33) ^ code.charCodeAt(i)) >>> 0;
  return h.toString(36).toUpperCase();
}
// 統計用シード：設定変更なし → seed そのまま / あり → seed~ハッシュ
function statSeedOf(seed, overrides) {
  const code = encodeOverrides(overrides);
  return code ? `${seed}~${overridesHash(code)}` : seed;
}

/* ── 📜 回答履歴（自分のプレイ結果をこのブラウザに保存） ── */
const MY_HISTORY_KEY = 'tft_sim_my_history_v1';
function loadMyHistory() { try { return JSON.parse(localStorage.getItem(MY_HISTORY_KEY) || '[]'); } catch (e) { return []; } }
function saveMyHistory(arr) { try { localStorage.setItem(MY_HISTORY_KEY, JSON.stringify(arr)); } catch (e) {} }
function addMyHistory(rec) {
  const arr = loadMyHistory();
  arr.push(rec);
  while (arr.length > 200) arr.shift();   // 容量保護（古いものから削除）
  saveMyHistory(arr);
}

/* ── ⏳ 連携前に終えたゲームの記録の一時保存 ──
   「みんなの結果」を押した時に未連携だった場合、記録をここに退避して
   アカウント連携画面へ誘導する。連携が成立した時点（Discord OAuth の
   リダイレクトを跨いだ後でも）で自動送信される。 */
const PENDING_RECORD_KEY = 'tft_sim_pending_record_v1';
const loadPendingRecord = () => { try { return JSON.parse(localStorage.getItem(PENDING_RECORD_KEY) || 'null'); } catch (e) { return null; } };
const savePendingRecord = (r) => { try { r ? localStorage.setItem(PENDING_RECORD_KEY, JSON.stringify(r)) : localStorage.removeItem(PENDING_RECORD_KEY); } catch (e) {} };

/* ── 🆔 記録の持ち主ID（サーバー側の自分の履歴を検索するためのキー）──
   Discord ID を優先（Riot IDは改名で変わりうるため）。 */
const uidOfPlayer = (p) => p ? (p.discordId ? 'd:' + p.discordId : (p.riotId ? 'r:' + String(p.riotId).toLowerCase() : '')) : '';
const uidOfAccount = (a) => a ? ((a.discord && a.discord.id) ? 'd:' + a.discord.id : ((a.riot && a.riot.riotId) ? 'r:' + a.riot.riotId.toLowerCase() : '')) : '';

/* ── 🌐 サーバー（Firestore）から自分の記録を取得 ──
   uid フィールドで絞り込む。uid を持つのはこの機能追加以降の記録のみで、
   それ以前の記録はローカル履歴側でカバーされる。 */
async function fetchMyRecords(uid) {
  if (!seedStatsShared() || !uid) return { records: [], shared: false };
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${SEED_STATS_CONFIG.projectId}/databases/(default)/documents:runQuery?key=${SEED_STATS_CONFIG.apiKey}`;
    const q = { structuredQuery: {
      from: [{ collectionId: SEED_STATS_CONFIG.collection }],
      where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: uid } } },
      limit: 300,
    } };
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    const records = (Array.isArray(rows) ? rows : []).filter(r => r.document && r.document.fields).map(r => {
      const f = r.document.fields;
      let data = {}; try { data = JSON.parse((f.data && f.data.stringValue) || '{}'); } catch (e) {}
      let player = null; try { player = JSON.parse((f.player && f.player.stringValue) || 'null'); } catch (e) {}
      let replay = []; try { replay = JSON.parse((f.replay && f.replay.stringValue) || '[]'); } catch (e) {}   // 🎬 振り返り用
      return { seed: f.seed?.stringValue || '', ts: Number(f.ts?.integerValue || 0), user: f.user?.stringValue || '名無し', cheat: !!(f.cheat && f.cheat.booleanValue), ov: (f.ov && f.ov.stringValue) || '', player, replay, data };
    });
    return { records, shared: true };
  } catch (e) {
    return { records: [], shared: false, error: e.message };
  }
}
/* ── 📊 シード統計（同じシードの最終盤面データを集計） ──
   Firebase Firestore の REST API を使用（SDK 不要・index.html 変更不要）。
   下の SEED_STATS_CONFIG に apiKey / projectId を入れると全ユーザーで共有される。
   未設定の場合は localStorage のみ（このブラウザの自分の記録だけ）で動作する。
   Firestore 側は該当コレクションに read/write を許可するルールが必要。 */
/* 設定は sim-config.js（window.SIM_CONFIG）から読み込む。未定義でも下記の既定値で動作する。 */
const SIM_CFG = (typeof window !== 'undefined' && window.SIM_CONFIG) ? window.SIM_CONFIG : {};
// 🧊 3D表示をまるごと止める（sim-config.js の disable3D: true）。3Dモデルが揃うまでの一時停止用。
//    盤面は2D固定・2D/3D切替ボタンを隠す・遭遇の3Dモデル表示もしない（アイコン表示）。
const DISABLE_3D = !!SIM_CFG.disable3D;
const SEED_STATS_CONFIG = Object.assign(
  { apiKey: 'AIzaSyDeg92vX9vqWODJ8TbufZv_-H2abGEDLfo', projectId: 'st-simulator', collection: 'sim_seed_stats' },
  SIM_CFG.firebase || {}
);
const seedStatsShared = () => !!(SEED_STATS_CONFIG.apiKey && SEED_STATS_CONFIG.projectId);
const SEED_STATS_LOCAL_KEY = 'tft_sim_seed_stats_v1';
const getStatsPlayerName = () => { try { return localStorage.getItem('tft_sim_player_name') || ''; } catch (e) { return ''; } };
const setStatsPlayerName = (v) => { try { localStorage.setItem('tft_sim_player_name', v || ''); } catch (e) {} };

/* ── 🔑 「1シード・1ユーザー・1結果」用の決定論ドキュメントID ──
   同じ uid × 同じ seed なら常に同じIDになるので、記録は毎回 PATCH で
   「最新の結果」に上書きされる（同一シードでレコードが増え続けない）。
   overridesHash は 32bit のため、seed 側と uid 側で別々に取った 2 本を
   連結して実質 64bit にし、別人・別シードとの衝突を避ける。
   riotId の # や seed の ~ など、ドキュメントIDに使えない文字も回避できる。 */
function recordDocId(uid, seed) {
  const h1 = overridesHash(`${uid}||${seed}`);
  const h2 = overridesHash(`${seed}::${uid}::salt`);
  return `R_${h1}_${h2}`;
}

async function submitSeedRecord(record) {
  // 常にローカルにも保存（共有未設定でも自分の統計が見られる）
  try {
    const arr = JSON.parse(localStorage.getItem(SEED_STATS_LOCAL_KEY) || '[]');
    const { replay, ...light } = record;   // 🎬 リプレイはローカルに残さない（容量保護。サーバーへのみ送る）
    // 🔑 1シード・1ユーザー・1結果：同一 seed（かつ同一 uid）の記録は最新で置換
    const i = arr.findIndex(r => r.seed === light.seed && (r.uid || '') === (light.uid || ''));
    if (i >= 0) arr[i] = light; else arr.push(light);
    while (arr.length > 500) arr.shift();   // 容量保護
    localStorage.setItem(SEED_STATS_LOCAL_KEY, JSON.stringify(arr));
  } catch (e) {}
  if (!seedStatsShared()) return { shared: false };
  try {
    const base = `https://firestore.googleapis.com/v1/projects/${SEED_STATS_CONFIG.projectId}/databases/(default)/documents/${SEED_STATS_CONFIG.collection}`;
    // 🔑 uid があれば決定論IDへ PATCH（同一 uid×seed は最新結果に上書き＝1件に集約）。
    //    uid が無い記録（連携前フォールバック等）だけ従来どおり自動ID POST。
    //    updateMask を付けない PATCH は body の内容でドキュメント全体を置換するため、
    //    毎回フルのレコードを送っている本実装では「最新結果への完全上書き」になる。
    const useUpsert = !!record.uid;
    const url = useUpsert
      ? `${base}/${recordDocId(record.uid, record.seed)}?key=${SEED_STATS_CONFIG.apiKey}`
      : `${base}?key=${SEED_STATS_CONFIG.apiKey}`;
    const body = { fields: {
      seed:  { stringValue: record.seed },
      ts:    { integerValue: String(record.ts) },
      user:  { stringValue: record.user || '名無し' },
      cheat: { booleanValue: !!record.cheat },
      ov:    { stringValue: record.ov || '' },   // 🔗 設定コード（設定変更ありのゲームのみ非空）
      uid:   { stringValue: record.uid || '' },  // 🆔 記録の持ち主（回答履歴のサーバー検索用）
      replay:{ stringValue: JSON.stringify(record.replay || []) },   // 🎬 手順つきリプレイ（圧縮JSON）
      player:{ stringValue: JSON.stringify(record.player || null) },
      data:  { stringValue: JSON.stringify(record.data) },
    } };
    const res = await fetch(url, { method: useUpsert ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { shared: res.ok };
  } catch (e) { return { shared: false, error: e.message }; }
}

async function fetchSeedRecords(seed) {
  let local = [];
  try { local = (JSON.parse(localStorage.getItem(SEED_STATS_LOCAL_KEY) || '[]')).filter(r => r.seed === seed); } catch (e) {}
  if (!seedStatsShared()) return { records: local, shared: false };
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${SEED_STATS_CONFIG.projectId}/databases/(default)/documents:runQuery?key=${SEED_STATS_CONFIG.apiKey}`;
    const q = { structuredQuery: {
      from: [{ collectionId: SEED_STATS_CONFIG.collection }],
      where: { fieldFilter: { field: { fieldPath: 'seed' }, op: 'EQUAL', value: { stringValue: seed } } },
      limit: 1000,
    } };
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    const records = (Array.isArray(rows) ? rows : []).filter(r => r.document && r.document.fields).map(r => {
      const f = r.document.fields;
      let data = {}; try { data = JSON.parse((f.data && f.data.stringValue) || '{}'); } catch (e) {}
      let player = null; try { player = JSON.parse((f.player && f.player.stringValue) || 'null'); } catch (e) {}
      let replay = []; try { replay = JSON.parse((f.replay && f.replay.stringValue) || '[]'); } catch (e) {}
      return { seed: f.seed?.stringValue || seed, ts: Number(f.ts?.integerValue || 0), user: f.user?.stringValue || '名無し', cheat: !!(f.cheat && f.cheat.booleanValue), ov: (f.ov && f.ov.stringValue) || '', player, replay, data };
    });
    return { records, shared: true };
  } catch (e) {
    return { records: local, shared: false, error: e.message }; // 通信失敗時はローカルにフォールバック
  }
}

/* ── 🔗 短縮URL ──
   長い ?ov=（設定を丸ごとエンコードした文字列）の代わりに、設定を Firestore の
   sim_shares コレクションに1回だけ保存し、短いコード ?s= で参照する。
   ドキュメントIDには overridesHash（設定が同じなら常に同じ短いコード）を使うので、
   同じ設定を何度共有しても書き込みは冪等（重複しない・容量を圧迫しない）。 */
const SHARE_COLLECTION = 'sim_shares';
async function saveShareCode(ovCode) {
  if (!ovCode || !seedStatsShared()) return '';
  const code = overridesHash(ovCode);   // 決定論的なので待たずにURLを組み立ててよい
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${SEED_STATS_CONFIG.projectId}/databases/(default)/documents/${SHARE_COLLECTION}/${code}?key=${SEED_STATS_CONFIG.apiKey}`;
    const body = { fields: { ov: { stringValue: ovCode }, ts: { integerValue: String(Date.now()) } } };
    const res = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.ok ? code : '';
  } catch (e) { return ''; }
}
async function fetchShareOv(code) {
  if (!code || !seedStatsShared()) return '';
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${SEED_STATS_CONFIG.projectId}/databases/(default)/documents/${SHARE_COLLECTION}/${code}?key=${SEED_STATS_CONFIG.apiKey}`;
    const res = await fetch(url);
    if (!res.ok) return '';
    const j = await res.json();
    return (j.fields && j.fields.ov && j.fields.ov.stringValue) || '';
  } catch (e) { return ''; }
}

/* ── 👤 アカウント連携（Riot ID / Discord） ── */
const ACCOUNT_KEY = 'tft_sim_account_v1';
const loadAccount = () => { try { return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null'); } catch (e) { return null; } };
const saveAccount = (a) => { try { a ? localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a)) : localStorage.removeItem(ACCOUNT_KEY); } catch (e) {} };
const RANK_JA = { IRON:'アイアン', BRONZE:'ブロンズ', SILVER:'シルバー', GOLD:'ゴールド', PLATINUM:'プラチナ', EMERALD:'エメラルド', DIAMOND:'ダイヤモンド', MASTER:'マスター', GRANDMASTER:'グランドマスター', CHALLENGER:'チャレンジャー' };
// 🏆 注目プレイヤー判定：sim-config.js の featured ＋ Firestore(sim_meta/featured) のどちらかに含まれるか
const isFeaturedPlayer = (p, remote = null) => {
  if (!p) return false;
  const lists = [SIM_CFG.featured || { riotIds: [], discordIds: [] }];
  if (remote) lists.push(remote);
  const rid = p.riotId ? p.riotId.toLowerCase() : null;
  return lists.some(f =>
    (rid && (f.riotIds || []).some(x => (x || '').toLowerCase() === rid)) ||
    (p.discordId && (f.discordIds || []).includes(p.discordId)));
};

// 🌟 連携は Riot ID と Discord の両方を入力して初めて「成立」する
const accountComplete = (a) => !!(a && a.riot && a.discord);
// 🌟 記録に紐付けるプレイヤー情報（Riot+Discord両方の連携成立時のみ）
const buildAcctPlayer = (account) => accountComplete(account) ? {
  riotId: account.riot ? account.riot.riotId : null,
  name: (account.riot && account.riot.gameName) || (account.discord && account.discord.username) || null,
  tier: account.riot ? account.riot.tier : null,
  rank: account.riot ? account.riot.rank : null,
  lp: account.riot ? account.riot.lp : null,
  discordName: account.discord ? account.discord.username : null,
  discordId: account.discord ? account.discord.id : null,
  discordAvatar: account.discord ? account.discord.avatarUrl : null,
} : null;
// 管理者判定：連携成立が前提。sim-config.js の admins ＋ Firestore(sim_meta/admins) の両方を見る
const isAdminAccount = (acct, remote = null) => {
  if (!accountComplete(acct)) return false;
  const lists = [SIM_CFG.admins || { riotIds: ['Mo10C#819'], discordIds: [] }];
  if (remote) lists.push(remote);
  const rid = acct.riot.riotId.toLowerCase();
  const did = acct.discord.id;
  return lists.some(ad =>
    ((ad.riotIds || []).some(x => (x || '').toLowerCase() === rid)) ||
    ((ad.discordIds || []).includes(did)));
};

// 🌟 メタ情報（管理者リスト・注目プレイヤーリスト）を Firestore から取得
//    sim_meta/admins, sim_meta/featured の2ドキュメント（editorから編集する）
async function fetchSimMeta() {
  const empty = { admins: { riotIds: [], discordIds: [] }, featured: { riotIds: [], discordIds: [] } };
  if (!seedStatsShared()) return empty;
  const base = `https://firestore.googleapis.com/v1/projects/${SEED_STATS_CONFIG.projectId}/databases/(default)/documents/sim_meta`;
  const getDoc = async (name) => {
    try {
      const r = await fetch(`${base}/${name}?key=${SEED_STATS_CONFIG.apiKey}`);
      if (!r.ok) return { riotIds: [], discordIds: [] };
      const j = await r.json();
      const arr = (f) => ((j.fields && j.fields[f] && j.fields[f].arrayValue && j.fields[f].arrayValue.values) || []).map(v => v.stringValue).filter(Boolean);
      return { riotIds: arr('riotIds'), discordIds: arr('discordIds') };
    } catch (e) { return { riotIds: [], discordIds: [] }; }
  };
  const [admins, featured] = await Promise.all([getDoc('admins'), getDoc('featured')]);
  return { admins, featured };
}

// 🌟 連携が成立したユーザーの情報を Firestore(sim_users) に保存（editorで一覧できる）
async function registerSimUser(acct) {
  if (!seedStatsShared() || !accountComplete(acct)) return;
  try {
    const docId = acct.discord.id;
    const url = `https://firestore.googleapis.com/v1/projects/${SEED_STATS_CONFIG.projectId}/databases/(default)/documents/sim_users/${docId}?key=${SEED_STATS_CONFIG.apiKey}`;
    const fields = {
      riotId:      { stringValue: acct.riot.riotId },
      gameName:    { stringValue: acct.riot.gameName || '' },
      tier:        { stringValue: acct.riot.tier || '' },
      rank:        { stringValue: acct.riot.rank || '' },
      lp:          { integerValue: String(acct.riot.lp != null ? acct.riot.lp : 0) },
      discordId:   { stringValue: acct.discord.id },
      discordName: { stringValue: acct.discord.username || '' },
      avatar:      { stringValue: acct.discord.avatarUrl || '' },
      updatedAt:   { integerValue: String(Date.now()) },
    };
    await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  } catch (e) {}
}

// Riot ID 連携：Cloudflare Worker プロキシ経由で puuid とTFTランクを取得
async function linkRiotAccount(riotIdInput) {
  let proxy = (SIM_CFG.riotProxyUrl || '').trim().replace(/\/+$/, '');
  if (!proxy) throw new Error('sim-config.js の riotProxyUrl が未設定です');
  if (!/^https?:\/\//.test(proxy)) proxy = 'https://' + proxy;  // https:// の付け忘れを自動補正
  const parts = (riotIdInput || '').split('#');
  if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) throw new Error('Riot ID は「名前#タグ」の形式で入力してください');
  const accRes = await fetch(`${proxy}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(parts[0].trim())}/${encodeURIComponent(parts[1].trim())}`);
  const acc = await accRes.json();
  if (!acc.puuid) throw new Error((acc.status && acc.status.message) || 'アカウントが見つかりません');
  let tier = null, rank = null, lp = null;
  try {
    const lgRes = await fetch(`${proxy}/tft/league/v1/by-puuid/${acc.puuid}`);
    const entries = await lgRes.json();
    const e = Array.isArray(entries) ? entries.find(x => x.queueType === 'RANKED_TFT') : null;
    if (e) { tier = e.tier; rank = e.rank; lp = e.leaguePoints; }
  } catch (e) {}
  return { riotId: `${acc.gameName}#${acc.tagLine}`, gameName: acc.gameName, puuid: acc.puuid, tier, rank, lp, linkedAt: Date.now() };
}

// Discord 連携：implicit OAuth2（サーバー不要）。認可後このページに戻り、URLハッシュのトークンで /users/@me を取得
function startDiscordLink() {
  const cid = SIM_CFG.discordClientId;
  if (!cid) { alert('sim-config.js の discordClientId が未設定です'); return; }
  const redirect = window.location.origin + window.location.pathname;
  window.location.href = `https://discord.com/oauth2/authorize?client_id=${cid}&response_type=token&scope=identify&redirect_uri=${encodeURIComponent(redirect)}`;
}
async function consumeDiscordToken() {
  const h = window.location.hash;
  if (!h || h.indexOf('access_token=') === -1) return null;
  const p = new URLSearchParams(h.slice(1));
  const token = p.get('access_token');
  window.history.replaceState(null, '', window.location.pathname + window.location.search); // トークンをURLから除去
  if (!token) return null;
  try {
    const me = await (await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${token}` } })).json();
    if (!me.id) return null;
    return { id: me.id, username: me.global_name || me.username,
             avatarUrl: me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=64` : null, linkedAt: Date.now() };
  } catch (e) { return null; }
}

// 🖼️ オーグメント名からメタ情報（imgName等）を解決（全ティア横断）
const getAugmentMetaByName = (name) => {
  if (typeof AUGMENTS_DATA === 'undefined') return null;
  for (const t of ['silver', 'gold', 'prismatic']) {
    const f = (AUGMENTS_DATA[t] || []).find(a => a.name === name);
    if (f) return f;
  }
  return null;
};

// 🏷️ エディタで非表示（旧セット等）にしたチャンピオンをシム全体から除外
//    ショップ・ドロップ・指定リストなど全ての CHAMPS 参照に一括で効く
if (typeof CHAMPS !== 'undefined') {
  for (let i = CHAMPS.length - 1; i >= 0; i--) { if (CHAMPS[i] && CHAMPS[i].hidden) CHAMPS.splice(i, 1); }
}

function saveOverrides(o) {
  try { localStorage.setItem(OVERRIDE_STORAGE_KEY, JSON.stringify(o)); } catch (e) {}
}

// 🌟 アイテムドロップテーブル（dropPlan の素材/灰/青オーブ配分。BASE5種＋HIGH5種）
//    executeOrbDrop 側の閾値と一致させてある。
const DROP_PLANS = [
  { label: '素材3 / 灰3 / 青0',        plan: { comp: 3, gray: 3, blue: 0 } },
  { label: '素材3 / 灰0 / 青1',        plan: { comp: 3, gray: 0, blue: 1 } },
  { label: '素材2 / 灰1 / 青1',        plan: { comp: 2, gray: 1, blue: 1 } },
  { label: '素材2 / 灰2 / 青1',        plan: { comp: 2, gray: 2, blue: 1 } },
  { label: '素材1 / 灰1 / 青2',        plan: { comp: 1, gray: 1, blue: 2 } },
  { label: '【HIGH】素材5 / 灰3 / 青0', plan: { comp: 5, gray: 3, blue: 0 } },
  { label: '【HIGH】素材5 / 灰0 / 青1', plan: { comp: 5, gray: 0, blue: 1 } },
  { label: '【HIGH】素材4 / 灰0 / 青1', plan: { comp: 4, gray: 0, blue: 1 } },
  { label: '【HIGH】素材3 / 灰0 / 青2', plan: { comp: 3, gray: 0, blue: 2 } },
  { label: '【HIGH】素材3 / 灰5 / 青0', plan: { comp: 3, gray: 5, blue: 0 } },
];

// 🌟 ドロップ設定UI用のアイコン（metatft CDN）
const DROP_ICONS = {
  comp: 'https://cdn.metatft.com/file/metatft/items/assistrandomcomponent.png',
  gold: 'https://cdn.metatft.com/file/metatft/items/assistgivegold.png',
  c1:   'https://cdn.metatft.com/file/metatft/items/doubleup_assistarmory_champ_1c.png',
  c2:   'https://cdn.metatft.com/file/metatft/items/doubleup_assistarmory_champ_2c.png',
  c3:   'https://cdn.metatft.com/file/metatft/items/doubleup_assistarmory_champ_3c.png',
};

// 🌟 オーブ内容の選択肢（executeOrbDrop の抽選テーブルと1:1対応）
//    champs: 指定可能なチャンピオン枠のコスト配列
//    icons: 表示用アイコン。DROP_ICONS のキー、またはmetatftアイテム名
const ORB_OUTCOMES = {
  GRAY: [
    { id: 'g_1c2',     label: '1コスト×2体',            champs: [1, 1], icons: ['c1', 'c1'] },
    { id: 'g_2c1',     label: '2コスト×1体',            champs: [2],    icons: ['c2'] },
    { id: 'g_reforge', label: '再合成 + 2G',            champs: [],     icons: ['Reforger', 'gold'] },
    { id: 'g_remover', label: '除去装置 + 2G',          champs: [],     icons: ['itemremover', 'gold'] },
    { id: 'g_dupe',    label: '小型複製機',             champs: [],     icons: ['Lesser Champion Duplicator'] },
  ],
  BLUE: [
    { id: 'b_3c2',       label: '3コスト×2体',              champs: [3, 3],    icons: ['c3', 'c3'] },
    { id: 'b_3c1g',      label: '3コスト×1体 + 3G',         champs: [3],       icons: ['c3', 'gold'] },
    { id: 'b_2c3',       label: '2コスト×3体',              champs: [2, 2, 2], icons: ['c2', 'c2', 'c2'] },
    { id: 'b_dupe_2c2',  label: '小型複製機 + 2コスト×2体', champs: [2, 2],    icons: ['Lesser Champion Duplicator', 'c2', 'c2'] },
    { id: 'b_reforge',   label: '再合成 + 6G',              champs: [],        icons: ['Reforger', 'gold'] },
    { id: 'b_cdupe_3c1', label: '複製機 + 3コスト×1体',     champs: [3],       icons: ['Champion Duplicator', 'c3'] },
  ],
};


// 🌟 遭遇 → チャンピオン画像キー（boardIcon 用）。結果画面と同じ堅牢なルックアップ。無ければ null（絵文字へフォールバック）。
function encChampImg(enc) {
  if (!enc || typeof CHAMPS === 'undefined') return null;
  let c = CHAMPS.find(x => x.id === enc.id);
  if (!c) { const map = { miipsy:'meepsie', velkoz:'belveth', rastt:'rhaast' }; if (map[enc.id]) c = CHAMPS.find(x => x.id === map[enc.id]); }
  if (!c) c = CHAMPS.find(x => x.jaName && enc.champ && x.jaName.replace(/[・=]/g,'') === enc.champ.replace(/[・=]/g,''));
  return c ? c.id : null;
}


const COST_COLORS={1:'#8a9aaa',2:'#44cc66',3:'#3399ff',4:'#cc44ff',5:'#ffcc44',7:'#ff5a8a'};
const STAR_COLORS={1:'#8a9aaa',2:'#44ccff',3:'#ffcc44'};
const XP_FOR_NEXT_LEVEL = { 1: 2, 2: 2, 3: 6, 4: 10, 5: 20 };

const getTraitJaName = (trait) => TRAIT_JA[trait] || trait;
/* 🖼️ ホーム・メニュー系の背景画像。9画面ぶんをここ1箇所で管理する。
   ── 画像を変える     : sim-config.js の homeBackground
   ── 表示位置を変える : sim-config.js の homeBackgroundPosition（例 'center 30%' で上寄り）
   ── 拡大の仕方を変える: sim-config.js の homeBackgroundSize（'cover' / 'contain' / '120% auto' など）
   ── 暗さは各画面で個別に指定（homeBg(0.75) の数字。0=そのまま 1=真っ黒） */
const HOME_BG_URL = (typeof window !== 'undefined' && window.SIM_CONFIG && window.SIM_CONFIG.homeBackground)
  || 'https://cdn.metatft.com/cdn-cgi/image/width=800,format=auto/https://cdn.metatft.com/file/metatft/set18/EnchantedWildsKeyVisual.jpg';
const HOME_BG_POS = (typeof window !== 'undefined' && window.SIM_CONFIG && window.SIM_CONFIG.homeBackgroundPosition) || 'center';
const HOME_BG_SIZE = (typeof window !== 'undefined' && window.SIM_CONFIG && window.SIM_CONFIG.homeBackgroundSize) || 'cover';
const homeBg = (dim = 0.78) => `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim})), url("${HOME_BG_URL}")`;

// 🏷️ 画像URLのセット接頭辞。sim-config.js の set ('set18') → 'tft18_'。ここ1箇所で全画像が切り替わる。
const CURRENT_SET = SET_ID;
const SET_PREFIX = `tft${SET_NO}_`;
// metatft 画像は cdn-cgi 経由・絶対オリジン指定が Set18 で確実（相対パスだと解決しないことがある）。
const metaImg=(path,name,opts='width=96,format=auto')=>`https://cdn.metatft.com/cdn-cgi/image/${opts}/https://cdn.metatft.com/file/metatft/${path}/${name}.png`; // Fallback for old assets
// 🖼️ チャンピオン画像は img.tftips.app（tftips.b-cdn.net は配信停止のため切り替え）
const TFTIPS_IMG = 'https://img.tftips.app';
const champIcon=(id)=>`${TFTIPS_IMG}/champ/sm/${SET_NO}_${id}.avif?v=3`;
const boardIcon=(id)=>`${TFTIPS_IMG}/champ/sm/${SET_NO}_${id}.avif?v=3`;
/* 🖼️ crossOrigin 付きで読めなかった画像を、CORSなしで読み直す
   ── 結果画面のベンチ・アイテムは「📸 画像をコピー」のために crossOrigin を付けているが、
      CDNがCORSヘッダを返さない／CORSなしの応答が先にキャッシュされていると画像が出ない。
      表示を最優先にして、失敗したら crossOrigin を外し別URL（?nocors=1）で再取得する。
      コピー時は html2canvas 側の useCORS が改めて読み込むので影響しない。 */
const imgCorsFallback = (e) => {
  const el = e.currentTarget;
  if (!el || el.dataset.nocors) { if (el) el.style.display = 'none'; return; }   // 2回目の失敗＝本当に無い画像
  el.dataset.nocors = '1';
  const src = el.src;
  el.removeAttribute('crossorigin');
  el.src = src + (src.includes('?') ? '&' : '?') + 'nocors=1';
};
/* 🛒 ショップ専用：チャンピオンのスプラッシュアート（metaTFT）。
   ── ショップだけ参照元が違うので他とは分けている。id から自動生成されるので個別指定は不要。
   ── 例) aphelios → .../championsplashes/tft18_aphelios.png
   ── サイズを変えたい場合は opts の width / height を調整する。 */
/* ── ショップのスプラッシュアート
   ⚠ CDN側で正方形に切ると、カード（横長）に収めるときに二重トリミングになり中心がずれる。
      ここでは縦横比を保ったまま縮小だけ行い、切り抜きは CSS の object-fit に一本化する。 */
// Set 19: Riot Data Dragon のショップ用画像（ゲーム内ショップと同じ切り抜き）。対応表は data-champions.js の SHOP_ART。
//   無いときは tftips の横長バナー（480×150）で代用する（こちらは寄りすぎるので控え）。
const shopIconBanner=(id)=>`${TFTIPS_IMG}/champ/md/${SET_NO}_${String(id).toLowerCase()}.avif?v=3`;
const shopIcon=(id)=>{
  const key = (typeof SHOP_ART !== 'undefined' && SHOP_ART) ? SHOP_ART[id] : null;
  if (!key) return shopIconBanner(id);
  const ver = (typeof SHOP_ART_VERSION !== 'undefined' && SHOP_ART_VERSION) || '16.23.1';
  return `https://ddragon.leagueoflegends.com/cdn/${ver}/img/tft-champion/${key}_Splash.png`;
};
/* 🔰 特性アイコン
   ── 既定: https://cdn.metatft.com/file/metatft/traits/da_<セット番号>_<英名>.png
   ── 例外: data-champions.js の TRAIT_ICONS に指定する。
        ・完全なURL（http〜）を書けばそのまま使う
        ・名前だけ書けば da_<セット番号>_<その名前>.png になる */
/* 🔰 data-champions.js の TRAIT_SVG（tftips の特性アイコンのパス）から data URI を作る（1回だけ作ってキャッシュ） */
const __traitSvgCache = {};
const traitSvgUri = (name) => {
  if (typeof TRAIT_SVG === 'undefined' || !TRAIT_SVG) return '';
  if (__traitSvgCache[name] !== undefined) return __traitSvgCache[name];
  const isUnique = typeof UNIQUE_TRAITS !== 'undefined' && UNIQUE_TRAITS.includes(name);
  const d = TRAIT_SVG[name] || (isUnique ? TRAIT_SVG._unique : '');
  const uri = d ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><g transform="translate(0,32) scale(0.1,-0.1)" fill="#ffffff"><path d="${d}"/></g></svg>`) : '';
  __traitSvgCache[name] = uri;
  return uri;
};
const getTraitIconUrl = (name) => {
  const ex = (typeof TRAIT_ICONS !== 'undefined' && TRAIT_ICONS) ? TRAIT_ICONS[name] : '';
  if (ex && /^(https?:|data:)/.test(ex)) return ex;                     // 例外：URL直接指定
  if (!ex) { const svg = traitSvgUri(name); if (svg) return svg; }      // Set 19: tftips の特性アイコン
  const key = String(ex || name).toLowerCase().replace(/[^a-z0-9_]/g, '');   // 別名は _ を残す
  return `https://cdn.metatft.com/file/metatft/traits/da_${SET_NO}_${key}.png`;
};

// 🇯🇵 アイテム英名→日本語名（新しいデータ構造から検索）
// ── 表記ゆれ（大文字小文字・空白・アポストロフィ・TFT_Item_ 接頭辞・id/imgName違い）でも
//    確実に日本語へ解決できるよう、全リストから索引を1度だけ作って引く。
let __itemJaIndex = null;
const __itemKey = (s) => String(s || '').toLowerCase()
  .replace(/^tft\d*_?item_?/, '')     // TFT_Item_Deathblade のような接頭辞を落とす
  .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]/g, '');   // 記号・空白を除去
const __buildItemJaIndex = () => {
  const idx = new Map();
  const put = (k, ja) => { const kk = __itemKey(k); if (kk && ja && !idx.has(kk)) idx.set(kk, ja); };
  // ① ITEM_JA（旧形式）。今は各アイテムの jaName に統合済みだが、
  //    古い data-items.js を読み込んだ場合の受け皿として残しておく。
  if (typeof ITEM_JA !== 'undefined' && ITEM_JA) {
    Object.entries(ITEM_JA).forEach(([k, v]) => { put(k, v); });
  }
  // ② 各データの jaName（こちらが本来の日本語名）
  const feed = (list) => {
    (Array.isArray(list) ? list : Object.values(list || {})).forEach(it => {
      if (!it || !it.jaName) return;
      put(it.name, it.jaName); put(it.id, it.jaName);
      put(it.imgName, it.jaName); put(it.jaName, it.jaName);
    });
  };
  if (typeof PSIONIC_ITEMS !== 'undefined') feed(PSIONIC_ITEMS);
  if (typeof ITEMS !== 'undefined') feed(ITEMS);
  if (typeof ITEM_RECIPES !== 'undefined') feed(ITEM_RECIPES);
  if (typeof CONSUMABLES !== 'undefined') feed(CONSUMABLES);
  if (typeof ARTIFACTS !== 'undefined') feed(ARTIFACTS);
  if (typeof RADIANT_ITEMS !== 'undefined') feed(RADIANT_ITEMS);
  // ③ ITEM_JA の値側（日本語名そのもの）でも引けるようにしておく
  if (typeof ITEM_JA !== 'undefined' && ITEM_JA) {
    Object.values(ITEM_JA).forEach(v => put(v, v));
  }
  return idx;
};
const resolveItemJa = (name) => {
  if (!name) return "";
  if (!__itemJaIndex) { try { __itemJaIndex = __buildItemJaIndex(); } catch (e) { __itemJaIndex = new Map(); } }
  // オブジェクトを渡された場合は、名前・id など引ける手がかりを順に試す
  if (typeof name === 'object') {
    const keys = [name.name, name.id, name.imgName, name.jaName];
    for (const k of keys) {
      const h = k && __itemJaIndex.get(__itemKey(k));
      if (h) return h;
    }
    return name.jaName || name.name || "";
  }
  const hit = __itemJaIndex.get(__itemKey(name));
  if (hit) return hit;
  // 見つからなければそのまま返す
  return name;
};
const getJaName = (name) => resolveItemJa(name); // getJaName は resolveItemJa のラッパーとして機能
/* ✨ レディアントアイテムの画像URL。
   ── 実ファイル名は imgName から導ける: tft5_item_jeweledgauntletradiant → 5_jeweledgauntletradiant.avif
   ── id（r_shojin 等）から作ると、完成アイテム側のid整理とズレて404になるため imgName を使う。 */
const RADIANT_SET_NO = (item) => (String((item && item.imgName) || '').match(/^tft(\d+)_/) || [, '5'])[1];
/* 第一候補：id 由来（例 r_thiefsgloves → 5_thiefsglovesradiant.avif） */
const radiantIconUrl = (item) => {
  const base = String((item && item.id) || '').replace(/^r_/, '');
  if (base) return `https://img.tftips.app/item/${RADIANT_SET_NO(item)}_${base}radiant.avif?v=3`;
  return radiantIconUrlAlt(item);
};
/* 第二候補：imgName 由来。id と実ファイル名が食い違う数件のための保険 */
const radiantIconUrl2 = (item) => {
  const img = item && item.imgName;
  return img ? `https://img.tftips.app/item/${String(img).replace(/^tft/, '').replace('_item_', '_')}.avif?v=3` : '';
};
const radiantIconUrlAlt = radiantIconUrl2;
/* 🖼️ レディアント画像が404のとき、もう一方の候補へ自動で切り替える。
   ── 各 <img> に onError を書いて回らなくて済むよう、1箇所でまとめて面倒を見る。 */
if (typeof document !== 'undefined' && !window.__radiantFallbackHooked) {
  window.__radiantFallbackHooked = true;
  document.addEventListener('error', (e) => {
    const el = e.target;
    if (!el || el.tagName !== 'IMG' || el.dataset.radFb) return;
    const m = String(el.src || '').match(/\/item\/(\d+)_(.+)radiant\.avif/);
    if (!m) return;
    el.dataset.radFb = '1';
    const alt = (typeof RADIANT_ITEMS !== 'undefined' ? RADIANT_ITEMS : [])
      .find(r => String(r.id).replace(/^r_/, '') === m[2]);
    if (alt) el.src = radiantIconUrl2(alt);
  }, true);
}

const getMetaTFTItemUrl = (item) => {
  if (!item) return "";
  // 🖼️ 例外指定：規則から外れる画像は data-items.js の imgUrl で直接指定できる（エディタで編集可）
  if (typeof item === 'object' && item.imgUrl) return item.imgUrl;

  // 引数がオブジェクトで imgName がある場合は、直接URLを生成して返す
  if (typeof item === 'object' && item.imgName) {
    // オーグメントや特殊アイテム（アーティファクトなど）はこちらを通る
    if (item.type === 'artifact') {
      return `https://img.tftips.app/item/artifact_${item.id}.avif?v=3`;
    }
    if (item.type === 'radiant') {
      return radiantIconUrl(item);
    }
    // それ以外（主にオーグメント）は現状維持
    return `https://cdn.metatft.com/cdn-cgi/image/width=64,format=webp/file/metatft/items/${item.imgName}.png`;
  }

  const itemObj = typeof item === 'string' ? { name: item, id: item } : (item || {});
  // ⚠ 片方しか無いオブジェクト（古い記録から復元したアイテム等）でも落ちないよう、
  //    以降の判定は必ず文字列として扱う。未知のアイテムは空URLを返す。
  const nameInput = String(itemObj.name || itemObj.jaName || itemObj.id || '');
  const idInput = String(itemObj.id || itemObj.imgName || itemObj.name || '');

  if (!nameInput && !idInput) return "";

  // アーティファクトとレディアントを結合して検索（日本語名でも引けるようにする）
  const specialItem = [...ARTIFACTS, ...RADIANT_ITEMS].find(a => a.name === nameInput || a.id === idInput || a.imgName === nameInput || a.jaName === nameInput);
  if (specialItem) {
    if (specialItem.imgUrl) return specialItem.imgUrl;   // Set 19: data-items.js に画像URLを直接持たせている
    if (String(specialItem.id).startsWith('r_')) return radiantIconUrl(specialItem);
    return `https://img.tftips.app/item/artifact_${specialItem.id}.avif?v=3`;
  }

  // 1.5 紋章専用のURLフォーマット
  if (nameInput.includes('Emblem') || idInput.startsWith('emblem_') || idInput === 'tacticians_crown') {
    const recipe = Object.values(ITEM_RECIPES).find(r => r.name === nameInput || r.id === idInput);
    if (recipe && recipe.imgUrl) return recipe.imgUrl;
    // 王冠は付与トレイトを持たないので専用の名前で引く
    if (recipe && recipe.id === 'tacticians_crown') return `https://img.tftips.app/item/${SET_NO}_emblemtacticianscrown.avif?v=3`;
    if (recipe && recipe.grantedTrait) {
      // 空白だけでなく記号も除去する（例 N.O.V.A. → nova）。トレイトアイコン側と規則を揃える
      const traitName = recipe.grantedTrait.toLowerCase().replace(/[^a-z0-9]/g, '');
      return `https://img.tftips.app/item/${SET_NO}_emblem${traitName}.avif?v=3`;
    }
  }

  // 2. 消費アイテム
  const consumable = Object.values(CONSUMABLES).find(c => c.name === nameInput || c.id === idInput);
  if (consumable && consumable.imgUrl) return consumable.imgUrl;
  if (consumable) {
    return `https://img.tftips.app/item/${consumable.id}.avif?v=3`;
  }

  // 3. 通常の完成アイテム・素材
  const comp = ITEMS.find(i => i.name === nameInput || i.id === idInput);
  if (comp && comp.imgUrl) return comp.imgUrl;
  if (comp) {
    const formattedName = comp.id.toLowerCase().replace(/['.\s]/g, ''); // Use id for component URL
    return `https://img.tftips.app/item/component_${formattedName}.avif?v=3`;
  }

  const completed = Object.values(ITEM_RECIPES).find(r => r.name === nameInput || r.id === idInput);
  if (completed && completed.imgUrl) return completed.imgUrl;
  if (completed) {
    return `https://img.tftips.app/item/${completed.id}.avif?v=3`;
  }

  return ""; // Fallback to empty string if not found
};

/* 🖼️ オーグメント画像URL
   ── 新形式: https://img.tftips.app/aug/<セット番号>_<imgName>.avif?v=3
      imgName はティア表記（末尾の _ii / -iii / 数字 など）と記号を落として小文字化する。
      例) 'itemgrabbag1' → 18_itemgrabbag.avif / 'buried-treasures-iii' → 18_buriedtreasures.avif
   ── 読み込みに失敗したら augImgErr が旧MetaTFTのURLに自動で切り替える。 */
const augImgSlug = (imgName) => String(imgName || '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '')          // 記号・区切りを除去
  .replace(/(?:iii|ii|iv|v|i)$/, '')   // 末尾のローマ数字ティア表記を除去
  .replace(/[0-9]+$/, '');             // 末尾の数字ティア表記を除去

const getAugmentIconUrl = (aug) => {
  if (!aug || !aug.imgName) return "";
  // 🌟 imgName が http から始まっていたら、そのまま返す
  if (aug.imgName.startsWith('http')) return aug.imgName;
  const slug = augImgSlug(aug.imgName);
  if (!slug) return "";
  return `https://img.tftips.app/aug/${SET_NO}_${slug}.avif?v=3`;
};

// 旧MetaTFT形式（フォールバック用）
const getAugmentIconUrlMeta = (aug) => {
  if (!aug || !aug.imgName) return "";
  if (aug.imgName.startsWith('http')) return aug.imgName;
  return `https://cdn.metatft.com/cdn-cgi/image/width=64,format=webp/file/metatft/augments/${aug.imgName}.png`;
};

// <img onError> 用: 新URLが無ければ旧URLを試し、それも駄目なら非表示にする
const augImgErr = (e, aug) => {
  if (!e || !e.target) return;
  if (e.target.dataset.fb) { e.target.style.display = 'none'; return; }
  e.target.dataset.fb = '1';
  const alt = getAugmentIconUrlMeta(aug);
  if (alt) e.target.src = alt; else e.target.style.display = 'none';
};

// 🌿 Wispのカテゴリアイコン（MetaTFTのカードアイコン規則。URL形式は確認済み）
//    価格が高いWispほど「tier」が上がる想定で 0G=tier1 〜 4G以上=tier5 に割り振る（tier番号の対応は推測）。
//    読み込みに失敗した場合は呼び出し側で絵文字アイコンに自動フォールバックする。
const wispIconTier = (cost) => Math.max(1, Math.min(5, (Number(cost) || 0) + 1));
const getWispIconUrl = (wisp) => {
  if (!wisp) return "";
  const slug = (typeof WISP_CATEGORY_SLUG !== 'undefined' && WISP_CATEGORY_SLUG[wisp.category]) || wisp.category || 'misc';
  const tier = Math.max(1, Math.min(5, Number(wisp.tier) || 1));
  const inner = `https://cdn.metatft.com/file/metatft/charms/categories/t_shopcardsicon18_${slug}_tier${tier}.png`;
  return `https://cdn.metatft.com/cdn-cgi/image/width=72,format=auto/${inner}`;
};

// 📛 記録に保存されたアイテム名（文字列）から表示用オブジェクトを復元する。
//    記録には名前しか保存されないため、そのまま {name} で表示すると
//    ・サイオニック（日本語名で保存）→ 画像URLが引けずアイコンが出ない
//    ・アーティファクト/レディアント/消費アイテム → type が失われ枠色（赤/金）が出ない
//    という問題が起きる。ここで imgName / type を補完してから HexCell に渡す。
/* 📦 記録からアイテムを復元する。
   ── 保存形式は id に統一したが、過去の記録は英名・日本語名で保存されているため、
      id / name / jaName / imgName のどれで来ても復元できるようにする。 */
const hydrateItemByName = (n) => {
  if (!n) return { name: '' };
  const hit = (it) => it && (it.id === n || it.name === n || it.jaName === n || it.imgName === n);
  if (typeof PSIONIC_ITEMS !== 'undefined' && Array.isArray(PSIONIC_ITEMS)) {
    const psi = PSIONIC_ITEMS.find(hit);
    if (psi) return { name: psi.jaName, imgName: psi.name, isPsionic: true, type: 'completed' };
  }
  const consumable = Object.values(CONSUMABLES).find(hit);
  if (consumable) return { ...consumable, type: 'consumable' };

  const sp = [
    ...(typeof ARTIFACTS !== 'undefined' ? ARTIFACTS : []),
    ...(typeof RADIANT_ITEMS !== 'undefined' ? RADIANT_ITEMS : []),
  ].find(hit);
  if (sp) return { ...sp };

  const comp = (typeof ITEMS !== 'undefined' ? ITEMS : []).find(hit);
  if (comp) return { ...comp };
  const completed = Object.values(typeof ITEM_RECIPES !== 'undefined' ? ITEM_RECIPES : {}).find(hit);
  if (completed) return { ...completed, type: completed.type || 'completed' };

  return { name: n };
};
/* 集計用のキー。旧記録の英名・日本語名も id に寄せて、同じアイテムを二重に数えないようにする */
const itemStatKey = (x) => {
  if (!x) return '';
  const it = hydrateItemByName(x);
  return (it && it.id) || String(x);
};
/* 記録に保存するときのキー。id を最優先にする（表記ゆれや置換事故に強いため） */
const itemRefKey = (it) => (it && (it.id || it.name || it.jaName)) || '';



// 🎁 遭遇でチャンピオンが配られる遭遇の仕様（配布チャンピオン指定・ピッカーで使用）
//    count=配布数, cost=対象コスト, star=付与スター。ここに無い遭遇は駒を配らない。
const ENC_CHAMP_SPECS = {
  kobuko:    { count: 1, cost: 1, star: 2, label: '1コスト★2 を1体' },
  qiyana:    { count: 1, cost: 2, star: 1, label: '2コスト を1体' },
  seraphine: { count: 1, cost: 3, star: 1, label: '3コスト を1体' },
  leesin:    { count: 1, cost: 5, star: 1, label: '5コスト を1体（おすすめアイテム付き・配置不可）' },
};

/* ── 🎬 リプレイ履歴の圧縮／復元（サーバー保存用） ──
   historyRef の各フレームは board(28)/bench(9)/shop(5) の駒オブジェクト配列を持ち容量が大きい。
   保存時は id/star/アイテム名だけに圧縮し、閲覧時に CHAMPS 等から復元して ReplayViewer に渡す。 */
const packReplayUnit = (u) => {
  if (!u) return 0;                                   // 空きスロットは 0
  if (u.isAnvil) return { av: u.anvilType || 'component' };
  return { i: u.id, s: u.star || 1, it: (u.items || []).map(itemRefKey).filter(Boolean) };
};
const unpackReplayUnit = (u) => {
  if (!u) return null;
  if (u.av) return createAnvil(u.av);
  const c = (typeof CHAMPS !== 'undefined' ? CHAMPS : []).find(x => x.id === u.i);
  if (!c) return null;
  return { ...c, star: u.s || 1, items: (u.it || []).map(hydrateItemByName) };
};
const packReplayHistory = (hist) => (hist || []).map(f => ({
  l: f.label || '', rd: f.round, g: f.gold, lv: f.level, xp: f.xp, fr: f.freeRerolls || 0,
  au: (f.augments || []).map(a => ({ n: a.name, tr: a.tier, ic: a.icon || '' })),
  iv: (f.inventory || []).map(it => ({ n: itemRefKey(it), ic: (it && it.icon) || '', id: (it && it.id) || '', c: (it && it.count) || 1 })),
  bd: (f.board || []).map(packReplayUnit), bn: (f.bench || []).map(packReplayUnit), sh: (f.shop || []).map(packReplayUnit),
}));
const unpackReplayHistory = (packed) => (Array.isArray(packed) ? packed : []).map(f => ({
  label: f.l || '', round: f.rd, gold: f.g, level: f.lv, xp: f.xp, freeRerolls: f.fr || 0,
  augments: (f.au || []).map(a => ({ name: a.n, tier: a.tr, icon: a.ic })),
  inventory: (f.iv || []).map(it => it.id ? { name: it.n, icon: it.ic, id: it.id, count: it.c } : { name: it.n, icon: it.ic }),
  board: (f.bd || []).map(unpackReplayUnit), bench: (f.bn || []).map(unpackReplayUnit), shop: (f.sh || []).map(unpackReplayUnit),
}));

const createRNG = (seed) => {
  let h = 2166136261 >>> 0;
  const s = seed.toString();
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
};

const shuffleArray = (arr, rng) => {
  const res = [...arr];
  for (let i = res.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [res[i], res[j]] = [res[j], res[i]];
  }
  return res;
};

/* ── 金床データの生成 ── */
/* 🧪 消費アイテムの判定
   ── id を直接書くと data-items.js 側で id を変えたときに黙って動かなくなるため、
      必ず CONSUMABLES の定義から引く。 */
/* 🥄 へら／フライパンは通常の素材とは扱いが違う（合成先が紋章になる）ので別枠にする。
   id が変わっても追従するよう、日本語名でも見つけられるようにしておく。 */
const findComponentId = (...cands) => {
  const list = (typeof ITEMS !== 'undefined' ? ITEMS : []);
  for (const c of cands) { const hit = list.find(i => i.id === c || i.jaName === c); if (hit) return hit.id; }
  return cands[0];
};
const SPATULA_ID = findComponentId('spatula', '黄金のへら');
const PAN_ID = findComponentId('fryingpan', 'pan', 'フライパン');
const isSpecialComponent = (it) => !!it && (it.id === SPATULA_ID || it.id === PAN_ID);

/* 👑 タクティシャン系（王冠・ケープ・盾）判定
   ── 金床やランダム完成アイテムから出してはいけない。
   ── id だけで弾くと data-items.js の EDITS で id が書き換わったとき（王冠→forceofnature）に
      すり抜けるため、「チーム人数ボーナスを持つ」ことを主軸に、名前でも二重に判定する。 */
const isTacticianItem = (it) => !!it && (
  !!it.teamSizeBonus ||
  /tactician/i.test(String(it.id || '')) ||
  /tactician/i.test(String(it.name || '')) ||
  String(it.jaName || '').includes('タクティシャン') ||
  String(it.id || '') === 'tacticians_crown' ||
  String(it.id || '') === 'forceofnature'
);
if (typeof window !== 'undefined') window.isTacticianItem = isTacticianItem;

const CONSUMABLE_ID = (key) => {
  const c = (typeof CONSUMABLES !== 'undefined' && CONSUMABLES) ? CONSUMABLES[key] : null;
  return (c && c.id) || '';
};
const isConsumable = (item, key) => {
  if (!item) return false;
  const id = CONSUMABLE_ID(key);
  return !!id && item.id === id;
};

/* 🐉 リフトビースト セレクター
   ── 「リフトビースト」の特性が発動している間だけアイテム欄に出る道具（使っても無くならない）。
   ── 盤面のリフトビーストに使うと、そのチャンピオンが「アルファ」になる（見た目が強化される）。
      別のリフトビーストに使うと対象が移る。通常は1体、「オメガ リフトビースト」所持時は2体まで。 */
const RIFT_SELECTOR = {
  id: 'riftbeast_selector', name: 'Riftbeast Selector', jaName: 'リフトビースト セレクター', type: 'trait_tool',
  imgUrl: 'https://img.tftips.app/item/tftset18_item_riftbeastselector.avif?v=2',
};
const isRiftSelector = (it) => !!it && it.id === RIFT_SELECTOR.id;

const createAnvil = (type) => {
  let jaName = '金床', color = '#94a3b8'; // default
  if (type === 'component') { jaName = '素材の金床'; color = '#c0c0c0'; }
  else if (type === 'completed') { jaName = '完成品の金床'; color = '#d4af37'; }
  else if (type === 'artifact')  { jaName = 'アーティファクト金床'; color = '#dc3545'; }
  else if (type === 'radiant')   { jaName = 'レディアント金床'; color = '#facc15'; }
  return {
    isAnvil: true,
    anvilType: type,
    jaName, color,
    img: 'https://img.tftips.app/champ/ability/armorykeysupport.avif',
    cost: 0,
    star: 0,
    items: [],
    traits: [],
    uid: Math.random()
  };
};


function rollShop(level, rng){
  const odds={1:{1:100}, 2:{1:100}, 3:{1:75,2:25,3:0,4:0,5:0},4:{1:55,2:30,3:15,4:0,5:0},5:{1:45,2:33,3:20,4:2,5:0}}[level] || {1:100};
  return Array(5).fill(null).map(()=>{
    const roll = rng() * 100;
    let cum = 0;
    const cost = [1,2,3,4,5].find(c => { cum += (odds[c] || 0); return roll < cum; }) || 1;
    // 🔓 未解除のチャンピオンはショップに出ない（champPool は data-champions.js）
    const pool = champPool(cost);
    return {...pool[Math.floor(rng() * pool.length)], uid: rng(), star: 1};
  });
}

/* 🔓 アンロック: 条件を満たしたチャンピオンを、次に並ぶショップの右端（5枚目）に確定で置く。
   ── queue は「まだショップに出していない解除済みチャンピオンID」の配列（先頭から1体ずつ出す）。
   ── 乱数は消費しない（シード互換を保つ）。 */
const UNLOCK_SLOT_INDEX = 4;
function placeUnlockInShop(shop, queue){
  if (!queue || queue.length === 0) return { shop, rest: queue || [] };
  const [id, ...rest] = queue;
  const c = CHAMPS.find(ch => ch.id === id);
  if (!c) return { shop, rest };
  const ns = [...shop];
  const prev = ns[UNLOCK_SLOT_INDEX];
  ns[UNLOCK_SLOT_INDEX] = { ...c, star: 1, uid: prev ? prev.uid : Math.random(), unlockNew: true };
  return { shop: ns, rest };
}

/* ── 🌿 Wisp（ウィスプ）: ショップ右端に出現する使い切り枠 ──
   本家は毎ラウンドおきに出現するが、このシムでは 2-1 のみに出現させる。 */
const WISP_ROUNDS = (SET_NO === '18') ? ['2-1'] : [];   // 🌿 ウィスプは Set 18 だけの仕組み（Set 19 では出さない）
const WISP_SLOT_INDEX = 4;   // 🌿 ショップの5枚目（最後の枠）をWispが置き換える
/* 🌿 出現条件（data-wisps.js の req）の判定。ctx はラウンド開始時点の状況。
   このシムは対人戦が無いので、2-1時点の連勝・連敗は0、プレイヤー体力は100（満タン）として扱う。 */
function wispReqOk(req, ctx){
  const raw = String(req || '').trim();
  if (!raw) return true;
  const neg = raw.startsWith('!');
  const [key, arg = ''] = (neg ? raw.slice(1) : raw).split(':');
  const n = Number(arg) || 0;
  const tankTraits = (typeof AUG_TANK_TRAITS !== 'undefined') ? AUG_TANK_TRAITS : ['Brawler', 'Defender', 'Juggernaut', 'Vanguard'];
  let r;
  switch (key) {
    case 'gold':       r = ctx.gold >= n; break;
    case 'hpOver':     r = ctx.hp > n; break;
    case 'hpLost':     r = (100 - ctx.hp) >= n; break;
    case 'own':        r = ctx.units.some(u => u.cost === n); break;
    case 'trait': {
      const tiers = (typeof TRAIT_TIERS_DATA !== 'undefined' && TRAIT_TIERS_DATA[arg]) || [1];
      r = (ctx.traitCounts[arg] || 0) >= tiers[0]; break;
    }
    case 'winStreak':  r = ctx.streak >= Math.max(1, n); break;
    case 'lossStreak': r = -ctx.streak >= Math.max(1, n); break;
    case 'comps':      r = ctx.compCount >= n; break;
    case 'itemCarry':  r = ctx.units.some(u => (u.items || []).some(Boolean) && !(u.traits || []).some(t => tankTraits.includes(t))); break;
    case 'aug':        r = arg.split(',').some(id => ctx.augIds.includes(id.trim())); break;
    default:           r = true;   // 未知のキーは判定しない（出現を妨げない）
  }
  return neg ? !r : r;
}
function rollWisp(rng, ctx = null){
  const all = (typeof WISPS_DATA !== 'undefined' ? WISPS_DATA : []).filter(w => !w.hidden);
  const pool = ctx ? all.filter(w => (w.req || []).every(q => wispReqOk(q, ctx))) : all;
  // 条件を満たすウィスプが1つも無ければ「おねだりウィスプ」（＝ウィスプが見つからなかった）
  const finalPool = pool.length ? pool : all.filter(w => w.id === 'wisp_begging');
  if (finalPool.length === 0) return null;
  const w = finalPool[Math.floor(rng() * finalPool.length)];
  return { ...w, uid: rng() };
}

/* ── 🎬 振り返り: 前後スナップショットの差分からアクション名を生成 ── */
function describeReplayDiff(prev, cur) {
  if (!prev) return '🏁 ゲーム開始';

  // ユニットを uid → unit のマップに（盤面＋ベンチ）
  const unitMap = (s) => {
    const m = new Map();
    [...s.board, ...s.bench].forEach(u => { if (u && !u.isAnvil && u.uid != null) m.set(u.uid, u); });
    return m;
  };
  const pm = unitMap(prev), cm = unitMap(cur);
  const added = [], removed = [];
  cm.forEach((u, uid) => { if (!pm.has(uid)) added.push(u); });
  pm.forEach((u, uid) => { if (!cm.has(uid)) removed.push(u); });

  const goldDiff = cur.gold - prev.gold;
  const labels = [];

  // ラウンド進行（最優先で単独表示）
  if (cur.round !== prev.round) return `📅 ラウンド ${cur.round} 開始`;
  if (cur.phase !== prev.phase) return cur.phase === 'drop' ? '📦 アイテムドロップ' : '▶ フェーズ再開';

  // オーグメント選択
  if (cur.augments.length > prev.augments.length) {
    const a = cur.augments[cur.augments.length - 1];
    return `${a.icon || '✨'} オーグメント選択: ${a.name}`;
  }

  // ★昇格（同idで星が上がったユニットが追加され、複数消えた）
  const merged = added.find(u => removed.some(r => r.id === u.id && r.star < u.star));
  if (merged) labels.push(`⭐ ${merged.jaName}が★${merged.star}に昇格`);

  // 購入（ゴールド減 ＋ ユニット追加）
  const bought = added.filter(u => !merged || u.uid !== merged.uid);
  if (goldDiff < 0 && bought.length > 0 && !merged) {
    labels.push(`🛒 ${bought.map(u => u.jaName).join('・')}を購入`);
  } else if (bought.length > 0 && !merged && goldDiff >= 0) {
    labels.push(`🎁 ${bought.map(u => u.jaName).join('・')}を獲得`);
  }

  // 売却（ユニット減 ＋ ゴールド増）
  const sold = removed.filter(u => !merged || u.id !== merged.id);
  if (sold.length > 0 && goldDiff > 0 && !merged) {
    labels.push(`💰 ${sold.map(u => u.jaName).join('・')}を売却`);
  }

  // アイテム装備（同一ユニットの items 数が増えた）
  let equipped = null;
  cm.forEach((u, uid) => {
    const p = pm.get(uid);
    if (p && (u.items || []).length > (p.items || []).length) {
      const newIt = (u.items || [])[(u.items || []).length - 1];
      equipped = `🔧 ${u.jaName}に${newIt?.jaName || newIt?.name || 'アイテム'}を装備`;
    }
  });
  if (equipped) labels.push(equipped);

  // アイテム獲得/消費
  if (cur.inventory.length > prev.inventory.length) labels.push('📦 アイテム獲得');
  else if (cur.inventory.length < prev.inventory.length && !equipped) labels.push('🧰 アイテム使用');

  // 経験値購入 / レベルアップ
  if (cur.level > prev.level) labels.push(`📈 レベル${cur.level}に到達`);
  else if (cur.xp > prev.xp && goldDiff < 0 && added.length === 0) labels.push('📖 経験値購入');

  // リロール（ショップ内容が変化 ＋ 購入以外 ＋ G-2または無料リロール消費）
  const shopChanged = JSON.stringify(cur.shop.map(s => s && s.uid)) !== JSON.stringify(prev.shop.map(s => s && s.uid));
  if (shopChanged && added.length === 0 && (goldDiff === -2 || cur.freeRerolls < prev.freeRerolls)) {
    labels.push(cur.freeRerolls < prev.freeRerolls ? '🎲 リロール（無料）' : '🎲 リロール');
  }

  // 配置変更（構成同じで位置だけ違う）
  if (labels.length === 0 && added.length === 0 && removed.length === 0) {
    const posChanged = cur.board.some((u, i) => (u && u.uid) !== (prev.board[i] && prev.board[i].uid))
      || cur.bench.some((u, i) => (u && u.uid) !== (prev.bench[i] && prev.bench[i].uid));
    if (posChanged) labels.push('↔️ 配置変更');
  }

  // ゴールドのみ変化（利子・オーグメント効果など）
  if (labels.length === 0 && goldDiff !== 0) {
    labels.push(goldDiff > 0 ? `🪙 ${goldDiff}G獲得` : `🪙 ${-goldDiff}G消費`);
  }

  if (labels.length === 0) return null; // 表示すべき変化なし → コマとして記録しない
  return labels.join(' ／ ');
}

/* ── UIコンポーネント ── */
// 🌟 星は clip-path ではなく SVG polygon で描画する。
//    html2canvas（結果画像の保存）が clip-path 非対応で □ になってしまうため。見た目は同一。
const Stars = ({star}) => (
  <div style={{display:'flex', gap:2, justifyContent:'center', alignItems:'center'}}>
    {Array.from({length: star}).map((_, i) => (
      <svg key={i} width={10} height={10} viewBox="0 0 100 100" style={{flexShrink:0, filter:`drop-shadow(0 0 3px ${STAR_COLORS[star]})`}}>
        <polygon points="50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35" fill={STAR_COLORS[star]} />
      </svg>
    ))}
  </div>
);

const HexCell = ({ champ, size = 78, itemSize = 14, onDragStart, onDrop, onMouseEnter, onMouseLeave, onTouchStartDrag, dropType, dropIdx, isGolden, isAlpha, markColor }) => {
  const [over, setOver] = useState(false);
  return (
    <div
      data-drop-type={dropType || 'board'}
      data-drop-idx={dropIdx != null ? dropIdx : -1}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); onDrop && onDrop(e); }}
      style={{ width: size, height: size, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
    >
      {/* 🐉 アルファ リフトビースト：赤橙に光る枠＋右上の「α」バッジで強化されていることを示す */}
      {/* 🟣 markColor: 特定のマスの縁取り（例: ブラックソーン発動中の生贄マス）。アルファ等より優先して縁の色を変える */}
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', filter: markColor ? `drop-shadow(0 0 6px ${markColor})` : isAlpha ? 'drop-shadow(0 0 7px #ff5a3c) drop-shadow(0 0 3px #ffb347)' : isGolden ? 'drop-shadow(0 0 6px var(--gold))' : 'none' }} viewBox="0 0 78 78">
        <polygon points="39,2 76,20 76,58 39,76 2,58 2,20" fill={over ? 'rgba(26,159,255,.18)' : isAlpha ? 'rgba(255,90,60,.28)' : champ ? `${COST_COLORS[champ.cost]}33` : markColor ? `${markColor}22` : 'var(--bg-hex)'} stroke={over ? 'rgba(26,159,255,.9)' : markColor ? markColor : isAlpha ? '#ff5a3c' : isGolden ? 'var(--gold2)' : champ ? COST_COLORS[champ.cost] : 'var(--border)'} strokeWidth={markColor || isAlpha || isGolden ? 4 : champ ? 3 : 1} />
      </svg>
      {isAlpha && champ && (
        <div title="アルファ リフトビースト" style={{ position: 'absolute', top: 2, right: 2, zIndex: 3, width: 22, height: 22, borderRadius: '50%', background: 'linear-gradient(135deg,#ffb347,#ff3c28)', border: '2px solid #fff3e0', boxShadow: '0 0 8px #ff5a3c', color: '#fff', fontSize: 13, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', lineHeight: 1 }}>α</div>
      )}
      {champ && (
        <div
          draggable={!!onDragStart}
          onDragStart={(e) => { if (onMouseLeave) onMouseLeave(); if (onDragStart) onDragStart(e); }}
          onTouchStart={onTouchStartDrag ? (e) => { if (onMouseLeave) onMouseLeave(); onTouchStartDrag(e); } : undefined}
          onMouseEnter={(e) => onMouseEnter && onMouseEnter(e, champ)}
          onMouseLeave={onMouseLeave}
          className="hex-capture" onError={(e) => e.target.style.display='none'}
      data-img={champ.isAnvil ? champ.img : boardIcon(champ.id)}
          style={{ width: '90%', height: '90%', clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)', overflow: 'hidden', position: 'relative', zIndex: 1, cursor: onDragStart ? 'grab' : 'default' }}
        >
      <img className="hex-capture-img" src={champ.isAnvil ? champ.img : boardIcon(champ.id)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', top: itemSize > 15 ? 8 : 12, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: itemSize > 15 ? 1 : 2 }}>
            {(champ.items || []).map((it, idx) => (
              <img key={idx} src={getMetaTFTItemUrl(it)} style={{ width: itemSize, height: itemSize, border: `1px solid ${it?.type==='artifact' ? 'var(--red)' : (it?.type==='radiant' ? 'var(--gold2)' : 'rgba(255,255,255,0.5)')}`, borderRadius: itemSize > 15 ? 3 : 2, background: 'black' }} />
            ))}
          </div>
          <div className="hex-capture-shade" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(transparent 55%,rgba(0,0,0,.9))' }} />
          <div style={{ position: 'absolute', bottom: 6, left: 0, right: 0, display: 'flex', justifyContent: 'center' }}><Stars star={champ.star} /></div>
        </div>
      )}
    </div>
  );
};


/* ── 🎬 振り返り（感想戦）ビューア ── */
function ReplayViewer({ history, seed, onClose }) {
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const total = history.length;
  const frame = history[Math.min(idx, total - 1)] || null;

  // 自動再生
  useEffect(() => {
    if (!playing) return;
    const iv = setInterval(() => {
      setIdx(i => {
        if (i >= total - 1) { setPlaying(false); return i; }
        return i + 1;
      });
    }, 900 / speed);
    return () => clearInterval(iv);
  }, [playing, speed, total]);

  // キーボード操作（←/→/Space/Esc）
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); setPlaying(false); setIdx(i => Math.min(total - 1, i + 1)); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setPlaying(false); setIdx(i => Math.max(0, i - 1)); }
      else if (e.key === ' ') { e.preventDefault(); setPlaying(p => !p); }
      else if (e.key === 'Escape') { onClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [total, onClose]);

  if (!frame) return null;

  const cellStyle = (champ) => ({
    width: 34, height: 34, borderRadius: 6, background: 'rgba(13,21,37,0.5)', flexShrink: 0,
    border: `1px solid ${champ ? (champ.isAnvil ? (champ.color || 'var(--border)') : COST_COLORS[champ.cost]) : 'rgba(30,45,74,.4)'}`,
    display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden'
  });
  const renderMini = (champ, i) => (
    <div key={i} style={cellStyle(champ)}>
      {champ && (champ.isAnvil
        ? <img src={champ.img} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <React.Fragment>
            <img src={boardIcon(champ.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            <div style={{ position: 'absolute', top: 1, left: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
              {(champ.items || []).map((it, k) => (<img key={k} src={getMetaTFTItemUrl(it)} style={{ width: 7, height: 7, border: '1px solid white', borderRadius: 1 }} />))}
            </div>
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'scale(0.55)', transformOrigin: 'bottom' }}><Stars star={champ.star} /></div>
          </React.Fragment>)}
    </div>
  );
  const btn = (label, onClick, disabled = false, primary = false) => (
    <button onClick={onClick} disabled={disabled}
      style={{ padding: '9px 14px', borderRadius: 8, fontSize: 14, fontWeight: 900, fontFamily: 'Noto Sans JP',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1, transition: 'all 0.12s',
        color: primary ? '#08101a' : '#fff', background: primary ? 'var(--gold2)' : 'rgba(255,255,255,0.08)',
        border: `1px solid ${primary ? 'var(--gold2)' : 'var(--border)'}` }}>{label}</button>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9500, background: 'rgba(4,8,16,0.94)', backdropFilter: 'blur(6px)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '10px 12px', overflowY: 'auto', animation: 'fadeIn 0.25s ease' }}>

      {/* 🌟 画面中央に大きく表示するメインパネル */}
      <div style={{ width: 'min(1020px, 97vw)', maxHeight: '96vh', background: 'rgba(8,16,26,0.92)', border: '1px solid var(--border)', borderRadius: 16, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10, boxShadow: '0 24px 80px rgba(0,0,0,0.7)', overflowY: 'auto' }}>

        {/* ヘッダー：タイトル＋閉じる */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
          <div style={{ fontFamily: 'Orbitron', fontSize: 16, fontWeight: 900, color: '#fff', letterSpacing: 3 }}>🎬 振り返り <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', letterSpacing: 1 }}>SEED: {seed}</span></div>
          <button onClick={onClose} style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(220,53,69,0.7)', border: '1px solid var(--red)', color: '#fff', fontWeight: 900, fontSize: 13, cursor: 'pointer' }}>✕ 閉じる (Esc)</button>
        </div>

        {/* アクションラベル＋ステータス */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
          <div style={{ fontSize: 15.5, fontWeight: 900, color: 'var(--gold2)', minHeight: 22 }}>{frame.label}</div>
          <div style={{ fontFamily: 'Orbitron', fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>{idx + 1} / {total}</div>
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
          <span>📅 {frame.round}</span>
          <span style={{ color: 'var(--gold2)' }}>🪙 {frame.gold}G</span>
          <span>Lv.{frame.level} <span style={{ color: 'rgba(255,255,255,0.5)' }}>(XP {frame.xp})</span></span>
          {frame.freeRerolls > 0 && <span style={{ color: '#7fd0ff' }}>🎟️ 無料リロール×{frame.freeRerolls}</span>}
          {frame.augments.length > 0 && (
            <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {frame.augments.map((a, i) => {
                const meta = getAugmentMetaByName(a.name);
                return (
                  <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: TIER_COLORS[a.tier], fontSize: 11.5 }}>
                    {meta && meta.imgName
                      ? <img src={getAugmentIconUrl(meta)} onError={e=>augImgErr(e,meta)} style={{ width: 18, height: 18, borderRadius: 4, border: '1px solid rgba(148,163,184,0.5)', background: '#0b1622' }} />
                      : (a.icon || '✨')}
                    {a.name}
                  </span>
                );
              })}
            </span>
          )}
        </div>

        {/* 🌟 ゲーム画面と同じ配置：左にアイテム縦列、中央に盤面→ベンチ→ショップ */}
        <div style={{ display: 'flex', gap: 16, justifyContent: 'center', alignItems: 'flex-start', flexShrink: 0 }}>

          {/* 左：アイテム縦列 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'rgba(0,0,0,0.35)', padding: '10px 8px', borderRadius: 10, border: '1px solid rgba(30,45,74,0.5)', alignItems: 'center', minWidth: 48, alignSelf: 'stretch' }}>
            <div style={{ fontSize: 9, color: 'var(--gold)', fontFamily: 'Orbitron', letterSpacing: 1 }}>ITEMS</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'center', flex: 1, flexWrap: 'wrap', justifyContent: 'flex-start', maxHeight: 340 }}>
              {frame.inventory.length > 0 ? frame.inventory.map((it, i) => (
                <div key={i} style={{ width: 28, height: 28, background: '#1e293b', borderRadius: 4, border: '1px solid var(--border)', overflow: 'hidden', flexShrink: 0, position: 'relative' }}>
                  {it?.name ? <img src={getMetaTFTItemUrl(it)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 12, display:'flex', alignItems:'center', justifyContent:'center', height:'100%' }}>{it?.icon}</span>}
                  {isConsumable(it,'REMOVER') && (it.count || 1) > 1 && (
                    <div style={{ position: 'absolute', top: -1, left: -1, background: 'var(--blue)', color: 'white', fontSize: 8, fontWeight: 900, width: 12, height: 12, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{it.count}</div>
                  )}
                </div>
              )) : <div style={{ fontSize: 10, color: 'var(--textdim)', writingMode: 'vertical-rl', padding: '6px 0' }}>なし</div>}
            </div>
          </div>

          {/* 中央：盤面 → ベンチ → ショップ */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            {/* 盤面（大きく） */}
            <div>
              {[0, 1, 2, 3].map(row => (
                <div key={row} style={{ display: 'flex', gap: 2, marginLeft: row % 2 === 1 ? 29 : 0 }}>
                  {[0, 1, 2, 3, 4, 5, 6].map(col => <HexCell key={row * 7 + col} champ={frame.board[row * 7 + col]} size={58} />)}
                </div>
              ))}
            </div>

            {/* ベンチ */}
            <div style={{ background: 'rgba(0,0,0,0.35)', padding: '6px 12px', borderRadius: 10, border: '1px solid rgba(30,45,74,0.5)' }}>
              <div style={{ fontSize: 9, color: 'var(--textdim)', fontFamily: 'Orbitron', letterSpacing: 1, textAlign: 'center', marginBottom: 4 }}>BENCH</div>
              <div style={{ display: 'flex', gap: 5 }}>{frame.bench.map(renderMini)}</div>
            </div>

            {/* ショップ */}
            <div style={{ background: 'rgba(0,0,0,0.35)', padding: '6px 12px', borderRadius: 10, border: '1px solid rgba(30,45,74,0.5)' }}>
              <div style={{ fontSize: 9, color: 'var(--blue)', fontFamily: 'Orbitron', letterSpacing: 1, textAlign: 'center', marginBottom: 4 }}>SHOP</div>
              <div style={{ display: 'flex', gap: 5 }}>{frame.shop.map(renderMini)}</div>
            </div>
          </div>
        </div>

        {/* コントロール */}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', flexShrink: 0, marginTop: 2 }}>
          {btn('|◀', () => { setPlaying(false); setIdx(0); }, idx === 0)}
          {btn('◀ 前', () => { setPlaying(false); setIdx(i => Math.max(0, i - 1)); }, idx === 0)}
          {btn(playing ? '⏸ 停止' : '▶ 再生', () => setPlaying(p => !p), idx >= total - 1 && !playing, true)}
          {btn('次 ▶', () => { setPlaying(false); setIdx(i => Math.min(total - 1, i + 1)); }, idx >= total - 1)}
          {btn('▶|', () => { setPlaying(false); setIdx(total - 1); }, idx >= total - 1)}
          <select value={speed} onChange={e => setSpeed(Number(e.target.value))}
            style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(15,23,42,0.9)', color: '#fff', border: '1px solid var(--border)', fontSize: 12.5, fontFamily: 'Noto Sans JP', cursor: 'pointer' }}>
            <option value={0.5}>0.5倍速</option>
            <option value={1}>1倍速</option>
            <option value={2}>2倍速</option>
            <option value={4}>4倍速</option>
          </select>
        </div>

        {/* シークバー */}
        <input type="range" min={0} max={Math.max(0, total - 1)} value={idx}
          onChange={e => { setPlaying(false); setIdx(Number(e.target.value)); }}
          style={{ width: '100%', accentColor: 'var(--gold2)', cursor: 'pointer', flexShrink: 0 }} />
        <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.4)', textAlign: 'center', flexShrink: 0 }}>← / → キーでコマ送り、スペースで再生/停止</div>
      </div>
    </div>
  );
}

/* ── 👤 アカウント連携画面 ── */
function AccountScreen({ account, onChangeAccount, onBack }) {
  const [riotInput, setRiotInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const admin = isAdminAccount(account);

  const doLinkRiot = async () => {
    setBusy(true); setErr(null);
    try {
      const riot = await linkRiotAccount(riotInput);
      onChangeAccount({ ...(account || {}), riot });
      setRiotInput('');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const card = { background: 'rgba(8,16,26,0.85)', border: '1px solid var(--border)', borderRadius: 14, padding: 18, width: 'min(560px, 94vw)' };
  const secT = { fontSize: 13, fontWeight: 900, color: 'var(--gold2)', marginBottom: 10 };

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16, overflowY: 'auto',
      backgroundImage: homeBg(0.75),
      backgroundSize: HOME_BG_SIZE, backgroundPosition: HOME_BG_POS, animation: 'fadeIn 0.4s ease' }}>
      <div style={{ fontFamily: 'Orbitron', fontSize: 'clamp(18px,4vw,28px)', fontWeight: 900, color: '#fff', letterSpacing: 4, textShadow: '0 0 10px rgba(0,0,0,0.9), 0 0 18px var(--gold)' }}>
        👤 アカウント連携 {admin && <span style={{ fontSize: 13, color: '#ffd76e', letterSpacing: 1 }}>🛡️ 管理者</span>}
      </div>

      {/* 連携の成立状態（RiotとDiscordの両方が必要） */}
      <div style={{ width: 'min(560px, 94vw)', padding: '10px 14px', borderRadius: 10, fontSize: 12.5, fontWeight: 900, textAlign: 'center',
        background: accountComplete(account) ? 'rgba(22,74,42,0.7)' : 'rgba(94,74,22,0.6)',
        border: `1px solid ${accountComplete(account) ? '#2fbf71' : 'var(--gold2)'}`,
        color: accountComplete(account) ? '#8fe0a8' : '#ffe08a' }}>
        {accountComplete(account)
          ? '✅ 連携成立（記録にあなたの名前・ランク・アイコンが付きます）'
          : '⚠ Riot ID と Discord の両方を連携すると成立します'}
      </div>

      {/* Riot ID */}
      <div style={card}>
        <div style={secT}>🎮 Riot ID（サモナーネーム:例 〇〇#oooo）</div>
        {account && account.riot ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontSize: 16, fontWeight: 900, color: '#fff' }}>{account.riot.riotId}</div>
              <div style={{ fontSize: 12.5, color: account.riot.tier ? 'var(--gold2)' : 'rgba(255,255,255,0.5)', marginTop: 3, fontWeight: 700 }}>
                {account.riot.tier ? `${RANK_JA[account.riot.tier] || account.riot.tier} ${account.riot.tier === 'MASTER' || account.riot.tier === 'GRANDMASTER' || account.riot.tier === 'CHALLENGER' ? '' : account.riot.rank || ''} ${account.riot.lp != null ? account.riot.lp + 'LP' : ''}` : 'ランクデータなし'}
              </div>
            </div>
            <button onClick={() => onChangeAccount({ ...(account || {}), riot: null })}
              style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(220,53,69,0.5)', border: '1px solid var(--red)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>連携解除</button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input value={riotInput} onChange={e => setRiotInput(e.target.value)} placeholder="例: ○○○#○○"
              onKeyDown={e => { if (e.key === 'Enter' && !busy) doLinkRiot(); }}
              style={{ flex: 1, minWidth: 200, padding: '10px 12px', borderRadius: 8, background: 'rgba(15,23,42,0.9)', color: '#fff', border: '1px solid var(--border)', fontSize: 13.5, fontFamily: 'Noto Sans JP' }} />
            <button onClick={doLinkRiot} disabled={busy}
              style={{ padding: '10px 18px', borderRadius: 8, background: 'var(--blue)', border: '1px solid var(--blue)', color: '#fff', fontSize: 13, fontWeight: 900, cursor: 'pointer', opacity: busy ? 0.5 : 1 }}>
              {busy ? '確認中…' : '連携する'}
            </button>
          </div>
        )}
      </div>

      {/* Discord */}
      <div style={card}>
        <div style={secT}>💬 Discord</div>
        {account && account.discord ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {account.discord.avatarUrl && <img src={account.discord.avatarUrl} style={{ width: 44, height: 44, borderRadius: '50%', border: '2px solid var(--blue)' }} />}
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 15, fontWeight: 900, color: '#fff' }}>{account.discord.username}</div>
              <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.45)', marginTop: 2 }}>ID: {account.discord.id}（管理者登録用にコピーできます）</div>
            </div>
            <button onClick={() => onChangeAccount({ ...(account || {}), discord: null })}
              style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(220,53,69,0.5)', border: '1px solid var(--red)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>連携解除</button>
          </div>
        ) : (
          <button onClick={startDiscordLink}
            style={{ padding: '11px 20px', borderRadius: 9, background: '#5865F2', border: '1px solid #5865F2', color: '#fff', fontSize: 13.5, fontWeight: 900, cursor: 'pointer' }}>
            Discord でログインして連携
          </button>
        )}
      </div>

      {err && <div style={{ color: '#ff9f9f', fontSize: 12.5, fontWeight: 700, background: 'rgba(94,22,22,0.6)', border: '1px solid var(--red)', borderRadius: 9, padding: '9px 14px', width: 'min(560px, 94vw)' }}>⚠ {err}</div>}

      <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11, width: 'min(560px, 94vw)', lineHeight: 1.7 }}>
        連携情報はこのブラウザに保存され、「みんなの結果」を見る際の記録に名前・ランク・アイコンが付きます。チャレンジャーのプレイヤーの記録は、みんなの結果で「○○さんの盤面」として公開されます。
      </div>

      <button onClick={onBack} className="menu-btn" style={{ width: 220, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)', fontWeight: 900 }}>メニューに戻る</button>
    </div>
  );
}

/* ── 📊 シード統計ドロワー（結果画面の右から出る） ── */
function SeedStatsDrawer({ seed, open, onClose }) {
  // 🌗 テーマ追従パレット（body.dark の有無で切替。開くたびに評価される）
  const isDark = typeof document !== 'undefined' && document.body.classList.contains('dark');
  const C = isDark
    ? { bg: 'rgba(11,19,32,0.99)',   text: '#fff',    dim: '#7d8aa5',                row: '#1c2a44',            input: '#101c33',            line: '#2a3a55',                deep: '#0b1320' }
    : { bg: 'rgba(248,250,252,0.99)', text: '#1e293b', dim: '#64748b',                row: '#eef2f7',            input: '#ffffff',            line: '#cbd5e1',                deep: '#e2e8f0' };
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState([]);
  const [sharedMode, setSharedMode] = useState(false);
  const [errMsg, setErrMsg] = useState(null);
  const [featured, setFeatured] = useState({ riotIds: [], discordIds: [] }); // ⭐ Firestore側の注目プレイヤーリスト
  const [boardView, setBoardView] = useState(null); // 🏆 盤面モーダルで表示中の記録
  const [replayView, setReplayView] = useState(null); // 🎬 振り返り再生中の記録 { frames, seed }
  // 記録は {name, tier} しか持たないため、名前からオーグメント本体（imgName）を引く
  const augMetaByName = (name) => {
    for (const t of ['silver', 'gold', 'prismatic']) {
      const f = ((typeof AUGMENTS_DATA !== 'undefined' && AUGMENTS_DATA[t]) || []).find(a => a.name === name);
      if (f) return f;
    }
    return null;
  };
  const augIconEl = (name, size = 22) => {
    const meta = augMetaByName(name);
    return (meta && meta.imgName)
      ? <img src={getAugmentIconUrl(meta)} onError={e=>augImgErr(e,meta)} style={{ width: size, height: size, borderRadius: 4, border: '1px solid rgba(148,163,184,0.5)', background: '#0b1622', flexShrink: 0, zIndex: 1 }} />
      : <span style={{ fontSize: size * 0.6, flexShrink: 0, zIndex: 1 }}>✨</span>;
  };
  const [rankFilter, setRankFilter] = useState('ALL'); // 📶 ランクフィルター（○○以上）
  const TIER_ORDER = ['IRON','BRONZE','SILVER','GOLD','PLATINUM','EMERALD','DIAMOND','MASTER','GRANDMASTER','CHALLENGER'];
  const [playerName, setPlayerName] = useState(getStatsPlayerName());
  const [openTopIdx, setOpenTopIdx] = useState(null); // 🏆 展開中のチャレンジャー盤面

  const load = async () => {
    setLoading(true); setErrMsg(null);
    try {
      const [res, meta] = await Promise.all([fetchSeedRecords(seed), fetchSimMeta()]);
      setRecords(res.records || []);
      setSharedMode(!!res.shared);
      setFeatured(meta.featured);
      if (res.error) setErrMsg(res.error);
    } catch (e) {
      setErrMsg(e.message);  // どんな例外でも「読み込み中…」で固まらないようにする
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (open) load(); }, [open, seed]);

  // 集計
  const agg = useMemo(() => {
    // 設定変更ありの記録は「seed~設定ハッシュ」で別集計されるため、ov付きは正規記録として集計する。
    // ovを持たない旧チート記録（設定情報なし）だけは従来通り除外。
    let recs = records.filter(r => !r.cheat || r.ov);
    // 📶 ランクフィルター：指定ランク以上の連携済みプレイヤーの記録だけ集計
    if (rankFilter !== 'ALL') {
      const min = TIER_ORDER.indexOf(rankFilter);
      recs = recs.filter(r => r.player && r.player.tier && TIER_ORDER.indexOf(r.player.tier) >= min);
    }
    const n = recs.length;
    const augMap = new Map(), boardMap = new Map(), benchMap = new Map(), itemMap = new Map();
    const bump = (map, key, meta) => { const cur = map.get(key) || { count: 0, ...meta }; cur.count++; map.set(key, cur); };
    recs.forEach(r => {
      const d = r.data || {};
      // 1記録につき同一要素は1回だけカウント（率＝その要素が出た試合の割合）
      new Set((d.augments || []).map(a => a.name + '\u0001' + (a.tier || ''))).forEach(k => {
        const [name, tier] = k.split('\u0001'); bump(augMap, name, { name, tier });
      });
      new Set((d.board || []).map(u => u.id + '\u0001' + u.star + '\u0001' + u.jaName)).forEach(k => {
        const [id, star, jaName] = k.split('\u0001'); bump(boardMap, id + '_' + star, { id, star: Number(star), jaName });
      });
      new Set((d.bench || []).map(u => u.id + '\u0001' + u.star + '\u0001' + u.jaName)).forEach(k => {
        const [id, star, jaName] = k.split('\u0001'); bump(benchMap, id + '_' + star, { id, star: Number(star), jaName });
      });
      // 新形式(id)と旧形式(英名)が混在しても同じアイテムとして数えるよう、idに寄せて集計する
      new Set((d.items || []).map(x => itemStatKey(x))).forEach(key => bump(itemMap, key, { name: key }));
    });
    const sorted = (m) => [...m.values()].sort((a, b) => b.count - a.count);
    // 🏆 チャレンジャー＋注目プレイヤーの記録（盤面をそのまま閲覧できる）
    //    並び順: チャレンジャー（LP降順）→ 注目プレイヤー（新しい順）
    const topRecs = recs
      .filter(r => r.player && (r.player.tier === 'CHALLENGER' || isFeaturedPlayer(r.player, featured)))
      .sort((a, b) => {
        const ac = a.player.tier === 'CHALLENGER', bc = b.player.tier === 'CHALLENGER';
        if (ac !== bc) return ac ? -1 : 1;
        if (ac && bc) return (b.player.lp || 0) - (a.player.lp || 0);
        return (b.ts || 0) - (a.ts || 0);
      });
    return { n, cheatCount: records.filter(r => r.cheat && !r.ov).length,
      augs: sorted(augMap), board: sorted(boardMap), bench: sorted(benchMap), items: sorted(itemMap), topRecs };
  }, [records, featured, rankFilter]);

  const pct = (c) => agg.n ? Math.round((c / agg.n) * 100) : 0;
  const champById = (id) => (typeof CHAMPS !== 'undefined' ? CHAMPS : []).find(c => c.id === id);
  const barRow = (key, iconEl, labelEl, count) => (
    <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px', borderRadius: 7, background: C.row, position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pct(count) + '%', background: 'rgba(212,175,55,0.14)', pointerEvents: 'none' }} />
      {iconEl}
      <div style={{ flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: 700, color: C.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', zIndex: 1 }}>{labelEl}</div>
      <div style={{ fontSize: 11.5, fontWeight: 900, color: 'var(--gold2)', zIndex: 1, flexShrink: 0 }}>{pct(count)}%</div>
      <div style={{ fontSize: 9.5, color: C.dim, zIndex: 1, flexShrink: 0 }}>({count}/{agg.n})</div>
    </div>
  );
  const secTitle = (t) => (<div style={{ fontSize: 11, fontWeight: 900, color: 'var(--gold2)', letterSpacing: 1, margin: '12px 0 6px', borderBottom: '1px solid rgba(148,163,184,0.3)', paddingBottom: 4 }}>{t}</div>);
  const starsTxt = (star) => '★'.repeat(star);

  return (
    <React.Fragment>
    {/* 🎬 振り返り（ドロワーより手前に表示） */}
    {replayView && (
      <div style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
        <ReplayViewer history={replayView.frames} seed={replayView.seed} onClose={() => setReplayView(null)} />
      </div>
    )}
    <div style={{ position: 'fixed', top: 0, right: 0, height: '100vh', width: 'min(400px, 94vw)', zIndex: 9600,
      background: C.bg, borderLeft: '1px solid var(--border)', boxShadow: '-12px 0 40px rgba(0,0,0,0.6)',
      transform: open ? 'translateX(0)' : 'translateX(105%)', transition: 'transform 0.3s cubic-bezier(0.4,0,0.2,1)',
      display: 'flex', flexDirection: 'column' }}>

      {/* ヘッダー */}
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexShrink: 0 }}>
        <div>
          <div style={{ fontFamily: 'Orbitron', fontSize: 14, fontWeight: 900, color: C.text, letterSpacing: 2 }}>📊 みんなの盤面</div>
          <div style={{ fontSize: 10, color: C.dim, marginTop: 2 }}>SEED: {String(seed).split('~')[0]}{String(seed).includes('~') ? <span style={{ color: 'var(--gold2)', fontWeight: 900 }}> ⚙️設定変更あり</span> : null} ・ {sharedMode ? '🌐 共有データ' : '💾 このブラウザの記録のみ'}</div>
        </div>
        <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 7, background: 'rgba(220,53,69,0.6)', border: '1px solid var(--red)', color: C.text, fontWeight: 900, fontSize: 14, cursor: 'pointer', flexShrink: 0 }}>✕</button>
      </div>

      {/* ツールバー */}
      <div style={{ padding: '10px 16px', borderBottom: '1px solid rgba(148,163,184,0.25)', display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 10.5, color: C.dim, flexShrink: 0 }}>プレイヤー名:</span>
          <input value={playerName} placeholder="名無し"
            onChange={e => { setPlayerName(e.target.value); setStatsPlayerName(e.target.value); }}
            style={{ flex: 1, minWidth: 0, padding: '6px 9px', borderRadius: 7, background: C.input, color: C.text, border: '1px solid var(--border)', fontSize: 11.5, fontFamily: 'Noto Sans JP' }} />
          <button onClick={load} disabled={loading} style={{ padding: '6px 10px', borderRadius: 7, background: 'rgba(0,102,204,0.5)', border: '1px solid var(--blue)', color: C.text, fontSize: 11, fontWeight: 700, cursor: 'pointer', flexShrink: 0, opacity: loading ? 0.5 : 1 }}>🔄 更新</button>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 10.5, color: C.dim, flexShrink: 0 }}>📶 ランク:</span>
          <select value={rankFilter} onChange={e => setRankFilter(e.target.value)}
            style={{ flex: 1, minWidth: 0, padding: '6px 9px', borderRadius: 7, background: C.input, color: C.text, border: '1px solid var(--border)', fontSize: 11.5, fontFamily: 'Noto Sans JP', cursor: 'pointer' }}>
            <option value="ALL">全て（連携なし含む）</option>
            {TIER_ORDER.map(t => (<option key={t} value={t}>{RANK_JA[t] || t} 以上</option>))}
          </select>
        </div>
        <div style={{ fontSize: 10, color: C.dim }}>
          {String(seed).includes('~')
            ? '⚙️ このシードは設定変更ありのゲームです。同じ設定でプレイした記録だけを集計しています'
            : '※ 設定を変更したゲームは「同じ設定同士」の別枠で集計されます'}
          {agg.cheatCount > 0 ? `（旧形式のチート記録 ${agg.cheatCount} 件は除外中）` : ''}
        </div>
      </div>

      {/* 本文 */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '10px 16px 20px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', color: C.dim, fontSize: 12, padding: 30 }}>読み込み中…</div>
        ) : agg.n === 0 ? (
          <div style={{ textAlign: 'center', color: C.dim, fontSize: 12, padding: 30, lineHeight: 1.8 }}>
            このシードの記録はまだありません。<br />ゲームを最後までプレイすると自動で記録されます。
          </div>
        ) : (
          <React.Fragment>
            <div style={{ fontSize: 12, fontWeight: 900, color: C.text, textAlign: 'center', padding: '8px 0', background: 'rgba(212,175,55,0.12)', borderRadius: 8, border: '1px solid rgba(212,175,55,0.4)' }}>
              🎮 {agg.n} 回のプレイデータ
            </div>
            {errMsg && <div style={{ fontSize: 10, color: '#ff9f43', marginTop: 6 }}>⚠ 共有データの取得に失敗（ローカル表示中）: {errMsg}</div>}

            <React.Fragment>
                {secTitle('🏆 チャレンジャー・注目選手')}
                {agg.topRecs.length === 0 && (
                  <div style={{ fontSize: 11, color: C.dim, padding: '4px 2px' }}>
                    このシードにはまだチャレンジャー・注目選手の記録がありません
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {agg.topRecs.map((r, ti) => {
                    const p = r.player;
                    const isOpen = openTopIdx === ti;
                    return (
                      <div key={ti} style={{ border: `1px solid ${isOpen ? 'var(--gold2)' : C.line}`, borderRadius: 9, overflow: 'hidden' }}>
                        <div onClick={() => setOpenTopIdx(isOpen ? null : ti)}
                          style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', cursor: 'pointer', background: 'rgba(212,175,55,0.10)' }}>
                          {p.discordAvatar
                            ? <img src={p.discordAvatar} style={{ width: 26, height: 26, borderRadius: '50%', border: '1px solid var(--gold2)', flexShrink: 0 }} />
                            : <span style={{ fontSize: 15 }}>🏆</span>}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 900, color: C.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || r.user} の盤面</div>
                            <div style={{ fontSize: 9.5, color: 'var(--gold2)', fontWeight: 700 }}>
                            {p.tier === 'CHALLENGER'
                              ? `チャレンジャー ${p.lp != null ? p.lp + 'LP' : ''}`
                              : p.tier
                                ? `⭐注目 ・ ${RANK_JA[p.tier] || p.tier} ${['MASTER','GRANDMASTER','CHALLENGER'].includes(p.tier) ? '' : (p.rank || '')} ${p.lp != null ? p.lp + 'LP' : ''}`
                                : '⭐注目プレイヤー'}
                            {(r.cheat && !r.ov) ? ' ・チート使用' : ''}
                          </div>
                          </div>
                          <span style={{ fontSize: 11, color: C.dim, flexShrink: 0 }}>{isOpen ? '▲ 閉じる' : '▼ 見る'}</span>
                        </div>
                        {isOpen && (
                          <div style={{ padding: '10px 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, background: C.deep }}>
                            {/* 最終レベル・ゴールド（結果画面と同じ情報） */}
                            {(r.data.level != null || r.data.gold != null) && (
                              <div style={{ display: 'flex', gap: 10, fontSize: 11, fontWeight: 900 }}>
                                {r.data.level != null && <span style={{ color: '#7fd0ff' }}>最終 LV {r.data.level}</span>}
                                {r.data.gold != null && <span style={{ color: 'var(--gold2)' }}>🪙 {r.data.gold}G</span>}
                              </div>
                            )}
                            {/* 🎬 振り返り（手順が記録されている場合のみ） */}
                            {(r.replay || []).length > 0 && (
                              <button onClick={() => setReplayView({ frames: unpackReplayHistory(r.replay), seed: r.seed })}
                                style={{ padding: '7px 16px', borderRadius: 8, fontSize: 12, fontWeight: 900, cursor: 'pointer',
                                  color: 'white', background: 'var(--gold2)', border: '1px solid var(--gold2)' }}>
                                🎬 振り返りを見る（{r.replay.length}コマ）
                              </button>
                            )}
                            {/* 盤面（座標＋装備付き記録から結果画面と同じ見た目で再現） */}
                            <div>
                              {[0, 1, 2, 3].map(row => (
                                <div key={row} style={{ display: 'flex', gap: 1, marginLeft: row % 2 === 1 ? 24 : 0 }}>
                                  {[0, 1, 2, 3, 4, 5, 6].map(col => {
                                    const u = (r.data.board || []).find(x => x.pos === row * 7 + col);
                                    const c = u ? champById(u.id) : null;
                                    const champ = c ? { ...c, star: u.star, items: (u.itemNames || []).map(hydrateItemByName) } : null;
                                    return <HexCell key={col} champ={champ} size={48} itemSize={12} />;
                                  })}
                                </div>
                              ))}
                            </div>
                            {/* ベンチ */}
                            {(r.data.bench || []).length > 0 && (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                                <div style={{ fontSize: 8.5, color: C.dim, fontFamily: 'Orbitron', letterSpacing: 1 }}>BENCH</div>
                                <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'center' }}>
                                  {r.data.bench.map((u, k) => {
                                    const c = champById(u.id);
                                    return c && (
                                      <div key={k} style={{ width: 30, height: 30, borderRadius: 5, overflow: 'hidden', position: 'relative', border: `1px solid ${COST_COLORS[c.cost]}`, background: '#0b1622', flexShrink: 0 }} title={u.jaName}>
                                        <img src={boardIcon(c.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                        <div style={{ position: 'absolute', bottom: -1, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'scale(0.5)', transformOrigin: 'bottom' }}><Stars star={u.star} /></div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                            {/* アイテム欄（手持ち） */}
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                              <div style={{ fontSize: 8.5, color: C.dim, fontFamily: 'Orbitron', letterSpacing: 1 }}>ITEMS</div>
                              <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'center' }}>
                                {(r.data.inventoryNames || []).length > 0 ? r.data.inventoryNames.map((n, k) => (
                                  <img key={k} src={getMetaTFTItemUrl(n)} title={resolveItemJa(n)} style={{ width: 22, height: 22, borderRadius: 4, border: '1px solid var(--gold)', background: '#1e293b', flexShrink: 0 }} />
                                )) : <span style={{ fontSize: 9.5, color: C.dim }}>{r.data.inventoryNames ? 'なし' : '（この記録には未保存）'}</span>}
                              </div>
                            </div>
                            {(r.data.augments || []).length > 0 && (
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                                {r.data.augments.map((a, k) => (
                                  <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, padding: '2px 7px 2px 3px', borderRadius: 10, background: C.input, border: '1px solid rgba(148,163,184,0.4)', color: (typeof TIER_COLORS !== 'undefined' && TIER_COLORS[a.tier]) || '#fff' }}>
                                    {augIconEl(a.name, 18)}{a.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </React.Fragment>

            {secTitle('✨ オーグメント取得率')}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {agg.augs.length === 0 ? <span style={{ fontSize: 11, color: C.dim }}>データなし</span> :
                agg.augs.map(a => barRow('aug_' + a.name,
                  augIconEl(a.name, 24),
                  <span style={{ color: (typeof TIER_COLORS !== 'undefined' && TIER_COLORS[a.tier]) || '#fff' }}>{a.name}</span>,
                  a.count))}
            </div>

            {secTitle('♟️ 盤面チャンピオン率（★別）')}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {agg.board.length === 0 ? <span style={{ fontSize: 11, color: C.dim }}>データなし</span> :
                agg.board.map(u => {
                  const c = champById(u.id); return c && barRow('b_' + u.id + '_' + u.star,
                    <img src={boardIcon(c.id)} style={{ width: 24, height: 24, borderRadius: 5, border: `1px solid ${COST_COLORS[c.cost]}`, objectFit: 'cover', flexShrink: 0, zIndex: 1, background: '#1e293b' }} />,
                    <span>{u.jaName} <span style={{ color: STAR_COLORS[u.star] || '#fff' }}>{starsTxt(u.star)}</span></span>,
                    u.count);
                })}
            </div>

            {secTitle('🪑 ベンチのコマ（★別）')}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {agg.bench.length === 0 ? <span style={{ fontSize: 11, color: C.dim }}>データなし</span> :
                agg.bench.map(u => {
                  const c = champById(u.id); return c && barRow('be_' + u.id + '_' + u.star,
                    <img src={boardIcon(c.id)} style={{ width: 24, height: 24, borderRadius: 5, border: `1px solid ${COST_COLORS[c.cost]}`, objectFit: 'cover', flexShrink: 0, zIndex: 1, background: '#1e293b' }} />,
                    <span>{u.jaName} <span style={{ color: STAR_COLORS[u.star] || '#fff' }}>{starsTxt(u.star)}</span></span>,
                    u.count);
                })}
            </div>

            {secTitle('🗡️ 盤面の完成アイテム')}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {agg.items.length === 0 ? <span style={{ fontSize: 11, color: C.dim }}>データなし</span> :
                agg.items.map(it => barRow('it_' + it.name,
                  <img src={getMetaTFTItemUrl(it.name)} style={{ width: 24, height: 24, borderRadius: 5, border: '1px solid var(--gold)', flexShrink: 0, zIndex: 1, background: '#1e293b' }} />,
                  <span>{resolveItemJa(it.name)}</span>,
                  it.count))}
            </div>
          </React.Fragment>
        )}
      </div>
    </div>
    </React.Fragment>
  );
}

const ChampionTooltip = ({ data }) => {
  if (!data) return null;
  const { champ, x, y, isRight } = data;
  const isBottom = y > window.innerHeight / 2;
  return (
    <div style={{ position:'fixed', top:isBottom?'auto':Math.max(10,y-20), bottom:isBottom?Math.max(10,window.innerHeight-y-70):'auto', left:isRight?'auto':x+80, right:isRight?window.innerWidth-x+10:'auto', zIndex:5000, width:260, background:'var(--bg1)', color:'var(--text-main)', border:`3px solid ${COST_COLORS[champ.cost]}`, borderRadius:4, overflow:'hidden', fontFamily:'Noto Sans JP', fontSize:12, boxShadow:'0 8px 24px rgba(0,0,0,0.3)', pointerEvents:'none', animation:'fadeIn 0.2s ease' }}>
      <div style={{ position:'relative', height:140 }}>
        <img src={champIcon(champ.id)} style={{ width:'100%', height:'100%', objectFit:'cover', objectPosition:'top' }} />
        <div style={{ position:'absolute', inset:0, background:'linear-gradient(to right, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.2) 100%)' }} />
        <div style={{ position:'absolute', inset:0, background:'linear-gradient(to top, rgba(0,0,0,1) 0%, transparent 80%)' }} />
        <div style={{ position:'absolute', top:10, left:10 }}><div style={{ color:'var(--text-inv)', fontSize:18, fontWeight:900, textShadow:'1px 1px 2px #000' }}>{champ.jaName}</div></div>
<div style={{ position:'absolute', bottom:10, left:10, display:'flex', flexDirection:'column', gap:4 }}>
    {(() => {
      let displayTraits = [...champ.traits];
      if (champ.traits.includes('missfortuneuniquetrait')) displayTraits.push(champ.selectedMode || 'unselected');
      return displayTraits.map(t => (
        <div key={t} style={{ display:'flex', alignItems:'center', gap:6 }}>
          <img src={getTraitIconUrl(t)} style={{ width:14, height:14, filter: t==='unselected'?'grayscale(1) opacity(0.5)':'brightness(0) invert(1)' }} onError={(e)=>{if(t==='unselected')e.target.src="https://cdn.metatft.com/file/metatft/traits/unknown.png";else e.target.style.display='none';}}/>
          <span style={{ color: t==='unselected'?'var(--textdim)':'var(--text-inv)', fontWeight:700, fontSize:11, textShadow:'1px 1px 2px #000' }}>{getTraitJaName(t)}</span>
        </div>
      ));
    })()}
  </div>
        <div style={{ position:'absolute', bottom:0, right:0, background:'var(--bg-panel)', color:COST_COLORS[champ.cost], borderTopLeftRadius:6, borderTop:`3px solid ${COST_COLORS[champ.cost]}`, borderLeft:`3px solid ${COST_COLORS[champ.cost]}`, padding:'2px 10px', fontWeight:900, fontSize:13, display:'flex', alignItems:'center', gap:4 }}><span style={{color:'var(--gold)'}}>💰</span>{champ.cost}</div>
      </div>
    </div>
  );
};

/* ── 🐾 プライマル「4つの祝福」──
   プライマル2到達時にこの4つから1つ選択、プライマル4到達時に残りの3つから
   さらに1つ選択する（本家の「精霊の遺物」のような選択式パッシブ）。
   icon は仮のダミーURL。実際の画像が用意できたらここを差し替えるだけでよい。 */
const PRIMAL_BLESSINGS = [
  { id:'turtle',  jaName:'カメの祝福',        desc:'味方チームが4秒ごとに最大体力の4%を回復する。。',                                icon:'https://img.tftips.app/blessing/18_primal_turtle.avif' },
  { id:'bear',    jaName:'クマの祝福',        desc:'「プライマル」ダメージで体力が12%未満の敵にとどめを刺す。',                                        icon:'https://img.tftips.app/blessing/18_primal_bear.avif' },
  { id:'tiger',   jaName:'トラの祝福',        desc:'6秒後、「プライマル」のチャンピオンは攻撃速度を35%獲得し、味方チームは攻撃速度を15%獲得する。',                                icon:'https://img.tftips.app/blessing/18_primal_tiger.avif' },
  { id:'phoenix', jaName:'フェニックスの祝福', desc:'「プライマル」がキルまたはアシストを15回獲得するごとに、素材アイテムを1個獲得する。最大4個。', icon:'https://img.tftips.app/blessing/18_primal_phoenix.avif' },
];
const getPrimalBlessing = (id) => PRIMAL_BLESSINGS.find(b => b.id === id);

const TraitTooltip = ({ data, primalBlessings = [] }) => {
  if (!data) return null;
  const { trait, count, x, y } = data;
  const jaName = getTraitJaName(trait);
  
  let desc = (typeof TRAIT_DESCS !== 'undefined' && TRAIT_DESCS[trait]) || "特性の詳細は現在解析中です...";
  
  // 🐾 プライマルは固定の説明文の代わりに、しきい値と選択済みの祝福を明示する
  const isPrimal = trait === 'Primal';
  if (isPrimal) {
    desc = 'プライマル2で祝福を1つ、プライマル4でさらに1つ選択できる。';
  }

  const members = CHAMPS.filter(c => c.traits.includes(trait));
  return (
    <div style={{ position:'fixed', top:Math.min(y,window.innerHeight-250), left:x+130, zIndex:6000, width:'max-content', maxWidth:400, background:'var(--bg1)', border:'1px solid var(--gold)', borderRadius:8, padding:'12px', boxShadow:'0 8px 32px rgba(0,0,0,0.3)', animation:'fadeIn 0.2s ease', pointerEvents:'none' }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
        <img src={getTraitIconUrl(trait)} style={{ width:24, height:24, filter: 'brightness(0)' }} alt={jaName} />
        <span style={{ fontSize:16, fontWeight:900, color:'var(--gold)' }}>{jaName}</span>
        <span style={{ fontSize:12, color:'var(--text-main)', background:'var(--bg2)', padding:'2px 6px', borderRadius:4 }}>{count}</span>
      </div>


      <div style={{ whiteSpace:'pre-wrap', fontSize:11, color:'var(--textdim)', lineHeight:1.6, marginBottom:12 }}>{desc}</div>

      {/* 🐾 プライマル: 獲得済みの祝福をここで明示する */}
      {isPrimal && (
        <div style={{ borderTop:'1px solid rgba(255,255,255,0.1)', paddingTop:10, marginBottom:12 }}>
          <div style={{ fontSize:10, color:'var(--textdim)', marginBottom:6 }}>獲得した祝福:</div>
          {primalBlessings.length === 0 ? (
            <div style={{ fontSize:11, color:'var(--textdim)' }}>まだ選択していません（プライマル2で選択）</div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
              {primalBlessings.map((bid, i) => {
                const b = getPrimalBlessing(bid);
                if (!b) return null;
                return (
                  <div key={bid} style={{ display:'flex', alignItems:'center', gap:8, background:'rgba(68,204,102,0.12)', border:'1px solid rgba(68,204,102,0.4)', borderRadius:6, padding:'4px 6px' }}>
                    <img src={b.icon} style={{ width:22, height:22, borderRadius:4, flexShrink:0 }} onError={(e)=>{e.target.style.display='none';}} />
                    <div style={{ minWidth:0 }}>
                      <div style={{ fontSize:11, fontWeight:900, color:'#8fe0a0' }}>✅ {b.jaName}</div>
                      <div style={{ fontSize:9, color:'var(--textdim)', lineHeight:1.3 }}>{b.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div style={{ borderTop:'1px solid rgba(255,255,255,0.1)', paddingTop:10 }}>
        <div style={{ fontSize:10, color:'var(--textdim)', marginBottom:6 }}>対象チャンピオン:</div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
          {members.map(m => (<div key={m.id}><img src={boardIcon(m.id)} alt={m.name} style={{ width:30, height:30, borderRadius:4, border:`1px solid ${COST_COLORS[m.cost]}` }} /></div>))}
        </div>
      </div>
    </div>
  );
};


const AssetDrawer = ({ isOpen, onClose, setDragSrc, startTouchDrag, unlockedIds = [], onUnlock = null }) => {
  const [tab, setTab] = useState('champ');
  
  const champsByCost = [1, 2, 3, 4, 5, 7].map(cost => ({
    cost,
    champs: CHAMPS.filter(c => c.cost === cost && !c.hidden)
  })).filter(g => g.champs.length > 0);
  // 🔓 アンロック対象（条件付き）のチャンピオン
  const unlockList = (typeof CHAMP_UNLOCKS !== 'undefined')
    ? CHAMPS.filter(c => CHAMP_UNLOCKS[c.id] && !c.hidden) : [];

  const compItems = ITEMS.filter(it => it.type === 'comp' && !it.hidden);
  const allCraftable = Object.values(ITEM_RECIPES).filter(it => !it.hidden);
  const realCompleted = allCraftable.filter(it => !it.grantedTrait && it.id !== 'tacticians_crown').map(it => ({...it, type: 'completed'}));
  const realEmblems = allCraftable.filter(it => it.grantedTrait || it.id === 'tacticians_crown').map(it => ({...it, type: 'completed'}));
  const consumablesList = Object.values(CONSUMABLES).filter(it => !it.hidden);
  // 🏷️ エディタで非表示にしたものはチートの一覧にも出さない（素材・完成品と同じ扱い）
  const artifactList = (typeof ARTIFACTS !== 'undefined' ? ARTIFACTS : []).filter(it => !it.hidden);
  const radiantList = (typeof RADIANT_ITEMS !== 'undefined' ? RADIANT_ITEMS : []).filter(it => !it.hidden);
  const silverAugs = AUGMENTS_DATA.silver.filter(a => !a.hidden);
  const goldAugs = AUGMENTS_DATA.gold.filter(a => !a.hidden);
  const prismaticAugs = AUGMENTS_DATA.prismatic.filter(a => !a.hidden);
  
  const renderAssetItem = (it, type, borderColor = 'var(--border)') => (
    <div 
      key={it.id || it.name} 
      className="asset-icon-wrapper" 
      style={{ borderColor }}
      title={getJaName(it)}
      draggable
      onDragStart={() => setDragSrc({ type, item: it })}
      onTouchStart={(e) => startTouchDrag(e, { type, item: it })}
    >
      <img src={getMetaTFTItemUrl(it)} alt={it.jaName} />
    </div>
  );

  const renderChampItem = (c) => (
    <div 
      key={c.id} 
      className="asset-icon-wrapper" 
      style={{ borderColor: COST_COLORS[c.cost] }}
      title={c.jaName}
      draggable
      onDragStart={() => setDragSrc({ type: 'drawer_champ', champ: c })}
      onTouchStart={(e) => startTouchDrag(e, { type: 'drawer_champ', champ: c })}
    >
      <img src={boardIcon(c.id)} alt={c.jaName} />
    </div>
  );

  const renderAugmentItem = (aug) => (
    <div
      key={aug.id}
      className="asset-icon-wrapper"
      style={{ borderColor: TIER_COLORS[aug.tier] || 'var(--border)' }}
      title={aug.name}
      draggable
      onDragStart={() => setDragSrc({ type: 'drawer_augment', augment: aug })}
      onTouchStart={(e) => startTouchDrag(e, { type: 'drawer_augment', augment: aug })}
    >
      <img src={getAugmentIconUrl(aug)} alt={aug.name} onError={e=>augImgErr(e,aug)} />
    </div>
  );

  return (
    <div className={`asset-drawer ${isOpen ? 'open' : ''}`} style={{ boxShadow: isOpen ? '' : 'none' }}>
      <div className="drawer-header">
        <h3>🎒 チート</h3>
        <button className="close-drawer-btn" onClick={onClose}>×</button>
      </div>
      <div className="drawer-tabs">
        <button className={`drawer-tab ${tab==='champ'?'active':''}`} onClick={()=>setTab('champ')}>チャンピオン</button>
        <button className={`drawer-tab ${tab==='item'?'active':''}`} onClick={()=>setTab('item')}>アイテム</button>
        <button className={`drawer-tab ${tab==='aug'?'active':''}`} onClick={()=>setTab('aug')}>オーグメント</button>
      </div>
      <div className={`drawer-content ${tab==='champ'?'active':''}`}>
        {unlockList.length > 0 && onUnlock && (
          <div>
            <div className="drawer-section-title">🔓 アンロック（クリックで解除 → 次のショップ右端に出現）</div>
            <div className="drawer-grid">
              {unlockList.map(c => {
                const done = unlockedIds.includes(c.id);
                const u = CHAMP_UNLOCKS[c.id];
                return (
                  <div key={`ul_${c.id}`} className="asset-icon-wrapper"
                    style={{ borderColor: done ? '#c084fc' : COST_COLORS[c.cost], position: 'relative', cursor: done ? 'default' : 'pointer', opacity: done ? 1 : 0.75 }}
                    title={`${c.jaName}${done ? '（解除済み）' : ''}\n${u.text}${u.when === 'manual' ? '\n※このシムでは判定できない条件です' : ''}`}
                    onClick={() => { if (!done) onUnlock(c.id); }}>
                    <img src={boardIcon(c.id)} alt={c.jaName} style={{ filter: done ? 'none' : 'grayscale(0.85) brightness(0.7)' }} />
                    <span style={{ position: 'absolute', right: 1, bottom: 0, fontSize: 11, lineHeight: 1, textShadow: '0 0 3px #000' }}>{done ? '🔓' : '🔒'}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {champsByCost.map(group => (
          <div key={group.cost}>
            <div className="drawer-section-title">{group.cost}コスト</div>
            <div className="drawer-grid">
              {group.champs.map(renderChampItem)}
            </div>
          </div>
        ))}
      </div>
      <div className={`drawer-content ${tab==='item'?'active':''}`}>
        <div className="drawer-section-title">素材アイテム</div>
        <div className="drawer-grid">
          {compItems.map(it => renderAssetItem(it, 'drawer_item'))}
        </div>
        <div className="drawer-section-title">消費アイテム</div>
        <div className="drawer-grid">
          {consumablesList.map(it => renderAssetItem(it, 'drawer_item'))}
        </div>
        <div className="drawer-section-title">完成アイテム</div>
        <div className="drawer-grid">
          {realCompleted.map(it => renderAssetItem(it, 'drawer_item'))}
        </div>
        <div className="drawer-section-title">紋章・その他</div>
        <div className="drawer-grid">
          {realEmblems.map(it => renderAssetItem(it, 'drawer_item'))}
        </div>
        <div className="drawer-section-title">アーティファクト</div>
        <div className="drawer-grid">
          {artifactList.map(it => renderAssetItem(it, 'drawer_item', 'var(--red)'))}
        </div>
        <div className="drawer-section-title">レディアント</div>
        <div className="drawer-grid">
          {radiantList.map(it => renderAssetItem(it, 'drawer_item', 'var(--gold2)'))}
        </div>
        <div className="drawer-section-title">金床</div>
        <div className="drawer-grid">
          {['component', 'completed', 'artifact', 'radiant'].map(t => {
            const anvil = createAnvil(t);
            return (
              <div 
                key={`anvil_${t}`}
                className="asset-icon-wrapper" 
                style={{ borderColor: anvil.color }}
                title={anvil.jaName}
                draggable
                onDragStart={() => setDragSrc({ type: 'drawer_anvil', anvil })}
                onTouchStart={(e) => startTouchDrag(e, { type: 'drawer_anvil', anvil })}
              >
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#1e293b', fontSize: 20 }}>
                  <img src={anvil.img} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt={anvil.jaName} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className={`drawer-content ${tab==='aug'?'active':''}`}>
        <div className="drawer-section-title">シルバー</div>
        <div className="drawer-grid">
          {silverAugs.map(renderAugmentItem)}
        </div>
        <div className="drawer-section-title">ゴールド</div>
        <div className="drawer-grid">
          {goldAugs.map(renderAugmentItem)}
        </div>
        <div className="drawer-section-title">プリズム</div>
        <div className="drawer-grid">
          {prismaticAugs.map(renderAugmentItem)}
        </div>
      </div>
    </div>
  );
};

/* ── ティアリスト作成ドロワー ── */
const TierListDrawer = ({ isOpen, onClose, showMsg }) => {
  const tabs = useMemo(() => [
    { id: 'champ', name: 'チャンピオン', type: 'champ', color: 'var(--blue)' },
    { id: 'aug_silver', name: '銀オーグ', type: 'aug_silver', color: 'var(--silver)' },
    { id: 'aug_gold', name: '金オーグ', type: 'aug_gold', color: 'var(--gold2)' },
    { id: 'aug_prismatic', name: '虹オーグ', type: 'aug_prismatic', color: 'var(--prismatic)' }
  ], []);
  
  const [activeTabId, setActiveTabId] = useState('champ');
  
  const [tiers, setTiers] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const encoded = params.get('tierlist');
      if (encoded) {
        const parsed = JSON.parse(decodeURIComponent(atob(encoded)));
        localStorage.setItem(`tft_${SET_ID}_tierlist`, JSON.stringify(parsed));
        return parsed;
      }
      
      const saved = localStorage.getItem(`tft_${SET_ID}_tierlist`);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch(e) {
      console.error('Failed to parse tierlist', e);
    }
    return {
      champ: { S: [], A: [], B: [], C: [], D: [] },
      aug_silver: { S: [], A: [], B: [], C: [], D: [] },
      aug_gold: { S: [], A: [], B: [], C: [], D: [] },
      aug_prismatic: { S: [], A: [], B: [], C: [], D: [] }
    };
  });

  useEffect(() => {
    localStorage.setItem(`tft_${SET_ID}_tierlist`, JSON.stringify(tiers));
  }, [tiers]);
  const [importCode, setImportCode] = useState("");
  const [isCopied, setIsCopied] = useState(false);
  const copyTimerRef = useRef(null);
  
  const [dragItem, setDragItem] = useState(null);
  const touchGhostRef = useRef(null);

  const activeTabDef = tabs.find(t => t.id === activeTabId) || tabs[0];
  let allItems = CHAMPS;
  if (activeTabDef.type === 'aug_silver') allItems = AUGMENTS_DATA.silver;
  if (activeTabDef.type === 'aug_gold') allItems = AUGMENTS_DATA.gold;
  if (activeTabDef.type === 'aug_prismatic') allItems = AUGMENTS_DATA.prismatic;

  const placedIds = Object.values(tiers[activeTabId] || { S: [], A: [], B: [], C: [], D: [] }).flat();
  
  const poolItems = allItems.filter(item => !placedIds.includes(item.id));
  if (activeTabDef.type === 'champ') {
    poolItems.sort((a, b) => a.cost - b.cost || a.jaName.localeCompare(b.jaName));
  } else {
    poolItems.sort((a, b) => a.name.localeCompare(b.name));
  }

  const handleDrop = useCallback((targetTier, itemId, currentTab) => {
    setTiers(prev => {
      const newTiers = { ...prev };
      const currentTabTiers = { ...(newTiers[currentTab] || { S: [], A: [], B: [], C: [], D: [] }) };
      
      Object.keys(currentTabTiers).forEach(key => {
        currentTabTiers[key] = currentTabTiers[key].filter(id => id !== itemId);
      });
      
      if (targetTier !== 'pool') {
        currentTabTiers[targetTier].push(itemId);
      }
      
      newTiers[currentTab] = currentTabTiers;
      return newTiers;
    });
  }, []);

  const onDragStart = (e, id) => {
    e.dataTransfer.setData('text/plain', id);
    setDragItem(id);
  };
  const onDragOver = e => e.preventDefault();
  const onDrop = (e, targetTier) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    if (id) handleDrop(targetTier, id, activeTabId);
    setDragItem(null);
  };

  const onTouchStart = (e, id) => {
    const touch = e.touches[0];
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    
    const ghost = el.cloneNode(true);
    ghost.style.cssText = `
      position:fixed; pointer-events:none; z-index:100000;
      width:${rect.width}px; height:${rect.height}px;
      left:${touch.clientX - rect.width/2}px; top:${touch.clientY - rect.height/2}px;
      opacity:0.8; transform:scale(1.1); margin:0;
    `;
    document.body.appendChild(ghost);
    touchGhostRef.current = { id, el: ghost, width: rect.width, height: rect.height };
    setDragItem(id);
  };

  useEffect(() => {
    if (!isOpen) return;
    /** @param {TouchEvent} e */
    const handleTouchMove = (e) => {
      if (!touchGhostRef.current) return;
      e.preventDefault();
      const touch = e.touches[0];
      const { el, width, height } = touchGhostRef.current;
      el.style.left = `${touch.clientX - width/2}px`;
      el.style.top = `${touch.clientY - height/2}px`;
    };
    /** @param {TouchEvent} e */
    const handleTouchEnd = (e) => {
      if (!touchGhostRef.current) return;
      const touch = e.changedTouches[0];
      const { id, el } = touchGhostRef.current;
      el.remove();
      touchGhostRef.current = null;
      setDragItem(null);
      
      const targetEl = document.elementFromPoint(touch.clientX, touch.clientY);
      const dropZone = targetEl?.closest('[data-tier]');
      if (dropZone) {
        const tier = dropZone.getAttribute('data-tier');
        if (tier) {
          handleDrop(tier, id, activeTabId);
        }
      }
    };
    
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd);
    document.addEventListener('touchcancel', handleTouchEnd);
    return () => {
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [isOpen, activeTabId, handleDrop]);

  const handleCopyCode = () => {
    try {
      const encoded = btoa(encodeURIComponent(JSON.stringify(tiers)));
      
      navigator.clipboard.writeText(encoded).then(() => {
        setIsCopied(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setIsCopied(false), 3000);

        if (showMsg) {
          showMsg(
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
              <span style={{ fontSize: '18px' }}>📋</span>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 900, color: 'white' }}>共有コードをコピーしました！</div>
                <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)' }}>入力ボックスに貼り付けて読み込めます</div>
              </div>
            </div>
          );
        }
      });
    } catch (e) {
      if (showMsg) showMsg("⚠️ コピーに失敗しました");
    }
  };

  const handleImport = () => {
    if (!importCode.trim()) return;
    try {
      let codeToParse = importCode.trim();
      // URLごと貼り付けられた場合はパラメータから抽出する
      if (codeToParse.startsWith('http')) {
        const url = new URL(codeToParse);
        codeToParse = url.searchParams.get('tierlist') || codeToParse;
      }
      
      const parsed = JSON.parse(decodeURIComponent(atob(codeToParse)));
      const newTiers = {
        champ: parsed.champ || { S: [], A: [], B: [], C: [], D: [] },
        aug_silver: parsed.aug_silver || { S: [], A: [], B: [], C: [], D: [] },
        aug_gold: parsed.aug_gold || { S: [], A: [], B: [], C: [], D: [] },
        aug_prismatic: parsed.aug_prismatic || { S: [], A: [], B: [], C: [], D: [] }
      };
      setTiers(newTiers);
      if (showMsg) showMsg("✅ ティアリストを読み込みました！");
      setImportCode("");
    } catch (e) {
      if (showMsg) showMsg("⚠️ 無効な共有コードです");
    }
  };

  const TIER_COLORS_BG = { S: '#ff7f7f', A: '#ffb37f', B: '#ffff7f', C: '#7fff7f', D: '#7fbfff' };

  const renderItem = (item, isSmall = false) => {
    const isChamp = activeTabDef.type === 'champ';
    const isAug = activeTabDef.type.startsWith('aug');

    let imgUrl = "";
    let title = "";
    let borderColor = "var(--border)";

    if (isChamp) {
      imgUrl = boardIcon(item.id);
      title = item.jaName;
      borderColor = COST_COLORS[item.cost] || 'var(--border)';
    } else if (isAug) {
      imgUrl = getAugmentIconUrl(item);
      title = item.name;
      borderColor = TIER_COLORS[item.tier] || 'var(--border)';
    }

    const size = isAug ? 58 : (isSmall ? 36 : 50);   // 🌟 一覧で見やすいサイズ（狭い枠は isSmall で少し縮める）
    
    return (
      <div
        key={item.id}
        draggable={true}
        onDragStart={(e) => onDragStart(e, item.id)}
        onTouchStart={(e) => onTouchStart(e, item.id)}
        title={title}
        style={{
          width: size, height: size,
          borderRadius: isAug ? 6 : 4,
          border: `2px solid ${borderColor}`,
          background: isAug ? '#1e293b' : '#000', // 🌟 オーグメントはチートと同じ背景色に
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'grab',
          opacity: dragItem === item.id ? 0.5 : 1,
          overflow: 'hidden',
          flexShrink: 0,
          touchAction: 'none'
        }}
      >
        {/* ⚠ 以前ここに同じ <img> が2枚あり、flex内で横に並んで画像が潰れて見えていた */}
        <img src={imgUrl} style={{ width: '100%', height: '100%', objectFit: isChamp ? 'cover' : 'contain' }} alt={title} onError={(e) => e.target.style.display='none'} />
      </div>
    );
  };

  return (
    <div className={`asset-drawer ${isOpen ? 'open' : ''}`} style={{ zIndex: 10000, boxShadow: isOpen ? '' : 'none' }}>
      <div className="drawer-header" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'stretch' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h3 style={{ margin: 0 }}>📊 ティアリスト</h3>
            <button 
              onClick={handleCopyCode}
              style={{ background: 'var(--blue)', border: '1px solid var(--blue)', borderRadius: 6, padding: '4px 10px', fontSize: 10, color: 'white', fontWeight: 900, cursor: 'pointer' }}
            >
              {isCopied ? '📋 コピー完了' : '📋 コードをコピー'}
            </button>
          </div>
          <button className="close-drawer-btn" onClick={onClose} style={{ position: 'relative', right: 0, top: 0 }}>×</button>
        </div>
        
        <div style={{ display: 'flex', gap: 6, paddingRight: 10 }}>
          <input 
            type="text" 
            placeholder="共有コードを貼り付け..." 
            value={importCode}
            onChange={e => setImportCode(e.target.value)}
            style={{ flex: 1, background: 'rgba(0,0,0,0.5)', border: '1px solid var(--border)', borderRadius: 4, color: 'white', padding: '6px 10px', fontSize: 11, outline: 'none' }}
          />
          <button 
            onClick={handleImport}
            style={{ background: 'var(--blue)', border: 'none', borderRadius: 4, padding: '0 12px', fontSize: 11, color: 'white', fontWeight: 900, cursor: 'pointer', flexShrink: 0 }}
          >
            読み込む
          </button>
        </div>
      </div>
      
      <div className="drawer-tabs" style={{ display: 'flex', overflowX: 'auto', gap: 6, padding: '0 10px 10px', scrollbarWidth: 'none' }}>
        {tabs.map(t => (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', background: activeTabId === t.id ? t.color : 'rgba(255,255,255,0.1)', borderRadius: 8, flexShrink: 0 }}>
            <button 
              onClick={() => setActiveTabId(t.id)}
              style={{ background: 'transparent', border: 'none', color: 'white', textShadow: '0 0 4px black', padding: '6px 10px', fontWeight: 900, cursor: 'pointer', fontSize: 11, whiteSpace: 'nowrap' }}
            >
              {t.name}
            </button>
          </div>
        ))}
      </div>

      <div className="drawer-content active" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 10px 10px', overflowY: 'auto' }}>
        {['S', 'A', 'B', 'C', 'D'].map(tierKey => {
          const itemsInTier = (tiers[activeTabId] || { S: [], A: [], B: [], C: [], D: [] })[tierKey] || [];
          const isSmall = itemsInTier.length > 14; // 🌟 元の閾値に戻す
          return (
            <div key={tierKey} data-tier={tierKey} onDragOver={onDragOver} onDrop={(e) => onDrop(e, tierKey)} style={{ display: 'flex', background: 'var(--bg-hex)', borderRadius: 6, overflow: 'hidden', minHeight: 64 }}>
              <div style={{ width: 44, background: TIER_COLORS_BG[tierKey], display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 900, color: '#000', flexShrink: 0 }}>{tierKey}</div>
              <div style={{ flex: 1, padding: 6, display: 'flex', flexWrap: 'wrap', gap: 4, alignContent: 'flex-start' }}>{itemsInTier.map(id => { const item = allItems.find(x => x.id === id); return item ? renderItem(item, isSmall) : null; })}</div>
            </div>
          );
        })}
        <div data-tier="pool" onDragOver={onDragOver} onDrop={(e) => onDrop(e, 'pool')} style={{ marginTop: 5, flex: 1, background: 'var(--bg-hex)', borderRadius: 6, padding: 8, border: '2px dashed var(--border)', display: 'flex', flexWrap: 'wrap', gap: 4, alignContent: 'flex-start', minHeight: 120, overflowY: 'auto' }}>
          {poolItems.length === 0 ? <div style={{ width: '100%', textAlign: 'center', color: 'var(--textdim)', alignSelf: 'center', fontWeight: 700, fontSize: 12 }}>全て配置済み</div> : poolItems.map(item => renderItem(item, true))}
        </div>
      </div>
    </div>
  );
};

/* ── オーグメント選択画面（操作ロック・画面サイズに追従して自動拡大縮小） ── */
/* 🃏 カード実寸。ここを変えると自動スケールの計算も追従する */
const AUG_CARD_W = 300, AUG_CARD_H = 410;
const AugmentScreen = ({ onPick, rng, augmentTierBoost = 0, isNoMoreAugments = false, forceTier = null, rerollBonus = 0, augmentPicks = null, encounterId = null }) => {
  const maxRerolls = 1 + (rerollBonus || 0); // 各枠のリロール可能回数（タロンで+1）
  const [tier] = useState(() => {
    // 🌟 ティア固定時も必ず1回引く（引かないと rngAug の位置がズレて抽選結果が変わる）
    const baseTierRoll = rng() * 100;
    if (forceTier) return forceTier;          // 遭遇によるティア強制（TF=gold / シェン・モルガナ=prismatic）
    const adjusted = baseTierRoll - (augmentTierBoost * 30);
    if (adjusted < 9) return 'prismatic';
    if (adjusted < 74) return 'gold';
    return 'silver';
  });

  const [viewBoard, setViewBoard] = useState(false);

  /* 🔍 画面サイズに合わせた自動スケール
     ── 以前は固定 scale(0.8) だったため、大きな画面ほどカードが小さく見えていた。
        カード3枚ぶんの実寸が収まる最大倍率を求め、広い画面では拡大・狭い画面では縮小する。 */
  const [uiScale, setUiScale] = useState(1);
  useEffect(() => {
    const fit = () => {
      const needW = AUG_CARD_W * 3 + 25 * 2 + 60;   // カード3枚＋隙間＋左右余白
      const needH = AUG_CARD_H + 190;               // 見出し＋再抽選ボタン＋「盤面を確認する」
      setUiScale(Math.max(0.45, Math.min(1.3, window.innerWidth / needW, window.innerHeight / needH)));
    };
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('orientationchange', fit); };
  }, []);

  const [augmentSetup] = useState(() => {
    // 🏷️ 非表示タグ付きは抽選から除外。noEnc（その遭遇の試合では出現しない）も除外
    const pool = AUGMENTS_DATA[tier].filter(a => !a.hidden && !(encounterId && Array.isArray(a.noEnc) && a.noEnc.includes(encounterId)));
    // 🌟 抽選枚数を常に一定にする（リロール+1の遭遇の有無で rngAug の消費回数が
    //    変わらないように、常に最大リロール数ぶんの控えを引いておく）
    const RESERVE_REROLLS = 2;                // 現状の最大（基本1 + タロン+1）
    const drawRerolls = Math.max(maxRerolls, RESERVE_REROLLS);
    const need = 3 + 3 * drawRerolls;         // 初期3 + (枠ごとdrawRerolls個)の控え
    const drawn = [];
    while (drawn.length < need && pool.length > 0) {
      const idx = Math.floor(rng() * pool.length);
      drawn.push(pool.splice(idx, 1)[0]);
    }
    const initial = drawn.slice(0, 3);
    const backups = [[], [], []];             // 枠ごとの控え（複数回リロール対応）
    let k = 3;
    for (let r = 0; r < maxRerolls; r++) {    // 実際に使うのは maxRerolls ぶんだけ
      for (let s = 0; s < 3; s++) { if (drawn[k]) backups[s].push(drawn[k]); k++; }
    }

    // 🌟 ============ チート：任意オーグメント指定で上書き ============
    //   augmentPicks.initial[s] があれば初期のs枠を、reroll[s] があれば
    //   s枠の「1回目のリロール結果」をそのオーグメントに固定する。
    //   指定はティア横断（silver/gold/prismatic のどれからでも）で検索。
    if (augmentPicks) {
      const findAug = (id) => {
        if (!id) return null;
        for (const t of ['silver', 'gold', 'prismatic']) {
          const found = (AUGMENTS_DATA[t] || []).find(a => a.id === id);
          if (found) return found;
        }
        return null;
      };
      const initPicks = Array.isArray(augmentPicks.initial) ? augmentPicks.initial : [];
      const rerollPicks = Array.isArray(augmentPicks.reroll) ? augmentPicks.reroll : [];
      for (let s = 0; s < 3; s++) {
        const ia = findAug(initPicks[s]);
        if (ia) initial[s] = ia;
        const ra = findAug(rerollPicks[s]);
        if (ra) {                              // maxRerolls>=1 は常に成立（1+bonus）
          if (backups[s].length === 0) backups[s].push(ra);
          else backups[s][0] = ra;             // 1回目のリロール結果を固定
        }
      }
    }

    return { initial, backups };
  });

  const [choices, setChoices] = useState(augmentSetup.initial);
  const [rerollUsed, setRerollUsed] = useState([0, 0, 0]); // 各枠の使用済みリロール回数

  const handleReroll = (idx) => {
    const used = rerollUsed[idx];
    if (used >= maxRerolls) return;
    const nextAug = augmentSetup.backups[idx][used];
    if (nextAug) {
      const nc = [...choices]; nc[idx] = nextAug; setChoices(nc);
      const nr = [...rerollUsed]; nr[idx] = used + 1; setRerollUsed(nr);
    }
  };

  if (isNoMoreAugments) return null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      // 🌟 オーグメント画面の背景を暗いすりガラス風に変更して白飛びを防止
      background: viewBoard ? 'rgba(0,0,0,0)' : 'rgba(15, 23, 42, 0.85)',
      backdropFilter: viewBoard ? 'none' : 'blur(8px)',
      zIndex: 2000,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      transition: 'all 0.3s ease',
      // 🌟 viewBoardがtrueの時はイベントを通過させて下の盤面を操作可能にする
      pointerEvents: viewBoard ? 'none' : 'auto'
    }}>

      {/* 👇 盤面確認切り替えボタンを追加 */}
      <button 
        onClick={() => setViewBoard(!viewBoard)}
        style={{
          position: 'absolute',
          bottom: 30,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'var(--blue)',
          color: 'white',
          border: '1px solid white',
          borderRadius: '8px',
          padding: '12px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '16px',
          fontWeight: 'bold',
          fontFamily: 'Noto Sans JP',
          cursor: 'pointer',
          boxShadow: '0 0 15px rgba(26,159,255,0.6)',
          zIndex: 2001,
          pointerEvents: 'auto' // 親がnoneでもこのボタンは押せるようにする
        }}
        title={viewBoard ? "オーグメント選択に戻る" : "盤面を確認する"}
      >
        {viewBoard ? '🔙 選択に戻る' : '👁️ 盤面を確認する'}
      </button>

      {/* 🌟 盤面確認中はカード全体を非表示に */}
      {!viewBoard && (
        <div style={{ 
          transform: `scale(${uiScale})`, 
          transformOrigin: 'center center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 30
        }}>
          <div style={{ textAlign: 'center', animation: 'fadeIn 0.4s ease' }}>
            <div style={{ fontFamily: 'Orbitron', fontSize: '16px', color: TIER_COLORS[tier], letterSpacing: 4, marginBottom: 10, fontWeight: 900 }}>{tier.toUpperCase()} TIER</div>
            <div style={{ fontFamily: 'Noto Sans JP,Orbitron', fontSize: '30px', fontWeight: 900, color: 'white', letterSpacing: 4, textShadow: '0 0 10px rgba(0,0,0,0.5)' }}>オーグメントを選択してください</div>
          </div>

          <div style={{ display: 'flex', gap: 25, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start', animation: 'fadeIn 0.6s ease' }}>
            {/* 🔑 key は枠インデックス固定にする（aug.id を key にすると、
                 指定オーグメントが自然抽選の別枠と同一idになった時に key が衝突し、
                 リロール時にカードDOMが破棄されず残留して「4枚に見える」バグの原因になる） */}
            {choices.map((aug, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 15, width: AUG_CARD_W }}>
                <div
                  onClick={() => onPick(aug, { 
                    tier, 
                    initialChoices: augmentSetup.initial, 
                    rerolledSlots: rerollUsed.map(u => u > 0), 
                    finalChoices: choices 
                  })}
                  className={`aug-card-${aug.tier}`}
                  style={{
                    height: AUG_CARD_H, width: AUG_CARD_W, background: 'var(--bg1)', border: `2px solid ${TIER_COLORS[aug.tier]}`,
                    borderRadius: 16, padding: '30px 24px', cursor: 'pointer', transition: 'all 0.2s',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, position: 'relative', boxSizing: 'border-box'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-8px)'; e.currentTarget.style.background = 'var(--bg3)'; }}
                  onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.background = 'var(--bg1)'; }}
                >
                  <div style={{ width: '100%', height: '100px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 1)', borderRadius: 10, overflow: 'hidden', flexShrink: 0, boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)' }}>
                    {aug.imgName && (
                      <img src={getAugmentIconUrl(aug)} onError={e=>augImgErr(e,aug)} style={{ height: '85%', width: 'auto', objectFit: 'contain' }} />
                    )}
                  </div>
                  <div style={{ fontFamily: 'Noto Sans JP', fontSize: '20px', fontWeight: 900, color: 'var(--text-main)', textAlign: 'center', lineHeight: 1.25, minHeight: '46px', display: 'flex', alignItems: 'center' }}>
                    {aug.name}
                  </div>
                  <div style={{ fontFamily: 'Noto Sans JP', fontSize: '14px', color: 'var(--textdim)', lineHeight: 1.65, textAlign: 'center', overflowY: 'auto', width: '100%', paddingRight: '4px' }}>
                    {aug.desc}
                  </div>
                </div>

                <button
                  onClick={() => handleReroll(i)}
                  disabled={rerollUsed[i] >= maxRerolls}
                  style={{
                    background: rerollUsed[i] >= maxRerolls ? 'rgba(30,45,74,.4)' : 'rgba(255,255,255,0.05)',
                    border: `1px solid ${rerollUsed[i] >= maxRerolls ? 'var(--border)' : TIER_COLORS[tier]}`,
                    color: rerollUsed[i] >= maxRerolls ? 'rgba(255,255,255,0.3)' : 'white',
                    borderRadius: 8, padding: '12px', cursor: rerollUsed[i] >= maxRerolls ? 'default' : 'pointer',
                    fontFamily: 'Noto Sans JP', fontSize: 14, fontWeight: 700, transition: 'all 0.2s'
                  }}
                >
                  {rerollUsed[i] >= maxRerolls ? '再抽選済み' : (maxRerolls > 1 ? `再抽選 (残り${maxRerolls - rerollUsed[i]})` : '再抽選')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ── オーグメント指定 専用画面（設定から開く） ── */
function AugmentPickerScreen({ augData, value, onChange, onBack }) {
  const init   = Array.isArray(value.initial) ? value.initial : [null, null, null];
  const reroll = Array.isArray(value.reroll)  ? value.reroll  : [null, null, null];
  const [selected, setSelected] = useState({ kind: 'initial', idx: 0 }); // 編集中の枠
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('all');

  const findAug = (id) => {
    if (!id) return null;
    for (const t of ['silver', 'gold', 'prismatic']) {
      const f = (augData[t] || []).find(a => a.id === id);
      if (f) return f;
    }
    return null;
  };
  const setSlot = (kind, idx, id) => {
    const next = { initial: [...init], reroll: [...reroll] };
    next[kind][idx] = id || null;
    onChange(next);
  };
  const clearAll = () => onChange({ initial: [null, null, null], reroll: [null, null, null] });
  const setCount = [...init, ...reroll].filter(Boolean).length;
  const curId = selected.kind === 'initial' ? init[selected.idx] : reroll[selected.idx];

  // ライブラリ（検索・ティア絞り込み）
  const q = query.trim().toLowerCase();
  const lib = [];
  for (const t of ['silver', 'gold', 'prismatic']) {
    if (tierFilter !== 'all' && tierFilter !== t) continue;
    for (const a of (augData[t] || [])) {
      if (a.hidden) continue;  // 🏷️ 非表示は指定リストにも出さない
      if (q && !(a.name || '').toLowerCase().includes(q)) continue;
      lib.push(a);
    }
  }

  const slotCard = (kind, idx) => {
    const id = kind === 'initial' ? init[idx] : reroll[idx];
    const aug = findAug(id);
    const active = selected.kind === kind && selected.idx === idx;
    return (
      <div key={kind + idx} onClick={() => setSelected({ kind, idx })}
        style={{ position: 'relative', flex: '1 1 0', minWidth: 0, cursor: 'pointer', borderRadius: 12, padding: '12px 8px',
          border: `2px solid ${active ? 'var(--blue)' : (aug ? TIER_COLORS[aug.tier] : 'var(--border)')}`,
          background: active ? 'rgba(0,102,204,0.18)' : 'rgba(15,23,42,0.6)',
          boxShadow: active ? '0 0 16px rgba(0,102,204,0.55)' : 'none',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, transition: 'all 0.12s' }}>
        <div style={{ position: 'absolute', top: 6, left: 8, fontSize: 11, fontWeight: 900, color: active ? 'var(--blue)' : 'rgba(255,255,255,0.4)' }}>{idx + 1}</div>
        <div style={{ width: 54, height: 54, borderRadius: 10, overflow: 'hidden', background: '#0b1622', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `2px solid ${aug ? TIER_COLORS[aug.tier] : 'var(--border)'}` }}>
          {aug && aug.imgName
            ? <img src={getAugmentIconUrl(aug)} alt={aug.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={e=>augImgErr(e,aug)} />
            : <span style={{ fontSize: 24 }}>🎲</span>}
        </div>
        <div style={{ fontSize: 11, fontWeight: 700, color: aug ? '#fff' : 'rgba(255,255,255,0.5)', textAlign: 'center', lineHeight: 1.25, minHeight: 28, display: 'flex', alignItems: 'center' }}>{aug ? aug.name : 'ランダム'}</div>
        {aug && (
          <button onClick={(e) => { e.stopPropagation(); setSlot(kind, idx, null); }}
            style={{ fontSize: 10, fontWeight: 700, color: '#fff', background: 'rgba(220,53,69,0.5)', border: '1px solid var(--red)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer' }}>× 解除</button>
        )}
      </div>
    );
  };

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 16,
      backgroundImage: homeBg(0.82),
      backgroundSize: HOME_BG_SIZE, backgroundPosition: HOME_BG_POS, animation: 'fadeIn 0.4s ease' }}>
      <div style={{ fontFamily: 'Orbitron', fontSize: 'clamp(18px,4vw,30px)', fontWeight: 900, color: '#fff', letterSpacing: 4, textShadow: '0 0 10px rgba(0,0,0,0.9), 0 0 18px var(--gold)', marginTop: 4 }}>🎯 オーグメントを指定</div>

      <div style={{ width: 'min(760px, 96vw)', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, background: 'rgba(8,16,26,0.85)', border: '1px solid var(--border)', borderRadius: 16, padding: 16, boxShadow: '0 20px 60px rgba(0,0,0,0.6)' }}>

        {/* スロット群 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
          <div>
            <div style={{ color: 'var(--gold2)', fontWeight: 900, fontSize: 12.5, marginBottom: 6 }}>最初に出る3枚</div>
            <div style={{ display: 'flex', gap: 8 }}>{[0, 1, 2].map(i => slotCard('initial', i))}</div>
          </div>
          <div>
            <div style={{ color: 'var(--gold2)', fontWeight: 900, fontSize: 12.5, marginBottom: 6 }}>リロールして出る3枚 <span style={{ color: 'rgba(255,255,255,0.45)', fontWeight: 400, fontSize: 11 }}>（各枠を1回再抽選したとき）</span></div>
            <div style={{ display: 'flex', gap: 8 }}>{[0, 1, 2].map(i => slotCard('reroll', i))}</div>
          </div>
        </div>

        {/* 編集中の案内 */}
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', textAlign: 'center', padding: '8px 10px', borderRadius: 8, background: 'rgba(0,102,204,0.2)', border: '1px solid var(--blue)', flexShrink: 0 }}>
          いま編集中：<b style={{ color: 'var(--gold2)' }}>{selected.kind === 'initial' ? '最初' : 'リロール'}の{selected.idx + 1}枠目</b> ── 下の一覧から選ぶと設定されます
        </div>

        {/* 検索＋ティア絞り込み */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', flexShrink: 0 }}>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="名前で検索…"
            style={{ flex: '1 1 160px', minWidth: 0, padding: '9px 12px', borderRadius: 8, background: 'rgba(15,23,42,0.9)', color: '#fff', border: '1px solid var(--border)', fontSize: 13, fontFamily: 'Noto Sans JP' }} />
          {[{ v: 'all', l: '全て' }, { v: 'silver', l: 'シルバー' }, { v: 'gold', l: 'ゴールド' }, { v: 'prismatic', l: 'プリズム' }].map(t => (
            <button key={t.v} onClick={() => setTierFilter(t.v)}
              style={{ padding: '7px 11px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                color: tierFilter === t.v ? '#08101a' : '#fff', background: tierFilter === t.v ? 'var(--gold2)' : 'rgba(255,255,255,0.06)', border: `1px solid ${tierFilter === t.v ? 'var(--gold2)' : 'var(--border)'}` }}>{t.l}</button>
          ))}
        </div>

        {/* ライブラリ */}
        <div style={{ flex: 1, minHeight: 80, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10, padding: 10, background: 'rgba(15,23,42,0.4)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))', gap: 8 }}>
            {lib.map(a => {
              const chosen = a.id === curId;
              return (
                <div key={a.id} onClick={() => setSlot(selected.kind, selected.idx, a.id)} title={a.desc || a.name}
                  style={{ cursor: 'pointer', borderRadius: 8, padding: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, textAlign: 'center',
                    border: `2px solid ${chosen ? 'var(--blue)' : TIER_COLORS[a.tier]}`, background: chosen ? 'rgba(0,102,204,0.2)' : 'rgba(11,22,34,0.8)', transition: 'all 0.1s' }}>
                  <div style={{ width: 40, height: 40, borderRadius: 7, overflow: 'hidden', background: '#0b1622', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {a.imgName
                      ? <img src={getAugmentIconUrl(a)} alt={a.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={e=>augImgErr(e,a)} />
                      : <span>❔</span>}
                  </div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>{a.name}</div>
                </div>
              );
            })}
            {lib.length === 0 && <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, padding: 12 }}>該当なし</div>}
          </div>
        </div>

        {/* フッター */}
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button onClick={clearAll} disabled={setCount === 0}
            style={{ flex: '0 0 auto', padding: '11px 16px', borderRadius: 10, fontSize: 12.5, fontWeight: 700, cursor: setCount === 0 ? 'default' : 'pointer',
              color: '#fff', background: setCount === 0 ? 'rgba(80,20,20,0.35)' : 'rgba(80,20,20,0.7)', border: '1px solid var(--red)', opacity: setCount === 0 ? 0.5 : 1 }}>
            ↺ 全部ランダムに戻す
          </button>
          <button onClick={onBack} className="menu-btn" style={{ flex: 1, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)', fontWeight: 900 }}>
            ✓ 設定に戻る（{setCount}/6 指定中）
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 📦 ドロップ設定 専用画面（設定から開く） ── */
function DropPickerScreen({ ov, setOvKey, onBack }) {
  const dropPlanSel = (ov.dropPlanIndex != null && DROP_PLANS[ov.dropPlanIndex]) ? DROP_PLANS[ov.dropPlanIndex] : null;
  const dropChips = dropPlanSel ? [
    ...Array(dropPlanSel.plan.comp).fill('comp'),
    ...Array(dropPlanSel.plan.gray).fill('GRAY'),
    ...Array(dropPlanSel.plan.blue).fill('BLUE'),
  ] : [];
  const dcOrbs = (ov.dropConfig && ov.dropConfig.planIndex === ov.dropPlanIndex && Array.isArray(ov.dropConfig.orbs)) ? ov.dropConfig.orbs : [];
  const compItems = (typeof ITEMS !== 'undefined' ? ITEMS : []).filter(it => it.type === 'comp' && !isSpecialComponent(it));
  const champsByCost = (cost) => (typeof CHAMPS !== 'undefined' ? CHAMPS : []).filter(c => c.cost === cost);
  const setOrbCfg = (i, patch) => {
    const orbs = dropChips.map((t, k) => {
      const cur = { ...(dcOrbs[k] || {}) };
      return k === i ? { ...cur, ...patch } : cur;
    });
    const any = orbs.some(o => o.round || o.outcome || o.compId || (o.champs || []).some(Boolean));
    setOvKey({ dropConfig: any ? { planIndex: ov.dropPlanIndex, orbs } : null });
  };
  const setOrbChamp = (i, slot, champId) => {
    const cur = dcOrbs[i] || {};
    const champs = [...(cur.champs || [])];
    champs[slot] = champId || null;
    setOrbCfg(i, { champs });
  };
  const pickDropPlan = (v) => setOvKey({ dropPlanIndex: v, dropConfig: null }); // テーブル変更でオーブ設定リセット
  const clearOrbs = () => setOvKey({ dropConfig: null });
  const dropSetCount = dcOrbs.filter(o => o && (o.round || o.outcome || o.compId || (o.champs || []).some(Boolean))).length;
  const ORB_META = {
    comp: { icon: '🔩', label: '素材',    color: 'rgba(255,255,255,0.85)' },
    GRAY: { icon: '⚪', label: '灰オーブ', color: '#aab4c0' },
    BLUE: { icon: '🔵', label: '青オーブ', color: '#5b9dff' },
  };
  const selStyle = { padding:'9px 10px', borderRadius:8, background:'rgba(15,23,42,0.9)', color:'#fff', border:'1px solid var(--border)', fontSize:12.5, fontFamily:'Noto Sans JP', cursor:'pointer' };
  const iconUrl = (key) => DROP_ICONS[key] || getMetaTFTItemUrl(key);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 16,
      backgroundImage: homeBg(0.82),
      backgroundSize: HOME_BG_SIZE, backgroundPosition: HOME_BG_POS, animation: 'fadeIn 0.4s ease' }}>
      <div style={{ fontFamily: 'Orbitron', fontSize: 'clamp(18px,4vw,30px)', fontWeight: 900, color: '#fff', letterSpacing: 4, textShadow: '0 0 10px rgba(0,0,0,0.9), 0 0 18px var(--gold)', marginTop: 4 }}>📦 ドロップを指定</div>

      <div style={{ width: 'min(980px, 96vw)', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, background: 'rgba(8,16,26,0.85)', border: '1px solid var(--border)', borderRadius: 16, padding: 16, boxShadow: '0 20px 60px rgba(0,0,0,0.6)' }}>

        {/* ① テーブル選択 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
          <span style={{ color: 'var(--gold2)', fontWeight: 900, fontSize: 13 }}>① ドロップテーブル:</span>
          <select style={{ ...selStyle, flex: 1, minWidth: 200 }} value={ov.dropPlanIndex == null ? '' : String(ov.dropPlanIndex)} onChange={e => pickDropPlan(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">ランダム</option>
            {DROP_PLANS.map((d, i) => (<option key={i} value={i}>{d.label}</option>))}
          </select>
        </div>
        <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11.5, lineHeight: 1.6, flexShrink: 0 }}>
          テーブルを選ぶと下に各オーブが表示され、② 落ちるラウンドと ③ 中身・チャンピオンを個別に固定できます。「自動 / ランダム」のままの項目は従来通りの抽選です。
        </div>

        {/* ②③ オーブカードのグリッド */}
        <div style={{ flex: 1, minHeight: 80, overflowY: 'auto', paddingRight: 4 }}>
          {!dropPlanSel ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.4)', fontSize: 13, fontWeight: 700 }}>
              まずドロップテーブルを選択してください
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))', gap: 10 }}>
              {dropChips.map((t, i) => {
                const cfg = dcOrbs[i] || {};
                const meta = ORB_META[t];
                const typeNum = dropChips.slice(0, i).filter(x => x === t).length + 1; // 種類ごと番号
                const outcomes = t === 'comp' ? null : ORB_OUTCOMES[t];
                const selOutcome = cfg.outcome ? (outcomes || []).find(o => o.id === cfg.outcome) : null;
                const selCompItem = cfg.compId ? compItems.find(c => c.id === cfg.compId) : null;
                const hasAny = !!(cfg.round || cfg.outcome || cfg.compId || (cfg.champs || []).some(Boolean));
                return (
                  <div key={i} style={{ background: 'rgba(15,23,42,0.6)', border: `2px solid ${hasAny ? 'var(--gold2)' : 'var(--border)'}`, borderRadius: 12, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {/* カードヘッダー：種別＋ラウンド */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 900, color: meta.color, display: 'inline-flex', alignItems: 'center', gap: 7, flex: 1 }}>
                        {t === 'comp'
                          ? <img src={DROP_ICONS.comp} style={{ width: 26, height: 26, borderRadius: 5, flexShrink: 0 }} />
                          : <span style={{ fontSize: 17 }}>{meta.icon}</span>}
                        {meta.label} {typeNum}
                      </span>
                      <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>ラウンド:</span>
                      <select style={{ ...selStyle, padding: '7px 9px', fontSize: 12 }} value={cfg.round || ''} onChange={e => setOrbCfg(i, { round: e.target.value || null })}>
                        <option value="">自動</option>
                        <option value="1-2">1-2</option>
                        <option value="1-3">1-3</option>
                        <option value="1-4">1-4</option>
                      </select>
                    </div>

                    {/* 内容 */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)', flexShrink: 0 }}>内容:</span>
                      {t === 'comp' ? (
                        <React.Fragment>
                          {selCompItem && <img src={getMetaTFTItemUrl(selCompItem.name)} style={{ width: 26, height: 26, borderRadius: 5, border: '1px solid var(--gold)', background: '#1e293b', flexShrink: 0 }} />}
                          <select style={{ ...selStyle, flex: 1, minWidth: 0, padding: '7px 9px', fontSize: 12 }} value={cfg.compId || ''} onChange={e => setOrbCfg(i, { compId: e.target.value || null })}>
                            <option value="">ランダム</option>
                            {compItems.map(it => (<option key={it.id} value={it.id}>{getJaName(it.name)}</option>))}
                          </select>
                        </React.Fragment>
                      ) : (
                        <React.Fragment>
                          {selOutcome && (
                            <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center', flexShrink: 0 }}>
                              {selOutcome.icons.map((k, j) => (
                                <img key={j} src={iconUrl(k)} style={{ width: 24, height: 24, borderRadius: 4, border: '1px solid var(--border)', background: '#1e293b' }} />
                              ))}
                            </span>
                          )}
                          <select style={{ ...selStyle, flex: 1, minWidth: 0, padding: '7px 9px', fontSize: 12 }} value={cfg.outcome || ''} onChange={e => setOrbCfg(i, { outcome: e.target.value || null, champs: [] })}>
                            <option value="">ランダム</option>
                            {outcomes.map(o => (<option key={o.id} value={o.id}>{o.label}</option>))}
                          </select>
                        </React.Fragment>
                      )}
                    </div>

                    {/* チャンピオン指定（縦積み・列揃え） */}
                    {selOutcome && selOutcome.champs.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 6 }}>
                        <span style={{ fontSize: 11, color: 'var(--gold2)', fontWeight: 700 }}>└ チャンピオン:</span>
                        {selOutcome.champs.map((cost, slot) => {
                          const selChampId = (cfg.champs || [])[slot];
                          const selChamp = selChampId ? champsByCost(cost).find(c => c.id === selChampId) : null;
                          return (
                            <div key={slot} style={{ display: 'flex', gap: 7, alignItems: 'center', paddingLeft: 14 }}>
                              <img src={selChamp ? boardIcon(selChamp.id) : DROP_ICONS['c' + cost]}
                                style={{ width: 30, height: 30, borderRadius: 6, border: `2px solid ${selChamp ? COST_COLORS[cost] : 'var(--border)'}`, background: '#1e293b', objectFit: 'cover', flexShrink: 0 }} />
                              <select style={{ ...selStyle, flex: 1, minWidth: 0, padding: '7px 9px', fontSize: 12 }} value={selChampId || ''} onChange={e => setOrbChamp(i, slot, e.target.value || null)}>
                                <option value="">ランダム（{cost}コス）</option>
                                {champsByCost(cost).map(c => (<option key={c.id} value={c.id}>{c.jaName}</option>))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* フッター */}
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button onClick={clearOrbs} disabled={dropSetCount === 0}
            style={{ flex: '0 0 auto', padding: '11px 16px', borderRadius: 10, fontSize: 12.5, fontWeight: 700, cursor: dropSetCount === 0 ? 'default' : 'pointer',
              color: '#fff', background: dropSetCount === 0 ? 'rgba(80,20,20,0.35)' : 'rgba(80,20,20,0.7)', border: '1px solid var(--red)', opacity: dropSetCount === 0 ? 0.5 : 1 }}>
            ↺ オーブ設定をクリア
          </button>
          <button onClick={onBack} className="menu-btn" style={{ flex: 1, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)', fontWeight: 900 }}>
            ✓ 設定に戻る{dropPlanSel ? `（${dropSetCount}件指定中）` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 🛍️ ショップ指定 専用画面（設定から開く） ── */
function ShopPickerScreen({ ov, setOvKey, onBack }) {
  const ROUNDS = ['1-2', '1-3', '1-4', '2-1'];
  const allChamps = (typeof CHAMPS !== 'undefined' ? CHAMPS : []);
  const sp = (ov.shopPicks && typeof ov.shopPicks === 'object') ? ov.shopPicks : {};
  const getRow = (r) => Array.isArray(sp[r]) ? sp[r] : [null, null, null, null, null];
  const setSlot = (r, i, id) => {
    const next = {};
    ROUNDS.forEach(rr => {
      const row = [...getRow(rr)];
      if (rr === r) row[i] = id || null;
      next[rr] = row;
    });
    const any = ROUNDS.some(rr => next[rr].some(Boolean));
    setOvKey({ shopPicks: any ? next : null });
  };
  const clearAll = () => setOvKey({ shopPicks: null });
  const setCount = ROUNDS.reduce((n, r) => n + getRow(r).filter(Boolean).length, 0);
  const selStyle = { padding: '8px 9px', borderRadius: 8, background: 'rgba(15,23,42,0.9)', color: '#fff', border: '1px solid var(--border)', fontSize: 12, fontFamily: 'Noto Sans JP', cursor: 'pointer' };
  const costGroups = [1, 2, 3, 4, 5].map(cost => ({ cost, list: allChamps.filter(c => c.cost === cost) })).filter(g => g.list.length > 0);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 16,
      backgroundImage: homeBg(0.82),
      backgroundSize: HOME_BG_SIZE, backgroundPosition: HOME_BG_POS, animation: 'fadeIn 0.4s ease' }}>
      <div style={{ fontFamily: 'Orbitron', fontSize: 'clamp(18px,4vw,30px)', fontWeight: 900, color: '#fff', letterSpacing: 4, textShadow: '0 0 10px rgba(0,0,0,0.9), 0 0 18px var(--gold)', marginTop: 4 }}>🛍️ ショップを指定</div>

      <div style={{ width: 'min(1020px, 96vw)', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, background: 'rgba(8,16,26,0.85)', border: '1px solid var(--border)', borderRadius: 16, padding: 16, boxShadow: '0 20px 60px rgba(0,0,0,0.6)' }}>

        <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11.5, lineHeight: 1.6, flexShrink: 0 }}>
          各ラウンド<b style={{ color: '#fff' }}>開始時</b>のショップ5枠を固定できます。「ランダム」のままの枠は従来通りの抽選です。※リロール後のショップには適用されません。
        </div>

        {/* ラウンドごとのショップ行 */}
        <div style={{ flex: 1, minHeight: 80, overflowY: 'auto', paddingRight: 4, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {ROUNDS.map(r => {
            const row = getRow(r);
            const rowCount = row.filter(Boolean).length;
            return (
              <div key={r} style={{ background: 'rgba(15,23,42,0.6)', border: `2px solid ${rowCount > 0 ? 'var(--gold2)' : 'var(--border)'}`, borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <span style={{ fontFamily: 'Orbitron', fontSize: 14, fontWeight: 900, color: rowCount > 0 ? 'var(--gold2)' : '#fff', letterSpacing: 2 }}>📅 {r} のショップ</span>
                  {rowCount > 0 && <span style={{ fontSize: 10.5, fontWeight: 700, color: 'rgba(255,255,255,0.6)' }}>{rowCount}/5 指定中</span>}
                </div>
                {/* 5枠を横並び（狭い画面では折り返し） */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                  {[0, 1, 2, 3, 4].map(i => {
                    const selId = row[i];
                    const selChamp = selId ? allChamps.find(c => c.id === selId) : null;
                    return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(11,22,34,0.7)', border: `1px solid ${selChamp ? COST_COLORS[selChamp.cost] : 'var(--border)'}`, borderRadius: 9, padding: '7px 8px' }}>
                        <div style={{ width: 34, height: 34, borderRadius: 6, overflow: 'hidden', flexShrink: 0, background: '#1e293b', border: `2px solid ${selChamp ? COST_COLORS[selChamp.cost] : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {selChamp
              ? <img src={boardIcon(selChamp.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.35)' }}>{i + 1}</span>}
                        </div>
                        <select style={{ ...selStyle, flex: 1, minWidth: 0 }} value={selId || ''} onChange={e => setSlot(r, i, e.target.value || null)}>
                          <option value="">ランダム</option>
                          {costGroups.map(g => (
                            <optgroup key={g.cost} label={`${g.cost}コスト`}>
                              {g.list.map(c => (<option key={c.id} value={c.id}>{c.jaName}</option>))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* フッター */}
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button onClick={clearAll} disabled={setCount === 0}
            style={{ flex: '0 0 auto', padding: '11px 16px', borderRadius: 10, fontSize: 12.5, fontWeight: 700, cursor: setCount === 0 ? 'default' : 'pointer',
              color: '#fff', background: setCount === 0 ? 'rgba(80,20,20,0.35)' : 'rgba(80,20,20,0.7)', border: '1px solid var(--red)', opacity: setCount === 0 ? 0.5 : 1 }}>
            ↺ 全部ランダムに戻す
          </button>
          <button onClick={onBack} className="menu-btn" style={{ flex: 1, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)', fontWeight: 900 }}>
            ✓ 設定に戻る（{setCount}/20 指定中）
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 🎁 配布チャンピオン指定 専用画面（設定から開く） ──
   固定した遭遇（ビクター/ミィプシー/ミスフォーチュン/リサンドラ）が配る駒を1体ずつ指定する。 */
function EncChampPickerScreen({ ov, setOvKey, onBack }) {
  const encList = (typeof ENCOUNTERS !== 'undefined' ? ENCOUNTERS : []);
  const allChamps = (typeof CHAMPS !== 'undefined' ? CHAMPS : []);
  const selEncId = ov.encounter || null;
  const spec = selEncId ? ENC_CHAMP_SPECS[selEncId] : null;
  const selEnc = encList.find(e => e.id === selEncId) || null;
  const ec = (ov.encounterChamps && typeof ov.encounterChamps === 'object') ? ov.encounterChamps : {};
  const getArr = (id) => Array.isArray(ec[id]) ? ec[id] : [];
  const row = getArr(selEncId);
  const pool = spec ? allChamps.filter(c => c.cost === spec.cost) : [];
  const setSlot = (i, id) => {
    if (!selEncId || !spec) return;
    const arr = [];
    for (let k = 0; k < spec.count; k++) arr[k] = getArr(selEncId)[k] || null;
    arr[i] = id || null;
    const next = { ...ec };
    if (arr.some(Boolean)) next[selEncId] = arr; else delete next[selEncId];
    const any = Object.keys(next).some(k => (next[k] || []).some(Boolean));
    setOvKey({ encounterChamps: any ? next : null });
  };
  const clearThis = () => {
    if (!selEncId) return;
    const next = { ...ec }; delete next[selEncId];
    const any = Object.keys(next).some(k => (next[k] || []).some(Boolean));
    setOvKey({ encounterChamps: any ? next : null });
  };
  const setCount = row.filter(Boolean).length;
  const selStyle = { padding: '8px 9px', borderRadius: 8, background: 'rgba(15,23,42,0.9)', color: '#fff', border: '1px solid var(--border)', fontSize: 12, fontFamily: 'Noto Sans JP', cursor: 'pointer' };

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 16,
      backgroundImage: homeBg(0.82),
      backgroundSize: HOME_BG_SIZE, backgroundPosition: HOME_BG_POS, animation: 'fadeIn 0.4s ease' }}>
      <div style={{ fontFamily: 'Orbitron', fontSize: 'clamp(18px,4vw,30px)', fontWeight: 900, color: '#fff', letterSpacing: 4, textShadow: '0 0 10px rgba(0,0,0,0.9), 0 0 18px var(--gold)', marginTop: 4 }}>🎁 配布チャンピオンを指定</div>

      <div style={{ width: 'min(760px, 96vw)', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, background: 'rgba(8,16,26,0.85)', border: '1px solid var(--border)', borderRadius: 16, padding: 16, boxShadow: '0 20px 60px rgba(0,0,0,0.6)' }}>

        {!spec ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, textAlign: 'center', padding: 20 }}>
            <div style={{ fontSize: 40 }}>🎲</div>
            <div style={{ color: '#fff', fontWeight: 900, fontSize: 15 }}>先に「遭遇を選択」で配布のある遭遇を固定してください</div>
            <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12.5, lineHeight: 1.7 }}>
              駒を配る遭遇：<b style={{ color: '#fff' }}>ビクター</b>（1コス★2×1）／<b style={{ color: '#fff' }}>ミィプシー</b>（2コス×1）／<b style={{ color: '#fff' }}>ミスフォーチュン</b>（3コス×1）／<b style={{ color: '#fff' }}>リサンドラ</b>（1コス×5）<br />
              {selEnc ? `現在の固定遭遇「${selEnc.champ}」は駒を配りません。` : '遭遇がランダムのままだと指定できません。'}
            </div>
          </div>
        ) : (
          <React.Fragment>
            <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11.5, lineHeight: 1.6, flexShrink: 0 }}>
              固定遭遇 <b style={{ color: 'var(--gold2)' }}>{selEnc ? selEnc.champ : ''}</b>（{spec.label}）が配る駒を指定できます。「ランダム」のままの枠は従来通りの抽選です。
            </div>
            <div style={{ flex: 1, minHeight: 80, overflowY: 'auto', paddingRight: 4, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
              {Array.from({ length: spec.count }).map((_, i) => {
                const selId = row[i] || null;
                const selChamp = selId ? allChamps.find(c => c.id === selId) : null;
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(11,22,34,0.7)', border: `1px solid ${selChamp ? COST_COLORS[selChamp.cost] : 'var(--border)'}`, borderRadius: 10, padding: '9px 10px' }}>
                    <div style={{ width: 40, height: 40, borderRadius: 7, overflow: 'hidden', flexShrink: 0, background: '#1e293b', border: `2px solid ${selChamp ? COST_COLORS[selChamp.cost] : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                      {selChamp
                        ? <React.Fragment>
                            <img src={boardIcon(selChamp.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            {spec.star > 1 && <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'scale(0.6)', transformOrigin: 'bottom' }}><Stars star={spec.star} /></div>}
                          </React.Fragment>
                        : <span style={{ fontSize: 15, color: 'rgba(255,255,255,0.35)' }}>{i + 1}</span>}
                    </div>
                    <select style={{ ...selStyle, flex: 1, minWidth: 0 }} value={selId || ''} onChange={e => setSlot(i, e.target.value || null)}>
                      <option value="">ランダム（{i + 1}体目）</option>
                      {pool.map(c => (<option key={c.id} value={c.id}>{c.jaName}</option>))}
                    </select>
                  </div>
                );
              })}
            </div>
          </React.Fragment>
        )}

        {/* フッター */}
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button onClick={clearThis} disabled={setCount === 0}
            style={{ flex: '0 0 auto', padding: '11px 16px', borderRadius: 10, fontSize: 12.5, fontWeight: 700, cursor: setCount === 0 ? 'default' : 'pointer',
              color: '#fff', background: setCount === 0 ? 'rgba(80,20,20,0.35)' : 'rgba(80,20,20,0.7)', border: '1px solid var(--red)', opacity: setCount === 0 ? 0.5 : 1 }}>
            ↺ この遭遇をランダムに戻す
          </button>
          <button onClick={onBack} className="menu-btn" style={{ flex: 1, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)', fontWeight: 900 }}>
            ✓ 設定に戻る{spec ? `（${setCount}/${spec.count} 指定中）` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── メインアプリ ── */
/* ── メインアプリ ── */
function SettingsScreen({ bindings, onChange, overrides = DEFAULT_OVERRIDES, onChangeOverrides = () => {}, onBack, onStartNewGame = null, backLabel = 'メニューに戻る' }) {
  const [local, setLocal] = useState(bindings);
  const [listening, setListening] = useState(null); // 入力待ち中のアクションID
  const [note, setNote] = useState('');
  const [ov, setOv] = useState(overrides);          // 🌟 ゲーム内設定のオーバーライド
  const [augPickerOpen, setAugPickerOpen] = useState(false); // 🌟 オーグメント指定の別画面
  const [dropPickerOpen, setDropPickerOpen] = useState(false); // 🌟 ドロップ設定の別画面
  const [shopPickerOpen, setShopPickerOpen] = useState(false); // 🌟 ショップ指定の別画面
  const [encPickerOpen, setEncPickerOpen] = useState(false); // 🎁 配布チャンピオン指定の別画面

  // 入力待ち中：次に押されたキーを割り当てる
  useEffect(() => {
    if (!listening) return;
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      let k = e.key;
      if (k === 'Escape') { setListening(null); setNote(''); return; }
      if (k === ' ') k = 'space'; else k = k.toLowerCase();
      if (['shift','control','alt','meta','capslock','tab','contextmenu','dead'].includes(k)) {
        setNote('そのキーは割り当てできません'); return;
      }
      const dup = ACTION_ORDER.find(id => id !== listening && local[id] === k);
      if (dup) { setNote(`「${ACTION_LABELS[dup]}」と重複しています`); return; }
      const next = { ...local, [listening]: k };
      setLocal(next); onChange(next); setListening(null); setNote('');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, local, onChange]);

  const resetDefault = () => { setLocal({ ...DEFAULT_KEYBINDINGS }); onChange({ ...DEFAULT_KEYBINDINGS }); setNote(''); setListening(null); };

  // 🌟 ===== ゲーム内設定（オーバーライド） =====
  const encList = ((typeof ENCOUNTERS !== 'undefined' && Array.isArray(ENCOUNTERS)) ? ENCOUNTERS : []).filter(e => !e.hidden);   // 🙈 非表示は選べない
  const augData = (typeof AUGMENTS_DATA !== 'undefined' && AUGMENTS_DATA) ? AUGMENTS_DATA : { silver:[], gold:[], prismatic:[] };

  const TIER_JA = { silver:'シルバー', gold:'ゴールド', prismatic:'プリズム' };
  const setOvKey = (patch) => { const next = { ...ov, ...patch }; setOv(next); onChangeOverrides(next); };
  const resetOverrides = () => { const d = { ...DEFAULT_OVERRIDES }; setOv(d); onChangeOverrides(d); };

  const selEnc = encList.find(e => e.id === ov.encounter) || null;
  const forcedTier = selEnc ? (selEnc.augmentForceTier || null) : null; // 遭遇によるティア固定

  // 遭遇の選択肢：手動でティアを選んでいる時、別ティアを固定する遭遇は選択不可
  const encDisabled = (e) => !!(ov.augmentTier && e.augmentForceTier && e.augmentForceTier !== ov.augmentTier);

  const pickEncounter = (id) => {
    const e = encList.find(x => x.id === id);
    const patch = { encounter: id || null };
    if (e && e.augmentForceTier) patch.augmentTier = null; // 遭遇がティアを固定 → 手動ティアは解除
    setOvKey(patch);
  };
  const pickAugmentTier = (tier) => {
    if (forcedTier) return; // 遭遇で固定中はいじれない
    const patch = { augmentTier: tier || null };
    if (tier && selEnc && selEnc.augmentForceTier && selEnc.augmentForceTier !== tier) patch.encounter = null; // 矛盾する遭遇を解除
    setOvKey(patch);
  };

  // 🌟 ===== オーグメント指定（別画面ピッカーで設定） =====
  const augPicks = (ov.augmentPicks && typeof ov.augmentPicks === 'object')
    ? ov.augmentPicks
    : { initial:[null,null,null], reroll:[null,null,null] };
  const augInit = Array.isArray(augPicks.initial) ? augPicks.initial : [null,null,null];
  const augRe   = Array.isArray(augPicks.reroll)  ? augPicks.reroll  : [null,null,null];
  const augSetCount = [...augInit, ...augRe].filter(Boolean).length;
  // ピッカー画面へ渡す現在値
  const augPickerValue = {
    initial: [ augInit[0]||null, augInit[1]||null, augInit[2]||null ],
    reroll:  [ augRe[0]||null,   augRe[1]||null,   augRe[2]||null   ],
  };
  const applyAugPicks = (next) => {
    const anySet = [...(next.initial||[]), ...(next.reroll||[])].some(Boolean);
    setOvKey({ augmentPicks: anySet ? next : null });
  };

  // 🌟 ===== ドロップ設定（別画面ピッカーで設定） =====
  const dropPlanSel = (ov.dropPlanIndex != null && DROP_PLANS[ov.dropPlanIndex]) ? DROP_PLANS[ov.dropPlanIndex] : null;
  const dcOrbs = (ov.dropConfig && ov.dropConfig.planIndex === ov.dropPlanIndex && Array.isArray(ov.dropConfig.orbs)) ? ov.dropConfig.orbs : [];
  const dropSetCount = dcOrbs.filter(o => o && (o.round || o.outcome || o.compId || (o.champs || []).some(Boolean))).length;

  // スタイル
  const secTitle = { color:'#fff', fontWeight:900, fontSize:14, marginTop:22, marginBottom:10, borderTop:'1px solid var(--border)', paddingTop:16 };
  const fLabel = { color:'rgba(255,255,255,0.85)', fontWeight:700, fontSize:12.5, marginBottom:6 };
  const selStyle = { width:'100%', padding:'9px 10px', borderRadius:8, background:'rgba(15,23,42,0.9)', color:'#fff', border:'1px solid var(--border)', fontSize:12.5, fontFamily:'Noto Sans JP', cursor:'pointer' };
  const chip = (active, disabled) => ({ padding:'7px 11px', borderRadius:8, fontSize:12, fontWeight:700, cursor: disabled?'not-allowed':'pointer', color: disabled?'rgba(255,255,255,0.3)':(active?'#08101a':'#fff'), background: active?'var(--gold2)':'rgba(255,255,255,0.06)', border:`1px solid ${active?'var(--gold2)':'var(--border)'}`, opacity: disabled?0.55:1, transition:'all 0.12s' });
  const rowStyle = { display:'flex', alignItems:'center', justifyContent:'space-between', gap:16, padding:'14px 18px', background:'rgba(15,23,42,0.55)', border:'1px solid var(--border)', borderRadius:10 };

  const tierOpts = [ {v:null,l:'ランダム'}, {v:'silver',l:'シルバー'}, {v:'gold',l:'ゴールド'}, {v:'prismatic',l:'プリズム'} ];
  const effTier = forcedTier || ov.augmentTier || null;

  // 🌟 オーグメント指定は専用の別画面で行う
  if (augPickerOpen) {
    return (
      <AugmentPickerScreen
        augData={augData}
        value={augPickerValue}
        onChange={applyAugPicks}
        onBack={() => setAugPickerOpen(false)}
      />
    );
  }

  // 🌟 ドロップ設定も専用の別画面で行う
  if (dropPickerOpen) {
    return (
      <DropPickerScreen
        ov={ov}
        setOvKey={setOvKey}
        onBack={() => setDropPickerOpen(false)}
      />
    );
  }

  // 🌟 ショップ指定も専用の別画面で行う
  if (shopPickerOpen) {
    return (
      <ShopPickerScreen
        ov={ov}
        setOvKey={setOvKey}
        onBack={() => setShopPickerOpen(false)}
      />
    );
  }

  // 🎁 配布チャンピオン指定も専用の別画面で行う
  if (encPickerOpen) {
    return (
      <EncChampPickerScreen
        ov={ov}
        setOvKey={setOvKey}
        onBack={() => setEncPickerOpen(false)}
      />
    );
  }

  return (
    <div style={{ height:'100vh', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:18, backgroundImage:homeBg(0.78), backgroundSize:HOME_BG_SIZE, backgroundPosition:HOME_BG_POS, padding:16, animation:'fadeIn 0.6s ease' }}>
      <div style={{ fontFamily:'Orbitron', fontSize:'clamp(20px,4.5vw,36px)', fontWeight:900, color:'#fff', letterSpacing:6, textShadow:'0 0 10px rgba(0,0,0,0.9), 0 0 20px var(--gold)' }}>
        ⚙️ 設定
      </div>
      <div style={{ width:'min(460px, 94vw)', maxHeight:'82vh', overflowY:'auto', background:'rgba(8,16,26,0.82)', border:'1px solid var(--border)', borderRadius:16, padding:22, boxShadow:'0 20px 60px rgba(0,0,0,0.6)' }}>

        {/* ===== キー割り当て ===== */}
        <div style={{ color:'var(--text-inv)', fontWeight:900, fontSize:15, marginBottom:6 }}>キー割り当て</div>
        <div style={{ color:'rgba(255,255,255,0.6)', fontSize:12, marginBottom:14 }}>
          ゲーム中、カーソルを駒に乗せて売却キーを押すと売却できます。
        </div>
        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
          {ACTION_ORDER.map(id => (
            <div key={id} style={rowStyle}>
              <span style={{ color:'#fff', fontWeight:700, fontSize:14 }}>{ACTION_LABELS[id]}</span>
              <button
                onClick={() => { setListening(id); setNote('割り当てたいキーを押してください（Escでキャンセル）'); }}
                style={{ minWidth:88, height:40, borderRadius:8, cursor:'pointer', fontFamily:'Orbitron', fontWeight:700, fontSize:15,
                  color: listening===id ? '#08101a' : '#fff', background: listening===id ? 'var(--gold2)' : 'rgba(255,255,255,0.06)',
                  border: `2px solid ${listening===id ? 'var(--gold2)' : 'var(--blue)'}`, boxShadow: listening===id ? '0 0 16px var(--gold)' : 'none', transition:'all 0.15s' }}>
                {listening===id ? '入力待ち…' : fmtKey(local[id])}
              </button>
            </div>
          ))}
        </div>
        <div style={{ minHeight:18, marginTop:10, color:'var(--gold2)', fontSize:12, textAlign:'center' }}>{note}</div>
        <button className="menu-btn" style={{ width:'100%', marginTop:4, background:'rgba(15,23,42,0.8)', color:'#fff', borderColor:'var(--border)', fontSize:13 }} onClick={resetDefault}>
          キーを既定に戻す
        </button>

        {/* ===== ゲーム内設定（手動セットアップ） ===== */}
        <div style={secTitle}>🎮 ゲーム内設定（手動セットアップ）</div>
        <div style={{ color:'rgba(255,255,255,0.6)', fontSize:11.5, marginBottom:14, lineHeight:1.5 }}>
          各項目を「ランダム」のままにすると従来通りランダムです。設定するとその試合で固定されます。
        </div>

        {/* 遭遇を選択（画像＋遭遇名） */}
        <div style={{ marginBottom:18 }}>
          <div style={fLabel}>遭遇を選択</div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(200px, 1fr))', gap:8 }}>
            {/* ランダム */}
            <div onClick={() => pickEncounter('')}
              style={{ display:'flex', alignItems:'center', gap:8, padding:8, borderRadius:10, cursor:'pointer',
                border:`2px solid ${!ov.encounter?'var(--gold2)':'var(--border)'}`, background: !ov.encounter?'rgba(212,175,55,0.12)':'rgba(15,23,42,0.5)' }}>
              <div style={{ width:40, height:40, borderRadius:8, flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, background:'#0b1622' }}>🎲</div>
              <div style={{ fontSize:12, fontWeight:700, color: !ov.encounter?'var(--gold2)':'#fff' }}>ランダム</div>
            </div>
            {encList.map(e => {
              const active = ov.encounter === e.id;
              const disabled = encDisabled(e);
              const imgKey = encChampImg(e);
              return (
                <div key={e.id} onClick={() => { if (!disabled) pickEncounter(e.id); }}
                  style={{ display:'flex', alignItems:'center', gap:8, padding:8, borderRadius:10, cursor: disabled?'not-allowed':'pointer', opacity: disabled?0.4:1,
                    border:`2px solid ${active?'var(--gold2)':'var(--border)'}`, background: active?'rgba(212,175,55,0.12)':'rgba(15,23,42,0.5)', boxShadow: active?'0 0 10px var(--gold)':'none', transition:'all 0.12s' }}>
                  <div style={{ position:'relative', width:40, height:40, borderRadius:8, flexShrink:0, overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, background: (e.color||'#0b1622')+'33', border:`1px solid ${e.color||'var(--border)'}` }}>
                    <span>{e.icon}</span>
                        {imgKey && <img src={boardIcon(imgKey)} alt={e.champ} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} onError={(ev) => { ev.target.style.display = 'none'; }} />}
                  </div>
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontSize:12, fontWeight:900, color: active?'var(--gold2)':'#fff', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{e.champ}</div>
                    <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{e.jaName}</div>
                    {e.augmentForceTier && <div style={{ fontSize:9.5, fontWeight:700, color:'var(--gold2)' }}>{TIER_JA[e.augmentForceTier]}固定{disabled?'（不一致）':''}</div>}
                  </div>
                </div>
              );
            })}
          </div>
          {forcedTier && (
            <div style={{ marginTop:8, color:'var(--gold2)', fontSize:11 }}>※ この遭遇はオーグメントを「{TIER_JA[forcedTier]}」に固定します。</div>
          )}
        </div>

        {/* 🎯 開始時デフォルト1コス指定 */}
        <div style={{ marginBottom:16 }}>
          <div style={fLabel}>🎯 開始時の1コス <span style={{ color:'rgba(255,255,255,0.45)', fontWeight:400 }}>（遭遇に関係なく1-1で配られる駒を固定）</span></div>
          <select style={selStyle} value={ov.startChamp || ''} onChange={e => setOvKey({ startChamp: e.target.value || null })}>
            <option value="">ランダム</option>
            {(typeof CHAMPS !== 'undefined' ? CHAMPS : []).filter(c => c.cost === 1).map(c => (<option key={c.id} value={c.id}>{c.jaName}</option>))}
          </select>
          {ov.encounter && ['viktor','miipsy','missfortune','lissandra'].includes(ov.encounter) && (
            <div style={{ marginTop:6, color:'rgba(255,255,255,0.5)', fontSize:11 }}>※ 現在の固定遭遇は独自に駒を配るため、この指定は無効です（下の「配布チャンピオン」で指定してください）。</div>
          )}
        </div>

        {/* 🎁 配布チャンピオン指定（別画面ピッカー） */}
        <div style={{ marginBottom:16 }}>
          <div style={fLabel}>🎁 配布チャンピオン <span style={{ color:'rgba(255,255,255,0.45)', fontWeight:400 }}>（遭遇でもらえる駒を固定）</span></div>
          {(() => {
            const spec = ov.encounter ? ENC_CHAMP_SPECS[ov.encounter] : null;
            const arr = (ov.encounterChamps && ov.encounterChamps[ov.encounter]) || [];
            const cnt = Array.isArray(arr) ? arr.filter(Boolean).length : 0;
            return (
              <button onClick={() => setEncPickerOpen(true)}
                style={{ width:'100%', padding:'13px 16px', borderRadius:10, cursor:'pointer', fontFamily:'Noto Sans JP', fontWeight:900, fontSize:13.5,
                  display:'flex', alignItems:'center', justifyContent:'center', gap:10, transition:'all 0.15s',
                  color: cnt>0 ? '#08101a' : '#fff',
                  background: cnt>0 ? 'var(--gold2)' : 'rgba(15,23,42,0.85)',
                  border:`2px solid ${cnt>0 ? 'var(--gold2)' : 'var(--blue)'}`,
                  boxShadow: cnt>0 ? '0 0 14px var(--gold)' : 'none' }}>
                配布チャンピオンを指定
                <span style={{ fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:20,
                  background: cnt>0 ? 'rgba(8,16,26,0.25)' : 'rgba(255,255,255,0.12)',
                  color: cnt>0 ? '#08101a' : 'rgba(255,255,255,0.8)' }}>
                  {spec ? (cnt>0 ? `${cnt}/${spec.count} 指定中` : '未指定') : '遭遇を固定で有効'}
                </span>
              </button>
            );
          })()}
        </div>

        {/* オーグメントティア */}
        <div style={{ marginBottom:16 }}>
          <div style={fLabel}>オーグメントティア</div>
          <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
            {tierOpts.map(t => {
              const active = (effTier || null) === t.v;
              const disabled = !!forcedTier; // 遭遇で固定中は変更不可
              return (
                <button key={String(t.v)} onClick={() => pickAugmentTier(t.v)} disabled={disabled} style={chip(active, disabled)}>{t.l}</button>
              );
            })}
          </div>
          {forcedTier && <div style={{ marginTop:6, color:'rgba(255,255,255,0.5)', fontSize:11 }}>遭遇により「{TIER_JA[forcedTier]}」固定中（変更不可）</div>}
          {!forcedTier && ov.augmentTier && <div style={{ marginTop:6, color:'rgba(255,255,255,0.5)', fontSize:11 }}>※ 別ティアを固定する遭遇は選択できなくなります。</div>}
        </div>


        {/* 📦 ドロップ設定（別画面ピッカー） */}
        <div style={{ marginBottom:16 }}>
          <div style={fLabel}>📦 ドロップ設定 <span style={{ color:'rgba(255,255,255,0.45)', fontWeight:400 }}>（テーブル・順番・中身を固定）</span></div>
          <button
            onClick={() => setDropPickerOpen(true)}
            style={{ width:'100%', padding:'13px 16px', borderRadius:10, cursor:'pointer', fontFamily:'Noto Sans JP', fontWeight:900, fontSize:13.5,
              display:'flex', alignItems:'center', justifyContent:'center', gap:10, transition:'all 0.15s',
              color: dropPlanSel ? '#08101a' : '#fff',
              background: dropPlanSel ? 'var(--gold2)' : 'rgba(15,23,42,0.85)',
              border:`2px solid ${dropPlanSel ? 'var(--gold2)' : 'var(--blue)'}`,
              boxShadow: dropPlanSel ? '0 0 14px var(--gold)' : 'none' }}>
            ドロップを指定
            <span style={{ fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:20,
              background: dropPlanSel ? 'rgba(8,16,26,0.25)' : 'rgba(255,255,255,0.12)',
              color: dropPlanSel ? '#08101a' : 'rgba(255,255,255,0.8)' }}>
              {dropPlanSel ? `${dropPlanSel.label.replace(/【(BASE|HIGH)】/, '')}${dropSetCount > 0 ? ` ・ ${dropSetCount}件指定` : ''}` : '未指定'}
            </span>
          </button>
        </div>

        {/* 🛍️ ショップ指定（別画面ピッカー） */}
        <div style={{ marginBottom:16 }}>
          <div style={fLabel}>🛍️ ショップ指定 <span style={{ color:'rgba(255,255,255,0.45)', fontWeight:400 }}>（各ラウンド開始時の5枠を固定）</span></div>
          {(() => {
            const spRows = (ov.shopPicks && typeof ov.shopPicks === 'object') ? ov.shopPicks : {};
            const shopSetCount = ['1-2','1-3','1-4','2-1'].reduce((n, r) => n + (Array.isArray(spRows[r]) ? spRows[r].filter(Boolean).length : 0), 0);
            return (
              <button
                onClick={() => setShopPickerOpen(true)}
                style={{ width:'100%', padding:'13px 16px', borderRadius:10, cursor:'pointer', fontFamily:'Noto Sans JP', fontWeight:900, fontSize:13.5,
                  display:'flex', alignItems:'center', justifyContent:'center', gap:10, transition:'all 0.15s',
                  color: shopSetCount>0 ? '#08101a' : '#fff',
                  background: shopSetCount>0 ? 'var(--gold2)' : 'rgba(15,23,42,0.85)',
                  border:`2px solid ${shopSetCount>0 ? 'var(--gold2)' : 'var(--blue)'}`,
                  boxShadow: shopSetCount>0 ? '0 0 14px var(--gold)' : 'none' }}>
                ショップを指定
                <span style={{ fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:20,
                  background: shopSetCount>0 ? 'rgba(8,16,26,0.25)' : 'rgba(255,255,255,0.12)',
                  color: shopSetCount>0 ? '#08101a' : 'rgba(255,255,255,0.8)' }}>
                  {shopSetCount>0 ? `${shopSetCount}/20 指定中` : '未指定'}
                </span>
              </button>
            );
          })()}
        </div>

        {/* オーグメント指定（別画面ピッカー） */}
        <div style={{ marginBottom:8 }}>
          <div style={fLabel}>🎯 オーグメント指定 <span style={{ color:'rgba(255,255,255,0.45)', fontWeight:400 }}>（2-1の提示を固定）</span></div>
          <button
            onClick={() => setAugPickerOpen(true)}
            style={{ width:'100%', padding:'13px 16px', borderRadius:10, cursor:'pointer', fontFamily:'Noto Sans JP', fontWeight:900, fontSize:13.5,
              display:'flex', alignItems:'center', justifyContent:'center', gap:10, transition:'all 0.15s',
              color: augSetCount>0 ? '#08101a' : '#fff',
              background: augSetCount>0 ? 'var(--gold2)' : 'rgba(15,23,42,0.85)',
              border:`2px solid ${augSetCount>0 ? 'var(--gold2)' : 'var(--blue)'}`,
              boxShadow: augSetCount>0 ? '0 0 14px var(--gold)' : 'none' }}>
            オーグメントを指定
            <span style={{ fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:20,
              background: augSetCount>0 ? 'rgba(8,16,26,0.25)' : 'rgba(255,255,255,0.12)',
              color: augSetCount>0 ? '#08101a' : 'rgba(255,255,255,0.8)' }}>
              {augSetCount>0 ? `${augSetCount}/6 指定中` : '未指定'}
            </span>
          </button>
        </div>

        <button className="menu-btn" style={{ width:'100%', marginTop:14, background:'rgba(80,20,20,0.7)', color:'#fff', borderColor:'var(--red)', fontSize:13 }} onClick={resetOverrides}>
          ゲーム内設定をすべてランダムに戻す
        </button>

        {/* 結果画面などから開いた場合：この設定で新しいゲームを開始 */}
        {onStartNewGame && (
          <button className="menu-btn" style={{ width:'100%', marginTop:18, background:'var(--teal)', color:'#fff', borderColor:'var(--teal)', fontWeight:900 }} onClick={onStartNewGame}>
            ▶ この設定で新しいゲームを開始
          </button>
        )}

        {/* 戻る */}
        <button className="menu-btn" style={{ width:'100%', marginTop: onStartNewGame ? 10 : 18, background:'var(--blue)', color:'#fff', borderColor:'var(--blue)' }} onClick={onBack}>
          {backLabel}
        </button>
      </div>
    </div>
  );
}

/* ── 📜 回答履歴画面（自分がプレイした結果の一覧・盤面閲覧） ──
   🌐 アカウント連携済みならサーバー（Firestore）に残っている自分の記録を優先し、
   💾 サーバーに無い分（未連携時のプレイ・送信前のプレイ等）をローカルから補完する。 */
function HistoryScreen({ account, onChangeAccount, onBack, onPlay }) {
  const recKey = (x) => `${x.statSeed || x.seed}|${x.ts}`;
  const [items, setItems] = useState(() => loadMyHistory().slice().reverse()); // まずローカル（新しい順）
  const [loading, setLoading] = useState(false);
  const [serverMode, setServerMode] = useState(false);  // 🌐 サーバー取得に成功したか
  const [errMsg, setErrMsg] = useState(null);
  const [replayView, setReplayView] = useState(null); // 🎬 振り返り再生中 { frames, seed }
  const [copiedKey, setCopiedKey] = useState(null);    // 🔗 共有URLコピー完了表示
  const [selKey, setSelKey] = useState(null);   // 📍 選択中の履歴（recKeyで保持。サーバーマージで順序が変わってもズレない）
  const [statsSeed, setStatsSeed] = useState(null);   // 📊 ドロワーで開く統計用シード
  const [gateOpen, setGateOpen] = useState(false);    // 🔐 アカウント連携ゲート
  const pendingStatsRef = useRef(null);

  // 🌐 サーバーの自分の記録を取得してローカルとマージ（サーバー優先・同一ゲームは重複排除）
  useEffect(() => {
    const uid = uidOfAccount(account);
    if (!uid) { setServerMode(false); setItems(loadMyHistory().slice().reverse()); return; }
    let alive = true;
    (async () => {
      setLoading(true); setErrMsg(null);
      const res = await fetchMyRecords(uid);
      if (!alive) return;
      if (res.shared) {
        const server = (res.records || []).map(r => ({
          seed: String(r.seed || '').split('~')[0],
          statSeed: r.seed || '',
          ov: r.ov || '',
          ts: r.ts || 0,
          data: r.data || {},
          replay: r.replay || [],   // 🎬 振り返り用（サーバー記録のみ持つ）
          fromServer: true,
        }));
        const map = new Map();
        loadMyHistory().forEach(l => map.set(recKey(l), l));   // 💾 ローカルを先に入れて…
        server.forEach(s => map.set(recKey(s), s));            // 🌐 同一ゲームはサーバー側で上書き（優先）
        const merged = [...map.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0));
        setItems(merged);
        setServerMode(true);
      } else {
        if (res.error) setErrMsg(res.error);
        setServerMode(false);
        setItems(loadMyHistory().slice().reverse());
      }
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [account]);

  // 📍 items が更新されたら、選択が失われていれば先頭（最新）を自動選択する
  useEffect(() => {
    if (items.length === 0) { if (selKey !== null) setSelKey(null); return; }
    if (!items.some(i => recKey(i) === selKey)) setSelKey(recKey(items[0]));
  }, [items]);

  const champById = (id) => (typeof CHAMPS !== 'undefined' ? CHAMPS : []).find(c => c.id === id);
  const TIER_TXT = { silver: 'var(--silver)', gold: 'var(--gold2)', prismatic: 'var(--prismatic)' };
  const fmtDate = (ts) => { try { const d = new Date(ts); return `${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; } catch (e) { return ''; } };

  // 🔐 「みんなの結果」：未連携なら連携画面へ → 連携成立後に自動でドロワーを開く
  const openStats = (rec) => {
    if (!accountComplete(account)) { pendingStatsRef.current = rec.statSeed || rec.seed; setGateOpen(true); return; }
    setStatsSeed(rec.statSeed || rec.seed);
  };
  useEffect(() => {
    if (gateOpen && accountComplete(account)) {
      setGateOpen(false);
      if (pendingStatsRef.current) { setStatsSeed(pendingStatsRef.current); pendingStatsRef.current = null; }
    }
  }, [account, gateOpen]);

  // 🗑 削除はローカル保存分のみ（サーバーの記録はみんなの統計の一部なので消さない）
  const removeAt = (rec) => {
    const next = loadMyHistory().filter(l => recKey(l) !== recKey(rec));
    saveMyHistory(next);
    setItems(prev => prev.filter(i => recKey(i) !== recKey(rec)));
    if (selKey === recKey(rec)) setSelKey(null);   // 選択中を消したら先頭が再選択される（上のuseEffect）
  };
  const removeAll = () => {
    if (!window.confirm('ローカルに保存された回答履歴をすべて削除しますか？（この操作は取り消せません）\n※ サーバーに保存済みの記録は残ります')) return;
    saveMyHistory([]);
    setItems(prev => prev.filter(i => i.fromServer));
    setSelKey(null);
  };

  // 🔗 共有URLを生成してクリップボードへコピー（ゲーム開始時と同じ ?seed=…&s=/&ov= 形式）
  const copyShareUrl = (rec) => {
    let query = `?seed=${rec.seed}`;
    const ovCode = rec.ov || '';
    if (ovCode && seedStatsShared()) { const code = overridesHash(ovCode); saveShareCode(ovCode); query += `&s=${code}`; }
    else if (ovCode) { query += `&ov=${ovCode}`; }
    const url = `${window.location.origin}${window.location.pathname}${query}`;
    const done = () => { setCopiedKey(recKey(rec)); setTimeout(() => setCopiedKey(null), 1600); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(() => window.prompt('共有URL', url));
      else { window.prompt('共有URL', url); }
    } catch (e) { window.prompt('共有URL', url); }
  };

  const BG = homeBg(0.75);
  const selRec = items.find(i => recKey(i) === selKey) || null;

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'row', overflow: 'hidden',
      backgroundImage: BG, backgroundSize: HOME_BG_SIZE, backgroundPosition: HOME_BG_POS, animation: 'fadeIn 0.5s ease' }}>

      {/* 🔐 アカウント連携ゲート */}
      {gateOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9998 }}>
          <AccountScreen account={account} onChangeAccount={onChangeAccount} onBack={() => setGateOpen(false)} />
        </div>
      )}

      {/* 📊 みんなの結果ドロワー */}
      <SeedStatsDrawer seed={statsSeed || ''} open={!!statsSeed} onClose={() => setStatsSeed(null)} />

      {/* 🎬 振り返り再生（サーバー記録に手順がある場合） */}
      {replayView && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
          <ReplayViewer history={replayView.frames} seed={replayView.seed} onClose={() => setReplayView(null)} />
        </div>
      )}

      {/* ══════════ 左カラム：シード値のリスト ══════════ */}
      <div style={{ width: 'clamp(260px, 42%, 440px)', height: '100%', display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 12px', boxSizing: 'border-box', borderRight: '1px solid rgba(255,255,255,0.15)', background: 'rgba(0,0,0,0.28)' }}>
        {/* ヘッダー */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexShrink: 0 }}>
          <div style={{ fontFamily: 'Orbitron', fontSize: 17, fontWeight: 900, color: '#fff', letterSpacing: 2, textShadow: '0 0 10px var(--gold)' }}>📜 回答履歴</div>
          <button className="menu-btn" style={{ padding: '7px 12px', fontSize: 11.5, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)' }} onClick={onBack}>戻る</button>
        </div>

        {/* 取得元 */}
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', flexShrink: 0, lineHeight: 1.45 }}>
          {loading ? '⏳ サーバーの記録を読み込み中…'
            : serverMode ? '🌐 サーバー優先表示中（不足分は 💾 で補完）'
            : uidOfAccount(account)
              ? <span>⚠ サーバー取得に失敗（💾 のみ表示）{errMsg ? `: ${errMsg}` : ''}</span>
              : '💾 このブラウザの記録のみ（連携でサーバー記録も表示）'}
        </div>

        {/* リスト本体 */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 2 }}>
          {items.length === 0 && (
            <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.7)', fontSize: 12, padding: 24, lineHeight: 1.9, background: 'rgba(8,16,26,0.7)', borderRadius: 10, border: '1px solid var(--border)' }}>
              まだ回答履歴がありません。<br />ゲームを最後までプレイすると、ここに保存されます。
            </div>
          )}
          {items.map((rec, idx) => {
            const sel = recKey(rec) === selKey;
            const d = rec.data || {};
            return (
              <div key={rec.ts + '_' + idx} onClick={() => setSelKey(recKey(rec))}
                style={{ cursor: 'pointer', border: `1px solid ${sel ? 'var(--gold2)' : 'var(--border)'}`, borderRadius: 9, padding: '8px 10px',
                  background: sel ? 'rgba(212,175,55,0.16)' : 'rgba(8,16,26,0.85)', boxShadow: sel ? '0 0 12px rgba(212,175,55,0.4)' : 'none', transition: 'all 0.12s' }}>
                <div style={{ fontSize: 12, fontWeight: 900, color: '#fff', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: 'Orbitron', letterSpacing: 1 }}>SEED: {rec.seed}</span>
                  {rec.ov ? <span style={{ fontSize: 9.5, color: 'var(--gold2)' }} title="設定変更あり">⚙️</span> : null}
                  <span style={{ fontSize: 9, color: rec.fromServer ? '#7fd0ff' : 'rgba(255,255,255,0.5)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 4, padding: '0 4px' }}>{rec.fromServer ? '🌐' : '💾'}</span>
                </div>
                <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.55)', marginTop: 2 }}>
                  {fmtDate(rec.ts)} ・ LV {d.level != null ? d.level : '-'} ・ 🪙 {d.gold != null ? d.gold : '-'}
                </div>
              </div>
            );
          })}
        </div>

        {items.some(i => !i.fromServer) && (
          <button className="menu-btn" style={{ flexShrink: 0, padding: '8px 12px', fontSize: 11, background: 'rgba(80,20,20,0.7)', color: '#fff', borderColor: 'var(--red)' }} onClick={removeAll}>🗑 ローカル分を全削除</button>
        )}
      </div>

      {/* ══════════ 右カラム：結果画面と同じレイアウトで表示 ══════════ */}
      <div style={{ flex: 1, minWidth: 0, height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: selRec ? 'flex-start' : 'center', padding: '18px 16px', boxSizing: 'border-box' }}>
        {!selRec ? (
          <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, textAlign: 'center', lineHeight: 2 }}>
            ← 左のリストからシードを選ぶと<br />ここに結果が表示されます
          </div>
        ) : (() => {
          const d = selRec.data || {};
          const inv = d.inventoryNames || [];
          return (
            <div style={{ width: '100%', maxWidth: 900, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* 結果カード（結果画面と同じライトなカード） */}
              <div style={{ background: 'var(--bg0)', borderRadius: 16, border: '1px solid var(--border)', padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* ヘッダー */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ fontFamily: 'Orbitron', fontSize: 10, color: 'var(--blue)', letterSpacing: 4 }}>TFT SET {SET_NO} — 1 STAGE RESULT</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {/* 🆕 上部チップ：遭遇 */}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {d.enc && (() => {
                        const enc = (typeof ENCOUNTERS !== 'undefined' ? ENCOUNTERS : []).find(e => e.id === d.enc);
                        if (!enc) return null;
                        let encChamp = CHAMPS.find(c => c.id === enc.id);
                        if (!encChamp) { const map = { miipsy: 'meepsie', velkoz: 'belveth', rastt: 'rhaast' }; if (map[enc.id]) encChamp = CHAMPS.find(c => c.id === map[enc.id]); }
                        if (!encChamp) encChamp = CHAMPS.find(c => c.jaName.replace(/[・=]/g, '') === enc.champ.replace(/[・=]/g, ''));
                        return (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: `${enc.color}22`, border: `2px solid ${enc.color}`, borderRadius: 9, padding: '3px 7px' }}>
                            <div style={{ width: 24, height: 24, borderRadius: '50%', border: `2px solid ${enc.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', background: `${enc.color}22`, flexShrink: 0 }}>
                              {encChamp ? <img src={boardIcon(encChamp.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 13 }}>{enc.icon}</span>}
                            </div>
                            <div>
                              <div style={{ fontSize: 7.5, color: 'var(--textdim)' }}>遭遇</div>
                              <div style={{ fontSize: enc.champ.length > 8 ? 8.5 : 9.5, fontWeight: 900, color: enc.color, lineHeight: 1.2, whiteSpace: 'nowrap' }}>{enc.champ}</div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                    {/* 設定 / 取得元 / SEED */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'Orbitron' }}>
                      {selRec.ov ? <span style={{ fontSize: 9.5, color: 'var(--gold2)', fontWeight: 900 }} title="設定変更あり">⚙️</span> : null}
                      <span style={{ fontSize: 9, color: selRec.fromServer ? '#0088cc' : 'var(--textdim)', border: '1px solid var(--border)', borderRadius: 4, padding: '1px 5px' }}>{selRec.fromServer ? '🌐' : '💾'}</span>
                      <div style={{ fontSize: 11, color: 'var(--textdim)', textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 10 }}>
                        <div>SEED</div>
                        <div style={{ color: 'var(--text-main)', fontWeight: 900 }}>{selRec.seed}</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 本体2カラム */}
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  {/* 左：LV/Gold + AUGMENT HISTORY */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 240, minWidth: 200, flexShrink: 0 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div style={{ background: 'rgba(26,159,255,0.08)', border: '1px solid rgba(26,159,255,0.2)', borderRadius: 10, padding: '12px 14px' }}>
                        <div style={{ fontSize: 9, color: 'var(--blue)', marginBottom: 4 }}>最終レベル</div>
                        <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', fontFamily: 'Orbitron' }}>LV {d.level != null ? d.level : '-'}</div>
                      </div>
                      <div style={{ background: 'rgba(200,169,110,0.08)', border: '1px solid rgba(200,169,110,0.2)', borderRadius: 10, padding: '12px 14px' }}>
                        <div style={{ fontSize: 9, color: 'var(--gold)', marginBottom: 4 }}>最終ゴールド</div>
                        <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', fontFamily: 'Orbitron' }}>{d.gold != null ? d.gold : '-'}G</div>
                      </div>
                    </div>
                    {/* AUGMENT HISTORY（history があれば結果画面と同じ3枠表示・無い古い記録は簡易表示） */}
                    {(d.augments || []).length > 0 && (
                      <div style={{ background: 'rgba(13,21,37,0.8)', border: '1px solid rgba(155,89,245,0.3)', borderRadius: 10, padding: '12px 14px' }}>
                        <div style={{ fontSize: 9, color: 'var(--purple)', marginBottom: 10, fontWeight: 700, letterSpacing: 2 }}>AUGMENT HISTORY</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                          {d.augments.map((a, ai) => (
                            <div key={ai} style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'rgba(0,0,0,0.3)', padding: '10px 8px', borderRadius: 8, border: `1px solid ${(TIER_COLORS[a.tier] || 'var(--border)')}44` }}>
                        {a.history && a.history.finalChoices ? (
                                <div style={{ display: 'flex', gap: 6, justifyContent: 'space-between' }}>
                                  {[0, 1, 2].map(slotIdx => {
                                    const initAug = a.history.initialChoices?.[slotIdx];
                                    const finalAug = a.history.finalChoices?.[slotIdx];
                                    const isRerolled = a.history.rerolledSlots?.[slotIdx];
                                    const isPicked = finalAug?.id === a.id;
                                    if (!finalAug) return null;
          return finalAug && (
                                      <div key={slotIdx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, opacity: isPicked ? 1 : 0.5, background: isPicked ? 'rgba(255,255,255,0.05)' : 'transparent', border: isPicked ? `1px solid ${TIER_COLORS[a.tier]}` : '1px dashed rgba(255,255,255,0.1)', borderRadius: 6, padding: '8px 2px', position: 'relative' }}>
                                        {isRerolled && initAug && (
                                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, width: '100%', marginBottom: 4 }}>
                                            <img src={getAugmentIconUrl(initAug)} style={{ width: 22, height: 22, filter: 'grayscale(0.8)', opacity: 0.6 }} onError={e=>augImgErr(e,initAug)} />
                                            <div style={{ fontSize: (initAug.name || '').length > 9 ? 7 : 9, color: 'var(--textdim)', textAlign: 'center', lineHeight: 1.1, textDecoration: 'line-through', padding: '0 2px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{initAug.name}</div>
                                            <div style={{ fontSize: 10, color: 'var(--blue)', lineHeight: 1, marginTop: 2 }}>▼</div>
                                          </div>
                                        )}
                                        <img src={getAugmentIconUrl(finalAug)} style={{ width: 28, height: 28, filter: isPicked ? 'none' : 'grayscale(0.5)' }} onError={e=>augImgErr(e,finalAug)} />
                                        <div style={{ fontSize: (finalAug.name || '').length > 9 ? 8 : 10, color: isPicked ? 'white' : 'var(--textdim)', textAlign: 'center', lineHeight: 1.1, wordBreak: 'break-all', padding: '0 2px', fontWeight: isPicked ? 900 : 400, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{finalAug.name}</div>
                                        {isPicked && (
                                          <div style={{ position: 'absolute', top: -6, right: -6, background: 'var(--blue)', border: '1px solid var(--bg0)', borderRadius: '50%', width: 14, height: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, color: 'white', fontWeight: 900 }}>✓</div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (() => {
                                const meta = getAugmentMetaByName(a.name);
                                return (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    {(meta && meta.imgName)
                                      ? <img src={getAugmentIconUrl(meta)} style={{ width: 30, height: 30, borderRadius: 4, flexShrink: 0 }} onError={e=>augImgErr(e,meta)} />
                                      : <span style={{ fontSize: 20, flexShrink: 0 }}>✨</span>}
                                    <div style={{ fontSize: 11, fontWeight: 900, color: TIER_TXT[a.tier] || '#fff', lineHeight: 1.25 }}>{a.name}</div>
                                  </div>
                                );
                              })()}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* 🌿 WISP HISTORY */}
                    {(d.wisps || []).length > 0 && (
                      <div style={{ background: 'rgba(13,21,37,0.8)', border: '1px solid rgba(192,132,252,0.3)', borderRadius: 10, padding: '12px 14px' }}>
                        <div style={{ fontSize: 9, color: 'var(--prismatic)', marginBottom: 10, fontWeight: 700, letterSpacing: 2 }}>WISP HISTORY</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {d.wisps.map((w, wi) => (
                            <div key={wi} title={w.name} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 52 }}>
                              <div style={{ width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, position: 'relative' }}>
                                {w.icon || '🌿'}
                                <img src={getWispIconUrl(w)} onError={(e)=>{ e.target.style.display='none'; }} style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'contain' }} />
                              </div>
                              <div style={{ fontSize: 8.5, color: 'white', textAlign: 'center', lineHeight: 1.1, wordBreak: 'break-all', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{w.name}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 右：ITEMS縦列 + 盤面 + BENCH */}
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid var(--border)', padding: '20px 12px', minWidth: 320, gap: 14, overflowX: 'auto' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
                      {/* ITEMS縦列 */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'rgba(0,0,0,0.3)', padding: '12px 10px', borderRadius: 10, border: '1px solid rgba(30,45,74,0.5)', alignItems: 'center', minHeight: 120, minWidth: 50, flexShrink: 0 }}>
                        <div style={{ fontSize: 9, color: 'var(--gold)', fontFamily: 'Orbitron', letterSpacing: 1 }}>ITEMS</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center', maxHeight: 260, flexWrap: 'wrap', justifyContent: 'flex-start' }}>
                          {inv.length > 0 ? inv.map((n, k) => (
                            <div key={k} style={{ width: 28, height: 28, background: '#1e293b', borderRadius: 4, border: '1px solid var(--gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                              <img src={getMetaTFTItemUrl(n)} title={resolveItemJa(n)} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 3 }} onError={(e) => e.target.style.display = 'none'} />
                            </div>
                          )) : <div style={{ fontSize: 10, color: 'var(--text)', padding: '6px 0' }}>なし</div>}
                        </div>
                      </div>
                      {/* 盤面（主役・大きく） */}
                      <div style={{ flexShrink: 0 }}>
                        {[0, 1, 2, 3].map(row => (
                          <div key={row} style={{ display: 'flex', gap: 2, marginLeft: row % 2 === 1 ? 30 : 0 }}>
                            {[0, 1, 2, 3, 4, 5, 6].map(col => {
                              const u = (d.board || []).find(x => x.pos === row * 7 + col);
                              const c = u ? champById(u.id) : null;
                              const champ = c ? { ...c, star: u.star, items: (u.itemNames || []).map(hydrateItemByName) } : null;
                            return <HexCell key={col} champ={champ} size={58} itemSize={16} onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave} onError={(e) => e.target.style.display='none'} />;
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                    {/* BENCH */}
                    {(d.bench || []).length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, background: 'rgba(0,0,0,0.3)', padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(30,45,74,0.5)', width: 'fit-content' }}>
                        <div style={{ fontSize: 9, color: 'var(--textdim)', fontFamily: 'Orbitron', letterSpacing: 1, textAlign: 'center' }}>BENCH</div>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {d.bench.map((u, k) => {
                            const c = champById(u.id);
                            return (
                              <div key={k} style={{ width: 34, height: 34, borderRadius: 6, background: 'rgba(13,21,37,0.5)', border: `1px solid ${c ? COST_COLORS[c.cost] : 'rgba(30,45,74,.4)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }} title={c ? c.jaName : ''}>
                                {c && <img src={boardIcon(c.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                                <div style={{ position: 'absolute', bottom: -1, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'scale(0.5)', transformOrigin: 'bottom' }}><Stars star={u.star} /></div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 操作ボタン */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', paddingBottom: 12 }}>
                {(selRec.replay || []).length > 0 && (
                  <button className="menu-btn" style={{ padding: '9px 16px', fontSize: 12.5, background: 'var(--gold2)', color: '#08101a', borderColor: 'var(--gold2)' }}
                    onClick={() => setReplayView({ frames: unpackReplayHistory(selRec.replay), seed: selRec.seed })}>🎬 振り返りを見る（{selRec.replay.length}コマ）</button>
                )}
                <button className="menu-btn" style={{ padding: '9px 16px', fontSize: 12.5, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)' }}
                  onClick={() => copyShareUrl(selRec)}>{copiedKey === recKey(selRec) ? '✓ コピーしました' : '🔗 共有URLをコピー'}</button>
                <button className="menu-btn" style={{ padding: '9px 16px', fontSize: 12.5, background: 'var(--teal)', color: '#fff', borderColor: 'var(--teal)' }}
                  onClick={() => onPlay(selRec)}>▶ このシードで再挑戦</button>
                <button className="menu-btn" style={{ padding: '9px 16px', fontSize: 12.5, background: 'var(--purple)', color: '#fff', borderColor: 'var(--purple)' }}
                  onClick={() => openStats(selRec)}>📊 みんなの結果</button>
                {!selRec.fromServer && (
                  <button className="menu-btn" style={{ padding: '9px 16px', fontSize: 12.5, background: 'rgba(80,20,20,0.7)', color: '#fff', borderColor: 'var(--red)' }}
                    onClick={() => removeAt(selRec)}>🗑 削除</button>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}

function Main() {
  // 🌟 URLからシード値と設定コードを取得する処理
  //    ov= : 設定を丸ごと埋め込んだ長いコード（従来／オフラインでも動く）
  //    s=  : Firestoreに保存された設定を指す短いコード（短縮URL）
  const initialParams = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return { seed: params.get('seed'), ov: params.get('ov'), s: params.get('s') };
  }, []);
  const initialSeed = initialParams.seed;

  // 🌟 URLにシードがあれば初期状態をGAMEにする
  const [view, setView] = useState(initialSeed ? 'GAME' : 'MENU');
  const [seed, setSeed] = useState(initialSeed ? initialSeed.toUpperCase() : "");
  const [gameKey, setGameKey] = useState(0);
  const [keyBindings, setKeyBindings] = useState(loadKeyBindings); // 🌟 キー割り当て
  // 🌟 ゲーム内設定の手動オーバーライド
  //    共有URL経由（?seed=あり）の場合は、URLの ov を最優先で復元する。
  //    s=（短縮URL）の場合は後で非同期にFirestoreから取得して差し替える。
  //    どちらも無い共有URLは「設定なし（完全ランダム）」として扱い、
  //    開いた人のローカル設定は適用しない → 誰が開いても同じセットアップになる。
  const [gameOverrides, setGameOverrides] = useState(() => {
    if (initialParams.seed) {
      if (initialParams.ov) return decodeOverrides(initialParams.ov) || { ...DEFAULT_OVERRIDES };
      return { ...DEFAULT_OVERRIDES };   // s= は下の useEffect で解決するまで暫定でデフォルト
    }
    return loadOverrides();
  });
  // 🔗 短縮URL（s=）の設定をFirestoreから取得中かどうか。取得完了までゲーム開始を待つ。
  const [shareResolving, setShareResolving] = useState(!!(initialParams.seed && initialParams.s && !initialParams.ov));
  const [shareError, setShareError] = useState(false);
  useEffect(() => {
    if (!shareResolving) return;
    let alive = true;
    (async () => {
      // 取得失敗（背景保存とのレース／一時的な通信エラー）に備えて数回リトライ
      let ov = '';
      for (let attempt = 0; attempt < 4 && !ov; attempt++) {
        if (attempt > 0) await new Promise(r => setTimeout(r, 500 * attempt));
        ov = await fetchShareOv(initialParams.s);
        if (!alive) return;
      }
      if (ov) {
        const dec = decodeOverrides(ov);
        if (dec) setGameOverrides(dec);
        else setShareError(true);
      } else {
        setShareError(true);   // 取得できず（設定を適用できない）
      }
      setShareResolving(false);
    })();
    return () => { alive = false; };
  }, [shareResolving]);
  const [account, setAccount] = useState(loadAccount);              // 👤 連携アカウント
  // 🌗 テーマ（ライト/ダーク）。body.dark クラスで styles.css のCSS変数を一括切替
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('tft_sim_theme') || 'light'; } catch (e) { return 'light'; } });
  useEffect(() => {
    document.body.classList.toggle('dark', theme === 'dark');
    try { localStorage.setItem('tft_sim_theme', theme); } catch (e) {}
  }, [theme]);
  const [remoteAdmins, setRemoteAdmins] = useState(null);       // Firestore側の管理者リスト
  useEffect(() => { fetchSimMeta().then(m => setRemoteAdmins(m.admins)); }, []);
  const changeAccount = (a) => {
    setAccount(a); saveAccount(a);
    if (accountComplete(a)) registerSimUser(a);   // 両方連携が揃った時点でユーザー情報を登録
  };

  // 📊 連携完了後に自動で開く「みんなの結果」の統計用シード
  //    （みんなの結果 → ログイン画面 → 連携成立、の流れで、プレイしたゲームの統計をそのまま見せる）
  const [menuStatsSeed, setMenuStatsSeed] = useState(null);

  // ⏳ 連携前に終えたゲームの記録（一時保存分）を、連携成立時に自動送信する。
  //    Discord OAuth はページ遷移を伴うため、リダイレクトを跨いでもここで確実に送信される。
  //    送信後、プレイしたシードの「みんなの結果」を自動で開く（HOMEに戻されて終わりにならないように）。
  useEffect(() => {
    if (!accountComplete(account)) return;
    const pending = loadPendingRecord();
    if (!pending) return;
    savePendingRecord(null);   // 二重送信防止のため先にクリア
    const acctPlayer = buildAcctPlayer(account);
    const rec = { ...pending, user: (acctPlayer && acctPlayer.name) || pending.user || '名無し', player: acctPlayer, uid: uidOfPlayer(acctPlayer) };
    const openAfter = view !== 'GAME';   // ゲーム画面が生きている場合は結果画面側のドロワーが開くので二重に出さない
    (async () => {
      try { await submitSeedRecord(rec); } catch (e) {}   // 自分の記録を集計に反映させてから開く
      if (openAfter) setMenuStatsSeed(rec.seed);
    })();
  }, [account]);

  // 📊 メニュー/アカウント画面の上に重ねて表示する統計ドロワー
  const globalStatsDrawer = (
    <SeedStatsDrawer seed={menuStatsSeed || ''} open={!!menuStatsSeed} onClose={() => setMenuStatsSeed(null)} />
  );
  // Discord OAuth から戻ってきた時のトークン受け取り
  useEffect(() => {
    // 連携成立済みなら起動のたびにユーザー情報を更新登録（ランク変動も反映される）
    if (accountComplete(account)) registerSimUser(account);
    consumeDiscordToken().then(d => {
      if (d) { setAccount(prev => { const next = { ...(prev || {}), discord: d }; saveAccount(next); if (accountComplete(next)) registerSimUser(next); return next; }); setView('ACCOUNT'); }
    });
  }, []);

  const startWithSeed = (targetSeed, overridesForGame) => {
    const newSeed = targetSeed || Math.random().toString(36).substring(2, 9).toUpperCase();
    setSeed(newSeed);
    
    // 🌟 履歴からの再挑戦などで設定を指定された場合は、それをこのゲームの設定として適用する
    const ovToUse = (overridesForGame !== undefined) ? (overridesForGame || { ...DEFAULT_OVERRIDES }) : gameOverrides;
    if (overridesForGame !== undefined) setGameOverrides(ovToUse);

    // 🌟 ゲーム開始時にURLをシード付きに書き換える（リロードなし）
    //    設定変更がある場合、共有が有効なら短いコード ?s= を使い、設定本体はFirestoreへ保存。
    //    （アドレスバーをそのままコピーしても短いURLになる。共有無効時は ?ov= にフォールバック）
    const ovCode = encodeOverrides(ovToUse);
    let query = `?seed=${newSeed}`;
    if (ovCode && seedStatsShared()) {
      const code = overridesHash(ovCode);
      saveShareCode(ovCode);            // 背景で保存（決定論的なので待たない）
      query += `&s=${code}`;
    } else if (ovCode) {
      query += `&ov=${ovCode}`;
    }
    const newUrl = `${window.location.pathname}${query}`;
    window.history.pushState({ path: newUrl }, '', newUrl);

    setGameKey(prev => prev + 1);
    setView('GAME');
  };


  // 🔗 短縮URLの設定を取得中はゲーム開始を待つ（デフォルト設定で始まってしまうのを防ぐ）
  if (shareResolving) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, background: 'var(--bg0)', color: 'var(--text)' }}>
        <div style={{ fontFamily: 'Orbitron', fontSize: 18, fontWeight: 900, letterSpacing: 2, opacity: 0.85 }}>設定を読み込み中…</div>
        <div style={{ fontSize: 12, color: 'var(--textdim)' }}>共有された設定を取得しています</div>
      </div>
    );
  }
  // 🔗 短縮URLの設定が取得できなかった場合、勝手に別のランダム盤面で始めない。
  //    （黙って始めると「設定が同じにならない」状態になるため、明示的にエラー表示する）
  if (shareError) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, background: 'var(--bg0)', color: 'var(--text)', padding: 24, textAlign: 'center' }}>
        <div style={{ fontSize: 34 }}>⚠️</div>
        <div style={{ fontFamily: 'Noto Sans JP', fontSize: 16, fontWeight: 900 }}>共有された設定を取得できませんでした</div>
        <div style={{ fontSize: 12, color: 'var(--textdim)', lineHeight: 1.9, maxWidth: 420 }}>
          通信状況が不安定か、共有直後で設定の保存が完了していない可能性があります。<br />
          このまま始めると設定が反映されない（同じ盤面になりません）ため、再試行をおすすめします。
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button className="menu-btn" style={{ padding: '10px 20px', fontSize: 13, background: 'var(--blue)', color: '#fff', borderColor: 'var(--blue)' }}
            onClick={() => { setShareError(false); setShareResolving(true); }}>🔄 もう一度試す</button>
          <button className="menu-btn" style={{ padding: '10px 20px', fontSize: 13, background: 'rgba(15,23,42,0.85)', color: '#fff', borderColor: 'var(--border)' }}
            onClick={() => { try { window.history.pushState({}, '', window.location.pathname); } catch (e) {} setShareError(false); setView('MENU'); }}>🏠 HOMEへ</button>
        </div>
      </div>
    );
  }

  if (view === 'MENU') {
    return (
      <React.Fragment>
      {globalStatsDrawer}
      <div style={{ height:'100vh', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:30, backgroundImage:homeBg(0.6), backgroundSize:HOME_BG_SIZE, backgroundPosition:HOME_BG_POS, padding:20, animation:'fadeIn 1s ease' }}>
        {/* 🌗 テーマ切替（右上・小さめの丸ボタン） */}
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={theme === 'dark' ? 'ライトモードに切替' : 'ダークモードに切替'}
          style={{ position:'fixed', top:16, right:16, zIndex:60, width:44, height:44, borderRadius:'50%', border:'1px solid var(--border)', background:'rgba(15,23,42,0.85)', color:'#fff', fontSize:20, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', boxShadow:'0 4px 14px rgba(0,0,0,0.45)' }}>
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
<div style={{ 
  fontFamily:'Orbitron', 
  fontSize:'clamp(30px, 8vw, 70px)', // 改行するので少し小さめに調整
  fontWeight:900, 
  color:'#fff', 
  letterSpacing:15, 
  textShadow:`0 0 5px rgba(0,0,0,1),0 0 10px rgba(0,0,0,0.8),0 0 20px var(--gold),0 0 40px var(--gold)`, 
  textAlign:'center', 
  transform:'skewX(-5deg)', 
  opacity:0.95,
  lineHeight: 1.2 // 行間が広すぎないように調整
}}>
  TFT SET {SET_NO}<br />
  <span style={{ fontSize: '0.7em', letterSpacing: 8 }}>1stage Simulator</span> 
</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <button 
            className="menu-btn" 
            style={{ width:220, background:'var(--blue)', color:'white', borderColor:'var(--blue)', boxShadow:'0 10px 30px rgba(0,0,0,0.5)', transition:'all 0.2s ease', cursor:'pointer' }} 
            onClick={() => startWithSeed()}
            onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.boxShadow = '0 15px 40px rgba(26,159,255,0.6)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 10px 30px rgba(0,0,0,0.5)'; }}
          >
            ゲームスタート
          </button>
          <button 
            className="menu-btn" 
            style={{ width:220, background:'rgba(15,23,42,0.8)', color:'white', borderColor:'var(--border)', boxShadow:'0 10px 30px rgba(0,0,0,0.5)', transition:'all 0.2s ease', cursor:'pointer' }} 
            onClick={() => window.open('https://note.com/mo10c_/n/n10666b1fb74e', '_blank')}
            onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.background = 'rgba(30,45,74,0.9)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.background = 'rgba(15,23,42,0.8)'; }}
          >
            使い方
          </button>
          <button 
            className="menu-btn" 
            style={{ width:220, background:'rgba(15,23,42,0.8)', color:'white', borderColor:'var(--border)', boxShadow:'0 10px 30px rgba(0,0,0,0.5)', transition:'all 0.2s ease', cursor:'pointer' }} 
            onClick={() => setView('SETTINGS')}
            onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.background = 'rgba(30,45,74,0.9)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.background = 'rgba(15,23,42,0.8)'; }}
          >
            ⚙️ 設定
          </button>
          <button 
            className="menu-btn" 
            style={{ width:220, background:'rgba(15,23,42,0.8)', color:'white', borderColor:'var(--border)', boxShadow:'0 10px 30px rgba(0,0,0,0.5)', transition:'all 0.2s ease', cursor:'pointer' }} 
            onClick={() => setView('MYPAGE')}
            onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.background = 'rgba(30,45,74,0.9)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.background = 'rgba(15,23,42,0.8)'; }}
          >
            🙍 マイページ{account && (account.riot || account.discord) ? ' ✓' : ''}
          </button>
        </div>
      </div>
      </React.Fragment>
    );
  }

  if (view === 'MYPAGE') {
    const myBtn = (label, onClick, extra = {}) => (
      <button className="menu-btn"
        style={{ width:260, background:'rgba(15,23,42,0.8)', color:'white', borderColor:'var(--border)', boxShadow:'0 10px 30px rgba(0,0,0,0.5)', transition:'all 0.2s ease', cursor:'pointer', ...extra }}
        onClick={onClick}
        onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; }}
        onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}>
        {label}
      </button>
    );
    return (
      <React.Fragment>
        {globalStatsDrawer}
        <div style={{ height:'100vh', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:26, backgroundImage:homeBg(0.62), backgroundSize:HOME_BG_SIZE, backgroundPosition:HOME_BG_POS, padding:20, animation:'fadeIn 0.6s ease' }}>
          {/* 🌗 テーマ切替（右上・小さめの丸ボタン） */}
          <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? 'ライトモードに切替' : 'ダークモードに切替'}
            style={{ position:'fixed', top:16, right:16, zIndex:60, width:44, height:44, borderRadius:'50%', border:'1px solid var(--border)', background:'rgba(15,23,42,0.85)', color:'#fff', fontSize:20, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', boxShadow:'0 4px 14px rgba(0,0,0,0.45)' }}>
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          <div style={{ fontFamily:'Orbitron', fontSize:'clamp(26px, 6vw, 44px)', fontWeight:900, color:'#fff', letterSpacing:8, textShadow:'0 0 5px rgba(0,0,0,1),0 0 20px var(--gold)', transform:'skewX(-5deg)' }}>🙍 MY PAGE</div>
          <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
            {myBtn(`👤 アカウント連携${account && (account.riot || account.discord) ? ' ✓' : ''}`, () => setView('ACCOUNT'))}
            {myBtn('📜 回答履歴', () => setView('HISTORY'))}
            {isAdminAccount(account, remoteAdmins) &&
              myBtn('🛠️ 管理者ページ', () => { window.location.href = 'sim-editor.html'; },
                { background:'rgba(94,74,22,0.85)', color:'#ffd76e', borderColor:'var(--gold)' })}
          </div>
          <button className="menu-btn"
            style={{ width:260, marginTop:6, background:'rgba(15,23,42,0.85)', color:'white', borderColor:'var(--border)', boxShadow:'0 10px 30px rgba(0,0,0,0.5)', cursor:'pointer' }}
            onClick={() => setView('MENU')}>
            🏠 HOMEに戻る
          </button>
        </div>
      </React.Fragment>
    );
  }

  if (view === 'ACCOUNT') {
    return (
      <React.Fragment>
        <AccountScreen account={account} onChangeAccount={changeAccount} onBack={() => setView('MYPAGE')} />
        {globalStatsDrawer}
      </React.Fragment>
    );
  }

  if (view === 'HISTORY') {
    return (
      <HistoryScreen
        account={account}
        onChangeAccount={changeAccount}
        onBack={() => setView('MYPAGE')}
        onPlay={(rec) => {
          // 📜 履歴からの再挑戦：当時の設定（ov）も復元して同じ条件で開始する
          const ovObj = rec.ov ? decodeOverrides(rec.ov) : { ...DEFAULT_OVERRIDES };
          startWithSeed(rec.seed, ovObj || { ...DEFAULT_OVERRIDES });
        }}
      />
    );
  }

  if (view === 'SETTINGS') {
    return (
      <SettingsScreen
        bindings={keyBindings}
        onChange={(kb) => { setKeyBindings(kb); saveKeyBindings(kb); }}
        overrides={gameOverrides}
        onChangeOverrides={(ov) => { setGameOverrides(ov); saveOverrides(ov); }}
        onBack={() => setView('MENU')}
      />
    );
  }

  return <App key={gameKey} seed={seed} keyBindings={keyBindings} gameOverrides={gameOverrides} account={account}
    onChangeKeyBindings={(kb) => { setKeyBindings(kb); saveKeyBindings(kb); }}
    onChangeAccount={changeAccount}
    onHome={() => {
      // 🏠 結果画面からメニューへ戻る（URLのシードも消して、リロードでゲームに戻らないようにする）
      try { window.history.pushState({}, '', window.location.pathname); } catch (e) {}
      setView('MENU');
    }}
    onChangeOverrides={(ov) => {
      setGameOverrides(ov); saveOverrides(ov);
      // 🔗 ゲーム中に設定が変わったらURLも追従させる（共有URLが常に現在の設定を指すように）
      try {
        const code = encodeOverrides(ov);
        let query = `?seed=${seed}`;
        if (code && seedStatsShared()) {
          const sc = overridesHash(code);
          saveShareCode(code);
          query += `&s=${sc}`;
        } else if (code) {
          query += `&ov=${code}`;
        }
        window.history.replaceState({ path: `${window.location.pathname}${query}` }, '', `${window.location.pathname}${query}`);
      } catch (e) {}
    }}
    onRestart={() => startWithSeed(seed)} onNewGame={() => startWithSeed()} />;
}

function App({ seed, onRestart, onNewGame, onHome = () => {}, keyBindings = DEFAULT_KEYBINDINGS, gameOverrides = DEFAULT_OVERRIDES, account = null, onChangeAccount = () => {}, onChangeKeyBindings = () => {}, onChangeOverrides = () => {} }) {
  // 🌟 RNG（乱数生成器）をジャンルごとに独立させ、他の行動によるズレを防止！
  const rngSys = useMemo(() => createRNG(seed + "_sys"), [seed]);
  const rngShop = useMemo(() => createRNG(seed + "_shop"), [seed]);
  const rngDrop = useMemo(() => createRNG(seed + "_drop"), [seed]);
  const rngAug = useMemo(() => createRNG(seed + "_aug"), [seed]);
  const rngMisc = useMemo(() => createRNG(seed + "_misc"), [seed]);
  const rngEnc  = useMemo(() => createRNG(seed + "_enc"),  [seed]);
  const rngWisp = useMemo(() => createRNG(seed + "_wisp"), [seed]);
  const rngCollab = useMemo(() => createRNG(seed + "_collab"), [seed]);   // 🤝 コラボの組み合わせ（他の抽選に影響しないよう専用）




  // 🌟 遭遇（Opening Encounter）の抽選 ── 専用RNGで出現確率(prob)による加重抽選。
  // data-encounters.js が未読込でも白画面で落ちないよう防御（その場合は遭遇なしで起動）。
  const encounter = useMemo(() => {
    // 🙈 hidden:true の遭遇は抽選対象から外す（エディタの「表示」チェックで切り替える）
    const list = ((typeof ENCOUNTERS !== 'undefined' && Array.isArray(ENCOUNTERS)) ? ENCOUNTERS : []).filter(e => !e.hidden);
    if (list.length === 0) return null;
    // 🌟 固定時も必ず加重抽選を1回引く（rngEnc の消費回数を一定に保つ）
    const total = list.reduce((sum, e) => sum + (e.prob || 0), 0);
    let r = rngEnc() * total;
    let rolled = list[list.length - 1];
    for (const e of list) { r -= (e.prob || 0); if (r <= 0) { rolled = e; break; } }
    const ovId = gameOverrides && gameOverrides.encounter;               // 🌟 手動指定
    if (ovId) { const f = list.find(e => e.id === ovId); if (f) return f; }
    return rolled;
  }, [rngEnc, gameOverrides]);
  const encounterAppliedRef = useRef(false);    // 1-1→1-2 の開始効果ガード
  const encounter21AppliedRef = useRef(false);  // 2-1 到達時の効果ガード
  const [encModel3DFailed, setEncModel3DFailed] = useState(false);  // 🎭 遭遇の3Dが出せなければアイコン表示に戻す
  useEffect(() => {
    encounterAppliedRef.current = false;
    encounter21AppliedRef.current = false;
    setEncModel3DFailed(false);
  }, [encounter]);

  // 3. 基本的なState（boardなど）を先に定義する 🌟重要
  const initBoard = () => Array(28).fill(null);
  const [gold, setGold] = useState(0);
  const [level, setLevel] = useState(1);
  const [xp, setXp] = useState(0);
  const [round, setRound] = useState('1-1');
  // 🔓 アンロック（Set 19）: 解除済みID / 次のショップ右端に出す待ち行列 / リロール回数 / ザヤ配置中に得た利子の合計
  //    UNLOCKED_CHAMPS（data-champions.js）はショップ抽選が参照する共有の集合。ゲーム開始（App の作り直し）ごとに空にする。
  const [unlockedIds, setUnlockedIds] = useState(() => { if (typeof UNLOCKED_CHAMPS !== 'undefined') UNLOCKED_CHAMPS.clear(); return []; });
  /* 🤝 コラボ（Set 19）: 試合ごとに COLLAB_PATTERNS（data-champions.js）から1組を選び、
     そのチャンピオンの特性の最後に「コラボ」を足す。ショップより前に決める必要があるのでここで行う。
     CHAMPS を直接書き換える（元の特性は baseTraits に退避して、毎試合そこから作り直す）。 */
  const [collabIds] = useState(() => {
    const pats = (typeof COLLAB_PATTERNS !== 'undefined' && Array.isArray(COLLAB_PATTERNS)) ? COLLAB_PATTERNS : [];
    const roll = rngCollab();                                  // 固定時も必ず1回引く
    const ov = gameOverrides && Number.isInteger(gameOverrides.collabPattern) ? gameOverrides.collabPattern : null;
    const ids = pats.length ? (pats[(ov != null && pats[ov]) ? ov : Math.floor(roll * pats.length)] || []) : [];
    CHAMPS.forEach(c => {
      if (!c.baseTraits) c.baseTraits = [...(c.traits || [])];
      c.traits = (ids.includes(c.id) && !c.baseTraits.includes('Collab')) ? [...c.baseTraits, 'Collab'] : [...c.baseTraits];
    });
    return ids;
  });
  const unlockQueueRef = useRef([]);
  const rerollCountRef = useRef(0);
  const interestXayahRef = useRef(0);
  const firstChampIdRef = useRef(null);   // 🌠 遭遇「スーパースター」: 最初のチャンピオン
  const unlockChampRef = useRef(null);    // 🔓 augmentHelpers（useMemo）から最新の unlockChamp を呼ぶため
  const [shop, setShop] = useState(() => {
    // 🌟 ショップ指定：1-2の初期ショップ。自然な抽選を必ず消費した上で指定枠だけ上書き
    const natural = rollShop(1, rngShop);
    const picks = gameOverrides && gameOverrides.shopPicks && gameOverrides.shopPicks['1-2'];
    if (!picks) return natural;
    return natural.map((slot, i) => {
      const id = picks[i];
      if (!id) return slot;
      const c = CHAMPS.find(ch => ch.id === id);
      return c ? { ...c, star: 1, uid: slot.uid } : slot;  // uidは自然抽選のものを流用
    });
  });
  const [bench, setBench] = useState(Array(9).fill(null));
  const [board, setBoard] = useState(initBoard);
  const [inventory, setInventory] = useState([]);
  const [augments, setAugments] = useState([]);
  const [wisps, setWisps] = useState([]);           // 🌿 取得済みWisp履歴
  const [wispSlot, setWispSlot] = useState(null);    // 🌿 現在ショップに出ているWisp（未購入なら随時null）
  const [alphaRiftIds, setAlphaRiftIds] = useState([]);  // 🐉 アルファ リフトビーストに指定したチャンピオンID（指定順）
  const [passiveBuffs, setPassiveBuffs] = useState([]);
  const [dragSrc, setDragSrc] = useState(null);
  const [dropMsg, setDropMsg] = useState(null);
  const [showAugment, setShowAugment] = useState(false);
  const [mergeToast, setMergeToast] = useState(null);
  const [isFinished, setIsFinished] = useState(false);
  const [traitTooltipData, setTraitTooltipData] = useState(null);
  const [tooltipData, setTooltipData] = useState(null);
  const [freeRerolls, setFreeRerolls] = useState(0);
  const [maxInterest, setMaxInterest] = useState(5);
  const [xpCostReduction, setXpCostReduction] = useState(0);
  const [augmentTierBoost, setAugmentTierBoost] = useState(0);
  const [noMoreAugments, setNoMoreAugments] = useState(false);
  const [afkRoundsLeft, setAfkRoundsLeft] = useState(0);
  const [droppedComps, setDroppedComps] = useState([]);
  const [showAssetDrawer, setShowAssetDrawer] = useState(false);
  const [showTierList, setShowTierList] = useState(false);
  const [showSettings, setShowSettings] = useState(false); // 🌟 結果画面からの設定オーバーレイ
  const hoverTimer = useRef(null);
  const [pendingUnits, setPendingUnits] = useState([]);
  const [introStep, setIntroStep] = useState(0);
  const [auraTrainingUnit, setAuraTrainingUnit] = useState(null); // 🌟 オーラ育成中 専用の待機枠
  const [phase, setPhase] = useState('main'); // 🌟 追加: 'main' | 'drop'

  // 🎬 ============ 振り返り（感想戦）用の履歴記録 ============
  //    状態変化を監視して1操作＝1コマのスナップショットを自動記録する。
  //    React 18 のバッチングにより、1つの操作内の複数 setState は1回の再レンダー
  //    ＝1回の effect 実行にまとまるため、個別のアクションをフックする必要がない。
  const historyRef = useRef([]);
  const [showReplay, setShowReplay] = useState(false);
  const [showSeedStats, setShowSeedStats] = useState(false); // 📊 シード統計ドロワー
  const statsSubmittedRef = useRef(false);

  // 📊 「みんなの結果」ボタンを押したタイミングで初めて自分の結果を記録する
  //    （放置ゲーム・途中終了などの変な結果が自動で蓄積されるのを防ぐ。
  //      共有するのは「結果を見る」という能動的な操作をした人だけ）
  // 🔗 設定変更（オーバーライド）の共有コードと統計用シード
  //    設定なし: statSeed = seed（従来通り）
  //    設定あり: statSeed = seed~設定ハッシュ → 同じ設定のプレイ同士でだけ集計される
  const ovCode = encodeOverrides(gameOverrides);
  const statSeed = ovCode ? `${seed}~${overridesHash(ovCode)}` : seed;

  // 📦 送信用レコードの組み立て（統計送信・回答履歴の両方で使う）
  //    盤面は座標(pos)付きで保存 → チャレンジャーの盤面をそのまま再現表示できる
  //    ts はゲーム終了時刻で固定 → ローカル履歴とサーバー記録が同一ゲームだと判定できる
  const finishedTsRef = useRef(null);
  const buildRecord = (acctPlayer) => {
    const pickBoard = (arr) => arr.map((u, pos) => (u && !u.isAnvil) ? { id: u.id, jaName: u.jaName, star: u.star || 1, pos,
      itemNames: (u.items || []).map(itemRefKey).filter(Boolean) } : null).filter(Boolean);
    const pickUnits = (arr) => arr.filter(u => u && !u.isAnvil).map(u => ({ id: u.id, jaName: u.jaName, star: u.star || 1 }));
    // 🆕 オーグメント選択履歴（結果画面のAUGMENT HISTORYを履歴でも再現）。effect関数等を落として圧縮。
    const slimAug = (x) => x ? { id: x.id, name: x.name, imgName: x.imgName, tier: x.tier } : null;
    const slimAugHistory = (h) => h ? {
      initialChoices: (h.initialChoices || []).map(slimAug),
      finalChoices: (h.finalChoices || []).map(slimAug),
      rerolledSlots: h.rerolledSlots || [],
    } : null;
    return {
      seed: statSeed, ts: finishedTsRef.current || Date.now(),   // 🔗 設定変更ありなら「seed~設定ハッシュ」で別枠保存
      user: (acctPlayer && acctPlayer.name) || getStatsPlayerName() || '名無し',
      player: acctPlayer,
      uid: uidOfPlayer(acctPlayer),     // 🆔 サーバー側の回答履歴検索用
      cheat: !!ovCode,                  // 設定変更の有無
      ov: ovCode || '',
      replay: packReplayHistory(historyRef.current),   // 🎬 手順つきリプレイ（圧縮）
      data: {
        level, gold,
        augments: augments.map(a => ({ id: a.id, name: a.name, tier: a.tier, history: slimAugHistory(a.history) })),
        // 🌿 取得済みWisp（結果画面・みんなの結果で表示するため保存）
        wisps: wisps.map(w => ({ id: w.id, name: w.name, category: w.category, icon: w.icon, cost: w.cost, tier: w.tier })),
        board: pickBoard(board),
        bench: pickUnits(bench),
        // 盤面ユニットに装備中の完成系アイテム（素材・消耗品を除く）
        items: board.filter(u => u && !u.isAnvil).flatMap(u => u.items || [])
          .filter(it => it && it.type !== 'comp' && it.type !== 'consumable').map(it => it.name),
        // アイテム欄（手持ち）
        inventoryNames: inventory.filter(it => it && it.name).map(it => it.name),
        // 🆕 結果画面と同じ上部チップ（遭遇）を履歴でも再現するため保存
        enc: encounter ? encounter.id : null,
      },
    };
  };

  // 📜 回答履歴：ゲーム終了時に自動でこのブラウザへ保存（連携・共有とは無関係に必ず残る）
  const historySavedRef = useRef(false);
  useEffect(() => {
    if (!isFinished || historySavedRef.current) return;
    historySavedRef.current = true;
    try {
      finishedTsRef.current = Date.now();   // 🕒 終了時刻を固定（サーバー記録と同じtsになる）
      const r = buildRecord(null);
      addMyHistory({ seed, statSeed, ov: ovCode || '', ts: r.ts, data: r.data });
    } catch (e) {}
  }, [isFinished]);

  // 🔐 アカウント連携ゲート：「みんなの結果」は連携後に閲覧できる
  const [showAccountGate, setShowAccountGate] = useState(false);
  useEffect(() => {
    // ゲートを開いている間に連携が成立したら、自動で統計画面へ遷移する
    if (showAccountGate && accountComplete(account)) {
      setShowAccountGate(false);
      setShowSeedStats(true);
    }
  }, [account, showAccountGate]);

  const openSeedStats = async () => {
    // 未連携なら、まずアカウント連携画面へ。
    // 終了済みの記録は一時保存しておき、連携成立時（Discord OAuth のリダイレクト後でも）に自動送信される。
    if (!accountComplete(account)) {
      if (isFinished && !statsSubmittedRef.current) {
        statsSubmittedRef.current = true;
        try { savePendingRecord(buildRecord(null)); } catch (e) {}
      }
      setShowAccountGate(true);
      return;
    }
    if (isFinished && !statsSubmittedRef.current) {
      statsSubmittedRef.current = true;
      const record = buildRecord(buildAcctPlayer(account));
      try { await submitSeedRecord(record); } catch (e) {}  // 記録完了を待ってから開く（直後の集計に反映させる）
    }
    setShowSeedStats(true);
  };


  useEffect(() => {
    // 終了後は状態変化が起きないため自然に記録が止まる（最終コマまで記録される）
    const cloneUnit = (u) => u ? { ...u, items: (u.items || []).map(it => it) } : null;
    const snap = {
      round, phase, gold, level, xp, freeRerolls,
      board: board.map(cloneUnit),
      bench: bench.map(cloneUnit),
      shop: shop.map(s => s ? { ...s } : null),
      inventory: inventory.map(it => it),
      augments: augments.map(a => ({ name: a.name, tier: a.tier, imgName: a.imgName, icon: a.icon })),
      t: Date.now(),
    };
    const prev = historyRef.current[historyRef.current.length - 1] || null;
    snap.label = describeReplayDiff(prev, snap);
    if (snap.label === null) return; // 意味のある変化なし（ツールチップ等）
    historyRef.current.push(snap);
  }, [board, bench, gold, level, xp, round, phase, shop, inventory, augments, freeRerolls]);

  // 🌟 ============ キーボードショートカット ============
  const hoveredUnitRef = useRef(null);   // カーソル下の駒 { type:'bench'|'board', idx }
  const actionsRef = useRef({});         // 常に最新の処理を保持
  const keyBindingsRef = useRef(keyBindings);
  keyBindingsRef.current = keyBindings || DEFAULT_KEYBINDINGS;
  const isFinishedRef = useRef(false);
  isFinishedRef.current = isFinished;
  const phaseRef = useRef('main');
  phaseRef.current = phase;

  // 経験値購入（XP）
  const doBuyXp = () => {
    if (passiveBuffs.some(b => b.type === 'wise_spending')) return;
    const cost = Math.max(1, 4 - xpCostReduction);
    if (gold >= cost) {
      setGold(g => g - cost);
      const extraXp = passiveBuffs.some(b => b.type === 'level_up_aug') ? 2 : 0;
      const { level: nl, xp: nx } = applyXp(4 + extraXp, level, xp);
      setLevel(nl); setXp(nx);
    }
  };
  // リロール
  const doReroll = () => {
    // 🔓 リロール回数を数え（セラフィーンの解除条件）、解除待ちがあれば右端に差し込む
    const rerollShop = () => {
      rerollCountRef.current += 1;
      setShop(withUnlockSlot(rollShop(level, rngShop)));
      checkUnlocks('reroll');
    };
    if (freeRerolls > 0) { setFreeRerolls(fr => fr - 1); rerollShop(); return; }
    if (gold >= 2) {
      setGold(g => g - 2); rerollShop();
      if (passiveBuffs.some(b => b.type === 'prism_ticket') && rngShop() < 0.45) setFreeRerolls(fr => fr + 1);
      if (passiveBuffs.some(b => b.type === 'wise_spending')) {
        const { level: nl, xp: nx } = applyXp(2, level, xp);
        setLevel(nl); setXp(nx);
      }
    }
  };
  // 🌿 Wispを購入（1ラウンドにつき1個まで＝wispSlotが埋まっている間だけ押せる）
  const doBuyWisp = () => {
    if (!wispSlot) return;
    const cost = wispSlot.cost || 0;
    if (gold < cost) return;
    const bought = wispSlot;
    setGold(g => g - cost);
    setWisps(prev => [...prev, bought]);
    setWispSlot(null);
    if (typeof bought.effect === 'function') {
      try { bought.effect({ gold, level, xp, board, bench }, rngWisp, augmentHelpers); }
      catch (e) { console.error('wisp effect error', e); }
    } else {
      setDropMsg(
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
          <span style={{ fontSize: 20 }}>{bought.icon || '🌿'}</span>
          <span>{bought.name} を獲得しました</span>
        </div>
      );
    }
  };

  // カーソル下の駒を売却
  const doSellHovered = () => {
    // 素材ドロップ中も売却できる（以前はここで弾いていたため E が効かなかった）。
    // ドロップ中に制限があるのは「盤面の駒の移動」と「合成」だけで、売却は別。
    const h = hoveredUnitRef.current;
    if (!h) return;
    const arr = h.type === 'bench' ? bench : board;
    const mover = arr[h.idx];
    if (!mover) return;
    if (mover.isAnvil) {
      handleSellAnvil(mover);
    } else {
      setGold(g => g + (mover.cost * (mover.star === 3 ? 9 : (mover.star === 2 ? 3 : 1))));
      const itemsToReturn = (mover.items || []).filter(it => !it.isTGGenerated && !it.isPsionic);
      if (itemsToReturn.length) setInventory(p => [...p, ...itemsToReturn]);
    }
    const setter = h.type === 'bench' ? setBench : setBoard;
    setter(prev => { const na = [...prev]; na[h.idx] = null; return na; });
    hoveredUnitRef.current = null;
    if (typeof handleMouseLeave === 'function') handleMouseLeave();
  };
  actionsRef.current = { buyXp: doBuyXp, reroll: doReroll, sell: doSellHovered };

  // keydown リスナー（マウント時に1回だけ登録。中身は ref 経由で常に最新）
  useEffect(() => {
    const onKey = (e) => {
      if (isFinishedRef.current) return;
      const el = e.target;
      const tag = (el && el.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (el && el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const kb = keyBindingsRef.current || DEFAULT_KEYBINDINGS;
      const key = (e.key === ' ' ? 'space' : e.key).toLowerCase();
      let act = null;
      if (key === (kb.buyXp || '').toLowerCase()) act = 'buyXp';
      else if (key === (kb.reroll || '').toLowerCase()) act = 'reroll';
      else if (key === (kb.sell || '').toLowerCase()) act = 'sell';
      if (!act) return;
      e.preventDefault();
      const fn = actionsRef.current[act];
      if (fn) fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // 🌟 ============ ここまで ============

  // 🌟 タッチドラッグ＆ピンチズーム用
  const [boardZoom, setBoardZoom] = useState(1.0);
  // 📐 2Dの盤面を、盤面エリアいっぱいに広げる倍率。
  //    以前は 0.9 固定で頭打ちだったため、画面が広くても余白が残っていた。
  const [boardFit, setBoardFit] = useState(1.0);
  const boardGridRef = useRef(null);
  useEffect(() => {
    const calc = () => {
      // 3D表示中は 2D の盤面が無いので何もしない
      const area = boardContainerRef.current, inner = boardGridRef.current;
      if (!area || !inner) return;
      const aw = area.clientWidth, ah = area.clientHeight;
      const gw = inner.offsetWidth, gh = inner.offsetHeight;
      if (!aw || !ah || !gw || !gh) return;
      setBoardFit(Math.max(0.4, Math.min(2.2, Math.min(aw / gw, ah / gh) * 0.75)));
    };
    calc();
    const t = setTimeout(calc, 120);
    window.addEventListener('resize', calc);
    return () => { clearTimeout(t); window.removeEventListener('resize', calc); };
  });
  const touchDragRef = useRef(null); // { src, ghostEl }
  const pinchRef = useRef(null); // { startDist, startZoom }
  const boardContainerRef = useRef(null);
  const hDropRef = useRef(null); // hDropの最新参照

  // ── タッチドラッグ: ゴースト要素を生成して指で運ぶ ──
  const startTouchDrag = useCallback((e, src) => {
    e.preventDefault();
    const touch = e.touches[0];
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();

    // ゴースト（半透明コピー）を作る
    const ghost = el.cloneNode(true);
    ghost.style.cssText = `
      position:fixed; pointer-events:none; z-index:99999;
      width:${rect.width}px; height:${rect.height}px;
      left:${touch.clientX - rect.width/2}px; top:${touch.clientY - rect.height/2}px;
      opacity:0.7; transform:scale(1.1); transition:none;
    `;
    document.body.appendChild(ghost);
    touchDragRef.current = { src, ghostEl: ghost };
    setDragSrc(src);
  }, [setDragSrc]);

  const moveTouchDrag = useCallback((e) => {
    if (!touchDragRef.current) return;
    e.preventDefault();
    const touch = e.touches[0];
    const { ghostEl } = touchDragRef.current;
    if (ghostEl) {
      ghostEl.style.left = `${touch.clientX - parseFloat(ghostEl.style.width)/2}px`;
      ghostEl.style.top  = `${touch.clientY - parseFloat(ghostEl.style.height)/2}px`;
    }
  }, []);

  const endTouchDrag = useCallback((e) => {
    if (!touchDragRef.current) return;
    const touch = e.changedTouches[0];
    const { ghostEl } = touchDragRef.current;
    if (ghostEl) ghostEl.remove();
    touchDragRef.current = null;

    // 3D盤面の上で離した場合は、その位置のマスへドロップする（アイテム装備など）
    const api3D = view3DApi.current;
    if (api3D && api3D.slotAt) {
      const slot = api3D.slotAt(touch.clientX, touch.clientY);
      if (slot && hDropRef.current) {
        const syntheticE = { preventDefault: ()=>{}, stopPropagation: ()=>{} };
        hDropRef.current(slot.kind, slot.idx)(syntheticE);
        return;
      }
    }
    // 指を離した座標の要素を探してドロップターゲットを特定
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    const dropTarget = el && el.closest('[data-drop-type]');
    if (dropTarget && hDropRef.current) {
      const type = dropTarget.getAttribute('data-drop-type');
      const idx  = parseInt(dropTarget.getAttribute('data-drop-idx') || '-1');
      const syntheticE = { preventDefault: ()=>{}, stopPropagation: ()=>{} };
      hDropRef.current(type, idx)(syntheticE);
    } else {
      setDragSrc(null);
    }
  }, [setDragSrc]);

  // ── ピンチズーム ──
  const handleBoardTouchStart = useCallback((e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { startDist: Math.hypot(dx, dy), startZoom: boardZoom };
    }
  }, [boardZoom]);

  const handleBoardTouchMove = useCallback((e) => {
    if (e.touches.length === 2 && pinchRef.current) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchRef.current.startDist;
      const newZoom = Math.max(0.3, Math.min(1.2, pinchRef.current.startZoom * ratio));
      setBoardZoom(newZoom);
    }
  }, []);

  const handleBoardTouchEnd = useCallback((e) => {
    if (e.touches.length < 2) pinchRef.current = null;
  }, []);

  // ── グローバルtouchmove（ドラッグ中のスクロール抑止） ──
  useEffect(() => {
    const onMove = (e) => { if (touchDragRef.current) moveTouchDrag(e); };
    const onEnd  = (e) => { if (touchDragRef.current) endTouchDrag(e); };
    document.addEventListener('touchmove',  onMove, { passive: false });
    document.addEventListener('touchend',   onEnd);
    document.addEventListener('touchcancel',onEnd);
    return () => {
      document.removeEventListener('touchmove',  onMove);
      document.removeEventListener('touchend',   onEnd);
      document.removeEventListener('touchcancel',onEnd);
    };
  }, [moveTouchDrag, endTouchDrag]);


  const [showMfPopup, setShowMfPopup] = useState(false);
  // 🧊 盤面 2D/3D 切替。最後に選んだ方をこのブラウザに保存し、次回以降もそれで表示する。
  //    まだ一度も切り替えていなければ既定は3D（sim-config.js の default2D: true で2D起動に戻せる）
  const BOARD_VIEW_KEY = 'tft_sim_board_view_v1';
  const [use3D, setUse3D] = useState(() => {
    if (DISABLE_3D) return false;
    try {
      const saved = localStorage.getItem(BOARD_VIEW_KEY);
      if (saved === '3d') return true;
      if (saved === '2d') return false;
    } catch (e) {}
    return !(SIM_CFG && SIM_CFG.default2D);
  });
  // 切替ボタンを押したときだけ保存する（一度も押していない人は sim-config.js の既定に従う）
  const toggleBoardView = () => setUse3D(v => {
    if (DISABLE_3D) return false;
    const next = !v;
    try { localStorage.setItem(BOARD_VIEW_KEY, next ? '3d' : '2d'); } catch (e) {}
    return next;
  });
  const [sel3D, setSel3D] = useState(null);     // 🧊 3Dで選択中のスロット {kind:'board'|'bench', idx}
  const [freeView, setFreeView] = useState(false); // 🎥 3D: 自由視点 ON/OFF（OFFで既定の視点に固定）
  // 📌 3D盤面の既定アングル
  //    優先順: sim-config.js の board3dView（全ユーザー共通） > この端末の保存 > 自動フィット
  //    sim-config.js に設定があるときは全員そのアングルで固定される（端末の保存では上書きできない）。
  const view3DKey = `tft_${SET_ID}_board3d_view`;
  const [savedView3D, setSavedView3D] = useState(() => {
    // 値が壊れていても白画面や変なアングルにならないよう、数値3つずつを厳密に確認する
    const parse = (v) => {
      if (!v || typeof v !== 'object') return null;
      const ok = (a) => Array.isArray(a) && a.length === 3 && a.every(n => typeof n === 'number' && isFinite(n));
      return (ok(v.pos) && ok(v.target)) ? { pos: v.pos.slice(), target: v.target.slice() } : null;
    };
    const fromConfig = parse(SIM_CFG.board3dView);
    if (fromConfig) {
      // 共通設定が入ったら、以前この端末で保存した古いアングルは消して全員の見え方を揃える
      try { localStorage.removeItem(view3DKey); } catch (e) {}
      return fromConfig;
    }
    try { return parse(JSON.parse(localStorage.getItem(view3DKey))); } catch (e) { return null; }
  });
  // 共通設定がある間は、管理者でも端末保存では上書きしない（＝全ユーザーで同じ見え方を担保）
  const view3DLockedByConfig = !!(SIM_CFG.board3dView && SIM_CFG.board3dView.pos);
  const view3DApi = useRef(null);
  // 管理者判定（sim-config.js の admins ＋ Firestore の管理者リスト）
  const [admins3D, setAdmins3D] = useState(null);
  useEffect(() => { let alive = true;
    fetchSimMeta().then(m => { if (alive) setAdmins3D(m && m.admins); }).catch(() => {});
    return () => { alive = false; }; }, []);
  const is3DAdmin = isAdminAccount(account, admins3D);

  // 現在のカメラ位置を「既定のアングル」として保存する（管理者用）
  const saveView3D = () => {
    const api = view3DApi.current; if (!api) return;
    const v = api.getView(); if (!v) return;
    // 今のカメラ位置をそのまま既定にする（引き寄せ・引き戻しはしない）
    if (!view3DLockedByConfig) { try { localStorage.setItem(view3DKey, JSON.stringify(v)); } catch (e) {} }
    setSavedView3D(v);
    setFreeView(false);   // 固定して、その場で結果を確認できるように
    const snippet = `board3dView: ${JSON.stringify(v)},`;
    if (navigator.clipboard) navigator.clipboard.writeText(snippet).catch(()=>{});
    showMsg(<div style={{ lineHeight:1.5 }}>
      📌 今の見え方を既定にしました<br/>
      <span style={{ fontSize:10, color:'var(--textdim)' }}>
        全ユーザーに反映するには sim-config.js の board3dView を差し替え（コピー済み）:<br/>{snippet}<br/>
        {view3DLockedByConfig ? '※ 現在は sim-config.js の設定が有効です。貼り替えるまで全員のアングルは変わりません。'
                              : '※ 貼り付けるまでは、この端末だけに保存されます。'}
      </span>
    </div>);
  };

  // 🔄 視点リセット：ゲーム開始時とまったく同じ見え方に戻す。
  //    起動時は sim-config.js の board3dView（あれば）→ 無ければ自動フィット、の順で決まるので
  //    リセットもその順番を再現する。ここを自動フィット固定にすると開始時と食い違う。
  const resetView3D = () => {
    try { localStorage.removeItem(view3DKey); } catch (e) {}
    setFreeView(false);
    const boot = (SIM_CFG.board3dView && SIM_CFG.board3dView.pos) ? SIM_CFG.board3dView : null;
    setSavedView3D(boot);
    // 状態の反映を待たず、その場で戻す
    if (view3DApi.current) {
      view3DApi.current.applyView(null);                       // 端末に保存した見え方を解除
      if (boot) view3DApi.current.applyView(boot);             // 起動時と同じ視点へ
      else view3DApi.current.fitToScreen();                    // 共通設定が無ければ自動フィット
    }
    showMsg(boot ? '🔄 ゲーム開始時の視点に戻しました' : '🔄 視点を初期状態（自動フィット）に戻しました');
  };

  // 🧊 3D操作は 2D と同じ hDrop / dragSrc を再利用する（ロジック二重化を避けるため）
  const drop3D = (kind, idx) => {
    const syntheticE = { preventDefault: ()=>{}, stopPropagation: ()=>{} };
    if (hDropRef.current) hDropRef.current(kind, idx)(syntheticE);
    setSel3D(null);
  };
  // ドラッグ開始（駒を掴んだ瞬間）
  const handle3DPickup = useCallback((kind, idx) => {
    const src = kind === 'bench' ? bench : board;
    if (!src[idx]) return;
    setDragSrc({ type: kind, idx });
    setSel3D({ kind, idx });
  }, [board, bench]);
  // 🧊 3D: オーバーレイ（左右パネル・ショップ）に隠れない範囲を測って盤面の中央合わせに使う
  const [insets3D, setInsets3D] = useState({ left:0, right:0, top:0, bottom:0 });
  useEffect(() => {
    if (!use3D) return;
    const measure = () => {
      const area = boardContainerRef.current; if (!area) return;
      const a = area.getBoundingClientRect();
      const r = (sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
      const left = r('.sp-left-side'), right = r('.sp-right-aug'), shop = r('.sp-shop-area');
      setInsets3D({
        left:  left  ? Math.max(0, left.right - a.left + 8) : 0,
        right: right ? Math.max(0, a.right - right.left + 8) : 0,
        top:   0,
        bottom: shop ? Math.max(0, a.bottom - shop.top + 8) : 0,
      });
    };
    measure();
    const t = setTimeout(measure, 120);           // レイアウト確定後にもう一度
    window.addEventListener('resize', measure);
    return () => { clearTimeout(t); window.removeEventListener('resize', measure); };
  }, [use3D]);   // 画面サイズ変更は window の resize で拾う

  // 🧊 3D: 盤外に離した時は、その位置にある2DのドロップUI（ショップ＝売却など）へ渡す
  const handle3DDropOutside = (clientX, clientY) => {
    const el = document.elementFromPoint(clientX, clientY);
    const t = el && el.closest && el.closest('[data-drop-type]');
    if (t && hDropRef.current) {
      const type = t.getAttribute('data-drop-type');
      const idx = parseInt(t.getAttribute('data-drop-idx') || '-1');
      const syntheticE = { preventDefault: ()=>{}, stopPropagation: ()=>{} };
      hDropRef.current(type, idx)(syntheticE);
      setSel3D(null);
      return;
    }
    // ショップ欄に落とした場合は売却（2Dと同じ hDrop('shop',-1) を使う）
    if (el && el.closest && el.closest('.sp-shop-area') && hDropRef.current) {
      const syntheticE = { preventDefault: ()=>{}, stopPropagation: ()=>{} };
      hDropRef.current('shop', -1)(syntheticE);
      setSel3D(null);
      return;
    }
    handle3DCancel();
  };

  // 🧊 3D: 2Dのアイテム欄などから3D盤面へドロップされたとき（装備・合成・消費アイテム）
  const handle3DDomDrop = (kind, idx) => {
    const syntheticE = { preventDefault: ()=>{}, stopPropagation: ()=>{} };
    if (hDropRef.current) hDropRef.current(kind, idx)(syntheticE);
    setSel3D(null);
  };

  // 🧊 3D: カーソル下の駒を記録して、売却キーを2Dと同じように使えるようにする
  const handle3DHoverSlot = (kind, idx) => {
    if (kind == null) { hoveredUnitRef.current = null; return; }
    const arr = kind === 'bench' ? bench : board;
    hoveredUnitRef.current = arr[idx] ? { type: kind, idx } : null;
  };

  // ドラッグ終了（ドロップ先が確定）
  const handle3DDrop = (kind, idx) => drop3D(kind, idx);
  const handle3DCancel = () => { setSel3D(null); setDragSrc(null); };
  // タップ移動（掴む→置く の2タップ）。ドラッグしづらい環境向けに併存させる
  const handle3DSlotClick = (kind, idx) => {
    if (!sel3D) {
      const src = kind === 'bench' ? bench : board;
      if (src[idx]) { setDragSrc({ type: kind, idx }); setSel3D({ kind, idx }); }
      return;
    }
    if (sel3D.kind === kind && sel3D.idx === idx) { handle3DCancel(); return; }
    drop3D(kind, idx);
  };
  const [mfTargetUid, setMfTargetUid] = useState(null);
  const [anvilOptions, setAnvilOptions] = useState(null);

  // 🐾 プライマル「4つの祝福」── 選択済みの祝福id配列（選んだ順）と、選択UIを開いているか
  const [primalBlessings, setPrimalBlessings] = useState([]);
  const [primalChoiceOpen, setPrimalChoiceOpen] = useState(false);

  // スマホ横持ち対応：ウィンドウリサイズ時に再レンダリング
  const [windowSize, setWindowSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const onResize = () => setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); };
  }, []);
  const isLandscapeMobile = windowSize.h <= 500;
  // 横向きスマホ時のヘッダー用コンパクトサイズ
  const hIco      = isLandscapeMobile ? 18 : 28;          // カード内の丸アイコン
  const hImg      = isLandscapeMobile ? 12 : 16;          // 丸アイコン内の特性画像
  const hCardPad  = isLandscapeMobile ? '2px 5px' : '4px 12px';
  const hCardBd   = isLandscapeMobile ? 2 : 3;            // カード枠線
  const hLabFont  = isLandscapeMobile ? 7 : 8;            // 小ラベル
  const hValFont  = isLandscapeMobile ? 9 : 10;           // 値テキスト
  const hCardGap  = isLandscapeMobile ? 5 : 8;            // カード内 アイコン↔テキスト
  const hSideW    = isLandscapeMobile ? 'auto' : 420;     // 中央左右グループの幅
  const hSidePad  = isLandscapeMobile ? 6 : 20;           // 左右グループの内側パディング
  const hGroupGap = isLandscapeMobile ? 5 : 8;            // グループ内カード間



// ==========================================
  // 🌟 特性を計算する
  // ==========================================
  const traitCounts = {}; 
  const seenIds = new Set();
  board.filter(Boolean).forEach(c => { 
    if (!seenIds.has(c.id)) { 
      seenIds.add(c.id); 
      
      const unitTraits = new Set(c.traits);
      if (c.selectedMode) unitTraits.add(c.selectedMode);
      
      if (c.items) {
        c.items.forEach(it => {
          if (it.grantedTrait) unitTraits.add(it.grantedTrait);
        });
      }
      
      unitTraits.forEach(t => { traitCounts[t] = (traitCounts[t]||0)+1; }); 
    } 
  });
  // ⭐ 「合計スターレベル」で数える特性（Set 19 の K/DA）: 同じチャンピオンは一番高い★だけ数える
  if (typeof TRAIT_COUNT_MODE !== 'undefined' && TRAIT_COUNT_MODE) {
    Object.keys(TRAIT_COUNT_MODE).forEach(t => {
      if (TRAIT_COUNT_MODE[t] !== 'stars') return;
      const best = {};
      board.filter(u => u && !u.isAnvil).forEach(u => {
        const has = (u.traits || []).includes(t) || (u.items || []).some(it => it && it.grantedTrait === t);
        if (has) best[u.id] = Math.max(best[u.id] || 0, u.star || 1);
      });
      const sum = Object.values(best).reduce((a, b) => a + b, 0);
      if (sum > 0) traitCounts[t] = sum; else delete traitCounts[t];
    });
  }

  /* 🔓 アンロック（Set 19）
     ── checkUnlocks(when) で CHAMP_UNLOCKS（data-champions.js）の条件を判定し、満たしたら解除する。
     ── 解除したチャンピオンは unlockQueueRef に積まれ、次に作られるショップ（ラウンド開始 or リロール）の右端に確定で並ぶ。 */
  const unlockChamp = (id) => {
    if (typeof UNLOCKED_CHAMPS === 'undefined' || UNLOCKED_CHAMPS.has(id)) return false;
    UNLOCKED_CHAMPS.add(id);
    unlockQueueRef.current = [...unlockQueueRef.current, id];
    setUnlockedIds(prev => prev.includes(id) ? prev : [...prev, id]);
    const c = CHAMPS.find(ch => ch.id === id);
    if (c) showMsg(`🔓 アンロック: ${c.jaName}！ 次のショップの右端に並びます`);
    return true;
  };
  unlockChampRef.current = unlockChamp;
  const checkUnlocks = (when, over = {}) => {
    if (typeof CHAMP_UNLOCKS === 'undefined') return;
    const uniq = (typeof UNIQUE_TRAITS !== 'undefined') ? UNIQUE_TRAITS : [];
    const activeTraits = Object.keys(traitCounts).filter(t => !uniq.includes(t)
      && (traitCounts[t] || 0) >= (((typeof TRAIT_TIERS_DATA !== 'undefined' && TRAIT_TIERS_DATA[t]) || [1])[0])).length;
    const x = {
      board: board.filter(u => u && !u.isAnvil), slots: board, bench, level, gold,
      rerolls: rerollCountRef.current, stage: parseInt(String(round).split('-')[0], 10) || 1,
      interestWithXayah: interestXayahRef.current, activeTraits, ...over,
    };
    Object.entries(CHAMP_UNLOCKS).forEach(([id, u]) => {
      if (!u || u.when !== when || typeof u.check !== 'function' || UNLOCKED_CHAMPS.has(id)) return;
      let ok = false;
      try { ok = !!u.check(x); } catch (e) { console.error('unlock check error', id, e); }
      if (ok) unlockChamp(id);
    });
  };
  // 🔓 素材ドロップフェーズ中も「戦闘に配置」系を判定する（戦闘後に条件を満たしても次のショップに並ぶ）
  useEffect(() => {
    if (phase === 'drop') checkUnlocks('combat');
  }, [phase, board, level, gold]);
  // 新しいショップに、解除待ちのチャンピオンを右端へ1体だけ差し込む
  const withUnlockSlot = (newShop) => {
    const { shop: s2, rest } = placeUnlockInShop(newShop, unlockQueueRef.current);
    unlockQueueRef.current = rest;
    return s2;
  };

  // 🐾 プライマルの現在の人数（祝福の選択トリガーに使う。実際の useEffect / ハンドラは
  //    showMsg 定義後にまとめて置く。ここでは値だけ拾っておく）
  const primalCount = traitCounts['Primal'] || 0;

  // 🐉 リフトビースト：発動中はアイテム欄にセレクターを1個出し、発動が切れたら片付ける
  const riftTiers = (typeof TRAIT_TIERS_DATA !== 'undefined' && TRAIT_TIERS_DATA['Riftbeast']) || [3];
  const riftActive = (traitCounts['Riftbeast'] || 0) >= riftTiers[0];
  const isAlphaUnit = (u) => !!u && !u.isAnvil && riftActive && alphaRiftIds.includes(u.id);
  useEffect(() => {
    setInventory(prev => {
      const has = prev.some(isRiftSelector);
      if (riftActive && !has) return [...prev, { ...RIFT_SELECTOR }];
      if (!riftActive && has) return prev.filter(it => !isRiftSelector(it));
      return prev;
    });
  }, [riftActive]);
  // 3D盤面に渡す盤面（アルファの駒に印を付ける。見た目の強化は board3d.js 側で描く）
  const board3D = useMemo(() => board.map(u => isAlphaUnit(u) ? { ...u, alphaRift: true } : u), [board, alphaRiftIds, riftActive]);

  // 🟣 ブラックソーン：発動中は「上から3段目・4列目（真ん中）」（idx 17）を紫で縁取る。発動が切れると元に戻る
  const BLACKTHORN_HEX_IDX = 2 * 7 + 3;
  const BLACKTHORN_MARK_COLOR = '#a855f7';
  const blackthornTiers = (typeof TRAIT_TIERS_DATA !== 'undefined' && TRAIT_TIERS_DATA['Blackthorn']) || [2];
  const blackthornActive = (traitCounts['Blackthorn'] || 0) >= blackthornTiers[0];
  const hexMarkColor = (idx) => (blackthornActive && idx === BLACKTHORN_HEX_IDX) ? BLACKTHORN_MARK_COLOR : null;
  const hexMarks3D = useMemo(() => blackthornActive ? [{ idx: BLACKTHORN_HEX_IDX, color: BLACKTHORN_MARK_COLOR }] : [], [blackthornActive]);






  // 🌟 画像保存用のRefとStateを追加
  const resultRef = useRef(null);
  const [isSaving, setIsSaving] = useState(false);
  
  // 🌟 今回遭遇した神（リザルト表示用。ランダムで選ばれた1体目を運命の神とする）

  // 🌟 金床（アイテム選択）を展開する処理
  // countOverride: 選択肢の数を指定したいとき（例: レディアントの遺物 = ランダムな5個）
  const triggerAnvilChoice = useCallback((anvilType, countOverride, customPool) => {
    let pool = [];
    let count = 4;
    // customPool: オーグメント側で候補を決めたいとき（例: 黄金の輝き＝ゴールド生成アーティファクトから選ぶ）
    if (Array.isArray(customPool) && customPool.length > 0) {
      const n = countOverride > 0 ? countOverride : customPool.length;
      setAnvilOptions({ items: shuffleArray(customPool, rngMisc).slice(0, n), anvilType });
      return;
    }
    if (anvilType === 'component') {
      pool = ITEMS.filter(it => it.type === 'comp' && !it.hidden && !isSpecialComponent(it));
    } else if (anvilType === 'completed') {
      const recipes = Object.values(ITEM_RECIPES);
      pool = recipes.filter(r => !r.grantedTrait && !r.hidden && !isTacticianItem(r)).map(r => ({...r, type: 'completed'}));
    } else if (anvilType === 'artifact') {
      pool = ARTIFACTS.filter(a => !a.hidden);
    } else if (anvilType === 'god_artifact') {
      pool = ARTIFACTS.filter(a => !a.hidden && a.jaName.includes('の'));
    } else if (anvilType === 'radiant') {
      pool = RADIANT_ITEMS;
      count = pool.length;
    } else if (anvilType === 'duplication') {
      pool = ITEMS.filter(it => it.type === 'comp' && !it.hidden && !isSpecialComponent(it));
      count = 3;
    }
    if (countOverride > 0) count = countOverride;
    const shuffled = shuffleArray(pool, rngMisc).slice(0, count);
    setAnvilOptions({ items: shuffled, anvilType });
  }, [rngMisc]);

  // 🌟 POP用のタイマーを管理する箱（showMsg は依存配列で参照されるため、ここで先に宣言する）
  const dropMsgTimer = useRef(null);

  const showMsg = useCallback((msg, duration = 3000) => {
    setDropMsg(msg);
    // 🌟 前のタイマーが残っていたらキャンセルする（瞬殺されるのを防ぐ）
    if (dropMsgTimer.current) clearTimeout(dropMsgTimer.current);
    // 新しいタイマーをセット
    dropMsgTimer.current = setTimeout(() => setDropMsg(null), duration);
  }, []);

  // 🐾 プライマル2/4のしきい値に到達したら「祝福」の選択UIを開く
  //    ── プライマル2で1つ目、プライマル4で（残りの3つから）2つ目を選ぶ。
  useEffect(() => {
    if (primalChoiceOpen) return;
    if (primalCount >= 2 && primalBlessings.length === 0) {
      setPrimalChoiceOpen(true);
    } else if (primalCount >= 4 && primalBlessings.length === 1) {
      setPrimalChoiceOpen(true);
    }
  }, [primalCount, primalBlessings, primalChoiceOpen]);

  // 🐾 祝福を1つ選択して確定する
  const handlePrimalBlessingSelect = useCallback((blessing) => {
    setPrimalBlessings(prev => prev.includes(blessing.id) ? prev : [...prev, blessing.id]);
    setPrimalChoiceOpen(false);
    showMsg(
      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
        <img src={blessing.icon} style={{ width:18, height:18, borderRadius:3 }} onError={(e)=>{e.target.style.display='none';}} />
        <span>🐾 プライマル: 【{blessing.jaName}】を獲得！</span>
      </div>
    );
  }, [showMsg]);

  // 🌟 html2canvas は clip-path 非対応（六角形→四角になる）ため、
  //    キャプチャ前に「六角形クリップ済み＋グラデ焼き込み」のPNGをcanvasで生成しておき、
  //    onclone でクローンDOMの画像だけ差し替える（画面表示は一切変えない）。
  /* 🖼️ キャプチャ用の画像取り込み
     ── 外部CDN（tftips / metatft）の画像はCORSヘッダが無いと html2canvas が描けず、画像が抜け落ちる。
        そこで保存・コピーの直前に、画面内の全画像を「同じページ内のデータ（PNGのdata URL）」に変換しておき、
        クローンDOMの <img> をそれに差し替えてから描く（画面表示は変えない）。
     ── tftips / metatft はCORSを許可していない（直接 fetch すると必ず失敗する）ため、
        画像変換サービス wsrv.nl（CORS許可・AVIFもPNGに変換）経由で取り込む。だめなら直接取得も試す。 */
  const CAPTURE_PROXY = (u) => `https://wsrv.nl/?url=${encodeURIComponent(u)}&output=png`;
  const absUrl = (u) => { try { return new URL(u, location.href).href; } catch (e) { return u || ''; } };
  const blobToPngDataUrl = (blob) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = im.naturalWidth || 1; cv.height = im.naturalHeight || 1;
        cv.getContext('2d').drawImage(im, 0, 0);
        resolve(cv.toDataURL('image/png'));
      } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    im.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    im.src = url;
  });
  const fetchImageAsDataUrl = async (src) => {
    const clean = src.replace(/([?&])nocors=1(&|$)/, '$1').replace(/[?&]$/, '');
    for (const u of [CAPTURE_PROXY(clean), src]) {
      try {
        const r = await fetch(u, { mode: 'cors' });
        if (!r.ok) continue;
        return await blobToPngDataUrl(await r.blob());
      } catch (e) { /* 次の候補へ */ }
    }
    return null;
  };
  // 画面内の外部画像をまとめて data URL 化（元URL → data URL の対応表を返す）
  const buildCaptureImageMap = async (root) => {
    const srcs = new Set();
    root.querySelectorAll('img').forEach(im => { const s = im.currentSrc || im.src; if (/^https?:/.test(s)) srcs.add(s); });
    root.querySelectorAll('.hex-capture').forEach(t => { if (t.dataset.img) srcs.add(absUrl(t.dataset.img)); });
    const map = new Map();
    await Promise.all([...srcs].map(async s => { const d = await fetchImageAsDataUrl(s); if (d) map.set(s, d); }));
    return map;
  };
  // クローンDOMの <img> を data URL に差し替える（読めずに非表示になっていた画像も戻す）
  const applyCaptureImageMap = (clonedDoc, map) => {
    clonedDoc.querySelectorAll('img').forEach(im => {
      const d = map.get(im.currentSrc || im.src) || map.get(absUrl(im.getAttribute('src') || ''));
      if (!d) return;
      im.removeAttribute('crossorigin');
      im.src = d;
      if (im.style.display === 'none') im.style.display = '';
    });
  };

  const buildHexCaptureFixes = async (root, imgMap = new Map()) => {
    const targets = Array.from(root.querySelectorAll('.hex-capture'));
    return Promise.all(targets.map(t => new Promise(resolve => {
      const w = t.offsetWidth || 1, h = t.offsetHeight || 1;
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        try {
          const S = 2;
          const cv = document.createElement('canvas');
          cv.width = w * S; cv.height = h * S;
          const ctx = cv.getContext('2d');
          ctx.scale(S, S);
          // 六角形パス（clip-path: 50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25% と同じ）
          ctx.beginPath();
          ctx.moveTo(w * 0.5, 0); ctx.lineTo(w, h * 0.25); ctx.lineTo(w, h * 0.75);
          ctx.lineTo(w * 0.5, h); ctx.lineTo(0, h * 0.75); ctx.lineTo(0, h * 0.25);
          ctx.closePath(); ctx.clip();
          // cover フィットで描画
          const sc = Math.max(w / im.width, h / im.height);
          const dw = im.width * sc, dh = im.height * sc;
          ctx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
          // 下部グラデーションも焼き込む（DOM側のシェードはクローンで消す）
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.9)');
          ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
          resolve(cv.toDataURL('image/png'));
        } catch (e) { resolve(null); }   // CORS等で失敗した枠は従来表示のまま
      };
      im.onerror = () => resolve(null);
      // 取り込み済み（data URL）があればそれを使う＝CORSで描けない問題を回避
      im.src = imgMap.get(absUrl(t.dataset.img || '')) || t.dataset.img || '';
    })));
  };
  const applyHexCaptureFixes = (clonedDoc, fixes) => {
    const cloned = Array.from(clonedDoc.querySelectorAll('.hex-capture'));
    cloned.forEach((el, i) => {
      if (!fixes[i]) return;
      el.style.clipPath = 'none';
      const img = el.querySelector('.hex-capture-img');
      if (img) { img.src = fixes[i]; img.style.objectFit = 'fill'; }
      const shade = el.querySelector('.hex-capture-shade');
      if (shade) shade.style.display = 'none';   // グラデはcanvasに焼き込み済み
    });
  };

  // 🌟 キャプチャ処理
  const handleSaveImage = async () => {
    if (!resultRef.current) return;
    setIsSaving(true);
    try {
      const imgMap = await buildCaptureImageMap(resultRef.current);   // 外部画像を先に取り込む
      const hexFixes = await buildHexCaptureFixes(resultRef.current, imgMap);
      // html2canvasでDOMを画像化 (外部画像も読み込めるように useCORS: true を指定)
      const canvas = await html2canvas(resultRef.current, {
        backgroundColor: '#04060e', // 背景色をアプリに合わせる
        scale: 2, // 高画質化
        useCORS: true,
        onclone: (doc) => { applyCaptureImageMap(doc, imgMap); applyHexCaptureFixes(doc, hexFixes); }
      });
      const image = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = image;
      link.download = `TFT_Set${SET_NO}_Result_${seed}.png`;
      link.click();
      showMsg('画像を保存しました！');
    } catch (err) {
      console.error(err);
      showMsg('画像の保存に失敗しました');
    }
    setIsSaving(false);
  };

  // 🌟 キャプチャした結果をクリップボードへコピー
  const handleCopyImage = async () => {
    if (!resultRef.current) return;
    setIsSaving(true);
    try {
      const imgMap = await buildCaptureImageMap(resultRef.current);   // 外部画像を先に取り込む
      const hexFixes = await buildHexCaptureFixes(resultRef.current, imgMap);
      const canvas = await html2canvas(resultRef.current, {
        backgroundColor: '#04060e',
        scale: 2,
        useCORS: true,
        onclone: (doc) => { applyCaptureImageMap(doc, imgMap); applyHexCaptureFixes(doc, hexFixes); }
      });
      // canvas.toBlob は非同期なので Promise でラップ
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (blob && navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showMsg('📋 画像をクリップボードにコピーしました！');
      } else {
        // クリップボード画像コピー非対応の環境では保存にフォールバック
        const image = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = image;
        link.download = `TFT_Set${SET_NO}_Result_${seed}.png`;
        link.click();
        showMsg('お使いの環境はコピー非対応のため画像を保存しました');
      }
    } catch (err) {
      console.error(err);
      showMsg('画像のコピーに失敗しました');
    }
    setIsSaving(false);
  };


  


  const addXp = useCallback((amount) => {
    setXp(prevXp => {
      setLevel(prevLevel => {
        let curL = prevLevel;
        let curX = prevXp + amount;
        while (curX >= (XP_FOR_NEXT_LEVEL[curL] || 999) && curL < 9) {
          curX -= XP_FOR_NEXT_LEVEL[curL];
          curL++;
        }
        setXp(curX);
        return curL;
      });
      return prevXp; // will be overwritten by setLevel callback
    });
  }, []);

  const addGold = useCallback((amount) => setGold(g => g + amount), []);
  const addItem = useCallback((item) => setInventory(prev => [...prev, item]), []);
  const addPassiveBuff = useCallback((buff) => setPassiveBuffs(prev => [...prev, buff]), []);
  const setLevelDirect = useCallback((lv) => setLevel(lv), []);
  const setMaxInterestFn = useCallback((v) => setMaxInterest(v), []);
  const setXpCostReductionFn = useCallback((v) => setXpCostReduction(v), []);
  const setAugmentTierBoostFn = useCallback((v) => setAugmentTierBoost(v), []);
  const setNoMoreAugmentsFn = useCallback((v) => setNoMoreAugments(v), []);
  const setAfkRoundsLeftFn = useCallback((v) => setAfkRoundsLeft(v), []);
  const addFreeRerolls = useCallback((n) => setFreeRerolls(prev => prev + n), []);

  const addChampToBench = useCallback((cost, count, rngFn) => {
    setBench(prev => {
      const nb = [...prev];
      const pool = champPool(cost);
      for (let i = 0; i < count; i++) {
        const slot = nb.findIndex(x => !x);
        if (slot !== -1) nb[slot] = { ...pool[Math.floor(rngFn() * pool.length)], star: 1, uid: rngFn(), items: [] };
      }
      return nb;
    });
  }, []);

  const addChampToBenchDirect = useCallback((champ) => {
    setBench(prev => {
      const nb = [...prev];
      const slot = nb.findIndex(x => !x);
      if (slot !== -1) nb[slot] = champ;
      return nb;
    });
  }, []);

  const addChampToBoard = useCallback((cost, count, rngFn, slotIdx = 17) => {
    const pool = champPool(cost);
    const chosenChamps = [];
    for (let i = 0; i < count; i++) {
      chosenChamps.push({ ...pool[Math.floor(rngFn() * pool.length)], star: 1, uid: rngFn(), items: [] });
    }
    
    setBoard(prev => {
      const nb = [...prev];
      nb[slotIdx] = chosenChamps[0]; // 1体目は盤面へ
      return nb;
    });

    if (count > 1) {
      setBench(prev => {
        const nb = [...prev];
        for (let i = 1; i < count; i++) {
          const slot = nb.findIndex(x => !x);
          if (slot !== -1) nb[slot] = chosenChamps[i];
        }
        return nb;
      });
    }
  }, []);

  const addChampToBoardDirect = useCallback((champ, slotIdx = 17) => {
    setBoard(prev => {
      const nb = [...prev];
      nb[slotIdx] = champ;
      return nb;
    });
  }, []);

  const addAnvilToBench = useCallback((type, count) => {
    setBench(prev => {
      const nb = [...prev];
      for (let i = 0; i < count; i++) {
        const slot = nb.findIndex(x => !x);
        if (slot !== -1) nb[slot] = createAnvil(type);
        else { showMsg("⚠️ ベンチが一杯で金床を獲得できませんでした"); break; }
      }
      return nb;
    });
  }, [showMsg]);

  // 🌿 Wisp「初級変身術」「変身術」用: 盤面/ベンチのuidを指定し、コスト・種族を恒久的に変化させる
  //    （スター・アイテムは維持）。board→benchの順で先に見つかった方を書き換える。
  const transmuteUnitByUid = useCallback((uid, toCost, rng) => {
    const pool = champPool(toCost);
    if (!pool.length) return null;
    const newChamp = pool[Math.floor(rng() * pool.length)];
    const apply = (u) => (u && u.uid === uid)
      ? { ...u, id: newChamp.id, name: newChamp.name, jaName: newChamp.jaName, cost: newChamp.cost, traits: newChamp.traits }
      : u;
    setBoard(prev => prev.map(apply));
    setBench(prev => prev.map(apply));
    return newChamp;
  }, []);

  // 🌿 Wisp「アーティファクティネート」用: 手持ちアイテム欄から素材アイテムを最大n個削除
  //    （簡略実装：完成品に組み込まれた素材の分解までは行わず、手持ちの素材アイテムのみ対象）
  const removeCompItems = useCallback((n) => {
    setInventory(prev => {
      const next = [...prev];
      let removed = 0;
      for (let i = next.length - 1; i >= 0 && removed < n; i--) {
        if (next[i] && next[i].type === 'comp') { next.splice(i, 1); removed++; }
      }
      return next;
    });
  }, []);

  // 🌟 金床売却・選択（依存する showMsg / addPassiveBuff より後に宣言する）
  const handleSellAnvil = useCallback((anvil) => {
    triggerAnvilChoice(anvil.anvilType);
  }, [triggerAnvilChoice]);

  const handleAnvilSelect = useCallback((item) => {
    setInventory(prev => [...prev, item]);
    if (anvilOptions && anvilOptions.anvilType === 'duplication') {
      addPassiveBuff({ type: 'duplication_item', itemId: item.id, roundsLeft: 2 });
    }
    setAnvilOptions(null);
    showMsg(
      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
        <img src={getMetaTFTItemUrl(item)} style={{ width:18, height:18, borderRadius:2 }} />
        <span>{getJaName(item.name || item.id)} を獲得しました！</span>
      </div>
    );
  }, [showMsg, anvilOptions, addPassiveBuff]);

  // Appコンポーネント内のState定義のあたりに追加

// 🌟 ベンチの空きを監視して、待機ユニットを自動で追加するロジック
useEffect(() => {
  if (pendingUnits.length > 0) {
    const emptySlot = bench.findIndex(x => !x);
    if (emptySlot !== -1) {
      // 空きがある場合：1体ベンチに移動
      const nextUnit = pendingUnits[0];
      setBench(prev => {
        const nb = [...prev];
        nb[emptySlot] = nextUnit;
        return nb;
      });
      setPendingUnits(prev => prev.slice(1));
    } else {
      // 空きがない場合：警告を出す（1回だけ出るように調整）
      showMsg(
        <div style={{ color: 'var(--red)', fontWeight: 900 }}>
          ⚠️ ベンチが満杯です！<br/>チャンピオンを売却して空きを作ってください
        </div>
      );
    }
  }
}, [bench, pendingUnits, showMsg]);

  // 🌟 星アップ（合成）の自動チェック
  useEffect(() => {
    if (phase === 'drop') return; // ドロップフェーズ中は合成しない

    let nb = [...bench];
    let nbrd = [...board];
    let evolved = false;
    let newToast = null;
    let overflowItems = [];

    let checkAgain = true;
    while (checkAgain) {
      checkAgain = false;
      const counts = {};
      [...nb, ...nbrd].forEach(u => {
        if (u && !u.isAnvil) {
          const k = `${u.id}_${u.star || 1}`;
          counts[k] = (counts[k] || 0) + 1;
        }
      });

      for (const k in counts) {
        if (counts[k] >= 3) {
          const [id, s] = k.split('_');
          const star = parseInt(s);
          if (star < 3) {
            let toRem = 3;
            let collected = [];
            let targetBoardIdx = -1;

            // 1. ボード上の同名・同星ユニットを消去＆アイテム回収
            for (let j = 0; j < nbrd.length && toRem > 0; j++) {
              if (nbrd[j] && nbrd[j].id === id && nbrd[j].star === star) {
                if (targetBoardIdx === -1) targetBoardIdx = j; // 最初に見つけたボードの位置を記憶
                if (nbrd[j].items) collected.push(...nbrd[j].items);
                nbrd[j] = null;
                toRem--;
              }
            }
            // 2. ベンチからの消去＆アイテム回収
            for (let j = 0; j < nb.length && toRem > 0; j++) {
              if (nb[j] && nb[j].id === id && nb[j].star === star) {
                if (nb[j].items) collected.push(...nb[j].items);
                nb[j] = null;
                toRem--;
              }
            }

            // 3. 進化ユニット作成
            const up = { ...CHAMPS.find(c => c.id === id), star: star + 1, uid: rngMisc(), items: collected.slice(0, 3) };
            if (collected.length > 3) {
              overflowItems.push(...collected.slice(3));
            }

            // 4. 配置
            if (targetBoardIdx !== -1) {
              nbrd[targetBoardIdx] = up;
            } else {
              const slot = nb.findIndex(x => !x);
              if (slot !== -1) {
                nb[slot] = up;
              } else {
                nb[0] = up; // 万が一のためのフォールバック
              }
            }
            
            newToast = up;
            evolved = true;
            checkAgain = true;
            break;
          }
        }
      }
    }

    if (evolved) {
      setBench(nb);
      setBoard(nbrd);
      if (overflowItems.length > 0) {
        setInventory(prev => [...prev, ...overflowItems]);
        showMsg("⚠️ 溢れたアイテムを回収しました");
      }
      if (newToast) setMergeToast(newToast);
    }
  }, [phase, bench, board, rngMisc, showMsg]);

  // 🌟 レベルアップ時に発動するオーグメントを管理する（関数定義より後ろに移動）
  const prevLevelRef = useRef(level);
  const birthdayReunionDoneRef = useRef(false); // 🎉 バースデーリユニオンLv6報酬の発動済みフラグ
  useEffect(() => {
    if (prevLevelRef.current < level) {
      // Level up occurred!（一度に複数レベル上がった場合も、上がったレベルごとに発動させる）
      const hasBD = passiveBuffs.some(b => b.type === 'birthday_gift');
      const hasUM = passiveBuffs.some(b => b.type === 'upward_mobility');
      const hasGB = passiveBuffs.some(b => b.type === 'guardians_blessing');
      const hasSS = passiveBuffs.some(b => b.type === 'shopping_spree');
      for (let lv = prevLevelRef.current + 1; lv <= level; lv++) {
        // 🎂 バースデープレゼント: レベルアップごとに★2（コスト＝レベル−4、1〜5）と1G
        if (hasBD) {
          const cost = Math.min(5, Math.max(1, lv - 4));
          const pool = champPool(cost);
          if (pool.length) {
            const champ = { ...pool[Math.floor(rngMisc() * pool.length)], star: 2, uid: rngMisc(), items: [] };
            setPendingUnits(prev => [...prev, champ]);
            setGold(g => g + 1);
            showMsg(`🎂 バースデープレゼント: ★★${champ.jaName}+1G！`);
          }
        }
        // ⬆️ 上方移動: レベルアップごとにリロール2回分
        if (hasUM) setFreeRerolls(fr => fr + 2);
        // 🙏 庇護者の祝福: レベル5・6・7・8到達時に「素材アイテムの金床」を1個
        if (hasGB && [5, 6, 7, 8].includes(lv)) {
          addAnvilToBench('component', 1);
          showMsg('🙏 庇護者の祝福: 素材アイテムの金床を獲得！');
        }
        // 🛍️ 買い物三昧: レベルアップごとに、新レベル+1回のリロール
        if (hasSS) {
          setFreeRerolls(fr => fr + lv + 1);
          showMsg(`🛍️ 買い物三昧: リロール+${lv + 1}！`);
        }
      }
      // 🎉 バースデー リユニオン: レベル6到達でランダムな素材アイテムを1個（1回のみ）
      //    ※ ★2のコスト2は獲得時に付与済み。レベル9の効果は本シムの範囲(1-1〜2-1)外のため未実装
      const brBuff = passiveBuffs.find(b => b.type === 'birthday_reunion');
      if (brBuff && level >= 6 && !birthdayReunionDoneRef.current) {
        birthdayReunionDoneRef.current = true;
        const comps = (typeof augComponentPool === 'function') ? augComponentPool() : ITEMS.filter(x => x.type === 'comp');
        if (comps.length) {
          const it = comps[Math.floor(rngMisc() * comps.length)];
          setInventory(prev => [...prev, { ...it }]);
          showMsg(`🎉 バースデー リユニオン: レベル6到達！${it.jaName}を獲得！`);
        }
      }
      const protectorsPactBuff = passiveBuffs.find(b => b.type === 'protectors_pact');
      if (protectorsPactBuff) {
        const champData = CHAMPS.find(c => c.id === protectorsPactBuff.champId);
        if (champData) {
          setPendingUnits(prev => [...prev, { ...champData, star: 1, uid: rngMisc(), items: [] }]);
          showMsg(`🤝 庇護者のお供: レベルアップボーナスで${champData.jaName}を1体獲得！`);
        }
      }
    }
    prevLevelRef.current = level;
  }, [level, passiveBuffs, rngMisc, addChampToBenchDirect, showMsg, setGold, setFreeRerolls]);


  const augmentHelpers = useMemo(() => ({
    addGold, addXp, addItem, addPassiveBuff, showMsg, getJaName,
    addChampToBench: (cost, count, r) => addChampToBench(cost, count, r || rngMisc),
    addChampToBenchDirect,
    addChampToBoard: (cost, count, r) => addChampToBoard(cost, count, r || rngMisc),
    addChampToBoardDirect,
    addAnvilToBench,
    triggerAnvilChoice,
    addPendingUnits: (units) => setPendingUnits(prev => [...prev, ...units]),
    addAuraTrainingUnit: setAuraTrainingUnit, // 🌟 専用枠への追加ヘルパー
    setLevel: setLevelDirect, setMaxInterest: setMaxInterestFn,
    setXpCostReduction: setXpCostReductionFn, setAugmentTierBoost: setAugmentTierBoostFn,
    setNoMoreAugments: setNoMoreAugmentsFn, setAfkRoundsLeft: setAfkRoundsLeftFn,
    addFreeRerolls,
    setShop,
    setIsFinished,
    transmuteUnitByUid,   // 🌿 Wisp: 恒久的なコスト変化
    removeCompItems,      // 🌿 Wisp: 素材アイテムの消費
    unlockChamp: (id) => unlockChampRef.current && unlockChampRef.current(id),   // 🔓 オーグメントからの解除（例: ティバーズ）
  }), [addGold, addXp, addItem, addPassiveBuff, showMsg, addChampToBench, addChampToBenchDirect, addChampToBoard, addChampToBoardDirect, addAnvilToBench, triggerAnvilChoice, setLevelDirect, setMaxInterestFn, setXpCostReductionFn, setAugmentTierBoostFn, setNoMoreAugmentsFn, setAfkRoundsLeftFn, addFreeRerolls, rngMisc, setIsFinished, transmuteUnitByUid, removeCompItems]);

  useEffect(() => {
    if (mergeToast) {
      const timer = setTimeout(() => setMergeToast(null), 2500);
      return () => clearTimeout(timer);
    }
  }, [mergeToast]);

  const [dropPlan] = useState(() => {
    // 🌟 固定時も必ず1回引く（引かないと rngDrop の位置がズレてオーブ中身が変わる）
    const roll = rngDrop() * 100;
    let plan;
    // BASE (95%)
    if (roll < 33.25) plan = { comp: 3, gray: 3, blue: 0 };
    else if (roll < 66.50) plan = { comp: 3, gray: 0, blue: 1 };
    else if (roll < 77.90) plan = { comp: 2, gray: 1, blue: 1 };
    else if (roll < 89.30) plan = { comp: 2, gray: 2, blue: 1 };
    else if (roll < 95.00) plan = { comp: 1, gray: 1, blue: 2 };
    // HIGH (5%)
    else if (roll < 96.15) plan = { comp: 5, gray: 3, blue: 0 };
    else if (roll < 97.30) plan = { comp: 5, gray: 0, blue: 1 };
    else if (roll < 98.20) plan = { comp: 4, gray: 0, blue: 1 };
    else if (roll < 99.10) plan = { comp: 3, gray: 0, blue: 2 };
    else plan = { comp: 3, gray: 5, blue: 0 };

    const ovIdx = gameOverrides && gameOverrides.dropPlanIndex;          // 🌟 手動指定（結果だけ上書き）
    if (ovIdx != null && DROP_PLANS[ovIdx]) {
      plan = { ...DROP_PLANS[ovIdx].plan };
    }

    const allDrops = [];
    for (let i = 0; i < plan.comp; i++) allDrops.push('comp');
    for (let i = 0; i < plan.gray; i++) allDrops.push('GRAY');
    for (let i = 0; i < plan.blue; i++) allDrops.push('BLUE');

    const drops = { '1-2': [], '1-3': [], '1-4': [] };

    // 1-2ラウンドの確定枠を確保
    // 1. 素材(comp)を1つ確保
    const compIdx = allDrops.indexOf('comp');
    if (compIdx > -1) {
      drops['1-2'].push(allDrops.splice(compIdx, 1)[0]);
    } else {
      drops['1-2'].push('comp');
    }

    // 2. 青オーブ(BLUE)を1つ確保、なければ灰色オーブ(GRAY)
    const blueIdx = allDrops.indexOf('BLUE');
    if (blueIdx > -1) {
      drops['1-2'].push(allDrops.splice(blueIdx, 1)[0]);
    } else {
      const grayIdx = allDrops.indexOf('GRAY');
      if (grayIdx > -1) {
        drops['1-2'].push(allDrops.splice(grayIdx, 1)[0]);
      } else if (allDrops.length > 0) {
        drops['1-2'].push(allDrops.pop());
      }
    }

    // ドロップをシャッフル
    const shuffled = shuffleArray(allDrops, rngDrop);
    
    // 各ラウンドに最低1個はドロップするように割り当て
    if (shuffled.length > 0) drops['1-3'].push(shuffled.pop());
    if (shuffled.length > 0) drops['1-4'].push(shuffled.pop());

    // 残りをランダムなラウンド(1-2, 1-3, 1-4)に振り分ける
    const rounds = ['1-2', '1-3', '1-4'];
    while (shuffled.length > 0) {
      const targetRound = rounds[Math.floor(rngDrop() * rounds.length)];
      drops[targetRound].push(shuffled.pop());
    }

    // 🌟 ============ ドロップ設定（ラウンド指定・内容指定）を適用 ============
    //    自然な抽選・配分は上で全て消費済み。ここからは結果の並べ替えと
    //    内容cfgの紐付けのみ（乱数は追加消費しない → シード互換を維持）。
    const cfgs = { '1-2': drops['1-2'].map(() => null), '1-3': drops['1-3'].map(() => null), '1-4': drops['1-4'].map(() => null) };
    const dc = gameOverrides && gameOverrides.dropConfig;
    if (dc && Array.isArray(dc.orbs) && ovIdx != null && dc.planIndex === ovIdx) {
      // チップ並び：設定UIと同じ comp×n → GRAY×n → BLUE×n
      const chips = [];
      for (let i = 0; i < plan.comp; i++) chips.push('comp');
      for (let i = 0; i < plan.gray; i++) chips.push('GRAY');
      for (let i = 0; i < plan.blue; i++) chips.push('BLUE');
      chips.forEach((t, i) => {
        const cfg = dc.orbs[i];
        if (!cfg) return;
        const hasContent = !!(cfg.outcome || cfg.compId || (cfg.champs || []).some(Boolean));
        const pin = (cfg.round && rounds.includes(cfg.round)) ? cfg.round : null;
        if (!hasContent && !pin) return;
        if (pin) {
          // 自然配置から未割当の同タイプを1個抜き、指定ラウンドへ移動
          for (const r of rounds) {
            const k = drops[r].findIndex((dt, j) => dt === t && cfgs[r][j] === null);
            if (k !== -1) {
              drops[r].splice(k, 1); cfgs[r].splice(k, 1);
              drops[pin].push(t); cfgs[pin].push(cfg);
              break;
            }
          }
        } else {
          // ラウンド自動：自然配置順（1-2→1-3→1-4）の最初の未割当同タイプに内容を紐付け
          for (const r of rounds) {
            const k = drops[r].findIndex((dt, j) => dt === t && cfgs[r][j] === null);
            if (k !== -1) { cfgs[r][k] = cfg; break; }
          }
        }
      });
    }

    return { rounds: drops, cfgs };
  });

  const executeOrbDrop = (type, cfg = null) => {
    const roll = rngDrop() * 100;  // 🌟 内容指定時も必ず1回引く（乱数消費を一定に保つ）
    const rowStyle = { display: 'flex', alignItems: 'center', gap: 10, color: 'white', fontFamily: 'Noto Sans JP', fontWeight: 900, fontSize: '20px' };
    const iconStyle = (cost) => ({ width: 50, height: 50, border: `1px solid ${COST_COLORS[cost]}`, borderRadius: 3, background: '#1e293b' });

    // 🌟 複数体ドロップ用の汎用ヘルパー（champIds で個別指定可、自然抽選は常に消費）
    const rollMultiple = (cost, count, champIds = null) => {
      const pool = champPool(cost);
      const droppedUnits = [];
      for (let i = 0; i < count; i++) {
          const natural = pool[Math.floor(rngDrop() * pool.length)];   // 指定時も必ず引く<img key={idx} src={boardIcon(u.id)} style={iconStyle(cost)} title={u.jaName} />
        const forced = (champIds && champIds[i]) ? pool.find(c => c.id === champIds[i]) : null;
        const c = forced || natural;
        const unit = { ...c, star: 1, uid: rngMisc(), items: [] };
        addChampToBenchDirect(unit);
        droppedUnits.push(unit);
      }
      return (
        <div style={rowStyle}>
          <div style={{ display:'flex', gap:2 }}>
            {droppedUnits.map((u, idx) => (
              <img key={idx} src={boardIcon(u.id)} style={iconStyle(cost)} title={u.jaName} />
            ))}
          </div>
          <span>{droppedUnits.length > 1 ? `${droppedUnits[0].jaName}等` : droppedUnits[0].jaName}</span>
        </div>
      );
    };

    // 🌟 自然抽選の結果IDを算出 → 内容指定があれば上書き
    let outcome;
    if (type === 'GRAY') {
      outcome = roll < 48 ? 'g_1c2' : roll < 95 ? 'g_2c1' : roll < 98 ? 'g_reforge' : roll < 99 ? 'g_remover' : 'g_dupe';
    } else {
      outcome = roll < 33 ? 'b_3c2' : roll < 64 ? 'b_3c1g' : roll < 95 ? 'b_2c3' : roll < 97 ? 'b_dupe_2c2' : roll < 99 ? 'b_reforge' : 'b_cdupe_3c1';
    }
    if (cfg && cfg.outcome) outcome = cfg.outcome;
    const champIds = (cfg && Array.isArray(cfg.champs)) ? cfg.champs : null;

    switch (outcome) {
      // ── 灰色オーブ ──
      case 'g_1c2': return rollMultiple(1, 2, champIds);
      case 'g_2c1': return rollMultiple(2, 1, champIds);
      case 'g_reforge': {
        setInventory(p => [...p, CONSUMABLES.REFORGER]); setGold(g => g + 2);
        return <div style={rowStyle}><img src={getMetaTFTItemUrl('Reforger')} style={iconStyle(1)} /><span>再合成 + 2G</span></div>;
      }
      case 'g_remover': {
        setInventory(p => {
          const nb = [...p];
          const ex = nb.findIndex(i => isConsumable(i,'REMOVER'));
          if (ex !== -1) nb[ex] = { ...nb[ex], count: (nb[ex].count || 1) + 1 };
          else nb.push({ ...CONSUMABLES.REMOVER, count: 1 });
          return nb;
        });
        setGold(g => g + 2);
        return <div style={rowStyle}><img src={getMetaTFTItemUrl('itemremover')} style={iconStyle(1)} /><span>除去装置 + 2G</span></div>;
      }
      case 'g_dupe': {
        setInventory(p => [...p, CONSUMABLES.LESSER_DUPE]);
        return <div style={rowStyle}><img src={getMetaTFTItemUrl('Lesser Champion Duplicator')} style={iconStyle(1)} /><span>小型複製機</span></div>;
      }
      // ── 青オーブ ──
      case 'b_3c2': return rollMultiple(3, 2, champIds);
      case 'b_3c1g': {
        const res = rollMultiple(3, 1, champIds);
        setGold(g => g + 3);
        return <div style={rowStyle}>{res}<span> + 3G</span></div>;
      }
      case 'b_2c3': return rollMultiple(2, 3, champIds);
      case 'b_dupe_2c2': {
        const res = rollMultiple(2, 2, champIds);
        setInventory(p => [...p, CONSUMABLES.LESSER_DUPE]);
        return <div style={rowStyle}><img src={getMetaTFTItemUrl('Lesser Champion Duplicator')} style={iconStyle(1)} /><span>＋</span>{res}</div>;
      }
      case 'b_reforge': {
        setInventory(p => [...p, CONSUMABLES.REFORGER]); setGold(g => g + 6);
        return <div style={rowStyle}><img src={getMetaTFTItemUrl('Reforger')} style={iconStyle(1)} /><span>再合成 + 6G</span></div>;
      }
      case 'b_cdupe_3c1':
      default: {
        const pool = champPool(3);
        const natural = pool[Math.floor(rngDrop() * pool.length)];
        const forced = (champIds && champIds[0]) ? pool.find(c => c.id === champIds[0]) : null;
        const c = forced || natural;
        setInventory(p => [...p, CONSUMABLES.CHAMP_DUPE]);
        addChampToBenchDirect({ ...c, star: 1, uid: rngMisc(), items: [] });
        return <div style={rowStyle}><img src={getMetaTFTItemUrl('Champion Duplicator')} style={iconStyle(1)} /><span>＋</span><img src={boardIcon(c.id)} style={iconStyle(3)} /><span>{c.jaName}</span></div>;
      }
    }
  };

  const triggerDrops = (currentRound) => {
    const drops = dropPlan.rounds[currentRound];
    const cfgList = (dropPlan.cfgs && dropPlan.cfgs[currentRound]) || [];
    if (!drops || drops.length === 0) return;

    let newItems = [];
    let dropElements = [];
    let newlyDroppedIds = [];

    drops.forEach((dropType, i) => {
      const cfg = cfgList[i] || null;
      if (dropType === 'comp') {
        const comps = ITEMS.filter(it => it.type === 'comp' && !it.hidden && !isSpecialComponent(it));
        let availableComps = comps.filter(c => !droppedComps.includes(c.id) && !newlyDroppedIds.includes(c.id));
        
        if (availableComps.length === 0) {
          availableComps = comps;
        }

        let item = availableComps[Math.floor(rngDrop() * availableComps.length)];  // 指定時も必ず引く
        // 🌟 ドロップ設定：素材の内容指定
        if (cfg && cfg.compId) {
          const forced = comps.find(c => c.id === cfg.compId);
          if (forced) item = forced;
        }
        
        newItems.push(item);
        newlyDroppedIds.push(item.id);
        
        dropElements.push(
          <div key={`item-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'white', fontFamily: 'Noto Sans JP', fontWeight: 900, fontSize: '20px' }}>
            <img src={getMetaTFTItemUrl(item.name)} style={{ width: 50, height: 50, border: '1px solid rgba(255,255,255,0.6)', borderRadius: 3, background: '#1e293b' }} />
            <span>{getJaName(item.name)}</span>
          </div>
        );
      } else {
        const orbResult = executeOrbDrop(dropType, cfg);
        dropElements.push(<div key={`orb-${i}`}>{orbResult}</div>);
      }
    });

    if (newItems.length > 0) setInventory(prev => [...prev, ...newItems]);
    
    if (newlyDroppedIds.length > 0) {
      setDroppedComps(prev => [...prev, ...newlyDroppedIds]);
    }

    // 🌟 古いタイマーをリセットする仕様になった showMsg を使用
    showMsg(
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 15, flexWrap:'wrap' }}>
        {dropElements}
      </div>, 
      4000
    );
  };

  // レベルアップ処理（addXpの安定版）
  const applyXp = (amount, curLevel, curXp) => {
    let lv = curLevel;
    let x = curXp + amount;
    while (x >= (XP_FOR_NEXT_LEVEL[lv] || 999) && lv < 9) {
      x -= XP_FOR_NEXT_LEVEL[lv];
      lv++;
    }
    return { level: lv, xp: x };
  };

  const [isTransitioning, setIsTransitioning] = useState(false);

  const handleNextRound = (forcedRound) => {
    if (isTransitioning) return;

    const currentR = forcedRound || round;
    if (currentR === '2-1') {
      setIsFinished(true);
      return;
    }
    
    const schedule = ['1-1', '1-2', '1-3', '1-4', '2-1'];
    const nextR = schedule[schedule.indexOf(currentR) + 1];

    setIsTransitioning(true);

    if (currentR === '1-1') {
      const skipDefaultChamp = encounter && ['viktor', 'miipsy', 'lissandra', 'missfortune'].includes(encounter.id);

      if (!skipDefaultChamp) {
        const pool = champPool(1);
        const natural = pool[Math.floor(rngMisc() * pool.length)];   // 🎯 常に引く（固定でも乱数消費は不変）
        const pin = (gameOverrides && gameOverrides.startChamp) ? CHAMPS.find(c => c.id === gameOverrides.startChamp) : null;
        const chosen = pin || natural;
        const unit = { ...chosen, star: 1, uid: rngMisc(), items: [] };
        firstChampIdRef.current = chosen.id;
        
        setBoard(prev => {
          const nb = [...prev];
          nb[17] = unit; // 盤面中央に配置
          return nb;
        });
      }

      // 🌟 除去装置をスタック（重ねて）追加する処理
      setInventory(prev => {
        const nb = [...prev];
        const existingIdx = nb.findIndex(i => isConsumable(i,'REMOVER'));
        if (existingIdx !== -1) {
          // すでにある場合はカウントを+4する
          nb[existingIdx] = { ...nb[existingIdx], count: (nb[existingIdx].count || 1) + 4 };
        } else {
          // ない場合はカウント4で新規追加する
          nb.push({ ...CONSUMABLES.REMOVER, count: 4 });
        }
        return nb;
      });



      // 1-2用の巨大POP（名前やアイコンのサイズはお好みで調整してください）

      // 🌟 遭遇（Opening Encounter）の開始効果を発動（1ゲーム1回だけ）
      if (encounter && encounter.effect && !encounterAppliedRef.current) {
        encounterAppliedRef.current = true;
        try {
          // 🎁 配布チャンピオン指定：この遭遇に対する固定配列（無ければ null）
          const encChamps = (gameOverrides && gameOverrides.encounterChamps && gameOverrides.encounterChamps[encounter.id]) || null;
          encounter.effect({ gold, level, xp, encChamps }, rngEnc, augmentHelpers);
        } catch (e) {
          console.error('encounter effect error', e);
        }
      }

      setTimeout(() => {
        setRound(nextR);
        setPhase('main');
        processRoundStart(nextR, currentR);
        setIsTransitioning(false);
      }, 800);
      return;
    }

    if (phase === 'main') {
      // 🔓 「戦闘に配置」系の解除条件は、戦闘に入るこの瞬間の盤面で判定する
      checkUnlocks('combat');
      if (currentR === '1-2') {
        triggerDrops(currentR);
        setTimeout(() => {
          setRound(nextR);
          setPhase('main');
          processRoundStart(nextR, currentR);
          setIsTransitioning(false);
        }, 800);
      } else {
        triggerDrops(currentR);
        setTimeout(() => {
          setPhase('drop');
          setIsTransitioning(false);
        }, 800);
      }
    } else if (phase === 'drop') {
      setTimeout(() => {
        setRound(nextR);
        setPhase('main');
        processRoundStart(nextR, currentR);
        setIsTransitioning(false);
      }, 800);
    }
  };

  const processRoundStart = (nextR, currentR) => {
    let bonusGoldThisRound = 0;   // 収入より前に入るゴールド（ウィスプの出現条件の判定に使う）
    // 🌟 ゾーイの遭遇「ゴールドのサブスク」: ステージ2以降、各ステージ開始時にゴールド獲得
    if (passiveBuffs.some(b => b.type === 'gold_subscription')) {
      const stageNum = parseInt(nextR.split('-')[0]);
      if (stageNum >= 2) {
        const g = 2 + Math.floor(rngEnc() * 5); // 2-6G
        bonusGoldThisRound += g;
        setGold(prev => prev + g);
        showMsg(`💳 ゴールドのサブスク: ${g}G 獲得！`);
      }
    }

    // 🌟 遭遇「リロールのサブスク」: ステージ2以降、各ステージ開始時に無料リロールを獲得
    const rerollSub = passiveBuffs.find(b => b.type === 'reroll_subscription');
    if (rerollSub) {
      const stageNum = parseInt(nextR.split('-')[0]);
      if (stageNum >= 2 && nextR.split('-')[1] === '1') {
        const cnt = rerollSub.amount || 1;
        setFreeRerolls(fr => fr + cnt);
        showMsg(`🔄 リロールのサブスク: 無料リロール +${cnt}！`);
      }
    }

    if (afkRoundsLeft > 0) {
      const newLeft = afkRoundsLeft - 1;
      setAfkRoundsLeft(newLeft);
      if (newLeft === 0) {
        bonusGoldThisRound += 17;
        setGold(g => g + 17);
        setDropMsg('💤 AFK解除！17G獲得！');
        setTimeout(() => setDropMsg(null), 2500);
      }
    }

    const hasTS = passiveBuffs.some(b => b.type === 'trade_sector');
    if (hasTS) setFreeRerolls(fr => fr + 1);

    let buffsChanged = false;
    let dupItemsToAdd = [];
    const nextBuffs = passiveBuffs.map(b => {
      if (b.type === 'warlords_honor' && b.stacks < 4) {
        buffsChanged = true;
        return { ...b, stacks: Math.min(4, b.stacks + 1) };
      }
      if (b.type === 'duplication_item' && b.roundsLeft > 0) {
        buffsChanged = true;
        const item = ITEMS.find(i => i.id === b.itemId);
        if (item) dupItemsToAdd.push(item);
        return { ...b, roundsLeft: b.roundsLeft - 1 };
      }
      return b;
    });
    if (buffsChanged) setPassiveBuffs(nextBuffs);
    if (dupItemsToAdd.length > 0) {
      setInventory(inv => [...inv, ...dupItemsToAdd]);
      setTimeout(() => showMsg(`👯 複製: ${getJaName(dupItemsToAdd[0].name)}を追加獲得！`), 1500);
    }

    const incomeOf = (g) => {
      if (nextR === '1-2') return 0;
      if (nextR === '1-3') return 2;
      const interest = Math.min(maxInterest, Math.floor(g / 10));
      const baseIncome = {  '1-4': 2, '2-1': 3 }[nextR] || 5;
      const hasSA = passiveBuffs.some(b => b.type === 'savings_account');
      const extraG = (hasSA && interest >= 5) ? 25 : 0;
      return baseIncome + interest + extraG;
    };
    setGold(g => g + incomeOf(g));
    // 🌿 ウィスプの出現条件（ゴールド）判定用：このラウンドの収入まで入った後の所持金
    const goldBeforeIncome = gold + bonusGoldThisRound;
    const goldAtRoundStart = goldBeforeIncome + incomeOf(goldBeforeIncome);

    const xpGain = (currentR === '1-1') ? 0 : 2;
    const { level: newLevel, xp: newXp } = applyXp(xpGain, level, xp);
    
    if (newLevel > level) {
      // ※ バースデープレゼント・上方移動・庇護者の祝福・買い物三昧は、
      //    レベル変化を監視する useEffect（レベルアップ時のオーグメント処理）側で一括処理する（二重発動防止）
      const hasEp = passiveBuffs.some(b => b.type === 'epoch');
      if (hasEp) {
        const r = applyXp(4, newLevel, newXp);
        setLevel(r.level);
        setXp(r.xp);
      }
    }

    setLevel(newLevel); 
    setXp(newXp);
    // 🌟 ショップ指定：自然な抽選（rollShop）を必ず消費した上で、指定枠だけ内容を上書き
    {
      const natural = rollShop(newLevel, rngShop);
      const picks = gameOverrides && gameOverrides.shopPicks && gameOverrides.shopPicks[nextR];
      const finalShop = picks ? natural.map((slot, i) => {
        const id = picks[i];
        if (!id) return slot;
        const c = CHAMPS.find(ch => ch.id === id);
        return c ? { ...c, star: 1, uid: slot.uid } : slot;  // uidは自然抽選のものを流用
      }) : natural;
      // 🔓 ジャンナの解除条件（ザヤ配置中に得た利子）→ 解除待ちを右端に差し込む
      if (nextR !== '1-2' && nextR !== '1-3' && board.some(u => u && u.id === 'xayah')) {
        interestXayahRef.current += Math.min(maxInterest, Math.floor(goldBeforeIncome / 10));
        checkUnlocks('income');
      }
      setShop(withUnlockSlot(finalShop));
    }

    // 🌠 遭遇「スーパースター」: 2回戦闘するごと（1-2・1-3 の後＝1-4 開始時）に最初のチャンピオンのコピーを獲得
    if (passiveBuffs.some(b => b.type === 'superstar') && nextR === '1-4' && firstChampIdRef.current) {
      const c = CHAMPS.find(ch => ch.id === firstChampIdRef.current);
      if (c) {
        setPendingUnits(prev => [...prev, { ...c, star: 1, uid: rngMisc(), items: [] }]);
        showMsg(`🌠 スーパースター: ${c.jaName}のコピーを獲得！`);
      }
    }

    // 🌿 Wisp: 出現ラウンドなら出現条件（data-wisps.js の req）を満たすものから1体抽選、それ以外は（未購入でも）消える
    if (WISP_ROUNDS.includes(nextR)) {
      const units = [...board, ...bench].filter(u => u && !u.isAnvil);
      const compWeight = (it) => !it ? 0 : (it.type === 'comp' ? 1 : (it.type === 'completed' ? 2 : 0));
      const compCount = inventory.reduce((s, it) => s + compWeight(it), 0)
        + units.reduce((s, u) => s + (u.items || []).reduce((t, it) => t + compWeight(it), 0), 0);
      const wispCtx = {
        round: nextR, gold: goldAtRoundStart, hp: 100, streak: 0,
        units, traitCounts, compCount,
        augIds: (augments || []).map(a => a.id),
      };
      setWispSlot(rollWisp(rngWisp, wispCtx));
    } else {
      setWispSlot(null);
    }

    if (nextR === '2-1' && !noMoreAugments) {
      setShowAugment(true);
    }

    if (nextR === '2-1' && encounter && encounter.freeRerollsAt21 && !encounter21AppliedRef.current) {
      encounter21AppliedRef.current = true;
      addFreeRerolls(encounter.freeRerollsAt21);
      showMsg(`🎲 ${encounter.champ}: 無料リロール +${encounter.freeRerollsAt21}！`);
    }
  };

const handleAugmentPick = (aug, historyContext) => {
  setAugmentTierBoost(0);
  // 🏷️ エディタ新規追加分はeffectなし（表示のみ）
  //    運命系（シルバー/ゴールド/プリズムの運命）は発動したオーグメントを { chained } で返すので、一緒に保存してサイドバーに出す
  let chained = null;
  if (typeof aug.effect === 'function') {
    const res = aug.effect({ gold, level, xp }, rngAug, augmentHelpers);
    if (res && res.chained) {
      const c = res.chained;
      chained = { id: c.id, name: c.name, tier: c.tier, imgName: c.imgName, icon: c.icon };
    }
  }
  // 🌟 augデータの中に history オブジェクトとして文脈データをまるごと保存
  setAugments(prev => [...prev, { ...aug, history: historyContext, ...(chained ? { chained } : {}) }]);
  setShowAugment(false);

  // 通知メッセージを画像付きにする
  setDropMsg(
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
      <img src={getAugmentIconUrl(aug)} onError={e=>augImgErr(e,aug)} style={{ width: 24, height: 24, borderRadius: 4 }} />
      <span>{aug.name} を獲得しました</span>
    </div>
  );
  setTimeout(() => setDropMsg(null), 2000);
};

  // hDropRefを常に最新のhDropに同期
  useEffect(() => { hDropRef.current = hDrop; });

  const debugDropAllItems = () => {
    const allComps = ITEMS.filter(it => it.type === 'comp' && !it.hidden);
    const allEmblems = Object.values(ITEM_RECIPES)
      .filter(recipe => recipe.grantedTrait || recipe.id === 'tacticians_crown')
      .map(recipe => ({ ...recipe, type: 'completed' }));
    setInventory(prev => [...prev, ...allComps, ...allEmblems]);
    showMsg("🛠️ デバッグ: 素材と紋章をすべて追加しました");
  };

  const debugDropAllArtifacts = () => {
    setInventory(prev => [...prev, ...ARTIFACTS]);
    showMsg("🛠️ デバッグ: アーティファクトをすべて追加しました");
  };

  const hDrop = (targetType, targetIdx) => (e) => {
    e.preventDefault();
    e.stopPropagation(); // 🌟 重複判定を防ぐためのストッパー

    if (!dragSrc) return;

    // 🌟 素材ドロップフェーズ中の盤面への配置・移動制限
    if (phase === 'drop' && targetType === 'board') {
      if (dragSrc.type === 'bench' || dragSrc.type === 'drawer_champ' || dragSrc.type === 'board') {
        showMsg("⚠️ 素材ドロップフェーズ中は盤面への配置・移動はできません");
        setDragSrc(null);
        return;
      }
    }
    if (phase === 'drop' && dragSrc.type === 'board' && targetType !== 'board') {
      showMsg("⚠️ 素材ドロップフェーズ中は盤面からの移動はできません");
      setDragSrc(null);
      return;
    }

    let nb = [...bench], nbrd = [...board], ns = [...shop], ninv = [...inventory];

    // ==========================================
    // 0. 金床アイテムの選択（どこにドロップしてもインベントリに追加）
    // ==========================================
    if (dragSrc.type === 'anvil_item') {
      handleAnvilSelect(dragSrc.item);
      setDragSrc(null);
      return;
    }

    // ==========================================
    // 0. ドロワーからの金床追加
    // ==========================================
    if (dragSrc.type === 'drawer_anvil') {
      if (targetType === 'bench') {
        const slot = targetIdx !== -1 && !nb[targetIdx] ? targetIdx : nb.findIndex(x => !x);
        if (slot === -1) { showMsg("⚠️ ベンチに空きがありません"); setDragSrc(null); return; }
        nb[slot] = { ...dragSrc.anvil, uid: rngMisc() };
        setBench(nb);
      } else {
        showMsg("⚠️ 金床はベンチにのみ配置できます");
      }
      setDragSrc(null); return;
    }

    // --- リフォージ用の抽選ロジック ---
    const getReforgeTarget = (itemToReforge) => {
      if (itemToReforge.type === 'comp') {
        if (itemToReforge.id === SPATULA_ID) return { ...ITEMS.find(x => x.id === PAN_ID) };
        if (itemToReforge.id === PAN_ID) return { ...ITEMS.find(x => x.id === SPATULA_ID) };
        
        const comps = ITEMS.filter(x => x.type === 'comp' && x.id !== itemToReforge.id && x.id !== 'spatula' && x.id !== 'pan');
        const pool = comps.length > 0 ? comps : ITEMS.filter(x => x.type === 'comp' && x.id !== 'spatula' && x.id !== 'pan');
        return { ...pool[Math.floor(rngMisc() * pool.length)] };
      }
      if (itemToReforge.type === 'completed') {
        if (itemToReforge.id === 'tacticians_crown') return itemToReforge; // 王冠はそのまま
        const entries = Object.entries(ITEM_RECIPES);
        const normalComps = entries.filter(([k]) => !k.includes('spatula') && !k.includes('pan') && !k.includes('unbuildable')).map(e => e[1]);
        const craftEmblems = entries.filter(([k, v]) => (k.includes('spatula') || k.includes('pan')) && v.id !== 'tacticians_crown').map(e => e[1]);
        const uncraftEmblems = entries.filter(([k]) => k.includes('unbuildable')).map(e => e[1]);
        let pool = normalComps;
        if (uncraftEmblems.some(e => e.id === itemToReforge.id)) pool = uncraftEmblems;
        else if (craftEmblems.some(e => e.id === itemToReforge.id)) pool = craftEmblems;
        const validPool = pool.filter(e => e.id !== itemToReforge.id);
        const targetPool = validPool.length > 0 ? validPool : pool;
        return { ...targetPool[Math.floor(rngMisc() * targetPool.length)], type: 'completed' };
      }
      return itemToReforge;
    };

    // ==========================================
    // 0. ドロワーからのオーグメント獲得
    // ==========================================
    if (dragSrc.type === 'drawer_augment') {
      handleAugmentPick(dragSrc.augment, { tier: dragSrc.augment.tier, initialChoices: [], rerolledSlots: [], finalChoices: [dragSrc.augment] });
      setDragSrc(null); return;
    }

    // ==========================================
    // 1. アイテム関連の処理
    // ==========================================
    if ((targetType === 'board' || targetType === 'bench') && (dragSrc.type === 'inventory' || dragSrc.type === 'drawer_item')) {
      const targetArr = targetType === 'board' ? nbrd : nb;
      const unit = targetArr[targetIdx];
      const newItem = dragSrc.type === 'drawer_item' ? dragSrc.item : ninv[dragSrc.idx];
      
      if (unit && newItem) {
        if (unit.isAnvil) {
          showMsg("⚠️ 金床にアイテムは装備できません！"); setDragSrc(null); return;
        }
        // 🐉 リフトビースト セレクター：盤面のリフトビーストを「アルファ」に指定する（セレクターは無くならない）
        if (isRiftSelector(newItem)) {
          if (targetType !== 'board') { showMsg('⚠️ 盤面のリフトビーストに使用してください'); setDragSrc(null); return; }
          if (!(unit.traits || []).includes('Riftbeast')) { showMsg('⚠️ リフトビーストにのみ使用できます'); setDragSrc(null); return; }
          if (alphaRiftIds.includes(unit.id)) { showMsg(`🐉 ${unit.jaName}はすでにアルファ リフトビーストです`); setDragSrc(null); return; }
          const maxAlpha = passiveBuffs.some(b => b.type === 'omega_riftbeast') ? 2 : 1;
          const next = [...alphaRiftIds, unit.id];
          const removed = [];
          while (next.length > maxAlpha) removed.push(next.shift());   // 上限を超えたら古い指定から外す
          setAlphaRiftIds(next);
          const removedNames = removed.map(id => (CHAMPS.find(c => c.id === id) || {}).jaName).filter(Boolean);
          showMsg(
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <img src={RIFT_SELECTOR.imgUrl} style={{ width:18, height:18 }} />
              <span>{removedNames.length ? `アルファを ${removedNames.join('・')} → ${unit.jaName} に変更！` : `${unit.jaName}がアルファ リフトビーストに！`}</span>
            </div>
          );
          setDragSrc(null); return;
        }
        // 🧪 ステータスブースター（瓶系ウィスプの消費アイテム）：チャンピオンに使うと消費され、使用記録が残る
        //    （このシムは戦闘を扱わないのでステータス自体は記録のみ。装備枠は使わない）
        if (newItem.type === 'booster') {
          targetArr[targetIdx] = { ...unit, boosters: [...(unit.boosters || []), newItem.id] };
          if (dragSrc.type === 'inventory') ninv.splice(dragSrc.idx, 1);
          showMsg(
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <img src={getMetaTFTItemUrl(newItem)} style={{ width:18, height:18 }} />
              <span>{unit.jaName}に{newItem.jaName}を使用しました</span>
            </div>
          );
          setInventory(ninv.filter(Boolean)); setBoard(nbrd); setBench(nb); setDragSrc(null); return;
        }
        if (!unit.items) unit.items = [];
        if (newItem.type === 'consumable') {
          if (isConsumable(newItem,'REMOVER')) {
            if (unit.items.length === 0) { showMsg("⚠️ アイテムを持っていません！"); setDragSrc(null); return; }
            ninv.push(...unit.items); unit.items = []; 
            
            if (dragSrc.type === 'inventory') {
              if (newItem.count && newItem.count > 1) ninv[dragSrc.idx] = { ...newItem, count: newItem.count - 1 };
              else ninv.splice(dragSrc.idx, 1);
            }
            
            showMsg(<div style={{ display:'flex', alignItems:'center', gap:6 }}><img src={getMetaTFTItemUrl(newItem.name)} style={{ width:18, height:18 }} /><span>アイテムを取り外しました</span></div>);
          } else if (isConsumable(newItem,'REFORGER')) {
            if (unit.items.length === 0) { showMsg("⚠️ アイテムを持っていません！"); setDragSrc(null); return; }
            const newItems = unit.items.map(it => getReforgeTarget(it));
            ninv.push(...newItems); unit.items = []; 
            if (dragSrc.type === 'inventory') ninv.splice(dragSrc.idx, 1);
            showMsg(<div style={{ display:'flex', alignItems:'center', gap:6 }}><img src={getMetaTFTItemUrl(newItem.name)} style={{ width:18, height:18 }} /><span>アイテムを再合成して取り外しました</span></div>);
          } else if (isConsumable(newItem,'CHAMP_DUPE') || isConsumable(newItem,'LESSER_DUPE') || isConsumable(newItem,'TINY_DUPE')) {
            if (isConsumable(newItem,'TINY_DUPE') && unit.cost > 1) { showMsg("⚠️ 1コストのみ使用可"); setDragSrc(null); return; }
            if (isConsumable(newItem,'LESSER_DUPE') && unit.cost > 3) { showMsg("⚠️ 1〜3コストのみ使用可"); setDragSrc(null); return; }
            const emptySlot = nb.findIndex(x => !x);
            if (emptySlot === -1) { showMsg("⚠️ ベンチに空きがありません"); setDragSrc(null); return; }
            const copy = { ...CHAMPS.find(c => c.id === unit.id), star:1, uid:rngMisc(), items:[] };
            nb[emptySlot] = copy; 
            if (dragSrc.type === 'inventory') ninv.splice(dragSrc.idx, 1);
            showMsg(<div style={{ display:'flex', alignItems:'center', gap:6 }}><img src={getMetaTFTItemUrl(newItem.name)} style={{ width:18, height:18 }} /><span>{unit.jaName}を複製しました！</span></div>);
            // 簡易星アップ判定
            const counts = {}; [...nb, ...nbrd].forEach(u => { if (u && !u.isAnvil) { const k = `${u.id}_${u.star||1}`; counts[k] = (counts[k]||0)+1; } });
            for (const k in counts) {
              if (counts[k] >= 3) {
                const [id, s] = k.split('_'); const star = parseInt(s);
                if (star < 3) {
                  let toRem = 3; let collected = [];
                  for (let i = 0; i < nb.length && toRem > 0; i++) if (nb[i] && nb[i].id === id && nb[i].star === star) { if (nb[i].items) collected.push(...nb[i].items); nb[i] = null; toRem--; }
                  for (let i = 0; i < nbrd.length && toRem > 0; i++) if (nbrd[i] && nbrd[i].id === id && nbrd[i].star === star) { if (nbrd[i].items) collected.push(...nbrd[i].items); nbrd[i] = null; toRem--; }
                  const up = { ...CHAMPS.find(c => c.id === id), star: star+1, uid:rngMisc(), items: collected.slice(0, 3) };
                  if (collected.length > 3) { ninv.push(...collected.slice(3)); showMsg("⚠️ 溢れたアイテムを回収しました"); }
                  const slot = nb.findIndex(x => !x); if (slot !== -1) nb[slot] = up;
                  setMergeToast(up); break;
                }
              }
            }
          }
          setInventory(ninv.filter(Boolean)); setDragSrc(null); setBoard(nbrd); setBench(nb); return;
        }

        let merged = false;
        if (newItem.type === 'comp') {
          const existingCompIdx = unit.items.findIndex(it => it.type === 'comp');
          if (existingCompIdx !== -1) {
            const itemA = unit.items[existingCompIdx], itemB = newItem;
            const recipe = ITEM_RECIPES[`${itemA.id}_${itemB.id}`] || ITEM_RECIPES[`${itemB.id}_${itemA.id}`];
            if (recipe) {
              let bounced = false;
              if (recipe.grantedTrait) {
                const currentTraits = new Set(unit.traits);
                if (unit.selectedMode) currentTraits.add(unit.selectedMode);
                unit.items.forEach(it => { if (it !== itemA && it.grantedTrait) currentTraits.add(it.grantedTrait); });
                
                if (currentTraits.has(recipe.grantedTrait)) bounced = true;
              }

              if (bounced) {
                unit.items.splice(existingCompIdx, 1);
                ninv.push({ ...recipe, type:'completed' });
                merged = true;
                showMsg(<div style={{ display:'flex', alignItems:'center', gap:6 }}><img src={getMetaTFTItemUrl(recipe.name)} style={{ width:18, height:18 }} /><span>{getJaName(recipe.name)}完成 (特性重複のためインベントリへ)</span></div>);
                if (passiveBuffs.some(b => b.type === 'masterful_crafting')) setFreeRerolls(fr => fr + 2);
              } else {
                unit.items[existingCompIdx] = { ...recipe, type:'completed' }; merged = true;
                showMsg(<div style={{ display:'flex', alignItems:'center', gap:6 }}><img src={getMetaTFTItemUrl(recipe.name)} style={{ width:18, height:18 }} /><span>合成成功: {getJaName(recipe.name)}!</span></div>);
                if (passiveBuffs.some(b => b.type === 'masterful_crafting')) setFreeRerolls(fr => fr + 2);
              }
            }
          }
        }
        if (!merged) {
          if (unit.items.length < 3) {
            if (newItem.grantedTrait) {
              const currentTraits = new Set(unit.traits);
              if (unit.selectedMode) currentTraits.add(unit.selectedMode);
              unit.items.forEach(it => { if (it.grantedTrait) currentTraits.add(it.grantedTrait); });
              
              if (currentTraits.has(newItem.grantedTrait)) {
                showMsg("⚠️ このユニットはすでにその特性を持っています！");
                setDragSrc(null);
                return;
              }
            }
            if (newItem.id === 'thiefs' || newItem.name === "Thief's Gloves") {
              unit.items.push(newItem);
              // タクティシャン系・紋章はランダム完成アイテムの対象外
              const recipes = Object.values(ITEM_RECIPES).filter(r => !r.hidden && !r.grantedTrait && !isTacticianItem(r));
              const randomFullItem = { 
                ...recipes[Math.floor(rngMisc() * recipes.length)], 
                type: 'completed',
                isTGGenerated: true 
              };
              unit.items.push(randomFullItem);
              const comps = ITEMS.filter(it => it.type === 'comp' && !it.hidden && !isSpecialComponent(it));
              const randomCompItem = { 
                ...comps[Math.floor(rngMisc() * comps.length)],
                isTGGenerated: true 
              };
              unit.items.push(randomCompItem);

              showMsg(
                <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                  <img src={getMetaTFTItemUrl(newItem)} style={{ width:18, height:18, borderRadius:2 }} />
                  <span>🍀 {getJaName(newItem.name)}：追加アイテムを獲得！</span>
                </div>
              );
            } else {
              unit.items.push(newItem);
              showMsg(
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <img 
                    src={getMetaTFTItemUrl(newItem)} 
                    style={{ width: 18, height: 18, borderRadius: 2 }} 
                  />
                  <span>装備完了: {getJaName(newItem.name)}</span>
                </div>
              );
            }
          } else { 
            showMsg("⚠️ アイテムスロットが一杯です！"); 
            setDragSrc(null); 
            return; 
          }
        }
        if (dragSrc.type === 'inventory') ninv.splice(dragSrc.idx, 1); 
        setInventory(ninv.filter(Boolean));
      }
      setDragSrc(null); setBoard(nbrd); setBench(nb); return;
    }

    // ==========================================
    // 2. インベントリ内の入れ替え・ドロワーからの追加
    // ==========================================
    if (targetType === 'inventory') {
      if (dragSrc.type === 'drawer_item') {
        ninv.push(dragSrc.item);
        setInventory(ninv.filter(Boolean));
        setDragSrc(null); return;
      } else if (dragSrc.type === 'inventory') {
        const srcIdx = dragSrc.idx, itemA = ninv[srcIdx], itemB = ninv[targetIdx];
        if (itemA && itemB && srcIdx !== targetIdx) {
          if (itemA.type === 'comp' && itemB.type === 'comp') {
            const recipe = ITEM_RECIPES[`${itemA.id}_${itemB.id}`] || ITEM_RECIPES[`${itemB.id}_${itemA.id}`];
            if (recipe) {
              ninv[targetIdx] = { ...recipe, type:'completed' }; ninv.splice(srcIdx, 1); setInventory(ninv.filter(Boolean));
              showMsg(<div style={{ display:'flex', alignItems:'center', gap:6 }}><img src={getMetaTFTItemUrl(recipe.name)} style={{ width:18, height:18 }} /><span>作成完了: {getJaName(recipe.name)}</span></div>);
              if (passiveBuffs.some(b => b.type === 'masterful_crafting')) setFreeRerolls(fr => fr + 2);
              setDragSrc(null); return;
            }
          }
          if (isConsumable(itemA,'REFORGER') && (itemB.type === 'comp' || itemB.type === 'completed')) {
            const transformedItem = getReforgeTarget(itemB);
            ninv[targetIdx] = transformedItem; ninv.splice(srcIdx, 1); setInventory(ninv.filter(Boolean));
            showMsg(<div style={{ display:'flex', alignItems:'center', gap:6 }}><img src={getMetaTFTItemUrl(transformedItem.name)} style={{ width:18, height:18 }} /><span>アイテムを再合成しました！</span></div>);
            setDragSrc(null); return;
          }
        }
        const temp = ninv[targetIdx]; ninv[targetIdx] = ninv[srcIdx]; ninv[srcIdx] = temp;
        setInventory(ninv.filter(Boolean));
      }
      setDragSrc(null); return;
    }

    // ==========================================
    // 3. ドロワーからのチャンピオン配置
    // ==========================================
    if (dragSrc.type === 'drawer_champ') {
      if (targetType === 'board' || targetType === 'bench') {
        const targetArr = targetType === 'board' ? nbrd : nb;
        if (targetType === 'board' && !targetArr[targetIdx]) {
          const cursedCrownBonus = passiveBuffs.find(b => b.type === 'cursed_crown')?.teamSizeBonus || 0;
          const crownBonus = nbrd.filter(Boolean).reduce((acc, c) => acc + (c.items ? c.items.filter(it => it.id === 'tacticians_crown').reduce((s, it) => s + (it.teamSizeBonus || 0), 0) : 0), 0);
          let currentMaxTeamSize = level + cursedCrownBonus + crownBonus;
          if (passiveBuffs.some(b => b.type === 'solo_leveling')) currentMaxTeamSize = 1;
          if (nbrd.filter(Boolean).length >= currentMaxTeamSize) {
            showMsg("⚠️ 盤面が一杯です！"); setDragSrc(null); return;
          }
        }
        targetArr[targetIdx] = { ...dragSrc.champ, star: 1, uid: rngMisc(), items: targetArr[targetIdx]?.items || [] };
        
        if (targetType === 'board' && dragSrc.champ.traits.includes('missfortuneuniquetrait') && !targetArr[targetIdx].selectedMode) {
          setMfTargetUid(targetArr[targetIdx].uid);
          setShowMfPopup(true);
        }
      } else {
        setDragSrc(null); return;
      }
    }
    // ==========================================
    // 4. ショップからの購入
    // ==========================================
    else if (dragSrc.type === 'shop' && targetType !== 'shop') {
      const unit = ns[dragSrc.idx];
      if (!unit || gold < unit.cost) { setDragSrc(null); return; }
      const slot = nb.findIndex(x => !x);
      if (slot === -1) { showMsg("⚠️ ベンチに空きがありません"); setDragSrc(null); return; }
      
      nb[slot] = { ...unit, star:1, uid:rngMisc(), items:[] };
      ns[dragSrc.idx] = null;
      setGold(g => g - unit.cost);
    }
    // ==========================================
    // 5. 売却と配置移動
    // ==========================================
    // 🌟 バグ修正: 売却は「ベンチ/盤面の駒をショップに落とした時」だけに限定する。
    //    以前は dragSrc が shop・inventory 等でもここに流れ込み、
    //    駒を抱えた（ドラッグした）だけで無関係な盤面の駒が売られることがあった。
    else if (targetType === 'shop' && (dragSrc.type === 'bench' || dragSrc.type === 'board')) {
      const src = dragSrc.type === 'bench' ? nb : nbrd;
      const mover = src[dragSrc.idx];
      if (mover) { 
        if (mover.isAnvil) {
          handleSellAnvil(mover);
          src[dragSrc.idx] = null;
        } else {
          setGold(g => g + (mover.cost * (mover.star === 3 ? 9 : (mover.star === 2 ? 3 : 1)))); 
          if (mover.items && mover.items.length > 0) {
            const itemsToReturn = mover.items.filter(it => !it.isTGGenerated && !it.isPsionic);
            ninv.push(...itemsToReturn);
          }
          src[dragSrc.idx] = null; 
        }
      }
    } else {
      if (targetType === 'anywhere') { 
        setDragSrc(null); 
        return; 
      }
      // 🌟 バグ修正: この分岐は「ベンチ/盤面の駒 → ベンチ/盤面」の移動専用。
      //    それ以外（ショップの駒を掴んでその場で離した等）が流れ込むと
      //    誤売却・誤配置・駒の消滅が起きるため、ここで弾く。
      if (dragSrc.type !== 'bench' && dragSrc.type !== 'board') { setDragSrc(null); return; }
      if (targetType !== 'bench' && targetType !== 'board') { setDragSrc(null); return; }
      const src = dragSrc.type === 'bench' ? nb : nbrd; 
      let mover = src[dragSrc.idx];
      
      if (mover && mover.isAnvil && targetType === 'board') {
        showMsg("⚠️ 金床は盤面に配置できません！"); setDragSrc(null); return;
      }

      if (dragSrc.type === 'bench' && targetType === 'board' && !nbrd[targetIdx]) {
        const cursedCrownBonus = passiveBuffs.find(b => b.type === 'cursed_crown')?.teamSizeBonus || 0;
        const crownBonus = nbrd.filter(Boolean).reduce((acc, c) => acc + (c.items ? c.items.filter(it => it.id === 'tacticians_crown').reduce((s, it) => s + (it.teamSizeBonus || 0), 0) : 0), 0);
        let currentMaxTeamSize = level + cursedCrownBonus + crownBonus;
        if (passiveBuffs.some(b => b.type === 'solo_leveling')) currentMaxTeamSize = 1;
        if (nbrd.filter(Boolean).length >= currentMaxTeamSize) {
          showMsg("⚠️ 盤面が一杯です！"); setDragSrc(null); return;
        }
      }
      src[dragSrc.idx] = null;
      if (mover) {
        const target = targetType === 'bench' ? nb : nbrd; 
        const ex = target[targetIdx]; 
        if (targetType === 'bench' && mover.traits.includes('missfortuneuniquetrait')) delete mover.selectedMode;
        target[targetIdx] = mover;
        if (ex) { 
          if (dragSrc.type === 'bench' && ex.traits.includes('missfortuneuniquetrait')) delete ex.selectedMode;
          if (dragSrc.type === 'bench') nb[dragSrc.idx] = ex; 
          else nbrd[dragSrc.idx] = ex; 
        }
      }
      if (targetType === 'board' && mover && mover.traits.includes('missfortuneuniquetrait') && !mover.selectedMode) {
        setMfTargetUid(mover.uid);
        setShowMfPopup(true);
      }
    }

    // ==========================================
    // 6. 共通: 配置・インベントリ・ショップの更新
    // ==========================================
    setShop(ns);
    setBench(nb); setBoard(nbrd); setInventory(ninv.filter(Boolean)); setDragSrc(null);
  };

  const handleMouseEnter = (e, champ) => {
    if (!champ) return;
    handleMouseLeave();
    // 🌟 カーソル下の駒（bench/board と index）を記録 → 売却ホットキー用
    const cell = e.currentTarget && e.currentTarget.closest ? e.currentTarget.closest('[data-drop-type]') : null;
    if (cell) {
      const t = cell.getAttribute('data-drop-type');
      const i = parseInt(cell.getAttribute('data-drop-idx'), 10);
      if ((t === 'bench' || t === 'board') && !isNaN(i) && i >= 0) hoveredUnitRef.current = { type: t, idx: i };
    }
    // 💬 駒に1秒カーソルを置いたときのチャンピオン詳細POPは表示しない（売却ホットキー用の記録だけ行う）
    //    もう一度出したい場合は SHOW_CHAMP_HOVER_POP を true にする
    const SHOW_CHAMP_HOVER_POP = false;
    if (SHOW_CHAMP_HOVER_POP) {
      const rect = e.currentTarget.getBoundingClientRect();
      const isRight = rect.left > window.innerWidth / 2;
      hoverTimer.current = setTimeout(() => { setTooltipData({ champ, x: rect.left, y: rect.top, isRight }); }, 1000);
    }
  };
  const handleMouseLeave = () => { if (hoverTimer.current) { clearTimeout(hoverTimer.current); hoverTimer.current = null; } setTooltipData(null); hoveredUnitRef.current = null; };
  const handleTraitMouseEnter = (e, trait, count) => { const rect = e.currentTarget.getBoundingClientRect(); setTraitTooltipData({ trait, count, x: rect.left, y: rect.top }); };



  const TRAIT_TIERS = (typeof TRAIT_TIERS_DATA !== 'undefined') ? TRAIT_TIERS_DATA : {
    'Anima':[3,6],'Arbiter':[2,3],'Dark Star':[2,4,6,9],'Mecha':[3,4,6],'Meeple':[3,5,7,10],
    'N.O.V.A.':[2,5],'Primordian':[2,3],'Psionic':[2,4],'Space Groove':[1,3,5,7,10],
    'Stargazer':[3,4,5,6,7],'Timebreaker':[2,3,4],'Bastion':[2,4,6],'Brawler':[2,4,6],
    'Challenger':[2,3,4,5],'Channeler':[2,3,4,5],'Fateweaver':[2,4],'Marauder':[2,4,6],
    'Replicator':[2,4],'Rogue':[2,3,4,5],'Shepherd':[3,5,7],'Sniper':[2,3,4,5],
    'Vanguard':[2,4,6],'Voyager':[2,3,4,5,6],'Redeemer':[1],'missfortuneuniquetrait':[1],
    'DarkEmpress':[1], 'Doomer':[1], 'Factory':[1], 'Galaxy':[1], 'PartyTime':[1],
    'Bulwark':[1], 'Eradicator':[1], 'Commander':[1], 'SacredDuelist':[1], 'Oracle':[1]
  };

  const getMinReq = (t) => TRAIT_TIERS[t] ? TRAIT_TIERS[t][0] : 2;

  /* 🔰 シナジー1行（本家の表示に合わせる）
     ── 六角アイコンの色＝発動段階（ブロンズ→シルバー→ゴールド→プリズム）
     ── 発動中は段階のしきい値を「3 › 5 › 7」と並べ、到達済みを強調
     ── 未発動は「1/2」のように、あと何体で発動するかを出す */
  const TIER_STYLE = [
    { bg:'#7c4a21', fg:'#f0c9a0', bd:'#a4642c' },   // ブロンズ
    { bg:'#5c6672', fg:'#e6edf7', bd:'#8b97a5' },   // シルバー
    { bg:'#a8842a', fg:'#ffeeb6', bd:'#d9b23c' },   // ゴールド
    { bg:'#7a33cc', fg:'#f0dcff', bd:'#a86ce0' },   // プリズム
  ];
  const traitTierIndex = (t, c) => {
    const tiers = TRAIT_TIERS[t] || [2];
    let i = -1;
    tiers.forEach((n, k) => { if (c >= n) i = k; });
    return { index: i, tiers };
  };
  const TraitRow = ({ t, c, active }) => {
    const { index, tiers } = traitTierIndex(t, c);
    const last = tiers.length - 1;
    // 段階数に応じて色を割り当てる（最上位は必ずプリズム扱い）
    const styleIdx = !active ? -1 : (index >= last ? 3 : Math.min(index, 2));
    const st = TIER_STYLE[styleIdx] || { bg:'rgba(28,40,60,.85)', fg:'#9fb0c8', bd:'rgba(255,255,255,.16)' };
    const next = tiers.find(n => n > c);
    return (
      <div key={t}
        onMouseEnter={(e) => handleTraitMouseEnter(e, t, c)}
        onMouseLeave={() => setTraitTooltipData(null)}
        className={active ? 'syn-row syn-on' : 'syn-row syn-off'}
        style={{ display:'flex', alignItems:'center', gap:7, marginBottom:4, padding:'4px 7px',
          borderRadius:7, background: active ? 'rgba(18,26,40,.92)' : 'rgba(18,26,40,.66)',
          border:`1px solid ${active ? st.bd : 'rgba(255,255,255,.14)'}` }}>
        {/* 六角形のアイコン枠 */}
        <div className="syn-hex" style={{ position:'relative', width:22, height:24, flexShrink:0,
          display:'flex', alignItems:'center', justifyContent:'center',
          background: st.bg, clipPath:'polygon(50% 0%,100% 25%,100% 75%,50% 100%,0% 75%,0% 25%)' }}>
          <img src={getTraitIconUrl(t)} style={{ width:13, height:13, filter:'brightness(0) invert(1)', opacity: active ? 1 : .65 }}
            onError={(e) => e.target.style.display='none'} />
        </div>
        <div style={{ minWidth:0, flex:1 }}>
          <div style={{ display:'flex', alignItems:'center', gap:5 }}>
            <span className="syn-count" style={{ fontSize:11, fontWeight:900, color: active ? st.fg : '#9fb0c8' }}>{c}</span>
            <span className="syn-name" style={{ fontSize:11, fontWeight:900, color: active ? '#ffffff' : '#b9c6d8',
              whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{getTraitJaName(t)}</span>
          </div>
          <div className="syn-tiers" style={{ fontSize:9, letterSpacing:.3, color:'#7f8ea3', marginTop:1 }}>
            {active
              ? tiers.map((n, k) => (
                  <span key={n}>
                    <span style={{ color: c >= n ? st.fg : '#7f8ea3', fontWeight: c >= n ? 900 : 400 }}>{n}</span>
                    {k < tiers.length - 1 && <span style={{ opacity:.5 }}> › </span>}
                  </span>))
              : <span>{c}/{next || tiers[0]}</span>}
          </div>
        </div>
      </div>
    );
  };
  const activeTraits = Object.entries(traitCounts).filter(([t,c]) => c >= getMinReq(t)).sort((a,b) => b[1]-a[1]);
  const inactiveTraits = Object.entries(traitCounts).filter(([t,c]) => c < getMinReq(t)).sort((a,b) => b[1]-a[1]);

  // 🌟 変数参照エラー回避のため、JSXのレンダリング前に宣言
  const protectorsPactBuff = passiveBuffs.find(b => b.type === 'protectors_pact');

  if (isFinished) {
    return (
      <div style={{height:'100vh',width:'100vw',background:'var(--bg0)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:20,animation:'fadeIn 0.8s ease',padding:20,overflowY:'auto'}}>

        {/* 🌟 結果画面からの設定オーバーレイ（設定変更 → 新しいゲーム開始） */}
        {showSettings && (
          <div style={{ position:'fixed', inset:0, zIndex:9999 }}>
            <SettingsScreen
              bindings={keyBindings}
              onChange={onChangeKeyBindings}
              overrides={gameOverrides}
              onChangeOverrides={onChangeOverrides}
              onBack={() => setShowSettings(false)}
              backLabel="結果に戻る"
              onStartNewGame={() => { setShowSettings(false); onNewGame(); }}
            />
          </div>
        )}
        
        {/* 🔐 アカウント連携ゲート（みんなの結果は連携後に閲覧可能） */}
        {showAccountGate && (
          <div style={{ position:'fixed', inset:0, zIndex:9998 }}>
            <AccountScreen account={account} onChangeAccount={onChangeAccount} onBack={() => setShowAccountGate(false)} />
          </div>
        )}

        {/* 🎬 振り返り（感想戦）ビューア */}
        {showReplay && (
          <ReplayViewer history={historyRef.current} seed={seed} onClose={() => setShowReplay(false)} />
        )}

        {/* 📊 シード統計ドロワー（右からスライドイン） */}
        <SeedStatsDrawer seed={statSeed} open={showSeedStats} onClose={() => setShowSeedStats(false)} />

        {/* 🌟 1. ボタン類を上部に集約！シード値コピーもここへ移動 */}
        <div style={{display:'flex', gap:12, marginBottom:5, flexWrap:'wrap', justifyContent:'center'}}>
          <button className="menu-btn" onClick={onHome} style={{padding:'10px 20px',fontSize:13, background:'rgba(15,23,42,0.85)', color:'white', borderColor:'var(--border)'}}>🏠 HOMEに戻る</button>
          <button className="menu-btn" onClick={() => setShowReplay(true)} style={{padding:'10px 20px',fontSize:13, background:'var(--gold2)', color:'white', borderColor:'var(--gold2)', fontWeight:900}}>🎬 振り返り</button>
          <button className="menu-btn" onClick={openSeedStats} style={{padding:'10px 20px',fontSize:13, background:'var(--purple)', color:'white', borderColor:'var(--purple)', fontWeight:900}}>📊 みんなの結果</button>
          <button className="menu-btn" onClick={onRestart} style={{padding:'10px 20px',fontSize:13, background:'var(--blue)', color:'white', borderColor:'var(--blue)'}}>同じシードで再挑戦</button>
          <button className="menu-btn" onClick={onNewGame} style={{padding:'10px 20px',fontSize:13, background:'var(--teal)', color:'white', borderColor:'var(--teal)'}}>新しいゲーム</button>
<button 
  className="menu-btn" 
  onClick={() => {
    // URLを生成してコピー。設定変更がある場合:
    //  ・共有が有効(Firestore)なら sim_shares に保存し、短いコード ?s= で参照（短縮URL）
    //  ・共有が無効なら従来どおり ?ov=（長いが自己完結）でフォールバック
    const base = `${window.location.origin}${window.location.pathname}?seed=${seed}`;
    let shareUrl, shortened = false;
    if (ovCode && seedStatsShared()) {
      const code = overridesHash(ovCode);      // 決定論的なので待たずに使える
      saveShareCode(ovCode);                   // 背景でFirestoreへ保存（冪等）
      shareUrl = `${base}&s=${code}`;
      shortened = true;
    } else if (ovCode) {
      shareUrl = `${base}&ov=${ovCode}`;
    } else {
      shareUrl = base;
    }
    navigator.clipboard.writeText(shareUrl); 
    
    // 🌟 アイコン付きのリッチな通知を出す
    showMsg(
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
        <span style={{ fontSize: '18px' }}>🔗</span>
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontWeight: 900, color: 'white' }}>{shortened ? '短縮URLをコピーしました！' : 'URLをコピーしました！'}</div>
          <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)' }}>シード値: {seed}{ovCode ? (shortened ? ' ・⚙️設定変更あり（短いコードで共有）' : ' ・⚙️設定変更あり（設定も一緒に共有）') : ''} </div>
        </div>
      </div>
    );
  }} 
  style={{padding:'10px 20px', fontSize:13, background:'var(--gold)', color:'white', borderColor:'var(--gold)'}}
>
  共有URLをコピー
</button>
          <button 
            className="menu-btn" 
            onClick={handleCopyImage} 
            disabled={isSaving}
            style={{padding:'10px 20px', fontSize:13, background:'var(--purple)', color:'white', borderColor:'var(--purple)', opacity: isSaving ? 0.5 : 1, cursor: isSaving ? 'wait' : 'pointer'}}
          >
            {isSaving ? '⏳ 処理中...' : '📸 画像をコピー'}
          </button>
          <button className="menu-btn" onClick={() => setShowSettings(true)} style={{padding:'10px 20px',fontSize:13, background:'rgba(15,23,42,0.85)', color:'white', borderColor:'var(--border)'}}>⚙️ 設定</button>
        </div>

        {/* 🌟 キャプチャ対象エリア */}
        <div ref={resultRef} id="result-capture" style={{background:'var(--bg0)',borderRadius:16,border:'1px solid var(--border)',padding:30,display:'flex',flexDirection:'column',gap:24,maxWidth:1240,width:'100%'}}>
          
          {/* ヘッダー */}
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',borderBottom:'1px solid var(--border)',paddingBottom:16, flexWrap:'wrap', gap:10}}>
            <div>
              <div style={{fontFamily:'Orbitron',fontSize:13,color:'var(--blue)',letterSpacing:4,marginBottom:4}}>TFT SET {SET_NO} — 1 STAGE RESULT</div>

            </div>
            
            <div style={{display:'flex',alignItems:'center',gap:16}}>
              {/* 🌟 2. 遭遇した2体の神を並べて表示（画像ブロック解除済み） */}
              <div style={{display:'flex',gap:10, flexWrap:'wrap', justifyContent:'flex-end'}}>



                {/* 🌟 遭遇を同列に追加 */}
                {encounter && (
                  <div style={{display:'flex',alignItems:'center',gap:6,background:`${encounter.color}33`,border:`3px solid ${encounter.color}`,borderRadius:10,padding:'4px 8px'}}>
                    <div style={{width:28,height:28,borderRadius:'50%',border:`2px solid ${encounter.color}`,display:'flex',alignItems:'center',justifyContent:'center',overflow:'hidden',background:`${encounter.color}22`,flexShrink:0}}>
                      {(() => {
                        let encChamp = CHAMPS.find(c => c.id === encounter.id);
                        if (!encChamp) {
                          const map = { 'miipsy': 'meepsie', 'velkoz': 'belveth', 'rastt': 'rhaast' };
                          if (map[encounter.id]) encChamp = CHAMPS.find(c => c.id === map[encounter.id]);
                        }
                        if (!encChamp) {
                          encChamp = CHAMPS.find(c => c.jaName.replace(/[・=]/g, '') === encounter.champ.replace(/[・=]/g, ''));
                        }
                      return encChamp ? <img src={boardIcon(encChamp.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => e.target.style.display='none'} /> : <span style={{ fontSize: 14 }}>{encounter.icon}</span>;
                      })()}
                    </div>
                    <div>
                      <div style={{fontSize:8,color:'var(--textdim)',marginBottom:1}}>遭遇</div>
                      <div style={{fontSize: encounter.champ.length > 8 ? 9 : 10,fontWeight:900,color:encounter.color,lineHeight:1.2,whiteSpace:'nowrap'}}>{encounter.champ}</div>
                    </div>
                  </div>
                )}

              </div>
              
              <div style={{fontFamily:'Orbitron',fontSize:13,color:'var(--textdim)',textAlign:'right', borderLeft:'1px solid var(--border)', paddingLeft:16}}>
                <div>SEED</div>
                <div style={{color:'var(--text-main)',fontWeight:900}}>{seed}</div>
              </div>
            </div>
          </div>

          <div style={{display:'flex',gap:20,flexWrap:'wrap'}}>
            {/* 左カラム：ステータス */}
            <div style={{display:'flex',flexDirection:'column',gap:12,minWidth:260,width:330,flexShrink:0}}>
              
              {/* レベル・ゴールド */}
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                <div style={{background:'rgba(26,159,255,0.08)',border:'1px solid rgba(26,159,255,0.2)',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:11,color:'var(--blue)',fontFamily:'Noto Sans JP',marginBottom:4}}>最終レベル</div>
                  <div style={{fontSize:28,fontWeight:900,color:'var(--text-main)',fontFamily:'Orbitron'}}>LV {level}</div>
                </div>
                <div style={{background:'rgba(200,169,110,0.08)',border:'1px solid rgba(200,169,110,0.2)',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:11,color:'var(--gold)',fontFamily:'Noto Sans JP',marginBottom:4}}>最終ゴールド</div>
                  <div style={{fontSize:28,fontWeight:900,color:'var(--text-main)',fontFamily:'Orbitron'}}>{gold}G</div>
                </div>
              </div>

              {/* オーグメント履歴 */}
              {augments.length > 0 && (
                <div style={{background:'rgba(13,21,37,0.8)',border:'1px solid rgba(155,89,245,0.3)',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:11,color:'var(--purple)',fontFamily:'Noto Sans JP',marginBottom:10,fontWeight:700,letterSpacing:2}}>AUGMENT HISTORY</div>
                  <div style={{display:'flex',flexDirection:'column',gap:12}}>
                    {augments.map((a, i) => (
                      <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'rgba(0,0,0,0.3)', padding: '10px 8px', borderRadius: 8, border: `1px solid ${TIER_COLORS[a.tier]}44` }}>
                     
                        
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'space-between' }}>
                          {[0, 1, 2].map(slotIdx => {
                            const initAug = a.history?.initialChoices?.[slotIdx];
                            const finalAug = a.history?.finalChoices?.[slotIdx];
                            const isRerolled = a.history?.rerolledSlots?.[slotIdx];
                            const isPicked = finalAug?.id === a.id;

                            if (!finalAug) return null;
                      
                            return (
                              <div key={slotIdx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, opacity: isPicked ? 1 : 0.5, background: isPicked ? 'rgba(255,255,255,0.05)' : 'transparent', border: isPicked ? `1px solid ${TIER_COLORS[a.tier]}` : '1px dashed rgba(255,255,255,0.1)', borderRadius: 6, padding: '8px 2px', position: 'relative' }}>
                                
                                {/* 🌟 リロールされた場合、元のオーグメントを名前付きで表示 */}
                                {isRerolled && (
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, width: '100%', marginBottom: 4 }}>
                                    <img src={getAugmentIconUrl(initAug)} onError={e=>augImgErr(e,initAug)} style={{ width: 28, height: 28, filter: 'grayscale(0.8)', opacity: 0.6 }} />
                                    {/* 👇 名前を表示し、取り消し線（line-through）を引く */}
                                    <div style={{ fontSize: initAug?.name.length > 9 ? 9 : 11, color: 'var(--textdim)', textAlign: 'center', lineHeight: 1.1, textDecoration: 'line-through', padding: '0 2px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{initAug?.name}</div>
                                    <div style={{ fontSize: 10, color: 'var(--blue)', lineHeight: 1, marginTop: 2 }}>▼</div>
                                  </div>
                                )}
                                
                                {/* 最終的なオーグメント */}
                                <img src={getAugmentIconUrl(finalAug)} onError={e=>augImgErr(e,finalAug)} style={{ width: 36, height: 36, filter: isPicked ? 'none' : 'grayscale(0.5)' }} />
                                <div style={{ fontSize: finalAug.name.length > 9 ? 10 : 12, color: isPicked ? 'white' : 'var(--textdim)', textAlign: 'center', lineHeight: 1.1, wordBreak: 'break-all', padding: '0 2px', fontWeight: isPicked ? 900 : 400, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{finalAug.name}</div>
                                
                                {/* 選んだものにはチェックマーク */}
                                {isPicked && (
                                  <div style={{ position: 'absolute', top: -6, right: -6, background: 'var(--blue)', border: '1px solid var(--bg0)', borderRadius: '50%', width: 14, height: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, color: 'white', fontWeight: 900 }}>✓</div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 🌿 Wisp履歴 */}
              {wisps.length > 0 && (
                <div style={{background:'rgba(13,21,37,0.8)',border:'1px solid rgba(192,132,252,0.3)',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:11,color:'var(--prismatic)',fontFamily:'Noto Sans JP',marginBottom:10,fontWeight:700,letterSpacing:2}}>WISP HISTORY</div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:10}}>
                    {wisps.map((w, i) => (
                      <div key={i} title={w.desc || ''} style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:5, width:64, background:'rgba(0,0,0,0.3)', padding:'8px 4px', borderRadius:8, border:`1px solid ${(WISP_CATEGORY_COLORS[w.category] || 'var(--prismatic)')}66` }}>
                        <div style={{ width:34, height:34, display:'flex', alignItems:'center', justifyContent:'center', fontSize:20, position:'relative' }}>
                          {w.icon || '🌿'}
                          <img src={getWispIconUrl(w)} onError={(e)=>{ e.target.style.display='none'; }} style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'contain' }} />
                        </div>
                        <div style={{ fontSize:9.5, color:'white', textAlign:'center', lineHeight:1.15, wordBreak:'break-all', display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden' }}>{w.name}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* シナジー */}
              {activeTraits.length > 0 && (
                <div style={{background:'rgba(13,21,37,0.8)',border:'1px solid rgba(0,229,192,0.2)',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:11,color:'var(--teal)',fontFamily:'Noto Sans JP',marginBottom:10,fontWeight:700,letterSpacing:2}}>ACTIVE TRAITS</div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:4}}>
                    {activeTraits.map(([t, c]) => (
                      <div key={t} style={{display:'flex',alignItems:'center',gap:4,background:'rgba(200,169,110,0.12)',border:'1px solid rgba(200,169,110,0.3)',borderRadius:6,padding:'3px 6px',overflow:'hidden',whiteSpace:'nowrap'}}>
                        <img src={getTraitIconUrl(t)} style={{width:15,height:15, filter: 'brightness(0) invert(1)', flexShrink:0}} onError={e => e.target.style.display='none'}/>
                        <span style={{fontSize:12,color:'var(--gold)',fontWeight:900}}>{c}</span>
                        <span style={{fontSize:11,color:'white',textOverflow:'ellipsis',overflow:'hidden'}}>{getTraitJaName(t)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 右エリア全体：盤面・ベンチ・アイテム */}
            <div style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',background:'rgba(255,255,255,0.02)',borderRadius:12,border:'1px solid var(--border)',padding:'24px 16px',minWidth:340, gap: 16}}>
              
              {/* 🌟 上部エリア：左にアイテム、右に盤面（主役） */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 28, width: '100%' }}>
                
                {/* 🌟 アイテム一覧（左側に配置、縦長） */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'rgba(0,0,0,0.3)', padding: '14px 12px', borderRadius: 10, border: '1px solid rgba(30,45,74,0.5)', alignItems: 'center', minHeight: 150, minWidth: 66 }}>
                  <div style={{ fontSize: 11, color: 'var(--gold)', fontFamily: 'Orbitron', letterSpacing: 1 }}>ITEMS</div>
                  
                  {/* 👇 ここを flexDirection: 'column' に変更して縦長に！ */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', maxHeight: 340, flexWrap: 'wrap', justifyContent: 'flex-start' }}>
                    {inventory.length > 0 ? inventory.map((it, i) => (
                      <div key={i} style={{
                        width: 38, height: 38, background: '#1e293b', borderRadius: 5,
                        border: `1px solid ${it?.type === 'artifact' ? 'var(--red)' : (it?.type === 'radiant' ? 'var(--gold2)' : (it?.type === 'completed' ? 'var(--gold)' : 'var(--border)'))}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'visible', position: 'relative', flexShrink: 0
                      }}>
                        {it?.name ? (<img src={getMetaTFTItemUrl(it)} crossOrigin="anonymous" onError={imgCorsFallback} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 3 }} />) : (<span style={{ fontSize: 12 }}>{it?.icon}</span>)}
                        
                        {/* 除去装置などのスタック表示 */}
                        {isConsumable(it,'REMOVER') && (it.count || 1) > 1 && (
                          <div style={{ position: 'absolute', top: -6, left: -6, background: 'var(--blue)', color: 'white', fontSize: 9, fontWeight: 900, width: 14, height: 14, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--bg0)', zIndex: 10 }}>
                            {it.count}
                          </div>
                        )}
                      </div>
                    )) : <div style={{ fontSize: 10, color: 'var(--text)', padding: '6px 0', textAlign: 'center' }}>なし</div>}
                  </div>
                </div>

                {/* 🌟 盤面（主役なので大きく表示） */}
                <div style={{transformOrigin:'center center'}}>
                  {[0,1,2,3].map(row => (
                    <div key={row} style={{display:'flex',gap:2,marginLeft:row%2===1?39:0}}>
                      {[0,1,2,3,4,5,6].map(col => <HexCell key={row*7+col} champ={board[row*7+col]} size={76} itemSize={21} isAlpha={isAlphaUnit(board[row*7+col])} markColor={hexMarkColor(row*7+col)} isGolden={(passiveBuffs.some(b => b.type === 'shield_maiden') && board[row*7+col]?.id === 'leona') || (passiveBuffs.some(b => b.type === 'terminal_velocity') && board[row*7+col]?.id === 'poppy') || (passiveBuffs.some(b => b.type === 'stellar_combo') && board[row*7+col]?.id === 'aatrox') || (passiveBuffs.some(b => b.type === 'big_bang') && (board[row*7+col]?.id === 'miipsy' || board[row*7+col]?.id === 'meepsie')) || (passiveBuffs.some(b => b.type === 'pro_assassin') && board[row*7+col]?.id === 'pyke') || (passiveBuffs.some(b => b.type === 'self_destruction') && board[row*7+col]?.id === 'gragas') || (passiveBuffs.some(b => b.type === 'heat_death') && board[row*7+col]?.id === 'mordekaiser') || (passiveBuffs.some(b => b.type === 'reach_for_the_stars') && board[row*7+col]?.id === 'jax') || (protectorsPactBuff && board[row*7+col]?.id === protectorsPactBuff.champId)} />)}
                    </div>
                  ))}
                </div>

              </div>

              {/* 🌟 下部エリア：ベンチ（小さく控えめに） */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, background: 'rgba(0,0,0,0.3)', padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(30,45,74,0.5)', width: 'fit-content' }}>
                <div style={{ fontSize: 11, color: 'var(--textdim)', fontFamily: 'Orbitron', letterSpacing: 1, textAlign: 'center' }}>BENCH</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {/* 🌟 リザルト画面：オーラ育成中 の専用待機枠 */}
                  {auraTrainingUnit && (
                    <div style={{
                      width: 46, height: 46, borderRadius: 7, background: 'rgba(13,21,37,0.5)',
                      border: `2px dashed ${COST_COLORS[auraTrainingUnit.cost]}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden',
                      marginRight: 4, opacity: 0.8
                    }}>
                      <img src={boardIcon(auraTrainingUnit.id)} crossOrigin="anonymous" onError={imgCorsFallback} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <div style={{ position: 'absolute', top: 1, left: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                        {(auraTrainingUnit.items||[]).map((it, idx) => (<img key={idx} src={getMetaTFTItemUrl(it)} crossOrigin="anonymous" onError={imgCorsFallback} style={{ width: 11, height: 11, border: `1px solid ${it?.type==='artifact'?'var(--red)':(it?.type==='radiant'?'var(--gold2)':'white')}`, borderRadius: 1 }} />))}
                      </div>
                      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'scale(0.75)', transformOrigin: 'bottom' }}><Stars star={auraTrainingUnit.star} /></div>
                      {auraTrainingUnit.lockedUntil
                        ? <div style={{ position:'absolute', top:1, right:1, fontSize:9, lineHeight:1, background:'rgba(0,0,0,0.7)', borderRadius:3, padding:'1px 2px' }}>🔒</div>
                        : <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(0,0,0,0.5)' }}><span style={{ fontSize:14 }}>🔒</span></div>}
                    </div>
                  )}

                  {bench.map((champ, i) => (
                    <div key={i} style={{
                      width: 46, height: 46, borderRadius: 7, background: 'rgba(13,21,37,0.5)',
                      border: `1px solid ${champ ? (champ.isAnvil ? champ.color : COST_COLORS[champ.cost]) : 'rgba(30,45,74,.4)'}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden'
                    }}>
                      {champ && (
                        champ.isAnvil ? (
                          <img src={champ.img} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt={champ.jaName} />
                        ) : (
                          <React.Fragment>
                            <img src={boardIcon(champ.id)} crossOrigin="anonymous" onError={imgCorsFallback} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            <div style={{ position: 'absolute', top: 1, left: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                              {(champ.items||[]).map((it, idx) => (<img key={idx} src={getMetaTFTItemUrl(it)} crossOrigin="anonymous" onError={imgCorsFallback} style={{ width: 11, height: 11, border: `1px solid ${it?.type==='artifact'?'var(--red)':(it?.type==='radiant'?'var(--gold2)':'white')}`, borderRadius: 1 }} />))}
                            </div>
                            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'scale(0.75)', transformOrigin: 'bottom' }}><Stars star={champ.star} /></div>
                          </React.Fragment>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>

          {/* フッター */}
          <div style={{borderTop:'1px solid var(--border)',paddingTop:12,display:'flex',justifyContent:'center'}}>
            <div style={{fontFamily:'Orbitron',fontSize:9,color:'var(--textdim)',letterSpacing:3}}>TFT SET {SET_NO} SIMULATOR</div>
          </div>
        </div>

        {dropMsg && (
          <div style={{ 
            position:'fixed', top:'15%', left:'50%', transform:'translateX(-50%)', 
            background:'rgba(26,159,255,.95)', border:'1px solid white', borderRadius:10, 
            padding:'12px 24px', zIndex:10000, fontFamily:'Noto Sans JP', fontSize:14, 
            textAlign:'center', maxWidth:'90%', boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
            animation: 'fadeIn 0.3s ease', color: 'white'
          }}>
            {dropMsg}
          </div>
        )}
        
      </div>
    );
  }

  const xpCost = Math.max(1, 4 - xpCostReduction);
  const cursedCrownBonus = passiveBuffs.find(b => b.type === 'cursed_crown')?.teamSizeBonus || 0;
  const crownBonus = board.filter(Boolean).reduce((acc, c) => acc + (c.items ? c.items.filter(it => it.id === 'tacticians_crown').reduce((s, it) => s + (it.teamSizeBonus || 0), 0) : 0), 0);
  const teamSizeBonus = cursedCrownBonus + crownBonus;

  return (

  <div 
    className={use3D ? 'b3d-full' : undefined}
    onDragOver={e => e.preventDefault()} 
    onDrop={hDrop('anywhere', -1)} 
    style={{ height:'100vh', width:'100vw', background:'var(--bg0)', display:'flex', flexDirection:'column', overflow:'hidden', userSelect:'none', position:'relative' }}
  >
    


      <ChampionTooltip data={tooltipData} />

      <TraitTooltip data={traitTooltipData} primalBlessings={primalBlessings} />
      {showAugment && !noMoreAugments && <AugmentScreen onPick={handleAugmentPick} rng={rngAug} augmentTierBoost={augmentTierBoost} forceTier={encounter?.augmentForceTier || (gameOverrides && gameOverrides.augmentTier) || null} rerollBonus={encounter?.augmentRerollBonus || 0} augmentPicks={gameOverrides && gameOverrides.augmentPicks} encounterId={encounter?.id || null} />}
      {dropMsg && <div style={{ position:'fixed', top:'15%', left:'50%', transform:'translateX(-50%)', background:'rgba(26,159,255,.9)', border:'1px solid white', borderRadius:10, padding:'10px 20px', zIndex:3000, fontFamily:'Noto Sans JP', fontSize:14, fontWeight:900, color:'white', textAlign:'center', maxWidth:'90%', boxShadow:'0 4px 20px rgba(0,0,0,0.3)' }}>{dropMsg}</div>}
      {mergeToast && <div style={{ position:'fixed', top:'25%', left:'50%', transform:'translateX(-50%)', background:'rgba(8,13,26,.97)', border:`1px solid ${STAR_COLORS[mergeToast.star]}`, borderRadius:12, padding:20, zIndex:4000, animation:'starUpAnim .4s ease', display:'flex', alignItems:'center', gap:15 }}><img src={boardIcon(mergeToast.id)} style={{ width:60, height:60, borderRadius:8, objectFit:'cover', border:`2px solid ${STAR_COLORS[mergeToast.star]}` }}/><div><div style={{ fontFamily:'Noto Sans JP', fontSize:11, color:STAR_COLORS[mergeToast.star] }}>スター昇格！</div><div style={{ fontSize:20, fontWeight:900, color:'white' }}>{mergeToast.jaName}</div></div></div>}

      {isTransitioning && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,      // 全要素の最前面
          background: 'transparent', 
          cursor: 'wait',    
          pointerEvents: 'all' 
        }} />
      )}

      <AssetDrawer 
        isOpen={showAssetDrawer} 
        onClose={() => setShowAssetDrawer(false)} 
        setDragSrc={setDragSrc}
        startTouchDrag={startTouchDrag}
        unlockedIds={unlockedIds}
        onUnlock={unlockChamp}
      />
      
      <TierListDrawer 
        isOpen={showTierList} 
        onClose={() => setShowTierList(false)} 
      />

      {/* 🌟 1-1 神との遭遇 （二回り縮小・比率維持版） */}
      {round === '1-1' && (() => {
        let encChamp = null;
        if (encounter) {
          encChamp = CHAMPS.find(c => c.id === encounter.id);
          if (!encChamp) {
            const map = { 'miipsy': 'meepsie', 'velkoz': 'belveth', 'rastt': 'rhaast' };
            if (map[encounter.id]) encChamp = CHAMPS.find(c => c.id === map[encounter.id]);
          }
          if (!encChamp) {
            encChamp = CHAMPS.find(c => c.jaName.replace(/[・=]/g, '') === encounter.champ.replace(/[・=]/g, ''));
          }
        }
        // 🎭 遭遇のお披露目に出す .glb（遭遇の model → CHAMP_MODELS3D → 自動生成URL の順）
        const encModelUrl = (encounter && typeof b3dEncounterModelUrl === 'function')
          ? b3dEncounterModelUrl(encounter, encChamp) : '';

        return (
          <div
            onClick={() => handleNextRound()}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              background: 'rgba(15, 23, 42, 0.4)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              animation: 'fadeIn 1s ease',
              cursor: 'pointer',
            }}
          >
            {encounter ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none', animation: 'fadeIn 0.6s ease' }}>
                <div style={{ fontFamily: 'Orbitron', fontSize: 16, color: encounter.color, letterSpacing: 8, marginBottom: 16 }}>ENCOUNTER</div>
                {/* 🎭 説明パネル（モデルの上）→ その下に3Dモデル。
                    モデルが無いときは encModel3DFailed が立ち、従来のアイコン表示に戻る。 */}
                <div style={{
                  textAlign: 'center', maxWidth: 620,
                  background: 'rgba(8,13,26,0.9)',
                  border: `2px solid ${encounter.color}55`,
                  borderRadius: 16, padding: '20px 32px',
                  boxShadow: `0 15px 40px rgba(0,0,0,0.6), 0 0 20px ${encounter.color}33`,
                  animation: 'popIn 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards'
                }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: encounter.color, letterSpacing: 1, marginBottom: 4 }}>{encounter.champ}</div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: 'white', fontFamily: 'Noto Sans JP', marginBottom: 8 }}>{encounter.jaName}</div>
                  <div style={{ fontSize: 15, color: 'var(--silver)', lineHeight: 1.6, opacity: 0.9 }}>{encounter.desc}</div>
                  <div style={{ fontSize: 10, color: 'var(--textdim)', marginTop: 10, display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
                    <span>出現確率 {encounter.prob}%</span>
                    {encounter.displayOnly && <span style={{ color: '#ff9f43', fontWeight: 700 }}>※このシミュレーターでは表示のみ</span>}
                  </div>
                </div>

                {(!DISABLE_3D && !encModel3DFailed && typeof EncounterModel3D !== 'undefined' && encModelUrl) ? (
                  <div style={{ marginTop: 6, filter: `drop-shadow(0 12px 30px ${encounter.color}55)` }}>
                    <EncounterModel3D
                      url={encModelUrl}
                      champId={encChamp ? encChamp.id : encounter.id}
                      color={encounter.color}
                      width={Math.min(420, Math.round(window.innerWidth * 0.8))}
                      height={Math.min(400, Math.round(window.innerHeight * 0.42))}
                      onFail={() => setEncModel3DFailed(true)}
                    />
                  </div>
                ) : (
                  <div style={{
                    marginTop: 26, width: 140, height: 140, borderRadius: '50%', fontSize: 66,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                    background: `${encounter.color}22`, border: `2px solid ${encounter.color}`,
                    boxShadow: `0 0 30px ${encounter.color}44`
                  }}>
                    {encChamp ? (
                      <img src={boardIcon(encChamp.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : encounter.img ? (
                      <img src={encounter.img} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span>{encounter.icon}</span>
                    )}
                  </div>
                )}

                <div style={{ marginTop: 26, fontSize: '11px', color: 'var(--gold)', opacity: 0.6, animation: 'pulse 2s infinite' }}>
                  — CLICK ANYWHERE TO BEGIN —
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', pointerEvents: 'none' }}>
                <div style={{ fontFamily: 'Orbitron', fontSize: '12px', color: 'var(--blue)', letterSpacing: '8px', marginBottom: 15 }}>1 STAGE SIMULATOR</div>
                <h1 style={{ fontFamily: 'Noto Sans JP', fontSize: '32px', fontWeight: 900, color: 'white', textShadow: '0 0 20px var(--blue)', letterSpacing: '3px' }}>ゲームスタート</h1>
                <div style={{ marginTop: 30, fontSize: '11px', color: 'var(--gold)', opacity: 0.6, animation: 'pulse 2s infinite' }}>
                  — CLICK TO BEGIN —
                </div>
              </div>
            )}
          </div>
        );
      })()}




      {/* ヘッダー：シンプル巨大ステージ表示版 */}
      <div className="sp-header-row" style={{ 
        height: isLandscapeMobile ? 40 : 60,
        background: 'var(--bg-panel)', 
        borderBottom: '1px solid rgba(30,45,74,.8)', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        padding: '0 20px', 
        zIndex: 50, 
        flexShrink: 0,
        position: 'relative'
      }}>
        
        {/* 左側：HOMEに戻る ＋ シード値 */}
        <div style={{ position: 'absolute', left: isLandscapeMobile ? 'max(8px, env(safe-area-inset-left))' : 20, display: 'flex', alignItems: 'center', gap: isLandscapeMobile ? 8 : 15 }}>
          {/* 🏠 HOMEに戻る（ゲーム中は誤タップ防止のため確認ダイアログを挟む） */}
          <button
            onClick={() => { if (isFinished || window.confirm('ゲームを中断してHOMEに戻りますか？\n（このゲームの進行は保存されません）')) onHome(); }}
            title="HOMEに戻る"
            style={{
              display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0,
              padding: isLandscapeMobile ? '3px 7px' : '5px 11px',
              background: 'rgba(15,23,42,0.55)', color: 'var(--text)',
              border: '1px solid var(--border)', borderRadius: 7,
              fontSize: isLandscapeMobile ? 11 : 12, fontWeight: 900,
              fontFamily: 'Noto Sans JP', cursor: 'pointer', transition: 'all 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--blue)'; e.currentTarget.style.boxShadow = '0 0 8px var(--blue)'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.boxShadow = 'none'; }}
          >
            🏠{isLandscapeMobile ? '' : ' HOME'}
          </button>
          <div style={{ fontFamily: 'Orbitron', fontWeight: 900, fontSize: isLandscapeMobile ? 9 : 12, color: 'var(--textdim)', opacity: 0.6, letterSpacing: 1 }}>
            SEED: {seed}
          </div>
        </div>

        {/* 🌟 中央：遭遇 ＋ ステージ番号 */}
        <div style={{ 
          position: 'absolute',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center',
          whiteSpace: 'nowrap'
        }}>
          
          {/* 左側: 遭遇 */}
          <div style={{ width: hSideW, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', paddingRight: hSidePad, gap: hGroupGap }}>
            

            {/* 遭遇 (1-2以降) */}
            {round !== '1-1' && encounter && (
              <div style={{display:'flex',alignItems:'center',gap:hCardGap,background:`${encounter.color}33`,border:`${hCardBd}px solid ${encounter.color}`,borderRadius:8,padding:hCardPad}}>
                <div style={{width:hIco,height:hIco,borderRadius:'50%',border:`2px solid ${encounter.color}`,display:'flex',alignItems:'center',justifyContent:'center',overflow:'hidden',background:`${encounter.color}22`,flexShrink:0}}>
                  {(() => {
                    let encChamp = CHAMPS.find(c => c.id === encounter.id);
                    if (!encChamp) {
                      const map = { 'miipsy': 'meepsie', 'velkoz': 'belveth', 'rastt': 'rhaast' };
                      if (map[encounter.id]) encChamp = CHAMPS.find(c => c.id === map[encounter.id]);
                    }
                    if (!encChamp) {
                      encChamp = CHAMPS.find(c => c.jaName.replace(/[・=]/g, '') === encounter.champ.replace(/[・=]/g, ''));
                    }
                    return encChamp ? <img src={boardIcon(encChamp.id)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => e.target.style.display='none'} /> : <span style={{ fontSize: hImg }}>{encounter.icon}</span>;
                  })()}
                </div>
                <div>
                  <div style={{fontSize:hLabFont,color:'var(--textdim)',marginBottom:1}}>遭遇</div>
                  <div style={{fontSize:hValFont,fontWeight:900,color:encounter.color,lineHeight:1.1}}>{encounter.champ}</div>
                </div>
              </div>
            )}
          </div>

          {/* ステージ番号 */}
          <div style={{ 
            fontFamily: 'Orbitron', 
            fontSize: isLandscapeMobile ? '20px' : '32px', 
            fontWeight: 900, 
            color: '#3399ff', 
            letterSpacing: isLandscapeMobile ? '2px' : '4px',
            textShadow: '0 0 15px rgba(26,159,255,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: isLandscapeMobile ? 8 : 15,
            flexShrink: 0
          }}>
            {round}
            {afkRoundsLeft > 0 && (
              <span style={{ fontSize: '12px', color: 'var(--red)', background: 'rgba(255,68,85,0.1)', padding: '2px 8px', borderRadius: 4, border: '1px solid var(--red)', letterSpacing: '0' }}>
                💤 AFK {afkRoundsLeft}
              </span>
            )}
          </div>

          {/* 右側: 🤝 今回のコラボ（遭遇と同じ形のカード） */}
          <div style={{ width: hSideW, display: 'flex', justifyContent: 'flex-start', paddingLeft: hSidePad, gap: hGroupGap }}>
            {round !== '1-1' && collabIds.length > 0 && (
              <div title={`コラボ: ${collabIds.map(id => (CHAMPS.find(c => c.id === id) || {}).jaName || id).join('・')}`}
                style={{display:'flex',alignItems:'center',gap:hCardGap,background:'#f472b633',border:`${hCardBd}px solid #f472b6`,borderRadius:8,padding:hCardPad}}>
                <div>
                  <div style={{fontSize:hLabFont,color:'var(--textdim)',marginBottom:1}}>コラボ</div>
                  <div style={{fontSize:hValFont,fontWeight:900,color:'#f472b6',lineHeight:1.1}}>{collabIds.length}体</div>
                </div>
                <div style={{display:'flex',alignItems:'center',gap:isLandscapeMobile ? 2 : 4}}>
                  {collabIds.map(id => {
                    const c = CHAMPS.find(ch => ch.id === id);
                    return (
                      <div key={id} style={{width:hIco,height:hIco,borderRadius:'50%',border:`2px solid ${COST_COLORS[c ? c.cost : 1] || '#f472b6'}`,overflow:'hidden',background:'#f472b622',flexShrink:0}}>
                        <img src={boardIcon(id)} alt={c ? c.jaName : id} style={{ width:'100%', height:'100%', objectFit:'cover' }} onError={(e) => e.target.style.display='none'} />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

        </div>

        {/* 右側：ボタン類（変更なし） */}
        <div style={{ position: 'absolute', right: isLandscapeMobile ? 'max(8px, env(safe-area-inset-right))' : 20, display: 'flex', alignItems: 'center', gap: isLandscapeMobile ? 6 : 10 }}>

          {freeRerolls > 0 && (
            <div style={{ background:'rgba(0,229,192,0.15)', border:'1px solid var(--teal)', borderRadius:4, padding:'4px 8px', fontSize:10, color:'var(--teal)', fontWeight:700 }}>
              🎲 ×{freeRerolls}
            </div>
          )}

          {/* 🧊 3D関連（ティアリストの左に配置。盤面上に置くとオーバーレイに埋もれるため） */}
          {!DISABLE_3D && (
          <button onClick={toggleBoardView} title="盤面 2D / 3D 切替（選んだ方が次回以降の既定になります）"
            style={{ background: use3D ? 'var(--gold)' : 'rgba(255,255,255,0.15)', border:'1px solid var(--border)', borderRadius:4,
              padding:'4px 8px', fontSize:isLandscapeMobile?14:10, color: use3D ? '#1a1400' : 'var(--text-main)',
              fontFamily:'Orbitron', fontWeight:900, cursor:'pointer' }}>
            {use3D ? '3D' : '2D'}
          </button>
          )}
          {use3D && (
            <button onClick={() => setFreeView(v => !v)} title="ON=カメラを自由に動かせる / OFF=既定の視点に固定"
              style={{ background: freeView ? 'var(--blue)' : 'rgba(255,255,255,0.15)', border:'1px solid var(--border)', borderRadius:4,
                padding:'4px 8px', fontSize:isLandscapeMobile?14:10, color: freeView ? '#fff' : 'var(--text-main)',
                fontFamily:'Orbitron', fontWeight:900, cursor:'pointer', whiteSpace:'nowrap' }}>
              {isLandscapeMobile ? '👁' : `VIEW ${freeView ? 'ON' : 'OFF'}`}
            </button>
          )}
          {use3D && is3DAdmin && (
            <React.Fragment>
              <button onClick={resetView3D} title="盤面の見え方を、画面いっぱいに収まる初期状態に戻す"
                style={{ background:'rgba(255,255,255,0.15)', border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', fontSize:isLandscapeMobile?14:10, color:'var(--text-main)', fontWeight:900, cursor:'pointer', whiteSpace:'nowrap' }}>
                {isLandscapeMobile ? '🔄' : '🔄 視点リセット'}
              </button>
              <button onClick={saveView3D} title="今の見え方（角度・大きさ）をそのまま既定にする"
                style={{ background:'rgba(94,74,22,0.9)', border:'1px solid var(--gold)', borderRadius:4, padding:'4px 8px', fontSize:isLandscapeMobile?14:10, color:'#ffd76e', fontWeight:900, cursor:'pointer', whiteSpace:'nowrap' }}>
                {isLandscapeMobile ? '📌' : '📌 今の大きさで固定'}
              </button>
            </React.Fragment>
          )}

          <button 
            onClick={() => setShowTierList(true)}
            style={{ background:'rgba(255,255,255,0.15)', border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', fontSize:isLandscapeMobile?14:10, color:'var(--text-main)', fontWeight:700, cursor:'pointer' }}
            title="ティアリスト"
          >
            {isLandscapeMobile ? '📊' : '📊 ティアリスト'}
          </button>

          <button 
            onClick={() => setShowAssetDrawer(true)}
            style={{ background:'rgba(255,255,255,0.15)', border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', fontSize:isLandscapeMobile?14:10, color:'var(--text-main)', fontWeight:700, cursor:'pointer' }}
            title="チート"
          >
            {isLandscapeMobile ? '🎒' : '🎒 チート'}
          </button>


        </div>
      </div>

      {/* メインエリア（3Dのときは b3d-full で全画面3D＋パネルをオーバーレイ表示に切替） */}
      <div className="sp-main-area" style={{ flex:1, display:'flex', overflow:'hidden', position:'relative' }}>
        {/* 左サイドバー */}
        <div className="sp-left-side" style={{ display:'flex', background:'var(--bg-sidebar)', borderRight:'1px solid var(--border)', flexShrink:0, paddingLeft:'env(safe-area-inset-left)' }}>
          <div className="sp-left-trait" style={{ width: isLandscapeMobile ? 100 : 170, padding: isLandscapeMobile ? 4 : 10, overflowY:'auto', borderRight:'1px solid rgba(30,45,74,.3)' }}>
            
            

         
            <div style={{ background:'rgba(26,159,255,.1)', border:'1px solid var(--blue)', borderRadius:6, padding:6, marginBottom:10, textAlign:'center' }}>
              <div style={{ fontSize:8, color:'var(--blue)', fontFamily:'Noto Sans JP' }}>ユニット数</div>
              <div style={{ fontSize:14, color:'var(--text-main)', fontWeight:900, fontFamily:'Orbitron' }}>{board.filter(Boolean).length}/{passiveBuffs.some(b => b.type === 'solo_leveling') ? 1 : level + teamSizeBonus}</div>
            </div>
            {activeTraits.map(([t,c]) => <TraitRow key={t} t={t} c={c} active={true} />)}
            {inactiveTraits.map(([t,c]) => <TraitRow key={t} t={t} c={c} active={false} />)}
          </div>
          {/* アイテム欄 */}
          <div className="sp-left-item" style={{ width: isLandscapeMobile ? 52 : 74, padding: isLandscapeMobile ? 4 : 10, overflowY:'auto', display:'flex', flexDirection:'column', alignItems:'center', gap: isLandscapeMobile ? 4 : 10 }}>
            <div style={{ fontSize:9, color:'var(--gold)', fontFamily:'Noto Sans JP', fontWeight:900, textAlign:'center' }}>アイテム</div>
            {inventory.map((it, i) => (
              <div
                key={i}
                data-drop-type="inventory"
                data-drop-idx={i}
                draggable
                onDragStart={() => setDragSrc({ type:'inventory', idx:i })}
                onTouchStart={(e) => startTouchDrag(e, { type:'inventory', idx:i })}
                onDragOver={e => e.preventDefault()}
                onDrop={hDrop('inventory', i)}
                title={it ? getJaName(it) : ""}
                style={{ width:52, height:52, background:'#1e293b', borderRadius:8, border:`1px solid ${it?.type==='artifact'?'var(--red)':(it?.type==='radiant'?'var(--gold2)':(it?.type==='completed'?'var(--gold)':'var(--border)'))}`, cursor:'grab', display:'flex', alignItems:'center', justifyContent:'center', overflow:'visible', flexShrink:0, boxShadow:it?.type==='artifact'?'0 0 10px rgba(220,53,69,0.5)':(it?.type==='radiant'?'0 0 10px rgba(212,175,55,0.5)':(it?.type==='completed'?'0 0 10px rgba(200,169,110,0.3)':'none')), position:'relative' }}>
                {it?.name ? (<img src={getMetaTFTItemUrl(it)} style={{ width:'100%', height:'100%', objectFit:'cover', pointerEvents:'none', borderRadius:4 }} />) : (<span style={{ fontSize:18, pointerEvents:'none' }}>{it?.icon}</span>)}
                
                {/* 🌟 除去装置のスタック数を左上にバッジ表示 */}
                {isConsumable(it,'REMOVER') && (it.count || 1) > 1 && (
                  <div style={{ position:'absolute', top:-6, left:-6, background:'var(--blue)', color:'white', fontSize:10, fontWeight:900, width:16, height:16, borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center', border:'1px solid var(--bg0)', zIndex:10, boxShadow:'0 2px 4px rgba(0,0,0,0.5)' }}>
                    {it.count}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 盤面 */}
        <div
          className="sp-board-area"
          ref={boardContainerRef}
          onTouchStart={handleBoardTouchStart}
          onTouchMove={handleBoardTouchMove}
          onTouchEnd={handleBoardTouchEnd}
          style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', overflow:'hidden', position:'relative' }}
        >
          {use3D ? (
            <Board3D board={board3D} bench={bench} reserve={auraTrainingUnit} markSlots={hexMarks3D} boardIcon={boardIcon} champModels={CHAMP_MODELS3D}
              onSlotClick={handle3DSlotClick} onPickup={handle3DPickup} onDropSlot={handle3DDrop}
              onCancel={handle3DCancel} selected={sel3D} freeView={freeView}
              savedView={savedView3D} viewApi={view3DApi} insets={insets3D}
              onDropOutside={handle3DDropOutside} onHoverSlot={handle3DHoverSlot}
              onDomDrop={handle3DDomDrop} itemIcon={getMetaTFTItemUrl} champs={CHAMPS} />
          ) : (
          <div style={{ transform: `scale(${boardFit * boardZoom})`, transformOrigin:'center center', transition: pinchRef.current ? 'none' : 'transform 0.15s' }}>
            <div ref={boardGridRef} style={{ display:'flex', flexDirection:'column', gap:2 }}>
              {[0,1,2,3].map(row => (
                <div key={row} style={{ display:'flex', gap:2, marginLeft:row%2===1?39:0 }}>
                  {[0,1,2,3,4,5,6].map(col => {
                    const idx = row*7+col;
                    return (
                      <div key={idx} style={{ display:'contents' }}>
                        <HexCell
                          size={78}
                          champ={board[idx]}
                          dropType="board"
                          dropIdx={idx}
                          isAlpha={isAlphaUnit(board[idx])}
                          markColor={hexMarkColor(idx)}
                          isGolden={(passiveBuffs.some(b => b.type === 'shield_maiden') && board[idx]?.id === 'leona') || (passiveBuffs.some(b => b.type === 'terminal_velocity') && board[idx]?.id === 'poppy') || (passiveBuffs.some(b => b.type === 'stellar_combo') && board[idx]?.id === 'aatrox') || (passiveBuffs.some(b => b.type === 'big_bang') && (board[idx]?.id === 'miipsy' || board[idx]?.id === 'meepsie')) || (passiveBuffs.some(b => b.type === 'pro_assassin') && board[idx]?.id === 'pyke') || (passiveBuffs.some(b => b.type === 'self_destruction') && board[idx]?.id === 'gragas') || (passiveBuffs.some(b => b.type === 'heat_death') && board[idx]?.id === 'mordekaiser') || (passiveBuffs.some(b => b.type === 'reach_for_the_stars') && board[idx]?.id === 'jax') || (protectorsPactBuff && board[idx]?.id === protectorsPactBuff.champId)}
                          onDragStart={() => setDragSrc({ type:'board', idx })}
                          onTouchStartDrag={(e) => startTouchDrag(e, { type:'board', idx })}
                          onDrop={hDrop('board', idx)}
                          onMouseEnter={handleMouseEnter}
                          onMouseLeave={handleMouseLeave}
                        />
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          )}
        </div>

        {/* 🌟 右サイドバー: 取得済みオーグメント */}
        <div className="sp-right-aug" style={{
          width: isLandscapeMobile ? 72 : 100,
          background: 'var(--bg-sidebar)',
          borderLeft: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          flexShrink: 0,
          overflow: 'hidden',
          paddingRight: 'env(safe-area-inset-right)'
        }}>
          {/* 🌟 上段: 取得済みオーグメント */}
          <div style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: isLandscapeMobile ? '8px 3px' : '15px 5px',
            gap: isLandscapeMobile ? 10 : 20,
            overflowY: 'auto',
          }}>
            <div style={{ fontSize: 9, color: 'var(--gold2)', fontWeight: 900, marginBottom: 5, textAlign: 'center', fontFamily:'Noto Sans JP' }}>AUGMENTS</div>

            {augments.map((a, i) => (
              <div key={i} style={{
                display: 'flex',
                flexDirection: 'column', // 縦に並べる
                alignItems: 'center',
                gap: 6,
                textAlign: 'center',
                width: '100%'
              }}>
                {/* アイコン画像 */}
                <div style={{
                  width: 50,
                  height: 50,
                  background: '#000',
                  border: `2px solid ${TIER_COLORS[a.tier]}`,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  boxShadow: `0 0 10px ${TIER_COLORS[a.tier]}33`,
                  flexShrink: 0
                }}>
                  <img 
                    src={getAugmentIconUrl(a)} 
                    style={{ width: '85%', height: '85%', objectFit: 'contain' }} 
                    onError={e=>augImgErr(e,a)}
                  />
                </div>
                
                {/* 名前 */}
                <span style={{
                  fontSize: 10,
                  color: TIER_COLORS[a.tier],
                  fontWeight: 900,
                  lineHeight: 1.2,
                  fontFamily: 'Noto Sans JP',
                  wordBreak: 'break-all',
                  padding: '0 4px'
                }}>
                  {a.name}
                </span>

                {/* 🎁 運命系で発動したオーグメント（小さく下に表示） */}
                {a.chained && (
                  <div title={`${a.name} で発動: ${a.chained.name}`} style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:3, width:'100%' }}>
                    <span style={{ fontSize:9, color:'var(--textdim)', lineHeight:1 }}>▼ 発動</span>
                    <div style={{ width:34, height:34, background:'#000', border:`2px solid ${TIER_COLORS[a.chained.tier] || TIER_COLORS[a.tier]}`, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', overflow:'hidden', flexShrink:0 }}>
                      <img src={getAugmentIconUrl(a.chained)} style={{ width:'85%', height:'85%', objectFit:'contain' }} onError={e=>augImgErr(e,a.chained)} />
                    </div>
                    <span style={{ fontSize:9, color: TIER_COLORS[a.chained.tier] || TIER_COLORS[a.tier], fontWeight:700, lineHeight:1.2, fontFamily:'Noto Sans JP', wordBreak:'break-all', padding:'0 4px' }}>
                      {a.chained.name}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 🌿 下段: 取得済みWisp（何を取得したか分かるように） */}
          <div style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: isLandscapeMobile ? '8px 3px' : '15px 5px',
            gap: isLandscapeMobile ? 10 : 16,
            overflowY: 'auto',
            borderTop: '1px solid var(--border)',
          }}>
            <div style={{ fontSize: 9, color: 'var(--prismatic)', fontWeight: 900, marginBottom: 5, textAlign: 'center', fontFamily:'Noto Sans JP' }}>{WISP_ROUNDS.length > 0 ? 'WISPS' : 'UNLOCKS'}</div>

            {/* 🔓 Set 19: ウィスプの代わりに、解除したチャンピオンを並べる */}
            {WISP_ROUNDS.length === 0 && unlockedIds.map(uid => {
              const c = CHAMPS.find(ch => ch.id === uid);
              if (!c) return null;
              return (
                <div key={`ul_${uid}`} title={(typeof CHAMP_UNLOCKS !== 'undefined' && CHAMP_UNLOCKS[uid]) ? CHAMP_UNLOCKS[uid].text : ''}
                  style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4, textAlign:'center', width:'100%' }}>
                  <div style={{ width:44, height:44, borderRadius:8, overflow:'hidden', border:`2px solid ${COST_COLORS[c.cost] || '#c084fc'}`, boxShadow:'0 0 8px rgba(192,132,252,0.6)', flexShrink:0 }}>
                    <img src={boardIcon(c.id)} style={{ width:'100%', height:'100%', objectFit:'cover' }} />
                  </div>
                  <span style={{ fontSize:10, color:'#d8b4fe', fontWeight:900, lineHeight:1.2, fontFamily:'Noto Sans JP', wordBreak:'break-all', padding:'0 4px' }}>🔓 {c.jaName}</span>
                </div>
              );
            })}

            {wisps.map((w, i) => (
              <div key={i} title={w.desc || ''} style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                textAlign: 'center',
                width: '100%'
              }}>
                {/* アイコン（絵文字） */}
                <div style={{
                  width: 50,
                  height: 50,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  fontSize: 22,
                  position: 'relative',
                }}>
                  {w.icon || '🌿'}
                  <img src={getWispIconUrl(w)} onError={(e)=>{ e.target.style.display='none'; }} style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'contain' }} />
                </div>

                {/* 名前 */}
                <span style={{
                  fontSize: 10,
                  color: WISP_CATEGORY_COLORS[w.category] || 'var(--prismatic)',
                  fontWeight: 900,
                  lineHeight: 1.2,
                  fontFamily: 'Noto Sans JP',
                  wordBreak: 'break-all',
                  padding: '0 4px'
                }}>
                  {w.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      {/* 🌟 メインエリア全体の閉じタグの直前まで */}


      </div>

      {/* ベンチ ── 3Dモードでは3Dシーン側に並ぶのでこちらは隠す */}
      <div style={{ display: use3D ? 'none' : 'flex', background:'var(--bg-panel)', borderTop:'1px solid var(--border)', padding: isLandscapeMobile ? '4px' : '8px', justifyContent:'center', gap: 4, flexShrink:0 }}>
        
        {/* 🌟 メイン画面：オーラ育成中 の専用待機枠（左側） */}
        {auraTrainingUnit && (
          <div 
            className="sp-bench-slot"
            style={{ 
              width: isLandscapeMobile ? 52 : 72, 
              height: isLandscapeMobile ? 52 : 72, 
              borderRadius:8, 
              background:'var(--bg-hex)', 
              border: `3px dashed ${COST_COLORS[auraTrainingUnit.cost]}`,
              display:'flex', 
              alignItems:'center', 
              justifyContent:'center', 
              position:'relative',
              marginRight: 4,
              opacity: auraTrainingUnit.lockedUntil ? 1 : 0.8
            }}
            onMouseEnter={(e) => handleMouseEnter(e, auraTrainingUnit)}
            onMouseLeave={handleMouseLeave}
            title={auraTrainingUnit.lockedUntil ? `${auraTrainingUnit.jaName}（${auraTrainingUnit.lockedUntil}まで配置できません）` : auraTrainingUnit.jaName}
          >
            <img src={boardIcon(auraTrainingUnit.id)} style={{ width:'100%', height:'100%', objectFit:'cover', borderRadius:8, pointerEvents:'none' }} />
            <div style={{ position:'absolute', top:2, left:2, display:'flex', flexDirection:'column', gap:1 }}>
              {(auraTrainingUnit.items||[]).map((it, idx) => (<img key={idx} src={getMetaTFTItemUrl(it)} title={it?.jaName || ''} style={{ width:16, height:16, border:`1px solid ${it?.type==='artifact'?'var(--red)':(it?.type==='radiant'?'var(--gold2)':'white')}`, borderRadius:2, background:'black' }} />))}
            </div>
            <div style={{ position:'absolute', bottom:2, left:0, right:0 }}><Stars star={auraTrainingUnit.star} /></div>
            {auraTrainingUnit.lockedUntil ? (
              /* 💫 遭遇「スターの魅力」: アイテムが見えるよう暗くせず、右上に鍵と解禁ラウンドだけ出す */
              <div style={{ position:'absolute', top:2, right:2, display:'flex', alignItems:'center', gap:1, padding:'0 3px', borderRadius:4, background:'rgba(0,0,0,0.7)', color:'#fde68a', fontSize:9, fontWeight:900, fontFamily:'Orbitron', lineHeight:'14px' }}>🔒{auraTrainingUnit.lockedUntil}</div>
            ) : (
              <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(0,0,0,0.5)', borderRadius: 8 }}><span style={{ fontSize: 20 }}>🔒</span></div>
            )}
          </div>
        )}

        {bench.map((champ, i) => (
          <div 
            key={i}
            data-drop-type="bench"
            data-drop-idx={i}
            onDragOver={e => e.preventDefault()} 
            onDrop={hDrop('bench', i)} 
            className="sp-bench-slot"
            style={{ 
              width: isLandscapeMobile ? 52 : 72, 
              height: isLandscapeMobile ? 52 : 72, 
              borderRadius:8, 
              background:'var(--bg-hex)', 
              border: champ ? `3px solid ${COST_COLORS[champ.cost]}` : `1px solid var(--border)`,
              boxShadow: champ ? `inset 0 0 10px ${COST_COLORS[champ.cost]}33` : 'none',
              display:'flex', 
              alignItems:'center', 
              justifyContent:'center', 
              position:'relative',
              transition: 'border 0.2s ease'
            }}
          >
            {champ && (
              <div
                draggable
                onDragStart={() => setDragSrc({ type:'bench', idx:i })}
                onTouchStart={(e) => startTouchDrag(e, { type:'bench', idx:i })}
                onMouseEnter={champ.isAnvil ? undefined : (e) => handleMouseEnter(e, champ)}
                onMouseLeave={champ.isAnvil ? undefined : handleMouseLeave}
                style={{ width:'100%', height:'100%', cursor:'grab', position:'relative' }}
                title={champ.isAnvil ? champ.jaName : undefined}
              >
                {champ.isAnvil ? (
                  <div style={{ width:'100%', height:'100%', background:'rgba(0,0,0,0.6)', borderRadius:8, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', border:`2px solid ${champ.color}`, overflow:'hidden' }}>
                    {/* 🔨 チートリストの金床と同じ画像。CORSで読めない場合は imgCorsFallback が通常読み込みに切り替える */}
                    <img src={champ.img || createAnvil(champ.anvilType || 'component').img} crossOrigin="anonymous" onError={imgCorsFallback} style={{ width:'100%', height:'100%', objectFit:'cover', pointerEvents:'none' }} alt={champ.jaName} />
                  </div>
                ) : (
                  <>
                    <img src={boardIcon(champ.id)} style={{ width:'100%', height:'100%', objectFit:'cover', borderRadius:8, pointerEvents:'none' }} />
                    <div style={{ position:'absolute', top:2, left:2, display:'flex', flexDirection:'column', gap:1 }}>
                      {(champ.items||[]).map((it, idx) => (<img key={idx} src={getMetaTFTItemUrl(it)} style={{ width:12, height:12, border:`1px solid ${it?.type==='artifact'?'var(--red)':(it?.type==='radiant'?'var(--gold2)':'white')}`, borderRadius:2, background:'black' }} />))}
                    </div>
                    <div style={{ position:'absolute', bottom:2, left:0, right:0 }}><Stars star={champ.star} /></div>
                  </>
                )}
              </div>
            )}
            {!champ && <span style={{ color:'var(--border)', fontSize:12 }}>＋</span>}
          </div>
        ))}
      </div>

      {/* ショップ */}
      {/* ショップエリア */}
     {/* 🌟 ショップ・NEXTボタン エリア 🌟 */}
      <div className="sp-shop-area" style={{ height: isLandscapeMobile ? 134 : 186, background:'var(--bg-panel)', borderTop:'2px solid var(--border)', display:'flex', flexShrink:0, position: 'relative', paddingLeft:'env(safe-area-inset-left)', paddingRight:'env(safe-area-inset-right)' }}>
        
        {/* 左側〜中央：ショップ内容（ドロップ判定はここに残す） */}
        <div onDragOver={e => e.preventDefault()} onDrop={hDrop('shop', -1)} style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {anvilOptions ? (
            /* 🌟 金床のアイテム選択UI（ショップエリアを置き換え） */
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '8px 10px', background: 'rgba(15,23,42,0.95)' }}>
              <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--gold)', textAlign: 'center', marginBottom: 8, fontFamily: 'Noto Sans JP', flexShrink: 0 }}>
                アイテムを1つ選択してください
              </div>
              <div style={{ display: 'flex', gap: anvilOptions.items.length > 5 ? 8 : 12, justifyContent: 'center', alignItems: 'stretch', flex: 1, paddingBottom: 4, flexWrap: 'wrap', overflowY: 'auto', alignContent: 'flex-start' }}>
                {anvilOptions.items.map((it, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleAnvilSelect(it)}
                    draggable
                    onDragStart={() => setDragSrc({ type: 'anvil_item', item: it })}
                    onTouchStart={(e) => startTouchDrag(e, { type: 'anvil_item', item: it })}
                    style={{
                      flex: anvilOptions.items.length > 5 ? '0 0 auto' : 1,
                      width: anvilOptions.items.length > 5 ? 64 : 'auto',
                      minHeight: anvilOptions.items.length > 5 ? 74 : 'auto',
                      maxWidth: 140,
                      background: 'rgba(30,45,74,0.6)',
                      border: `2px solid ${it.type === 'artifact' ? 'var(--red)' : (it.type === 'radiant' ? 'var(--gold2)' : 'var(--gold)')}`,
                      borderRadius: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      padding: '4px',
                      textAlign: 'center',
                      transition: 'all 0.2s',
                      boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)'
                    }}
                    onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.background = 'rgba(40,60,100,0.9)'; }}
                    onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.background = 'rgba(30,45,74,0.6)'; }}
                  >
                    <img src={getMetaTFTItemUrl(it)} style={{ width: anvilOptions.items.length > 5 ? 32 : 44, height: anvilOptions.items.length > 5 ? 32 : 44, borderRadius: 6, marginBottom: 4 }} />
                    <div style={{ fontSize: anvilOptions.items.length > 5 ? 9 : 11, fontWeight: 900, color: 'white', lineHeight: 1.1, wordBreak: 'keep-all' }}>{getJaName(it.name || it.id)}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : showMfPopup ? (
            /* 🌟 ミス・フォーチュンの武装モード選択UI（ショップエリアを置き換え） */
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '8px 10px', background: 'rgba(15,23,42,0.95)' }}>
              <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--red)', textAlign: 'center', marginBottom: 8, fontFamily: 'Noto Sans JP', flexShrink: 0 }}>
                ミス・フォーチュン：武装モードを選択
              </div>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center', alignItems: 'stretch', flex: 1, paddingBottom: 4 }}>
                {['Channeler', 'Challenger', 'Replicator'].map(mode => (
                  <div 
                    key={mode}
                    onClick={() => {
                      const updateUnit = u => (u && u.uid === mfTargetUid) ? { ...u, selectedMode: mode } : u;
                      setBoard(prev => prev.map(updateUnit));
                      setBench(prev => prev.map(updateUnit));
                      setShowMfPopup(false);
                      setMfTargetUid(null);
                      showMsg(
                        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                          <span style={{ fontSize:18 }}>🔫</span>
                          <span>武装を【{TRAIT_JA[mode]}】に設定しました！</span>
                        </div>
                      );
                    }}
                    style={{ 
                      flex: 1,
                      maxWidth: 140,
                      background: 'rgba(30,45,74,0.6)', 
                      border: '2px solid var(--red)', borderRadius: 8, 
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', 
                      cursor: 'pointer', padding: '4px', textAlign: 'center', color: 'white', 
                      transition: 'all 0.2s', boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)' 
                    }}
                    onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.background = 'rgba(40,60,100,0.9)'; }} 
                    onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.background = 'rgba(30,45,74,0.6)'; }}
                  >
                    <img src={getTraitIconUrl(mode)} style={{ width: 44, height: 44, marginBottom: 4, filter: 'drop-shadow(0 0 5px rgba(255,255,255,0.5))' }} onError={e => e.target.style.display='none'} />
                    <div style={{ fontWeight: 900, fontSize: '11px', fontFamily: 'Noto Sans JP', lineHeight: 1.1 }}>{TRAIT_JA[mode]}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : primalChoiceOpen ? (
            /* 🐾 プライマル「4つの祝福」選択UI（ショップエリアを置き換え）
               ── プライマル2到達時は4択、プライマル4到達時は残りの3択から選ぶ。 */
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '8px 10px', background: 'rgba(15,23,42,0.95)' }}>
              <div style={{ fontSize: 13, fontWeight: 900, color: '#6fcf7c', textAlign: 'center', marginBottom: 8, fontFamily: 'Noto Sans JP', flexShrink: 0 }}>
                🐾 プライマル{primalBlessings.length === 0 ? '2' : '4'}：祝福を1つ選択してください
              </div>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center', alignItems: 'stretch', flex: 1, paddingBottom: 4, flexWrap: 'wrap' }}>
                {PRIMAL_BLESSINGS.filter(b => !primalBlessings.includes(b.id)).map(b => (
                  <div
                    key={b.id}
                    onClick={() => handlePrimalBlessingSelect(b)}
                    style={{
                      flex: 1,
                      maxWidth: 140,
                      background: 'rgba(30,45,74,0.6)',
                      border: '2px solid #4caf50',
                      borderRadius: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      padding: '4px 6px',
                      textAlign: 'center',
                      color: 'white',
                      transition: 'all 0.2s',
                      boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)'
                    }}
                    onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.background = 'rgba(40,60,100,0.9)'; }}
                    onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.background = 'rgba(30,45,74,0.6)'; }}
                  >
                    <img src={b.icon} style={{ width: 40, height: 40, borderRadius: 6, marginBottom: 4, filter: 'drop-shadow(0 0 5px rgba(255,255,255,0.4))' }} onError={e => e.target.style.display = 'none'} />
                    <div style={{ fontWeight: 900, fontSize: 11, fontFamily: 'Noto Sans JP', lineHeight: 1.1 }}>{b.jaName}</div>
                    <div style={{ fontSize: 9, color: 'var(--textdim)', marginTop: 3, lineHeight: 1.3 }}>{b.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : round !== '1-1' && round !== '1-2' && !showAugment ? (
            <React.Fragment>
              {/* ヘッダー情報（レベル・XP・ゴールド・確率） */}
              <div className="sp-shop-header" style={{ height: isLandscapeMobile ? 20 : 26, display:'flex', alignItems:'center', padding:'0 15px', background:'var(--bg2)', borderBottom:'1px solid var(--border)', fontFamily:'Orbitron', position:'relative' }}>
                <div style={{ display:'flex', alignItems:'center' }}>
                  <div style={{ fontWeight:900, fontSize:13, color:'var(--text-main)', marginRight:10 }}>LV {level}{!passiveBuffs.some(b => b.type === 'solo_leveling') && teamSizeBonus > 0 ? `+${teamSizeBonus}` : ''}</div>
                  <div style={{ color:'var(--textdim)', fontSize:11, fontFamily:'Rajdhani', fontWeight:700 }}>{xp} / {XP_FOR_NEXT_LEVEL[level]||'-'}</div>
                </div>
                <div style={{ position:'absolute', left:'50%', transform:'translateX(-50%)', display:'flex', alignItems:'center', justifyContent:'center', height:'100%', padding:'0 30px', color:'var(--text-main)', fontSize:15, fontWeight:900, background:'linear-gradient(90deg, transparent 0%, var(--bg2) 20%, var(--bg2) 80%, transparent 100%)' }}>
                  <span style={{ color:'var(--gold2)', marginRight:8, fontSize:12, textShadow:'0 0 5px var(--gold)' }}>💰</span> {gold}
                </div>
                <div style={{ display:'flex', gap:12, fontSize:10, fontWeight:900, marginLeft:'auto' }}>
                  {(()=>{
                    const odds = {1:[100,0,0,0,0],2:[100,0,0,0,0],3:[75,25,0,0,0],4:[55,30,15,0,0],5:[45,33,20,2,0],6:[35,40,20,5,0],7:[19,35,35,10,1],8:[15,25,35,20,5],9:[10,20,25,35,10]}[level] || [100,0,0,0,0];
                    const colors = ['#8a9aaa','#44cc66','#3399ff','#cc44ff','#ffcc44'];
                    return odds.map((o,i) => o > 0 && <div key={i} style={{ color:colors[i] }}>• {o}%</div>);
                  })()}
                </div>
              </div>

              {/* 操作エリア（XP・リロール・チャンピオン枠） */}
              <div style={{ display:'flex', justifyContent:'center', alignItems:'center', gap: isLandscapeMobile ? 8 : 12, padding: isLandscapeMobile ? '0 8px' : '0 20px', height:'100%' }}>
                <div style={{ display:'flex', flexDirection:'column', gap:6, width: isLandscapeMobile ? 104 : 130, flexShrink:0 }}>
                  {/* XP購入ボタン */}
                  <button
                    disabled={passiveBuffs.some(b => b.type === 'wise_spending')}
                    onClick={doBuyXp}
                    style={{ height:38, background:passiveBuffs.some(b => b.type === 'wise_spending') ? 'rgba(30,45,74,.4)' : 'var(--blue)', border:`1px solid ${passiveBuffs.some(b => b.type === 'wise_spending') ? 'var(--border)' : 'var(--blue)'}`, borderRadius:4, display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 10px', cursor:passiveBuffs.some(b => b.type === 'wise_spending') ? 'not-allowed' : 'pointer', color:passiveBuffs.some(b => b.type === 'wise_spending') ? 'rgba(255,255,255,0.3)' : 'var(--text-inv)' }}>
                    <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-start', fontFamily:'Noto Sans JP' }}>
                      <span style={{ fontSize:13, fontWeight:700, lineHeight:1.2 }}>XP購入</span>
                      <span style={{ fontSize:11, color:'white', fontFamily:'Orbitron' }}>💰 {xpCost}</span>
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:2 }}>
                      <div style={{ fontSize: 16 }}>⬆️</div>
                      <span style={{ fontSize:9, fontWeight:900, fontFamily:'Orbitron', padding:'0 4px', borderRadius:3, background:'rgba(0,0,0,0.35)', border:'1px solid rgba(255,255,255,0.35)', lineHeight:'13px', minWidth:13, textAlign:'center' }}>{fmtKey(keyBindings.buyXp)}</span>
                    </div>
                  </button>
                  {/* リロールボタン */}
                  <button
                    onClick={doReroll}
                    style={{ height:38, background:'var(--gold)', border:`1px solid ${freeRerolls>0?'var(--teal)':'var(--gold)'}`, borderRadius:4, display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 10px', cursor:'pointer', color:'var(--text-inv)' }}>
                    <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-start', fontFamily:'Noto Sans JP' }}>
                      <span style={{ fontSize:13, fontWeight:700, lineHeight:1.2 }}>リロール</span>
                      <span style={{ fontSize:11, color:freeRerolls>0?'var(--teal)':'white', fontFamily:'Orbitron' }}>{freeRerolls > 0 ? `🎲 無料(${freeRerolls})` : '💰 2'}</span>
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:2 }}>
                      <div style={{ fontSize: 16 }}>🔄</div>
                      <span style={{ fontSize:9, fontWeight:900, fontFamily:'Orbitron', padding:'0 4px', borderRadius:3, background:'rgba(0,0,0,0.35)', border:'1px solid rgba(255,255,255,0.35)', lineHeight:'13px', minWidth:13, textAlign:'center' }}>{fmtKey(keyBindings.reroll)}</span>
                    </div>
                  </button>
                </div>

                {/* チャンピオン枠（🌿 Wisp出現中は5枚目=index4がWispに置き換わる。購入すると元のチャンピオンが現れる） */}
                <div style={{ display:'flex', gap: isLandscapeMobile ? 5 : 8, height:'100%', padding:'8px 0', flex: isLandscapeMobile ? '1 1 0' : '0 0 auto', minWidth: 0, justifyContent:'center', alignItems: isLandscapeMobile ? 'center' : 'stretch' }}>
                  {shop.map((champ, i) => {
                    const showWisp = wispSlot && i === WISP_SLOT_INDEX;
                    if (showWisp) {
                      // 末尾に空白が入った色（例: combat の '#F56653 '）でも透明度付きの色指定が壊れないよう trim する
                      const catColor = String(WISP_CATEGORY_COLORS[wispSlot.category] || '#c084fc').trim();
                      // 🌿 アイコンバッジの大きさはここの2つだけで調整できる。
                      //    WISP_BADGE_SIZE: バッジ（円）の直径。WISP_BADGE_TOP: 枠の上端からのズラし量（負値＝上にはみ出す）。
                      //    バッジを大きくしたら、下の説明文コンテナの paddingTop も
                      //    「WISP_BADGE_SIZE + WISP_BADGE_TOP」に合わせて調整すると文字と重ならない。
                      const WISP_BADGE_SIZE = 60;
                      const WISP_BADGE_TOP = -40;
                      return (
                        <div key={i}
                          onClick={doBuyWisp}
                          style={{
                            ...(isLandscapeMobile ? { flex:'1 1 0', minWidth:0, height:'auto', maxHeight:'100%', aspectRatio:'400/237' } : { height:'100%', aspectRatio:'400/237', flexShrink:0 }),
                            position:'relative', cursor:'pointer',
                            opacity: gold < (wispSlot.cost||0) ? 0.4 : 1,
                          }}>
                          {/* 枠本体: 効果説明 → 区切り線 → 名前/価格（すべて枠の内側）
                              背景・枠線・光・区切り線をすべてカテゴリ色で揃える */}
                          <div style={{
                            position:'absolute', inset:0, borderRadius:4, overflow:'hidden',
                            // 下地は不透明な濃紺。カテゴリ色はその上に薄く重ねる（明るい画面でも白文字が読める）
                            background:`linear-gradient(160deg, ${catColor}73 0%, ${catColor}2e 45%, rgba(15,23,42,0) 100%), linear-gradient(180deg, #172238 0%, #0b1220 100%)`,
                            border:`3px solid ${catColor}`,
                            boxShadow:`0 0 10px ${catColor}55, inset 0 0 18px ${catColor}22`,
                            display:'flex', flexDirection:'column',
                          }}>
                            {/* 効果説明（アイコンバッジが重なる分だけ上に余白） */}
                            <div style={{ flex:1, minHeight:0, display:'flex', alignItems:'center', justifyContent:'center', padding:`${WISP_BADGE_SIZE + WISP_BADGE_TOP + 2}px 6px 2px`, overflow:'hidden' }}>
                              <span style={{ fontSize:13, fontWeight:700, color:'#ffffff', textShadow:'0 1px 2px rgba(0,0,0,0.9)', textAlign:'center', lineHeight:1.35, display:'-webkit-box', WebkitLineClamp:6, WebkitBoxOrient:'vertical', overflow:'hidden', wordBreak:'break-all' }}>
                                {wispSlot.desc}
                              </span>
                            </div>
                            {/* 区切り線 ＋ 名前と価格 */}
                            <div style={{ flexShrink:0, borderTop:`1px solid ${catColor}99`, background:`linear-gradient(0deg, rgba(0,0,0,0.45), rgba(0,0,0,0.45)), ${catColor}40`, padding:'4px 6px', display:'flex', alignItems:'center', justifyContent:'space-between', gap:4 }}>
                              <span style={{ fontSize:11, fontWeight:900, color:'white', textShadow:'0 1px 2px rgba(0,0,0,0.9)', lineHeight:1.15, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{wispSlot.name}</span>
                              <span style={{ fontSize:12, fontWeight:900, color:'var(--gold2)', fontFamily:'Orbitron', flexShrink:0 }}>💰{wispSlot.cost || 0}</span>
                            </div>
                          </div>
                          {/* アイコン（丸枠なし・背景透過の画像のみ。枠のoverflow:hiddenに巻き込まれないよう別要素にしている） */}
                          <div style={{ position:'absolute', top:WISP_BADGE_TOP, left:'50%', transform:'translateX(-50%)', width:WISP_BADGE_SIZE, height:WISP_BADGE_SIZE, display:'flex', alignItems:'center', justifyContent:'center', zIndex:2, pointerEvents:'none' }}>
                            <span style={{ fontSize:34, lineHeight:1 }}>{wispSlot.icon || '🌿'}</span>
                            <img src={getWispIconUrl(wispSlot)} onError={(e)=>{ e.target.style.display='none'; }} style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'contain' }} />
                          </div>
                        </div>
                      );
                    }
                    return (
                    <div key={i}
                      draggable={!!champ && gold>=champ.cost}
                      onDragStart={champ ? () => setDragSrc({ type:'shop', idx:i }) : undefined}
                      onTouchStart={champ && gold>=champ.cost ? (e) => startTouchDrag(e, { type:'shop', idx:i }) : undefined}
                      onClick={() => {
                        const unit = shop[i]; if (!unit || gold < unit.cost) return;
                        const slot = bench.findIndex(x => !x); if (slot === -1) return;
                        const nb = [...bench], ns = [...shop];
                        nb[slot] = { ...unit, star:1, uid:rngMisc(), items:[] }; ns[i] = null;
                        setGold(g => g - unit.cost); setShop(ns);
                        setBench(nb);
                      }}
                      style={{ ...(isLandscapeMobile ? { flex:'1 1 0', minWidth:0, height:'auto', maxHeight:'100%', aspectRatio:'400/237' } : { height:'100%', aspectRatio:'400/237', flexShrink:0 }), borderRadius:4, background:champ?'var(--bg1)':'transparent', border:champ?`3px solid ${COST_COLORS[champ.cost]}`:'1px solid var(--border)', cursor:champ?'pointer':'default', position:'relative', overflow:'hidden', opacity:champ&&gold<champ.cost?0.4:1, boxShadow: champ && champ.unlockNew ? '0 0 14px #c084fc, inset 0 0 12px rgba(192,132,252,0.55)' : undefined }}>
                      {champ && (
                        <React.Fragment>
                          <img src={shopIcon(champ.id)} onError={(e)=>{ const fb = e.target.dataset.fb || ''; if(!fb){ e.target.dataset.fb='1'; e.target.src=shopIconBanner(champ.id); } else if(fb==='1'){ e.target.dataset.fb='2'; e.target.src=champIcon(champ.id); } }} style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', objectPosition:'center center', pointerEvents:'none' }}/>
                          <div style={{ position:'absolute', inset:0, background:'linear-gradient(0deg, rgba(15,23,42,0.95) 0%, transparent 45%, rgba(15,23,42,0.7) 100%)' }}></div>
                          <div style={{ position:'absolute', top:0, left:'50%', transform:'translateX(-50%)', width:26, height:6, background:COST_COLORS[champ.cost], borderBottomLeftRadius:4, borderBottomRightRadius:4, border:'1px solid rgba(0,0,0,0.5)', borderTop:'none' }}></div>
                          {/* 🔓 解除されたばかりのチャンピオン（右端に確定で並んだ枠） */}
                          {champ.unlockNew && (
                            <div style={{ position:'absolute', top:6, right:6, padding:'1px 6px', borderRadius:4, background:'linear-gradient(90deg,#7c3aed,#c084fc)', color:'white', fontSize:10, fontWeight:900, fontFamily:'Noto Sans JP', boxShadow:'0 0 6px rgba(192,132,252,0.8)', zIndex:2 }}>🔓 アンロック</div>
                          )}
<div style={{ position:'absolute', top:12, left:6, display:'flex', flexDirection:'column', gap:3 }}>
    {(() => {
      let displayTraits = [...champ.traits];
      if (champ.traits.includes('missfortuneuniquetrait')) displayTraits.push(champ.selectedMode || 'unselected');
      return displayTraits.map(t => (
        <div key={t} style={{ display:'flex', alignItems:'center', gap:4 }}>
          <img src={getTraitIconUrl(t)} style={{ width:12, height:12, filter: t==='unselected'?'grayscale(1) opacity(0.5)':'drop-shadow(1px 1px 2px rgba(0,0,0,0.8))' }} onError={(e)=>{if(t==='unselected')e.target.src="https://cdn.metatft.com/file/metatft/traits/unknown.png";else e.target.style.display='none';}}/>
          <span style={{ fontSize:10, color: t==='unselected'?'rgba(255,255,255,0.5)':'white', fontWeight:900, textShadow:'0 0 3px rgba(0,0,0,0.8)' }}>{getTraitJaName(t)}</span>
        </div>
      ));
    })()}
  </div>
                          <div style={{ position:'absolute', bottom:4, left:6, right:6, display:'flex', justifyContent:'space-between', alignItems:'flex-end' }}>
                            <span style={{ fontSize:12, fontWeight:900, color:'white', textShadow:'0 0 3px rgba(0,0,0,1)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{champ.jaName}</span>
                            <span style={{ fontSize:12, fontWeight:900, color:'var(--gold2)', textShadow:'0 0 3px rgba(0,0,0,1)', fontFamily:'Orbitron' }}>💰 {champ.cost}</span>
                          </div>
                        </React.Fragment>
                      )}
                    </div>
                    );
                  })}
                </div>
              </div>
            </React.Fragment>
          ) : (
            /* 🌟 隠されている時の表示 */
            <div style={{ width:'100%', height:'100%', display:'flex', alignItems:'center', justifyContent:'center', fontFamily:'Noto Sans JP', color:'var(--textdim)', fontSize:12, opacity:0.5 }}>
              {showAugment ? 'オーグメントを選択中...' : '・・・戦闘中・・　右下の「NEXT」を押してね'}
            </div>
          )}
        </div>

        {/* 🌟 右側：NEXTボタンエリア（常に表示） */}
        <div className="sp-next-btn-area" style={{ width: isLandscapeMobile ? 100 : 140, borderLeft: '1px solid var(--border)', background: 'var(--bg-sidebar)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: isLandscapeMobile ? '8px' : '15px', zIndex: 10 }}>
          <button 
            className="sp-next-btn"
            onClick={() => handleNextRound()} 
            style={{ 
              width: '100%', height: isLandscapeMobile ? 52 : 70,
              background: round === '2-1' ? 'var(--red)' : (phase === 'main' && round !== '1-1' && round !== '1-2' ? '#ff9f43' : 'var(--blue)'), 
              border: '1px solid white', borderRadius: 8, 
              fontFamily: 'Orbitron', fontSize: isLandscapeMobile ? '14px' : '18px', color: 'white', 
              cursor: 'pointer', fontWeight: 900,
              boxShadow: '0 0 15px rgba(26,159,255,0.3)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              transition: 'all 0.2s ease'
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}
          >
            <span style={{ fontSize: '11px', opacity: 0.8, marginBottom: '2px', fontFamily: 'Noto Sans JP' }}>
              {round === '2-1' ? '最終結果へ' : (phase === 'main' && round !== '1-1' && round !== '1-2' ? 'フェーズ移行' : '次のラウンド')}
            </span>
            <span>{round === '2-1' ? 'FINISH' : (phase === 'main' && round !== '1-1' && round !== '1-2' ? '素材ドロップへ' : 'NEXT ➔')}</span>
          </button>
        </div>

      </div>

    </div>
  );
}



ReactDOM.createRoot(document.getElementById('root')).render(<Main/>);
