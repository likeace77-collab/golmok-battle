// chess 서버: 방, 턴, 주사위를 모두 여기서 결정한다. 방은 메모리에만 있다.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');

// 앱 설치에 필요한 파일
const files = Object.fromEntries(Object.entries({ 'manifest.webmanifest': 'application/manifest+json', 'sw.js': 'text/javascript', 'icon-192.png': 'image/png', 'icon-512.png': 'image/png', 'icon-mask.png': 'image/png', 'icon-180.png': 'image/png' })
  .map(([n, type]) => ['/' + n, { type, body: fs.readFileSync(path.join(__dirname, 'public', n)) }]));

// 규칙은 index.html의 RULES 구간을 그대로 쓴다. 클라이언트와 서버 규칙이 어긋날 일이 없다.
const code = [...html.matchAll(/\/\*RULES-BEGIN[\s\S]*?\*\/([\s\S]*?)\/\*RULES-END\*\//g)].map(m => m[1]).join('\n');
const rules = new Function(code + `
return {newGame,moves,allMoves,resolve,commit,legal,legalAll,RULES,flat,AMODE,promoAt,draftPick,draftAuto,useCard,skipEx,hideFor,canUlt,resolveUlt,commitUlt,validBuild,validUlt,PRESET,spent,TOTAL,toStats,Y,
  set(s,c){S=s;CFG=c}}`);

const TURN = +process.env.TURN_MS || 60000, GRACE = 12000, GONE = +process.env.GONE_MS || 60000;
const DRAFT = { each: +process.env.DRAFT_MS || 45000, pool: +process.env.DRAFT_MS || 25000 };
const rooms = new Map();
const quick = {}; // 빠른 대전 대기 방, 모드별로 따로
const id = n => crypto.randomBytes(n).toString('hex');
function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let c; do c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); while (rooms.has(c)); return c; }
const send = (p, o) => p?.ws?.readyState === 1 && p.ws.send(JSON.stringify(o));

class Room {
  constructor(rule, amode) { this.rule = rule; this.amode = amode; this.key = rule === 'aug' ? 'aug:' + amode : rule; this.code = newCode(); this.p = []; this.R = rules(); this.S = null; this.first = 0; rooms.set(this.code, this); }
  // p[i]의 진영. 판마다 동전으로 정한다 (first = 선공인 자리)
  side(i) { return i ^ this.first; }
  seat(s) { return this.p[s ^ this.first]; }
  add(ws, u, build, ult) { const p = { ws, u, name: u.name, build, ult, token: id(12), vote: false, afk: 0 }; this.p.push(p); this.bind(ws, p); if (this.p.length === 2) this.start(); else this.info(); }
  bind(ws, p) { ws.room = this; ws.p = p; p.ws = ws; clearTimeout(p.bye); }
  info() {
    const by = f => [0, 1].map(s => f(this.seat(s)));
    for (const p of this.p) send(p, { t: 'room', code: this.code, rule: this.rule, amode: this.amode, token: p.token, names: by(q => q?.name || '대기 중'), on: by(q => !!q && q.ws?.readyState === 1), votes: by(q => !!q?.vote), recs: by(q => { const r = q && !q.u.guest && acc.record(q.u, this.rule); return r ? [r.w, r.l] : null; }), guest: this.p.some(q => q.u.guest) });
  }
  start() {
    this.first = crypto.randomInt(2); this.why = null; this.offer = null; this.asked = [-99, -99];
    this.cfg = { rule: this.rule, amode: this.amode, ults: [0, 1].map(s => this.seat(s).ult), crit: 1.8, queen: true, stats: [0, 1].map(s => this.R.toStats(this.seat(s).build)) };
    this.R.set(null, this.cfg); this.S = this.R.newGame(); this.R.set(this.S, this.cfg);
    for (const p of this.p) { p.vote = false; p.afk = 0; }
    this.arm(4500); this.info(); this.p.forEach(p => this.sync(p, true)); // 동전 연출 시간만큼 첫 수 시간을 더 준다
  }
  left() { return Math.max(0, this.deadline - Date.now()); }
  // 상대가 고르는 중인 증강은 보내지 않는다
  view(p) { return this.R.hideFor(this.S, this.side(this.p.indexOf(p))); }
  sync(p, coin) { send(p, { t: 'sync', coin, S: this.view(p), cfg: this.cfg, me: this.side(this.p.indexOf(p)), left: this.left(), why: this.why, offer: this.offer }); }
  arm(extra) {
    clearTimeout(this.timer); if (this.S.over != null) return;
    const ms = (this.S.draft ? DRAFT[this.S.draft.kind] : TURN) + extra; this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => {
      const d = this.S.draft; // 시간이 다 되면 아직 안 고른 사람 대신 아무거나 고른다
      if (d) { for (const s of d.kind === 'pool' ? [d.turn] : [0, 1]) if (d.kind === 'pool' || d.got[s] == null) this.R.draftAuto(this.S, s); return this.picked(true); }
      const p = this.seat(this.S.turn); if (++p.afk >= 3) return this.end(1 - this.S.turn, 'afk');
      const L = this.R.legalAll(this.S); this.play(L[crypto.randomInt(L.length)], 'q');
    }, ms);
  }
  // 한 사람이 증강을 고른 뒤. 동시에 고르는 방식에서는 한 명만 골랐을 때 시계를 다시 돌리지 않는다
  card(s, i, to) {
    const ply = this.S.ply; if (!this.R.useCard(this.S, s, i, to)) return false;
    if (this.S.over != null) this.record(); if (this.S.ply !== ply || this.S.over != null) this.arm(1500);
    for (const p of this.p) send(p, { t: 'card', s, i, to, S: this.view(p), left: this.left() }); return true;
  }
  // 킹이 한 번 더 움직일 기회를 넘긴다
  skip(s) { if (!this.R.skipEx(this.S, s)) return false; if (this.S.over != null) this.record(); this.arm(1500); for (const p of this.p) send(p, { t: 'draft', S: this.view(p), left: this.left() }); return true; }
  picked(rearm) {
    if (this.S.over != null) this.record(); if (rearm || !this.S.draft || this.S.draft.kind === 'pool') this.arm(this.S.draft ? 300 : 3500);
    for (const p of this.p) send(p, { t: 'draft', S: this.view(p), left: this.left() });
  }
  play(m, want) {
    const { R, S } = this, a = S.b[m.f], foe = m.t >= 0 ? S.b[m.t] : null, res = foe && !R.flat(this.rule) ? R.resolve(S.b, m) : null;
    const promo = R.promoAt(S.b, a, m) && (!res || res.dhp <= 0) && !(foe?.k === 'k' && S.b.filter(q => q && q.k === 'k' && q.s === foe.s).length === 1) ? want : null;
    if (this.offer === 1 - S.turn) this.offer = null; // 답하지 않고 수를 두면 거절로 본다
    R.commit(m, res, promo); if (S.over != null) this.record(); this.arm(res ? GRACE : 1500);
    for (const p of this.p) send(p, { t: 'play', m, R: res, promo, S: this.view(p), left: this.left(), offer: this.offer });
  }
  // 궁극기: 맞은 적 수만큼 연출이 길어지므로 다음 사람 시간을 더 준다
  ult(f, id, promo) {
    const { R, S } = this, U = R.resolveUlt(S, f, id); if (this.offer === 1 - S.turn) this.offer = null;
    R.commitUlt(f, U, promo); if (S.over != null) this.record(); this.arm(id !== 'dash' ? 8000 : 6000 + U.hits.length * 3500 + (U.hits.some(h => h.c) ? 4000 : 0));
    for (const p of this.p) send(p, { t: 'play', m: { f, to: U.end, t: -1 }, ult: U, promo, S, left: this.left(), offer: this.offer });
  }
  end(over, why) { if (!this.S || this.S.over != null) return; clearTimeout(this.timer); this.S.over = over; this.why = why; this.record(); for (const p of this.p) send(p, { t: 'end', over, why }); }
  // 전적. 네 수도 두기 전에 끝난 판과 게스트가 낀 판은 세지 않는다
  record() {
    if (this.S.ply < 4 || this.p.some(p => p.u.guest)) return;
    this.p.forEach((p, i) => { acc.result(p.u, this.S.over === 2 ? 'd' : this.S.over === this.side(i) ? 'w' : 'l', this.rule); send(p, { t: 'me', me: acc.view(p.u) }); }); this.info();
  }
  // 연결이 끊기면 잠시 자리를 남겨 두고, 돌아오지 않으면 상대 승리
  drop(p) { this.info(); clearTimeout(p.bye); p.bye = setTimeout(() => this.quit(p), GONE); }
  quit(p) {
    const i = this.p.indexOf(p); if (i < 0) return; clearTimeout(p.bye);
    this.end(1 - this.side(i), 'left');
    const other = this.p[1 - i]; clearTimeout(this.timer); rooms.delete(this.code); if (quick[this.key] === this) quick[this.key] = null; this.p = [];
    if (p.ws) p.ws.room = null;
    if (other) { clearTimeout(other.bye); other.ws.room = null; send(other, { t: 'err', gone: true, m: '상대가 방을 나갔어요. 새 방을 만들어 주세요.' }); }
  }
}

const err = (ws, m, gone) => ws.send(JSON.stringify({ t: 'err', m, gone }));
function handle(ws, d) {
  const room = ws.room, p = ws.p;
  if (d.t === 'create' || d.t === 'join' || d.t === 'quick') {
    if (room) return;
    // 게스트는 계정 저장소와 상관없이 들어온다. 이름은 '게스트0000' 꼴만 허용해 다른 사람 닉네임을 흉내 낼 수 없다
    const guest = d.guest ? { guest: true, name: /^게스트\d{4}$/.test(d.guest) ? d.guest : '게스트' + crypto.randomInt(1000, 10000) } : null;
    if (!guest && !acc.ready) return err(ws, '계정 저장소에 연결하는 중이에요. 잠시 뒤 다시 해 주세요.');
    const u = guest || acc.user(d.auth); if (!u) return err(ws, '로그인이 풀렸어요. 다시 로그인하거나 게스트로 들어와 주세요.');
    const rule = Object.hasOwn(RULE.RULES, d.rule ?? 'rpg') ? d.rule ?? 'rpg' : 'rpg', amode = Object.hasOwn(RULE.AMODE, String(d.amode)) ? d.amode : 'normal', key = rule === 'aug' ? 'aug:' + amode : rule, bad = r => !RULE.flat(r) && !full(d.build);
    if (d.t !== 'join' && bad(rule)) return err(ws, SUM);
    if (rooms.size > 2000) return err(ws, '방이 가득 찼어요. 잠시 뒤 다시 해 주세요.');
    let r;
    if (d.t === 'join') { r = rooms.get(String(d.code).toUpperCase()); if (!r) return err(ws, '그런 방이 없어요. 코드를 확인해 주세요.'); if (r.p.length !== 1) return err(ws, '이미 두 명이 있는 방이에요.'); if (r.p[0].u === u) return err(ws, '내가 만든 방에는 들어갈 수 없어요. 친구 계정으로 들어와야 해요.'); if (bad(r.rule)) return err(ws, 'RPG 체스 방이에요. ' + SUM); if (quick[r.key] === r) quick[r.key] = null; }
    else if (d.t === 'quick' && quick[key]?.p[0]?.ws.readyState === 1 && quick[key].p[0].u !== u) { r = quick[key]; quick[key] = null; }
    else { r = new Room(rule, amode); if (d.t === 'quick') quick[key] = r; }
    return r.add(ws, u, RULE.validBuild(d.build) ? d.build : RULE.PRESET.bal, ultOf(d));
  }
  if (d.t === 'rejoin') {
    const r = rooms.get(d.code), q = r?.p.find(q => q.token === d.token); if (!q) return err(ws, '이전 방이 사라졌어요.', true);
    if (q.ws && q.ws !== ws) { q.ws.room = null; q.ws.close(); }
    r.bind(ws, q); r.info(); if (r.S) r.sync(q); return;
  }
  if (!room) return;
  const S = room.S, me = room.side(room.p.indexOf(p));
  if (d.t === 'leave') return room.quit(p);
  if (!S) return;
  if (d.t === 'resign') return room.end(1 - me, 'resign');
  if (d.t === 'draw' && S.over == null) { // 무승부 요청. 상대가 이미 요청했으면 바로 합의
    if (room.offer === 1 - me) return room.end(2, 'agree');
    if (room.offer === me) return;
    if (S.ply - room.asked[me] < 6) return send(p, { t: 'note', m: '무승부는 세 번씩 더 둔 뒤에 다시 요청할 수 있어요.' });
    room.offer = me; room.asked[me] = S.ply; for (const q of room.p) send(q, { t: 'draw', by: me }); return;
  }
  if (d.t === 'nodraw' && room.offer === 1 - me) { room.offer = null; for (const q of room.p) send(q, { t: 'draw', by: null, no: me }); return; }
  if (d.t === 'ult') {
    if (S.turn !== me || d.ply !== S.ply || !Number.isInteger(d.f) || !room.R.canUlt(S, d.f, d.id)) return room.sync(p);
    p.afk = 0; return room.ult(d.f, d.id, ['q', 'n', 'r', 'b'].includes(d.promo) ? d.promo : 'q');
  }
  if (d.t === 'pick') { if (!room.R.draftPick(S, me, d.i)) return room.sync(p); return room.picked(); }
  if (d.t === 'card') { if (S.turn !== me || d.ply !== S.ply || !Number.isInteger(d.i) || !room.card(me, d.i, d.to ?? null)) return room.sync(p); p.afk = 0; return; }
  if (d.t === 'skip') { if (d.ply !== S.ply || !room.skip(me)) return room.sync(p); p.afk = 0; return; }
  if (S.draft && (d.t === 'move' || d.t === 'ult')) return room.sync(p);
  if (d.t === 'move') {
    if (S.over != null || S.turn !== me || d.ply !== S.ply) return room.sync(p);
    const m = Number.isInteger(d.f) && S.b[d.f]?.s === me && room.R.legal(S, d.f).find(m => m.to === d.to);
    if (!m) return room.sync(p);
    p.afk = 0; return room.play(m, typeof d.promo === 'string' && d.promo.length === 1 && 'qrbn-'.includes(d.promo) ? d.promo : 'q');
  }
  if (d.t === 'again' && S.over != null) {
    if (!RULE.flat(room.rule)) { if (!full(d.build)) return err(ws, SUM); p.build = d.build; }
    p.ult = ultOf(d); p.vote = true; if (room.p.every(q => q.vote)) room.start(); else room.info();
  }
}
const RULE = rules(), acc = require('./accounts')(RULE.validBuild, RULE.validUlt);
const ultOf = d => RULE.validUlt(d.ult) ? d.ult : 'dash';
// 온라인은 두 사람 모두 총점을 남김없이 써야 한다
const full = b => RULE.validBuild(b) && RULE.spent(b) === RULE.TOTAL, SUM = `스탯 합계를 ${RULE.TOTAL}점에 딱 맞춰 주세요.`;

async function api(q, s, route) {
  const out = (c, o) => { s.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization' }); s.end(JSON.stringify(o)); };
  if (q.method === 'OPTIONS') return out(200, {});
  if (route === 'health') return out(200, acc.health());
  if (q.method !== 'POST') return out(405, { error: 'POST only' });
  try {
    let b = ''; q.setEncoding('utf8'); for await (const c of q) { b += c; if (b.length > 16000) { out(413, { error: '너무 큰 요청이에요.' }); return q.destroy(); } }
    let d; try { d = JSON.parse(b || '{}'); } catch { d = null; } if (!d || typeof d !== 'object') return out(400, { error: '잘못된 요청이에요.' });
    const ip = String(q.headers['x-forwarded-for'] || q.socket.remoteAddress).split(',')[0].trim();
    out(200, await acc.api(route, d, (q.headers.authorization || '').replace(/^Bearer /, ''), ip));
  } catch (e) { if (!e.code || typeof e.code !== 'number') console.error(e); if (!s.headersSent) out(typeof e.code === 'number' ? e.code : 500, { error: typeof e.code === 'number' ? e.message : '서버 오류가 났어요.' }); }
}
const server = http.createServer((q, s) => {
  const u = q.url.split('?')[0];
  if (u.startsWith('/api/')) return api(q, s, u.slice(5));
  if (u === '/healthz') return s.end('ok');
  if (Object.hasOwn(files, u)) { s.writeHead(200, { 'content-type': files[u].type, 'cache-control': u.endsWith('.png') ? 'public, max-age=86400' : 'no-cache' }); return s.end(files[u].body); }
  if (u !== '/' && u !== '/index.html') { s.statusCode = 404; return s.end('not found'); }
  s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-app': 'chess', 'cache-control': 'no-cache' }); s.end(html);
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', ws => {
  let n = 0; const tick = setInterval(() => { n = 0; }, 1000); ws.alive = true;
  ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
  ws.on('message', b => { if (++n > 15) return ws.close(); let d; try { d = JSON.parse(b); } catch { return; } if (d && typeof d === 'object') try { handle(ws, d); } catch (e) { console.error(e); } });
  ws.on('close', () => { clearInterval(tick); if (ws.room && ws.p?.ws === ws) ws.room.drop(ws.p); });
});
setInterval(() => wss.clients.forEach(w => { if (!w.alive) return w.terminate(); w.alive = false; w.ping(); }), 25000);
// 서버가 잠들거나 다시 배포될 때 남은 변경을 저장하고 끈다
for (const g of ['SIGTERM', 'SIGINT']) process.once(g, async () => { await acc.flush(); await acc.flush(); process.exit(0); });
const port = process.env.PORT || 3000;
server.listen(port, () => console.log('http://localhost:' + port));
