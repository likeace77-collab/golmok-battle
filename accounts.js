// 계정: 가입, 로그인, 전적, 스탯 프리셋. 저장은 Gist(GIST_ID + GIST_TOKEN), 없으면 data/db.json
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
// 파일 이름은 고정. 다른 게임과 같은 Gist를 써도 서로 덮어쓰지 않는다
const FILE = 'luck-rpg-chess.json', LOCAL = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'db.json');
const { GIST_ID, GIST_TOKEN } = process.env, API = process.env.GIST_API || 'https://api.github.com';
const gist = !!(GIST_ID && GIST_TOKEN), SLOTS = 5, DAY = 864e5, KEEP = 90 * DAY;
const headers = { Authorization: `Bearer ${GIST_TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'luck-rpg-chess' };
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const RETRY = +process.env.RETRY_MS || 30000;

module.exports = function accounts(validBuild, validUlt) {
  let db = { users: {}, sessions: {} }, ready = false, error = '', dirty = false, busy = false, timer = null, due = 0;

  async function load() {
    try {
      if (gist) {
        const r = await fetch(`${API}/gists/${GIST_ID}`, { headers, signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(`Gist 읽기 실패 ${r.status}` + ({ 401: ' (GIST_TOKEN 만료 또는 오타)', 404: ' (GIST_ID 오타 또는 다른 계정의 Gist)', 403: ' (권한 없음 또는 요청 한도 초과)' }[r.status] || ''));
        const f = (await r.json()).files[FILE];
        if (f) { let t = f.content; if (f.truncated) { const q = await fetch(f.raw_url, { headers }); if (!q.ok) throw new Error('Gist 원본 읽기 실패 ' + q.status); t = await q.text(); } db = JSON.parse(t); }
      } else if (fs.existsSync(LOCAL)) db = JSON.parse(fs.readFileSync(LOCAL, 'utf8'));
      db.users ||= {}; db.sessions ||= {};
      for (const [k, s] of Object.entries(db.sessions)) if (Date.now() - s.at > KEEP) delete db.sessions[k];
      ready = true; error = '';
      console.log(`[계정] ${gist ? 'Gist' : '파일'}에서 ${Object.keys(db.users).length}명 불러옴`);
    } catch (e) { // 못 읽었는데 빈 상태로 시작하면 기존 계정을 덮어쓰게 되므로, 될 때까지 로그인을 막고 다시 시도한다
      error = e.message; console.error('[계정]', error); setTimeout(load, RETRY).unref();
    }
  }
  async function flush() {
    if (!ready || !dirty) return; if (busy) return busy;
    clearTimeout(timer); timer = null; dirty = false; const body = JSON.stringify(db);
    busy = (async () => {
      try {
        if (gist) { const r = await fetch(`${API}/gists/${GIST_ID}`, { method: 'PATCH', headers, body: JSON.stringify({ files: { [FILE]: { content: body } } }), signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('Gist 저장 실패 ' + r.status); }
        else { fs.mkdirSync(path.dirname(LOCAL), { recursive: true }); fs.writeFileSync(LOCAL + '.tmp', body); fs.renameSync(LOCAL + '.tmp', LOCAL); }
        error = '';
      } catch (e) { error = e.message; dirty = true; console.error('[계정]', error); }
    })();
    await busy; busy = false; if (dirty) touch(error ? RETRY : 5000);
  }
  /** ms 안에 저장. 여러 변경은 한 번에 모은다 */
  function touch(ms) { dirty = true; const t = Date.now() + ms; if (timer && due <= t) return; clearTimeout(timer); due = t; timer = setTimeout(flush, ms); }

  const key = n => 'u:' + n.normalize('NFC').toLowerCase();
  const cleanPresets = a => Array.from({ length: SLOTS }, (_, i) => { const p = Array.isArray(a) ? a[i] : null; return p && validBuild(p.build) ? { name: String(p.name || '').replace(/[\p{C}<>&"']/gu, '').trim().slice(0, 12) || `프리셋 ${i + 1}`, build: p.build, ...(validUlt(p.ult) ? { ult: p.ult } : {}) } : null; });
  // 전적은 모드별로 따로. RPG 체스는 처음부터 쓰던 자리(u.w, u.l, u.d)를 그대로 쓴다
  const record = (u, rule) => rule === 'rpg' ? u : u[rule] || { w: 0, l: 0, d: 0 };
  const view = u => ({ name: u.name, w: u.w, l: u.l, d: u.d, std: record(u, 'std'), aug: record(u, 'aug'), build: u.build, ult: u.ult, presets: u.presets });
  const fails = new Map(); setInterval(() => fails.clear(), 600000).unref();
  const bump = k => { const n = (fails.get(k) || 0) + 1; fails.set(k, n); return n; };
  const bad = (code, m) => Object.assign(new Error(m), { code });
  const user = token => { const s = token && db.sessions[sha(token)]; return s && Date.now() - s.at < KEEP ? db.users[s.u] : null; };
  function session(k) {
    const mine = Object.entries(db.sessions).filter(([, s]) => s.u === k).sort((a, b) => a[1].at - b[1].at); while (mine.length >= 6) delete db.sessions[mine.shift()[0]];
    const token = crypto.randomBytes(24).toString('hex'); db.sessions[sha(token)] = { u: k, at: Date.now() }; return token;
  }
  async function api(route, d, token, ip) {
    if (!ready) throw bad(503, error ? '계정 저장소에 연결하지 못했어요. 비밀번호 문제는 아니에요. 잠시 뒤 다시 해 주세요.' : '서버가 준비 중이에요. 잠시 뒤 다시 해 주세요.');
    if (route === 'signup') {
      const name = String(d.name || '').normalize('NFC').trim(), pw = String(d.pw || ''), k = key(name);
      if (!/^[\p{L}\p{N}_]{2,10}$/u.test(name)) throw bad(400, '닉네임은 한글, 영문, 숫자로 2~10자예요.');
      if (pw.length < 6 || pw.length > 100) throw bad(400, '비밀번호는 6자 이상이어야 해요.');
      if (db.users[k]) throw bad(409, '이미 있는 닉네임이에요.');
      if (bump('new:' + ip) > 10) throw bad(429, '가입을 너무 많이 시도했어요. 10분 뒤 다시 해 주세요.');
      const salt = crypto.randomBytes(16).toString('hex'), hash = (await scrypt(pw, salt, 32)).toString('hex');
      if (db.users[k]) throw bad(409, '이미 있는 닉네임이에요.');
      db.users[k] = { name, salt, hash, w: 0, l: 0, d: 0, build: validBuild(d.build) ? d.build : null, ult: validUlt(d.ult) ? d.ult : 'dash', presets: cleanPresets(d.presets), at: Date.now() };
      const t = session(k); touch(300); return { token: t, me: view(db.users[k]) };
    }
    if (route === 'login') {
      const k = key(String(d.name || '').trim()), u = db.users[k];
      if ((fails.get(k) || 0) >= 10 || (fails.get('ip:' + ip) || 0) >= 40) throw bad(429, '너무 많이 틀렸어요. 10분 뒤 다시 해 주세요.');
      if (!u) { bump('ip:' + ip); throw bad(401, '그런 닉네임이 없어요.'); }
      const h = await scrypt(String(d.pw || '').slice(0, 100), u.salt, 32);
      if (!crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'))) { bump(k); bump('ip:' + ip); throw bad(401, '비밀번호가 틀렸어요.'); }
      fails.delete(k); const t = session(k); touch(3000); return { token: t, me: view(u) };
    }
    const u = user(token); if (!u) throw bad(401, '다시 로그인해 주세요.');
    if (route === 'me') return { me: view(u) };
    if (route === 'logout') { delete db.sessions[sha(token)]; touch(5000); return {}; }
    if (route === 'save') { if (validBuild(d.build)) u.build = d.build; if (validUlt(d.ult)) u.ult = d.ult; if (Array.isArray(d.presets)) u.presets = cleanPresets(d.presets); touch(8000); return { me: view(u) }; }
    throw bad(404, 'not found');
  }
  load();
  return {
    api, user, view, flush,
    get ready() { return ready; },
    record, result(u, r, rule) { if (rule !== 'rpg') u[rule] ||= { w: 0, l: 0, d: 0 }; record(u, rule)[r]++; touch(3000); },
    health: () => ({ ok: ready && !error, store: gist ? 'gist' : 'file (재시작하면 지워짐)', users: Object.keys(db.users).length, error: error || undefined })
  };
};
