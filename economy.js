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
const GEAR_COST = { dmg: 1000, heal: 1000, vision: 1000, shield: 1000, speed: 1000, gadget: 1000 };   // 브롤 공용(초희귀) 기어 = 전부 1000 코인
const BRAWLER_GEMS = { rare: 29, super: 79, epic: 169, mythic: 349, legendary: 699, ultra: 999 };
const BRAWLER_CREDITS = { rare: 160, super: 430, epic: 925, mythic: 1900, legendary: 3800, ultra: 5500 };   // 브롤러 블래스트와 같은 값
// 명성 (브롤스타즈와 같음): 브롤러를 다 열면 글로벌 I부터 시작, 그 뒤 크레딧 1 = 명성 1.
// 8단계 × 3레벨. 값은 다 연 뒤부터 쌓인 명성 합계. 레벨 I 보상 = 배틀 카드 배경, II = 플레이어 아이콘, III = 핀
const FAME_TIERS = [
  { id: 'global', name: '글로벌', icon: '🌍', c1: '#5fb4ff', c2: '#1d5fb8' }, { id: 'lunar', name: '루나', icon: '🌙', c1: '#e9ecf5', c2: '#8a91a8' },
  { id: 'martian', name: '마션', icon: '🔴', c1: '#ff8a5a', c2: '#b8321b' }, { id: 'saturnian', name: '새터니언', icon: '🪐', c1: '#ffd98a', c2: '#b8862b' },
  { id: 'solar', name: '솔라', icon: '☀️', c1: '#fff07a', c2: '#ff9a1f' }, { id: 'meteoric', name: '메테오릭', icon: '☄️', c1: '#ff7ad9', c2: '#7c2cff' },
  { id: 'alien', name: '에일리언', icon: '👽', c1: '#8aff7a', c2: '#1f9e3c' }, { id: 'starr', name: '스타 포스', icon: '⭐', c1: '#ffffff', c2: '#ffcf3a' },
];
const FAME_AT = [0, 2000, 4000, 6000, 9200, 12400, 15600, 20100, 24600, 29100, 37100, 45100, 53100, 65100, 77100, 89100, 109100, 129100, 149100, 199100, 249100, 299100, 374100, 449100];
const FAME_REWARD = ['배틀 카드 배경', '플레이어 아이콘', '핀'];
// 명성 레벨 번호 (0 = 글로벌 I … 23 = 스타 포스 III), 다 안 열었으면 -1
const fameLevel = (fame, on) => (on ? FAME_AT.filter((x) => fame >= x).length - 1 : -1);
// ── 스타 드롭 · 카오스 드롭 (브롤스타즈와 같은 확률·보상) ──
// 우리 게임에 없는 보상(블링·XP 더블러·핀·스프레이·아이콘·스킨)은 빼고 나머지 비율 그대로 다시 나눔.
// 하이퍼차지는 브롤처럼 대체 보상 1000 코인, 버피는 대체 보상 1000 PP.
// 아이템: gadget / sp = 가진 브롤러(가젯 7·스파 9레벨 이상)의 안 가진 것 중 무작위 (없으면 대체 보상)
//         brawler = 그 등급의 안 가진 브롤러 무작위 (없으면 크레딧)
const RAR_ORDER = ['rare', 'super', 'epic', 'mythic', 'legendary', 'ultra'];
const RAR_NAME = { rare: '희귀', super: '초희귀', epic: '영웅', mythic: '신화', legendary: '전설', ultra: '울트라' };
const RAR_COLOR = { rare: '#5ad36a', super: '#3a9cff', epic: '#b05aff', mythic: '#ff4a5a', legendary: '#ffc23a', ultra: '#ff4fa8' };
const STARR_RARITY = [['rare', 50], ['super', 28], ['epic', 15], ['mythic', 5], ['legendary', 2]];
// 스타 드롭 확률표 = 브롤스타즈 공식 표 그대로 (행 하나도 안 빼고). 우리 게임에 없는 건 브롤의 대체 보상으로 지급:
// 핀·스프레이·플레이어 아이콘은 이미 다 가지고 있으니 블링 50, 스킨은 없어서 블링 200/500, 하이퍼차지는 코인 1000
const STARR_TABLE = {
  rare: [[{ bling: 20 }, 2.33], [{ coins: 50 }, 41.86], [{ credits: 10 }, 2.33], [{ pp: 25 }, 32.56], [{ xpd: 100 }, 20.93]],
  super: [[{ bling: 50 }, 3.31], [{ coins: 100 }, 42.38], [{ credits: 30 }, 3.31], [{ pp: 50 }, 33.11], [{ xpd: 100 }, 13.25], [{ item: 'pin', r: '일반' }, 3.31], [{ item: 'spray' }, 1.32]],
  epic: [[{ coins: 200 }, 22.22], [{ credits: 150 }, 5.56], [{ pp: 100 }, 22.22], [{ xpd: 100 }, 11.11], [{ item: 'pin', r: '일반' }, 16.67], [{ item: 'pin', r: '희귀' }, 5.56], [{ item: 'spray' }, 16.67]],
  mythic: [[{ coins: 500 }, 11.11], [{ credits: 150 }, 7.41], [{ pp: 200 }, 22.22], [{ item: 'brawler', r: 'epic' }, 10.37], [{ item: 'brawler', r: 'mythic' }, 2.96], [{ item: 'skin', r: '초희귀' }, 1.48], [{ item: 'pin', r: '희귀' }, 7.41], [{ item: 'pin', r: '영웅' }, 3.7], [{ item: 'gadget' }, 18.52], [{ item: 'spray' }, 7.41], [{ item: 'icon' }, 7.41]],
  legendary: [[{ item: 'brawler', r: 'epic' }, 18.29], [{ item: 'brawler', r: 'mythic' }, 6.1], [{ item: 'brawler', r: 'legendary' }, 2.44], [{ item: 'skin', r: '영웅' }, 12.2], [{ item: 'sp' }, 42.68], [{ item: 'hyper' }, 18.29]],
};
const CHAOS_RARITY = [['super', 52], ['epic', 28], ['mythic', 12], ['legendary', 6], ['ultra', 2]];
const CHAOS_SPLIT = [[1, 70], [2, 20], [4, 8], [8, 2]];   // 쪼개진 드롭은 모두 같은 등급, 하나에 보상 1개
// 카오스 드롭 확률표 = 브롤스타즈 공식 표 그대로. 없는 보상은 대체 보상 (스킨 → 블링, 하이퍼차지 → 코인 1000, 버피 → PP 1000)
const CHAOS_TABLE = {
  super: [[{ coins: 100 }, 51.61], [{ pp: 50 }, 40.32], [{ credits: 30 }, 4.03], [{ bling: 50 }, 4.03]],
  epic: [[{ coins: 200 }, 40], [{ pp: 100 }, 40], [{ credits: 150 }, 10], [{ item: 'skin', r: '희귀' }, 10]],
  mythic: [[{ coins: 500 }, 15], [{ item: 'gadget' }, 25], [{ pp: 200 }, 30], [{ credits: 150 }, 10], [{ item: 'brawler', r: 'epic' }, 14], [{ item: 'brawler', r: 'mythic' }, 4], [{ item: 'skin', r: '초희귀' }, 2]],
  legendary: [[{ item: 'sp' }, 42.68], [{ item: 'hyper' }, 18.29], [{ item: 'brawler', r: 'epic' }, 18.29], [{ item: 'brawler', r: 'mythic' }, 6.1], [{ item: 'brawler', r: 'legendary' }, 2.44], [{ item: 'skin', r: '영웅' }, 12.2]],
  ultra: [[{ item: 'hyper' }, 26.74], [{ item: 'brawler', r: 'mythic' }, 26.74], [{ item: 'brawler', r: 'legendary' }, 10.7], [{ item: 'brawler', r: 'ultra' }, 0.53], [{ item: 'skin', r: '영웅' }, 5.35], [{ item: 'skin', r: '신화' }, 2.14], [{ item: 'skin', r: '전설' }, 1.07], [{ item: 'buffie' }, 26.74]],
};
const FALLBACK = { pin: { bling: 50 }, spray: { bling: 50 }, icon: { bling: 50 }, skin: { '희귀': { bling: 100 }, '초희귀': { bling: 200 }, '영웅': { bling: 500 }, '신화': { bling: 1000 }, '전설': { bling: 2000 } }, hyper: { coins: 1000 }, buffie: { pp: 1000 }, gadget: { coins: 500 }, sp: { coins: 1000 }, brawler: { rare: { credits: 100 }, super: { credits: 200 }, epic: { credits: 500 }, mythic: { credits: 1000 }, legendary: { credits: 1000 }, ultra: { credits: 1500 } } };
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
  e.credits ||= 0; e.fame ||= 0; e.bling ||= 0; e.xpd ||= 0; e.titles ||= [];
  if (!e.bp || e.bp.season !== kstMonth()) e.bp = { season: kstMonth(), xp: 0, pass: 0, got: { free: [], pass: [], plus: [] }, tail: 0 };   // 새 달 = 새 시즌
  questsOf(e);   // 블링 · XP 더블러(XP 2배 남은 양)
  if ((e.gv || 0) < 2) {                  // 기어 개편 정산: 없어진 궁극기 기어 → 2000 코인 환불, 가젯 기어는 1500 → 1000이라 500 환불
    for (const o of Object.values(e.own || {})) { if (!o.gear) continue; if (o.gear.includes('super')) { o.gear = o.gear.filter((x) => x !== 'super'); e.coins += 2000; } if (o.gear.includes('gadget')) e.coins += 500; }
    e.gv = 2;
  }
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
module.exports = { FAME_TIERS, FAME_AT, FAME_REWARD, fameLevel, RAR_ORDER, RAR_NAME, RAR_COLOR, STARR_RARITY, STARR_TABLE, CHAOS_RARITY, CHAOS_SPLIT, CHAOS_TABLE, FALLBACK, rollDrop, DAY_TYPES, DAY_NAME, DAILY, DAILY_MAX, kstDay, BRAWLER_CREDITS, STARTER, MAX_LV, LEVEL_COST, LV_BONUS, lvMul, GADGET, STARPOWER, GEAR_SLOT_LV, GEAR_COST, BRAWLER_GEMS, ecoOf, gearSlots, ownedLoadout };

// ── 브롤 패스 (브롤스타즈 2026 구조: 60티어, 총 53,250 XP, 무료 · 브롤 패스 · 패스 플러스 3줄) ──
// 티어 XP: 1티어 50 · 2~8티어 200 · 9티어 350 · 10~50티어 950 · 51~60티어 1250 (합 53,250). 60티어 뒤엔 2,800 XP마다 보너스 보상
// 보상 합계를 브롤 공식 합계에 맞춤 — 무료: 젬 50 · 코인 12,500 · PP 3,600 · 크레딧 1,400 · 블링 2,000 / 브롤 패스: 젬 50 · 코인 9,500 · PP 2,500 · 크레딧 2,500 · 블링 3,200
// 플러스: 0~7티어에 버피 키 · 젬 100 · 스킨 키 · 자원 키 · 브롤러 키 · 코인 3,000 · PP 1,500 · 블링 1,500
// 우리 게임에 없는 것: 자원 키·메가 박스 → 카오스 드롭, 브롤러 키 → 안 가진 브롤러 무작위, 스킨 키 → 블링 500, 버피 키 → PP 1000, 칭호 → 프로필 칭호
const PASS_XP = [0, 50, ...Array(7).fill(200), 350, ...Array(41).fill(950), ...Array(10).fill(1250)];   // [티어] = 그 티어까지 필요한 XP
const PASS_TAIL_XP = 2800;
const PASS_PRICE = { pass: 169, plus: 249, upgrade: 80 };   // 우리 게임은 현금이 없어서 예전 브롤처럼 보석으로
const PASS_PLUS_BOOST = 0.2;                                  // 플러스는 사자마자 전체 XP의 20%
function buildPass() {
  const free = Array(61).fill(null), pass = Array(61).fill(null), plus = Array(61).fill(null);
  Object.assign(free, { 0: { key: 'resource' }, 1: { pp: 1000 }, 2: { coins: 1000 }, 3: { box: 'mega' }, 4: { credits: 200 }, 5: { drop: 'chaos' }, 6: { gems: 10 }, 7: { drop: 'starr' }, 8: { coins: 1000 },
    18: { gems: 10 }, 25: { credits: 300 }, 26: { gems: 10 }, 30: { coins: 1000 }, 38: { gems: 10 }, 42: { gems: 10 }, 48: { coins: 500 }, 49: { pp: 200 }, 50: { drop: 'chaos' }, 51: { drop: 'starr' }, 52: { coins: 1000 }, 53: { drop: 'starr' }, 54: { pp: 200 }, 60: { drop: 'chaos' } });
  Object.assign(pass, { 0: { key: 'resource' }, 1: { coins: 1000 }, 2: { pp: 500 }, 3: { bling: 1000 }, 4: { credits: 100 }, 6: { gems: 10 }, 7: { bling: 100 }, 8: { credits: 100 }, 18: { gems: 10 }, 26: { gems: 10 }, 30: { pp: 300 },
    38: { gems: 10 }, 41: { gems: 10 }, 48: { coins: 1000 }, 49: { credits: 100 }, 50: { pp: 500 }, 51: { coins: 500 }, 52: { bling: 100 }, 53: { credits: 100 }, 54: { key: 'brawler' }, 59: { key: 'skin' }, 60: { title: true } });
  Object.assign(plus, { 0: { key: 'buffie' }, 1: { gems: 100 }, 2: { key: 'skin' }, 3: { key: 'resource' }, 4: { key: 'brawler' }, 5: { coins: 3000 }, 6: { pp: 1500 }, 7: { bling: 1500 } });
  // 남은 칸을 합계에 맞게 고르게 채움
  const fill = (track, want) => {
    const have = { coins: 0, pp: 0, credits: 0, bling: 0 };
    for (const r of track) if (r) for (const k in have) have[k] += r[k] || 0;
    const queue = [];
    for (const [k, chunk] of Object.entries(want)) { let left = chunk.total - have[k]; while (left > 0) { const v = Math.min(chunk.step, left); queue.push({ [k]: v }); left -= v; } }
    const empty = []; for (let t = 1; t <= 60; t++) if (!track[t]) empty.push(t);
    queue.sort(() => 0);                       // 섞지 않고 종류별로 돌아가며
    const byK = {}; for (const q of queue) (byK[Object.keys(q)[0]] ||= []).push(q);
    const order = []; while (Object.values(byK).some((a) => a.length)) for (const k of Object.keys(byK)) if (byK[k].length) order.push(byK[k].shift());
    empty.forEach((t, i) => { track[t] = order[i] || { drop: 'starr' }; });
  };
  fill(free, { coins: { total: 12500, step: 1000 }, pp: { total: 3600, step: 200 }, credits: { total: 1400, step: 100 }, bling: { total: 2000, step: 200 } });
  fill(pass, { coins: { total: 9500, step: 1000 }, pp: { total: 2500, step: 200 }, credits: { total: 2500, step: 200 }, bling: { total: 3200, step: 200 } });
  return { free, pass, plus };
}
const PASS = buildPass();
const kstMonth = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 7);   // 시즌 = 한국 시간 달
const passTier = (xp) => { let t = 0, acc = 0; for (let i = 1; i <= 60; i++) { acc += PASS_XP[i]; if (xp >= acc) t = i; else break; } return t; };
const PASS_TOTAL = PASS_XP.reduce((a, b) => a + b, 0);
const BATTLE_XP = { win: 100, draw: 70, loss: 50 };          // 판마다 XP (XP 더블러가 있으면 2배, 더블러 양만큼 씀)
module.exports.PASS = PASS; module.exports.PASS_XP = PASS_XP; module.exports.PASS_TAIL_XP = PASS_TAIL_XP; module.exports.PASS_PRICE = PASS_PRICE; module.exports.PASS_PLUS_BOOST = PASS_PLUS_BOOST;
module.exports.kstMonth = kstMonth; module.exports.passTier = passTier; module.exports.PASS_TOTAL = PASS_TOTAL; module.exports.BATTLE_XP = BATTLE_XP;

// ── 퀘스트 (브롤스타즈처럼: 패스 XP는 퀘스트로) ──
// 일일(작은) 퀘스트 200 XP: 하루 2개, 브롤 패스가 있으면 3개 (3번째는 패스 전용). 매일 0시 초기화
// 시즌 퀘스트: 보통 500 XP · 어려움 1000 XP, 매일 하나씩 새로 생기고 시즌 끝까지 (최대 8개)
// 메가 퀘스트: 하나 깨면 다음 것, 시즌에 13개, 1500 XP + 보상, 마지막 2개는 브롤 패스 전용
// 다시 뽑기 일주일에 5번. XP 더블러는 퀘스트 XP를 2배로
const QUEST_XP = { small: 200, medium: 500, hard: 1000, mega: 1500 };
const QUEST_KIND = {   // 종류: [작은, 보통, 어려움, 메가] 목표치
  win: { name: (n) => `${n}승 하기`, need: [2, 5, 10, 12] },
  play: { name: (n) => `${n}판 하기`, need: [3, 8, 15, 20] },
  dmg: { name: (n) => `상대에게 피해 ${n.toLocaleString('ko-KR')} 주기`, need: [8000, 25000, 60000, 80000] },
  kill: { name: (n) => `상대 ${n}명 쓰러뜨리기`, need: [5, 15, 35, 45] },
  super: { name: (n) => `궁극기 ${n}번 쓰기`, need: [3, 8, 20, 25] },
  heal: { name: (n) => `체력 ${n.toLocaleString('ko-KR')} 회복하기`, need: [3000, 10000, 25000, 30000] },
};
const QSIZE = ['small', 'medium', 'hard', 'mega'];
const MEGA_REWARD = [{ drop: 'starr' }, { coins: 1000 }, { drop: 'starr' }, { drop: 'chaos' }, { pp: 500 }, { drop: 'starr' }, { coins: 1000 }, { drop: 'chaos' }, { credits: 200 }, { drop: 'starr' }, { drop: 'chaos' }, { drop: 'chaos' }, { drop: 'chaos' }];
const MEGA_N = 13, QUEST_REROLLS = 5, SEASON_Q_MAX = 8;
let qSeq = 0;
function genQuest(size, own, extra = {}) {
  const si = QSIZE.indexOf(size), kinds = Object.keys(QUEST_KIND), k = kinds[Math.floor(Math.random() * kinds.length)];
  const ids = Object.keys(own || {}), b = size !== 'mega' && ids.length && Math.random() < 0.4 ? ids[Math.floor(Math.random() * ids.length)] : null;   // 40%는 브롤러 지정 (가진 브롤러로)
  const need = Math.max(1, Math.round(QUEST_KIND[k].need[si] * (b ? 0.6 : 1)));
  return { id: Date.now().toString(36) + (qSeq++).toString(36), size, k, b, need, n: 0, done: false, xp: QUEST_XP[size], name: QUEST_KIND[k].name(need), ...extra };
}
const kstWeek = (t = Date.now()) => { const d = new Date(t + 9 * 3600e3); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };   // 월요일 시작
function questsOf(e) {
  const today = kstDay();
  if (!e.q || e.q.season !== e.bp.season) e.q = { season: e.bp.season, day: '', daily: [], seasonQ: [], mega: null, megaI: 0, rr: QUEST_REROLLS, week: kstWeek() };
  const q = e.q;
  if (q.week !== kstWeek()) { q.week = kstWeek(); q.rr = QUEST_REROLLS; }
  if (q.day !== today) {
    q.day = today;
    q.daily = [genQuest('small', e.own), genQuest('small', e.own), genQuest('small', e.own, { pass: true })];
    q.seasonQ = q.seasonQ.filter((x) => !x.done);
    q.seasonQ.push(genQuest('medium', e.own), genQuest('hard', e.own));
    while (q.seasonQ.length > SEASON_Q_MAX) q.seasonQ.shift();
  }
  if (!q.mega && q.megaI < MEGA_N) q.mega = genQuest('mega', e.own, { i: q.megaI, reward: MEGA_REWARD[q.megaI], pass: q.megaI >= MEGA_N - 2 });
  return q;
}
module.exports.QUEST_XP = QUEST_XP; module.exports.QUEST_KIND = QUEST_KIND; module.exports.MEGA_N = MEGA_N; module.exports.MEGA_REWARD = MEGA_REWARD; module.exports.QUEST_REROLLS = QUEST_REROLLS;
module.exports.genQuest = genQuest; module.exports.questsOf = questsOf;
module.exports.questName = (x) => QUEST_KIND[x.k].name(x.need);
