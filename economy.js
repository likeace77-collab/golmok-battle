// 재화 (코인 · 파워포인트 · 보석) — 브롤스타즈와 같은 값
// - 코인: 레벨업 · 가젯 · 스타파워 · 기어 구매
// - 파워포인트(PP): 레벨업 (모든 브롤러 공용)
// - 크레딧: 모아서 브롤러 해금 (브롤러를 다 열면 남는 크레딧은 명성으로, 1크레딧 = 명성 1)
// - 보석: 브롤러 바로 해금
// 처음엔 서현우만 열려 있고, 모든 브롤러는 레벨 1부터. 최대 레벨 11.
const STARTER = 'hyeonwoo';
const MAX_LV = 11;
// LEVEL_COST[n] = n레벨로 올리는 데 드는 { pp, coins } (브롤스타즈 그대로, 합계 3740 PP · 7765 코인)
const LEVEL_COST = [null, null,
  { pp: 20, coins: 20 }, { pp: 30, coins: 35 }, { pp: 50, coins: 75 }, { pp: 80, coins: 140 }, { pp: 130, coins: 290 },
  { pp: 210, coins: 480 }, { pp: 340, coins: 800 }, { pp: 550, coins: 1250 }, { pp: 885, coins: 1875 }, { pp: 1440, coins: 2800 }];
const LV_BONUS = 0.1;                 // 레벨 1마다 체력·피해(·회복) +10% (11레벨 = 2배)
const lvMul = (lv) => 1 + LV_BONUS * ((lv || 1) - 1);
const GADGET = { lv: 7, coins: 1000 };    // 가젯: 7레벨부터, 1000 코인
const STARPOWER = { lv: 9, coins: 2000 }; // 스타파워: 9레벨부터, 2000 코인
const GEAR_SLOT_LV = [8, 10];             // 기어 칸: 8레벨에 1칸, 10레벨에 2칸
const GEAR_COST = { speed: 1000, heal: 1000, dmg: 1000, shield: 1000, gadget: 1500, super: 2000 };   // 초희귀 1000 · 영웅 1500 · 신화 2000
const BRAWLER_GEMS = { rare: 29, super: 79, epic: 169, mythic: 349, legendary: 699, ultra: 999 };
const BRAWLER_CREDITS = { rare: 160, super: 430, epic: 925, mythic: 1900, legendary: 3800, ultra: 5500 };   // 브롤러 블래스트와 같은 값
const FAME_PER_LV = 1000;   // 명성 1000마다 명성 레벨 1
// ── 스타 드롭 · 카오스 드롭 (브롤스타즈와 같은 확률·보상) ──
// 우리 게임에 없는 보상(블링·XP 더블러·핀·스프레이·아이콘·스킨)은 빼고 나머지 비율 그대로 다시 나눔.
// 하이퍼차지는 브롤처럼 대체 보상 1000 코인, 버피는 대체 보상 1000 PP.
// 아이템: gadget / sp = 가진 브롤러(가젯 7·스파 9레벨 이상)의 안 가진 것 중 무작위 (없으면 대체 보상)
//         brawler = 그 등급의 안 가진 브롤러 무작위 (없으면 크레딧)
const RAR_ORDER = ['rare', 'super', 'epic', 'mythic', 'legendary', 'ultra'];
const RAR_NAME = { rare: '희귀', super: '초희귀', epic: '영웅', mythic: '신화', legendary: '전설', ultra: '울트라' };
const RAR_COLOR = { rare: '#5ad36a', super: '#3a9cff', epic: '#b05aff', mythic: '#ff4a5a', legendary: '#ffc23a', ultra: '#ff4fa8' };
const STARR_RARITY = [['rare', 50], ['super', 28], ['epic', 15], ['mythic', 5], ['legendary', 2]];
const STARR_TABLE = {
  rare: [[{ coins: 50 }, 41.8605], [{ pp: 25 }, 32.5581], [{ credits: 10 }, 2.3256]],
  super: [[{ coins: 100 }, 42.3841], [{ pp: 50 }, 33.1126], [{ credits: 30 }, 3.3113]],
  epic: [[{ coins: 200 }, 22.2222], [{ pp: 100 }, 22.2222], [{ credits: 150 }, 5.5556]],
  mythic: [[{ coins: 500 }, 11.1111], [{ item: 'gadget' }, 18.5185], [{ pp: 200 }, 22.2222], [{ credits: 150 }, 7.4074], [{ item: 'brawler', r: 'epic' }, 10.3704], [{ item: 'brawler', r: 'mythic' }, 2.963]],
  legendary: [[{ item: 'sp' }, 42.6829], [{ item: 'brawler', r: 'epic' }, 18.2927], [{ item: 'brawler', r: 'mythic' }, 6.0976], [{ item: 'brawler', r: 'legendary' }, 2.439], [{ coins: 1000, why: '하이퍼차지 대체' }, 18.2927]],
};
const CHAOS_RARITY = [['super', 52], ['epic', 28], ['mythic', 12], ['legendary', 6], ['ultra', 2]];
const CHAOS_SPLIT = [[1, 70], [2, 20], [4, 8], [8, 2]];   // 쪼개진 드롭은 모두 같은 등급, 하나에 보상 1개
const CHAOS_TABLE = {
  super: [[{ coins: 100 }, 51.61], [{ pp: 50 }, 40.32], [{ credits: 30 }, 4.03]],
  epic: [[{ coins: 200 }, 40], [{ pp: 100 }, 40], [{ credits: 150 }, 10]],
  mythic: [[{ coins: 500 }, 14.56], [{ pp: 200 }, 29.13], [{ credits: 150 }, 9.71], [{ item: 'gadget' }, 24.27], [{ item: 'brawler', r: 'epic' }, 13.59], [{ item: 'brawler', r: 'mythic' }, 3.88]],
  legendary: [[{ item: 'sp' }, 42.68], [{ item: 'brawler', r: 'epic' }, 18.29], [{ item: 'brawler', r: 'mythic' }, 6.1], [{ item: 'brawler', r: 'legendary' }, 2.44], [{ coins: 1000, why: '하이퍼차지 대체' }, 18.29]],
  ultra: [[{ item: 'brawler', r: 'mythic' }, 24.75], [{ item: 'brawler', r: 'legendary' }, 10.7], [{ item: 'brawler', r: 'ultra' }, 0.53], [{ coins: 1000, why: '하이퍼차지 대체' }, 24.75], [{ pp: 1000, why: '버피 대체' }, 24.75]],
};
const FALLBACK = { gadget: { coins: 500 }, sp: { coins: 1000 }, brawler: { rare: { credits: 100 }, super: { credits: 200 }, epic: { credits: 500 }, mythic: { credits: 1000 }, legendary: { credits: 1000 }, ultra: { credits: 1500 } } };
const wpick = (rows) => { let r = Math.random() * rows.reduce((a, x) => a + x[1], 0); for (const x of rows) if ((r -= x[1]) < 0) return x[0]; return rows[rows.length - 1][0]; };
// 드롭 하나 굴리기 → { kind, rarity, rewards: [보상 틀 …] } (카오스는 쪼개지면 보상 여러 개)
function rollDrop(kind) {
  if (kind === 'chaos') {
    const rarity = wpick(CHAOS_RARITY), n = wpick(CHAOS_SPLIT);
    return { kind, rarity, split: n, rewards: Array.from({ length: n }, () => ({ ...wpick(CHAOS_TABLE[rarity]) })) };
  }
  const rarity = wpick(STARR_RARITY);
  return { kind: 'starr', rarity, split: 1, rewards: [{ ...wpick(STARR_TABLE[rarity]) }] };
}
// ── 일일 승리 보상: 하루 6승까지, 매일 0시(한국 시간)에 초기화 ──
// 날 종류 확률은 브롤스타즈가 공개하지 않아서 추정값 (일반 85% · 럭키 13% · 슈퍼럭키 2%)
const DAY_TYPES = [['normal', 85], ['lucky', 13], ['super', 2]];
const DAY_NAME = { normal: '일반', lucky: '럭키', super: '슈퍼럭키' };
const DAILY = {                          // 1~6승 보상: [종류, 개수]
  normal: [['starr', 1], ['starr', 1], ['starr', 1], ['starr', 1], ['starr', 1], ['starr', 1]],
  lucky: [['starr', 1], ['starr', 1], ['chaos', 1], ['starr', 1], ['starr', 1], ['chaos', 1]],
  super: [['chaos', 2], ['chaos', 1], ['chaos', 1], ['chaos', 1], ['chaos', 1], ['chaos', 1]],
};
const DAILY_MAX = 6;
const kstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
// 계정 하나의 재화·브롤러 상태 (없으면 만들어 줌)
function ecoOf(u) {
  if (!u.eco) u.eco = { coins: 0, pp: 0, gems: 0, credits: 0, fame: 0, own: {} };
  const e = u.eco;
  e.credits ||= 0; e.fame ||= 0;
  if (!e.daily || e.daily.day !== kstDay()) e.daily = { day: kstDay(), wins: 0, type: wpick(DAY_TYPES) };   // 0시에 새 날
  e.own ||= {};
  if (!e.own[STARTER]) e.own[STARTER] = { lv: 1, g: [], sp: [], gear: [] };
  for (const o of Object.values(e.own)) { o.lv = Math.max(1, Math.min(MAX_LV, o.lv || 1)); o.g ||= []; o.sp ||= []; o.gear ||= []; }
  return e;
}
const gearSlots = (lv) => GEAR_SLOT_LV.filter((x) => lv >= x).length;
// 가진 것만 남긴 로드아웃 (서버가 판에 들어갈 때 씀). own 없으면(게스트) 서현우 1레벨처럼 아무것도 없음
function ownedLoadout(own, lo) {
  if (!own) return { g: null, sp: null, gears: [], lv: 1 };
  const lv = own.lv || 1;
  const g = lv >= GADGET.lv && own.g.includes(lo && lo.g) ? lo.g : lv >= GADGET.lv && own.g.length ? own.g[0] : null;
  const sp = lv >= STARPOWER.lv && own.sp.includes(lo && lo.sp) ? lo.sp : lv >= STARPOWER.lv && own.sp.length ? own.sp[0] : null;
  const gears = [...new Set(((lo && lo.gears) || []).filter((x) => own.gear.includes(x)))].slice(0, gearSlots(lv));
  return { g, sp, gears, lv, gAll: lv >= GADGET.lv ? own.g.slice() : [] };
}
module.exports = { RAR_ORDER, RAR_NAME, RAR_COLOR, STARR_RARITY, STARR_TABLE, CHAOS_RARITY, CHAOS_SPLIT, CHAOS_TABLE, FALLBACK, rollDrop, DAY_TYPES, DAY_NAME, DAILY, DAILY_MAX, kstDay, BRAWLER_CREDITS, FAME_PER_LV, STARTER, MAX_LV, LEVEL_COST, LV_BONUS, lvMul, GADGET, STARPOWER, GEAR_SLOT_LV, GEAR_COST, BRAWLER_GEMS, ecoOf, gearSlots, ownedLoadout };
