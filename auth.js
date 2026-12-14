// 계정 / 로그인 / 저장
// - 비밀번호는 scrypt 해시로만 저장
// - 로그인하면 세션 토큰을 주고, 클라이언트는 localStorage에 보관 → API·소켓에 같이 보냄
// - 저장: GIST_ID + GIST_TOKEN 환경변수가 있으면 비밀 Gist(파일: GIST_FILE)에, 없으면 data/db.json
//   (Render 무료 서버는 재시작하면 디스크가 지워지므로 Gist 설정 권장)
const crypto = require('crypto');
const E = require('./economy');
const { BRAWLERS, GEARS, playable } = require('./brawlers');
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const GIST_ID = process.env.GIST_ID || '';
const GIST_TOKEN = process.env.GIST_TOKEN || '';
const GIST_FILE = process.env.GIST_FILE || (process.env.VARIANT === 'jjap' ? 'hosu-brawl-jjap.json' : 'jungbo-brawl.json');  // 짭버전은 계정 파일 따로 (같은 파일을 두 서버가 쓰면 서로 덮어씀)   // 골목대전과 같은 Gist를 써도 파일이 달라서 안 섞임 (게임 이름이 호수중 브롤로 바뀌어도 저장 파일 이름은 그대로 — 바꾸면 계정이 사라짐)
const SESSION_DAYS = 60;

let db = { users: {}, sessions: {} };
let dirty = false, busy = false, ready = false, loadErr = '';   // loadErr: 계정 저장소(Gist)를 못 불러온 이유 — 있으면 로그인·가입 막고, 빈 DB로 Gist를 덮어쓰지 않음

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const gistHeaders = { Authorization: `Bearer ${GIST_TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'jungbo-brawl' };

async function load() {
  try {
    if (GIST_ID && GIST_TOKEN) {
      const r = await fetch(`https://api.github.com/gists/${GIST_ID}`, { headers: gistHeaders });
      if (!r.ok) throw new Error('Gist 읽기 실패 ' + r.status + (r.status === 401 ? ' (GIST_TOKEN 만료/잘못됨 → GitHub에서 토큰 새로 만들어 Render 환경변수 교체)' : r.status === 404 ? ' (GIST_ID 틀림 또는 토큰에 gist 권한 없음)' : r.status === 403 ? ' (요청 한도 초과 또는 권한 없음)' : ''));
      const f = (await r.json()).files[GIST_FILE];
      if (f) db = JSON.parse(f.truncated ? await (await fetch(f.raw_url, { headers: gistHeaders })).text() : f.content);
      console.log(`[계정] Gist에서 불러옴: 유저 ${Object.keys(db.users).length}명`);
      loadErr = '';
    } else if (fs.existsSync(DB_FILE)) {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      console.log(`[계정] 파일에서 불러옴: 유저 ${Object.keys(db.users).length}명 (Gist 미설정 — 서버 재시작 시 지워질 수 있음)`);
    } else console.log('[계정] 새 DB 시작 (Gist 미설정)');
  } catch (e) {
    // 못 불러왔으면 빈 DB로 시작하지 않음 (그대로 저장하면 Gist의 계정이 다 지워짐) → 30초마다 다시 시도, 그동안 로그인·가입은 '서버 문제'로 안내
    loadErr = e.message; console.error('[계정] 불러오기 실패:', e.message, '— 30초 뒤 다시 시도');
    setTimeout(load, 30000);
    return;
  }
  db.users ||= {}; db.sessions ||= {};
  ready = true;
}
const notReady = (res) => res.status(503).json({ error: loadErr ? '계정 서버 연결에 문제가 있어요 (비밀번호 문제 아님). 잠시 후 다시 해주세요.' : '서버 준비 중이에요. 잠시 후 다시 해주세요.' });
const save = () => { dirty = true; };
async function flush() {
  if (!dirty || busy || !ready) return;
  busy = true; dirty = false;
  const body = JSON.stringify(db);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, body);
    if (GIST_ID && GIST_TOKEN) {
      const r = await fetch(`https://api.github.com/gists/${GIST_ID}`, { method: 'PATCH', headers: gistHeaders, body: JSON.stringify({ files: { [GIST_FILE]: { content: body } } }) });
      if (!r.ok) throw new Error('Gist 저장 실패 ' + r.status);
    }
  } catch (e) { console.error('[계정] 저장 실패:', e.message); dirty = true; }
  busy = false;
}
setInterval(flush, 5000);
process.on('SIGTERM', async () => { await flush(); process.exit(0); });

// ── 세션 ──
function newSession(key) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[sha(token)] = { user: key, exp: Date.now() + SESSION_DAYS * 864e5 };
  save();
  return token;
}
function userFromToken(token) {
  if (!token || typeof token !== 'string') return null;
  const s = db.sessions[sha(token)];
  if (!s) return null;
  if (s.exp < Date.now()) { delete db.sessions[sha(token)]; save(); return null; }
  const u = db.users[s.user];
  return u ? { key: s.user, u } : null;
}
const fameLvOf = (u) => { const e = E.ecoOf(u); return E.fameLevel(e.fame, allOwned(e)); };
const publicUser = (u) => (fixBt(u), { name: u.name, trophies: u.trophies, best: Math.max(u.best || 0, u.trophies || 0), bt: u.bt, stats: u.stats, prefs: u.prefs || {}, eco: { ...E.ecoOf(u), fameLv: fameLvOf(u) } });

// ── 트로피 (서버가 직접 지급) ──
// 브롤러별 트로피(bt). 총 트로피 = 예전 트로피(legacy) + 브롤러별 합
function fixBt(u) {
  if (!u.bt) { u.bt = {}; u.legacy = u.trophies || 0; }
  return u;
}
const totalOf = (u) => (u.legacy || 0) + Object.values(u.bt || {}).reduce((a, v) => a + v, 0);
function addTrophies(key, n, field, bid) {
  const u = db.users[key]; if (!u) return null;
  fixBt(u);
  if (bid) {
    // 프레스티지: 그 브롤러가 한 번 넘은 500 단위(프레스티지 n = n×500) 아래로는 안 떨어짐
    u.bbest = u.bbest || {};
    const floor = Math.floor((u.bbest[bid] || 0) / 500) * 500;
    u.bt[bid] = Math.max(0, floor, (u.bt[bid] || 0) + n);
    u.bbest[bid] = Math.max(u.bbest[bid] || 0, u.bt[bid]);
  }
  else u.legacy = Math.max(0, (u.legacy || 0) + n);
  u.trophies = totalOf(u);
  u.best = Math.max(u.best || 0, u.trophies);       // 최고 트로피
  if (field) u.stats[field] = (u.stats[field] || 0) + 1;
  save();
  return u.trophies;
}
const brawlerTrophies = (key) => (db.users[key] ? fixBt(db.users[key]).bt : {});
// 연승: 이기면 +1, 지면 0 (계정당). 반환값 = 새 연승 수
function setStreak(key, win) { const u = db.users[key]; if (!u) return 0; u.streak = win ? (u.streak || 0) + 1 : 0; u.bestStreak = Math.max(u.bestStreak || 0, u.streak); save(); return u.streak; }
const streakOf = (key) => (db.users[key] ? db.users[key].streak || 0 : 0);
function addStat(key, field) { const u = db.users[key]; if (u) { u.stats[field] = (u.stats[field] || 0) + 1; save(); } }

// ── 로그인 시도 제한 (IP당 1분에 10번) ──
const tries = new Map();
function limited(ip) {
  const now = Date.now(), t = (tries.get(ip) || []).filter((x) => now - x < 60000);
  t.push(now); tries.set(ip, t);
  return t.length > 10;
}

const NAME_RE = /^[가-힣a-zA-Z0-9_]{2,10}$/;
function routes(app) {
  const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  // 상태 확인: 브라우저로 /api/health 열면 계정 저장소가 제대로 붙었는지 보임
  app.get('/api/health', (req, res) => res.json({ ok: ready && !loadErr, ready, store: GIST_ID && GIST_TOKEN ? 'gist' : 'file(재시작하면 지워짐)', users: Object.keys(db.users || {}).length, error: loadErr || undefined }));
  app.post('/api/signup', (req, res) => {
    if (!ready) return notReady(res);
    if (limited(req.ip)) return res.status(429).json({ error: '잠시 후 다시 시도해주세요.' });
    const name = String(req.body.name || '').trim(), pw = String(req.body.password || '');
    if (!NAME_RE.test(name)) return res.status(400).json({ error: '닉네임은 2~10자 (한글·영문·숫자·_)' });
    if (pw.length < 4 || pw.length > 100) return res.status(400).json({ error: '비밀번호는 4자 이상' });
    const key = name.toLowerCase();
    if (db.users[key]) return res.status(409).json({ error: '이미 있는 닉네임이에요.' });
    const salt = crypto.randomBytes(16).toString('hex');
    db.users[key] = { name, salt, hash: hashPw(pw, salt), trophies: 0, stats: { kills: 0, wins: 0, games: 0 }, prefs: {}, createdAt: Date.now(), lastSeen: Date.now() };
    res.json({ token: newSession(key), user: publicUser(db.users[key]) });
  });
  app.post('/api/login', (req, res) => {
    if (!ready) return notReady(res);
    if (limited(req.ip)) return res.status(429).json({ error: '잠시 후 다시 시도해주세요.' });
    const key = String(req.body.name || '').trim().toLowerCase(), pw = String(req.body.password || '');
    const u = db.users[key];
    if (!u) return res.status(401).json({ error: '그런 닉네임이 없어요.' });
    const ok = crypto.timingSafeEqual(Buffer.from(hashPw(pw, u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
    if (!ok) return res.status(401).json({ error: '비밀번호가 틀렸어요.' });
    u.lastSeen = Date.now(); save();
    res.json({ token: newSession(key), user: publicUser(u) });
  });
  app.get('/api/me', (req, res) => {
    if (!ready) return notReady(res);
    const a = userFromToken(bearer(req));
    if (!a) return res.status(401).json({ error: '로그인 필요' });
    a.u.lastSeen = Date.now(); save();
    res.json({ user: publicUser(a.u) });
  });
  // ── 재화 쓰기 (브롤스타즈와 같은 값, economy.js) ──
  const ecoRoute = (path, fn) => app.post(path, (req, res) => {
    if (!ready) return notReady(res);
    const a = userFromToken(bearer(req));
    if (!a) return res.status(401).json({ error: '로그인해야 해요.' });
    const e = E.ecoOf(a.u), b = BRAWLERS[String((req.body || {}).b || '')];
    if (!b || !playable(b.id) || b.wip) return res.status(400).json({ error: '그런 브롤러가 없어요.' });
    const err = fn(e, b, req.body || {});
    if (err) return res.status(400).json({ error: err });
    save(); res.json({ user: publicUser(a.u) });
  });
  ecoRoute('/api/eco/unlock', (e, b, q) => {                                 // 크레딧(모아서) 또는 보석(바로)으로 브롤러 해금
    if (e.own[b.id]) return '이미 가진 브롤러예요.';
    if (q.pay === 'credits') {
      const cost = E.BRAWLER_CREDITS[b.rarity] || 5500;
      if (e.credits < cost) return `크레딧이 모자라요 (🎟️ ${cost} 필요).`;
      e.credits -= cost;
    } else {
      const cost = E.BRAWLER_GEMS[b.rarity] || 999;
      if (e.gems < cost) return `보석이 모자라요 (💎 ${cost} 필요).`;
      e.gems -= cost;
    }
    e.own[b.id] = { lv: 1, g: [], sp: [], gear: [] };
    creditsToFame(e);
  });
  ecoRoute('/api/eco/upgrade', (e, b) => {                                   // 코인 + PP로 레벨업
    const o = e.own[b.id]; if (!o) return '먼저 브롤러를 열어야 해요.';
    if (o.lv >= E.MAX_LV) return '이미 최고 레벨이에요.';
    const c = E.LEVEL_COST[o.lv + 1];
    if (e.pp < c.pp) return `파워포인트가 모자라요 (⚡ ${c.pp} 필요).`;
    if (e.coins < c.coins) return `코인이 모자라요 (🪙 ${c.coins} 필요).`;
    e.pp -= c.pp; e.coins -= c.coins; o.lv++;
  });
  ecoRoute('/api/eco/buy', (e, b, q) => {                                    // 코인으로 가젯 · 스타파워 · 기어
    const o = e.own[b.id]; if (!o) return '먼저 브롤러를 열어야 해요.';
    let cost, list, v;
    if (q.kind === 'g') { v = +q.v; if (!b.gadgets[v] || b.gadgets[v].wip) return '그런 가젯이 없어요.'; if (o.lv < E.GADGET.lv) return `가젯은 ${E.GADGET.lv}레벨부터예요.`; cost = E.GADGET.coins; list = o.g; }
    else if (q.kind === 'sp') { v = String(q.v); if (!(b.starPowers || []).some((x) => x.id === v && !x.wip)) return '그런 스타파워가 없어요.'; if (o.lv < E.STARPOWER.lv) return `스타파워는 ${E.STARPOWER.lv}레벨부터예요.`; cost = E.STARPOWER.coins; list = o.sp; }
    else if (q.kind === 'gear') { v = String(q.v); if (!GEARS.some((x) => x.id === v)) return '그런 기어가 없어요.'; if (o.lv < E.GEAR_SLOT_LV[0]) return `기어는 ${E.GEAR_SLOT_LV[0]}레벨부터예요.`; cost = E.GEAR_COST[v] || 1000; list = o.gear; }
    else return '뭘 사려는지 모르겠어요.';
    if (list.includes(v)) return '이미 가지고 있어요.';
    if (e.coins < cost) return `코인이 모자라요 (🪙 ${cost} 필요).`;
    e.coins -= cost; list.push(v);
  });
  // 브롤 패스: 사기 (보석) · 보상 받기
  app.post('/api/quest/reroll', (req, res) => {         // 다시 뽑기 (일주일에 5번)
    if (!ready) return notReady(res);
    const a = userFromToken(bearer(req)); if (!a) return res.status(401).json({ error: '로그인해야 해요.' });
    const e = E.ecoOf(a.u), q = E.questsOf(e), id = String((req.body || {}).id || '');
    if (q.rr <= 0) return res.status(400).json({ error: '이번 주 다시 뽑기를 다 썼어요.' });
    for (const list of [q.daily, q.seasonQ]) { const i = list.findIndex((x) => x.id === id && !x.done); if (i >= 0) { list[i] = E.genQuest(list[i].size, e.own, list[i].pass ? { pass: true } : {}); q.rr--; save(); return res.json({ user: publicUser(a.u) }); } }
    res.status(400).json({ error: '그런 퀘스트가 없어요.' });
  });
  app.post('/api/pass/buy', (req, res) => {
    if (!ready) return notReady(res);
    const a = userFromToken(bearer(req)); if (!a) return res.status(401).json({ error: '로그인해야 해요.' });
    const e = E.ecoOf(a.u), k = (req.body || {}).kind, bp = e.bp;
    const to = k === 'plus' ? 2 : 1; if (bp.pass >= to) return res.status(400).json({ error: '이미 가지고 있어요.' });
    const cost = to === 2 ? (bp.pass === 1 ? E.PASS_PRICE.upgrade : E.PASS_PRICE.plus) : E.PASS_PRICE.pass;
    if (e.gems < cost) return res.status(400).json({ error: `보석이 모자라요 (💎 ${cost} 필요).` });
    e.gems -= cost; if (to === 2 && bp.pass === 0) bp.xp += Math.round(E.PASS_TOTAL * E.PASS_PLUS_BOOST); bp.pass = to;   // 플러스를 바로 사면 XP 20%
    save(); res.json({ user: publicUser(a.u) });
  });
  app.post('/api/pass/claim', (req, res) => {
    if (!ready) return notReady(res);
    const a = userFromToken(bearer(req)); if (!a) return res.status(401).json({ error: '로그인해야 해요.' });
    const e = E.ecoOf(a.u), bp = e.bp, b = req.body || {}, out = { got: [], drops: [] };
    const tier = E.passTier(bp.xp);
    const one = (track, t) => {
      const r = E.PASS[track][t]; if (!r || bp.got[track].includes(t) || t > tier) return;
      if (track === 'pass' && bp.pass < 1) return; if (track === 'plus' && bp.pass < 2) return;
      bp.got[track].push(t); const g = grantPass(e, r); out.got.push(...(g.got || [])); out.drops.push(...(g.drops || []));
    };
    if (b.all) { for (const tr of ['free', 'pass', 'plus']) for (let t = 0; t <= 60; t++) one(tr, t); }
    else if (b.tail) {                     // 60티어 뒤 보너스: 2,800 XP마다 스타 드롭
      const n = Math.floor(Math.max(0, bp.xp - E.PASS_TOTAL) / E.PASS_TAIL_XP);
      while (bp.tail < n) { bp.tail++; const g = grantPass(e, { drop: 'starr' }); out.drops.push(...g.drops); }
    } else one(String(b.track), b.tier | 0);
    creditsToFame(e); save(); res.json({ user: publicUser(a.u), ...out });
  });
  app.post('/api/logout', (req, res) => { delete db.sessions[sha(bearer(req))]; save(); res.json({ ok: true }); });
  // 선택한 브롤러·모드·로드아웃을 계정에 저장 (다른 기기에서도 그대로)
  app.put('/api/prefs', (req, res) => {
    const a = userFromToken(bearer(req));
    if (!a) return res.status(401).json({ error: '로그인 필요' });
    const p = req.body || {};
    const prefs = a.u.prefs || (a.u.prefs = {});
    if (typeof p.brawler === 'string') prefs.brawler = p.brawler.slice(0, 20);
    if (typeof p.mode === 'string') prefs.mode = p.mode.slice(0, 20);
    if (typeof p.icon === 'string') { const m = /^fame:(\d+)$/.exec(p.icon); if (!m || fameLvOf(a.u) >= +m[1] * 3 + 1) prefs.icon = p.icon.slice(0, 20); }   // 프로필 아이콘 (브롤러 id, 명성 아이콘은 그 단계 II 이상)
    if (p.loadouts && typeof p.loadouts === 'object' && JSON.stringify(p.loadouts).length < 4000) prefs.loadouts = p.loadouts;
    save();
    res.json({ ok: true });
  });
}

// 열 수 있는 브롤러를 다 열었으면 남는 크레딧은 전부 명성으로 (1:1)
const allOwned = (e) => Object.keys(BRAWLERS).every((id) => !playable(id) || BRAWLERS[id].wip || e.own[id]);
function creditsToFame(e) { if (e.credits > 0 && allOwned(e)) { e.fame += e.credits; e.credits = 0; return true; } return false; }
// 판 끝 보상 (서버가 지급) → { coins, pp, gems, credits } 더하고 지금 재화 돌려줌
function addEco(key, r) {
  const u = db.users[key]; if (!u || !r) return null;
  const e = E.ecoOf(u);
  e.coins += r.coins || 0; e.pp += r.pp || 0; e.gems += r.gems || 0; e.credits += r.credits || 0;
  const fame = creditsToFame(e); save();
  return { coins: e.coins, pp: e.pp, gems: e.gems, credits: e.credits, fame: e.fame, toFame: fame };
}
// 드롭 보상 하나를 실제로 지급 (아이템은 무작위로 고르고, 없으면 대체 보상) → 화면에 보일 결과
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];
function grant(e, r) {
  if (r.item === 'pin' || r.item === 'spray' || r.item === 'icon') return grant(e, { ...E.FALLBACK[r.item], why: `${r.item === 'pin' ? (r.r || '') + ' 핀' : r.item === 'spray' ? '스프레이' : '플레이어 아이콘'} — 이미 다 있어서 대체` });
  if (r.item === 'skin') return grant(e, { ...E.FALLBACK.skin[r.r], why: `${r.r} 스킨 — 아직 스킨이 없어서 대체` });
  if (r.item === 'hyper') return grant(e, { ...E.FALLBACK.hyper, why: '하이퍼차지 — 아직 없어서 대체' });
  if (r.item === 'buffie') return grant(e, { ...E.FALLBACK.buffie, why: '버피 — 아직 없어서 대체' });
  if (r.item === 'brawler') {
    const pool = Object.keys(BRAWLERS).filter((id) => playable(id) && !BRAWLERS[id].wip && BRAWLERS[id].rarity === r.r && !e.own[id]);
    if (pool.length) { const id = pickOne(pool); e.own[id] = { lv: 1, g: [], sp: [], gear: [] }; return { brawler: id, r: r.r }; }
    return grant(e, { ...E.FALLBACK.brawler[r.r], why: E.RAR_NAME[r.r] + ' 브롤러를 다 가져서 대체' });
  }
  if (r.item === 'gadget' || r.item === 'sp') {
    const g = r.item === 'gadget', opts = [];
    for (const [id, o] of Object.entries(e.own)) {
      const b = BRAWLERS[id]; if (!b || o.lv < (g ? E.GADGET.lv : E.STARPOWER.lv)) continue;
      if (g) b.gadgets.forEach((x, i) => { if (!x.wip && !o.g.includes(i)) opts.push([id, i]); });
      else (b.starPowers || []).forEach((x) => { if (!x.wip && !o.sp.includes(x.id)) opts.push([id, x.id]); });
    }
    if (opts.length) { const [id, v] = pickOne(opts); (g ? e.own[id].g : e.own[id].sp).push(v); return g ? { gadget: [id, v] } : { sp: [id, v] }; }
    return grant(e, { ...E.FALLBACK[r.item], why: (g ? '가젯' : '스타파워') + ' 대체' });
  }
  e.coins += r.coins || 0; e.pp += r.pp || 0; e.gems += r.gems || 0; e.credits += r.credits || 0; e.bling += r.bling || 0; e.xpd += r.xpd || 0;
  return { coins: r.coins, pp: r.pp, gems: r.gems, credits: r.credits, bling: r.bling, xpd: r.xpd, why: r.why };
}
// 이긴 판 → 일일 승리 보상 (하루 6승까지). 반환: { n, type, drops: [{ kind, rarity, split, got: [...] }] } 또는 null
function dailyWin(key) {
  const u = db.users[key]; if (!u) return null;
  const e = E.ecoOf(u), d = e.daily;
  if (d.wins >= E.DAILY_MAX) return null;
  const [kind, cnt] = E.DAILY[d.type][d.wins]; d.wins++;
  const drops = [];
  for (let i = 0; i < cnt; i++) { const dr = E.rollDrop(kind); dr.got = dr.rewards.map((r) => grant(e, r)); delete dr.rewards; drops.push(dr); }
  creditsToFame(e); save();
  return { n: d.wins, type: d.type, drops, eco: { coins: e.coins, pp: e.pp, gems: e.gems, credits: e.credits, fame: e.fame } };
}
// ── 브롤 패스 ──
function grantPass(e, r) {               // 패스 보상 하나 → { got: [...], drops: [...] }
  if (r.drop) { const dr = E.rollDrop(r.drop); dr.got = dr.rewards.map((x) => grant(e, x)); delete dr.rewards; return { drops: [dr] }; }
  if (r.key === 'resource' || r.box === 'mega') { const dr = E.rollDrop('chaos'); dr.got = dr.rewards.map((x) => grant(e, x)); delete dr.rewards; dr.why = r.box ? '메가 박스' : '자원 키'; return { drops: [dr] }; }
  if (r.key === 'brawler') {
    const pool = Object.keys(BRAWLERS).filter((id) => playable(id) && !BRAWLERS[id].wip && !e.own[id]);
    if (pool.length) { const id = pickOne(pool); e.own[id] = { lv: 1, g: [], sp: [], gear: [] }; return { got: [{ brawler: id, r: BRAWLERS[id].rarity }] }; }
    return { got: [grant(e, { credits: 1000, why: '브롤러 키 — 브롤러를 다 가져서 대체' })] };
  }
  if (r.key === 'skin') return { got: [grant(e, { bling: 500, why: '스킨 키 — 아직 스킨이 없어서 대체' })] };
  if (r.key === 'buffie') return { got: [grant(e, { pp: 1000, why: '버피 키 — 아직 버피가 없어서 대체' })] };
  if (r.title) { const t = `시즌 ${e.bp.season} 패스 완주`; if (!e.titles.includes(t)) e.titles.push(t); return { got: [{ title: t }] }; }
  return { got: [grant(e, r)] };
}
// 퀘스트: 판 끝 기록 → 진행 → 깬 퀘스트 XP (XP 더블러 2배) · 메가 퀘스트 보상
function questXp(e, base) { const dbl = Math.min(base, e.xpd); e.xpd -= dbl; e.bp.xp += base + dbl; return base + dbl; }
function questProgress(key, r) {         // r = { win, b, dmg, kills, heal, supers }
  const u = db.users[key]; if (!u) return null;
  const e = E.ecoOf(u), q = E.questsOf(e), out = { done: [], drops: [], got: [] };
  const amt = (x) => ({ win: r.win ? 1 : 0, play: 1, dmg: r.dmg, kill: r.kills, super: r.supers, heal: r.heal })[x.k] || 0;
  const step = (x) => {
    if (!x || x.done || (x.b && x.b !== r.b)) return false;
    x.n = Math.min(x.need, x.n + Math.round(amt(x))); if (x.n < x.need) return false;
    x.done = true;
    const paid = !x.pass || e.bp.pass >= 1;          // 패스 전용은 패스가 있어야 보상
    const xp = paid ? questXp(e, x.xp) : 0;
    out.done.push({ name: E.questName(x), b: x.b, size: x.size, xp, paid });
    if (paid && x.reward) { const g = grantPass(e, x.reward); out.got.push(...(g.got || [])); out.drops.push(...(g.drops || [])); }
    return true;
  };
  for (const x of [...q.daily, ...q.seasonQ]) step(x);
  if (step(q.mega)) { q.megaI++; q.mega = null; E.questsOf(e); }
  q.seasonQ = q.seasonQ.filter((x) => !x.done);
  creditsToFame(e); save();
  return out.done.length ? { ...out, total: e.bp.xp } : null;
}
const ownOf = (key, bid) => (db.users[key] ? E.ecoOf(db.users[key]).own[bid] || null : null);
const trophiesOf = (key) => (db.users[key] ? db.users[key].trophies || 0 : 0);

// 가입한 전체 플레이어 (공개 정보만)
function allUsers() {
  return Object.entries(db.users).map(([key, u]) => ({
    key, name: u.name, trophies: u.trophies || 0, kills: (u.stats && u.stats.kills) || 0, wins: (u.stats && u.stats.wins) || 0,
    games: (u.stats && u.stats.games) || 0, icon: (u.prefs && u.prefs.icon) || null, lastSeen: u.lastSeen || u.createdAt || 0, createdAt: u.createdAt || 0,
  }));
}

// 플레이어 프로필 (공개 정보: 트로피·최고 트로피·브롤러별 트로피·전적·아이콘)
function profileOf(name) {
  const key = String(name || '').trim().toLowerCase(), u = db.users[key];
  if (!u) return null;
  fixBt(u);
  return { title: u.eco && u.eco.titles && u.eco.titles.length ? u.eco.titles[u.eco.titles.length - 1] : null, fame: u.eco ? u.eco.fame || 0 : 0, fameLv: fameLvOf(u), key, name: u.name, trophies: u.trophies || 0, best: Math.max(u.best || 0, u.trophies || 0), bt: u.bt, stats: u.stats || {}, icon: (u.prefs && u.prefs.icon) || null, createdAt: u.createdAt || 0, lastSeen: u.lastSeen || 0 };
}

module.exports = { questProgress, fameLvOf: (key) => (db.users[key] ? fameLvOf(db.users[key]) : -1), addEco, dailyWin, ownOf, setStreak, streakOf, profileOf, load, routes, userFromToken, addTrophies, brawlerTrophies, addStat, trophiesOf, allUsers, flush };
