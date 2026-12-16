// Ponte entre o jogo e o celular usado como controle, para o Vercel (mesmas regras do pad/relay.php e do PadRelay em
// kd_server.py). As salas ficam num Redis (REDIS_URL, ou a API do Upstash) ligado ao projeto e somem sozinhas após 15 minutos sem uso.
// O vercel.json manda pad/relay.php para cá, então o jogo e o celular usam o mesmo endereço em qualquer hospedagem.
import net from 'node:net';
import tls from 'node:tls';

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const REDIS = URL_ && TOKEN ? '' : process.env.REDIS_URL || process.env.KV_URL || '';
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', TTL = 900;

const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const gone = () => out({ ok: false, err: 'sala' }, 404);
const code = (n) => { // sorteio sem viés
  let s = '';
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 248 && s.length < n) s += ABC[b % 31];
  return s;
};

// Cada operação é um script do Redis: lê e grava de uma vez, sem um aparelho atropelar o outro.
const PUSH = `local function push(to, m)
  local n = redis.call('HINCRBY', KEYS[1], 'n' .. to, 1)
  local k = KEYS[1] .. ':' .. to
  redis.call('RPUSH', k, n .. ':' .. m); redis.call('LTRIM', k, -60, -1); redis.call('EXPIRE', k, ${TTL})
end
`;
const SIDE = `local r = redis.call('HMGET', KEYS[1], 'h', 'p', 'nh', 'np')
if not r[1] or ARGV[1] == '' then return {''} end
local who = (ARGV[1] == r[1] and 'h') or (ARGV[1] == r[2] and 'p') or ''
if who == '' then return {''} end
`;
const LUA = {
  new: `if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('HSET', KEYS[1], 'h', ARGV[1], 'p', '', 'nh', 0, 'np', 0); redis.call('EXPIRE', KEYS[1], ${TTL}); return 1`,
  join: PUSH + `if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
redis.call('HSET', KEYS[1], 'p', ARGV[1]); redis.call('DEL', KEYS[1] .. ':p'); push('h', '{"t":"join"}')
redis.call('EXPIRE', KEYS[1], ${TTL}); return tonumber(redis.call('HGET', KEYS[1], 'np'))`,
  send: PUSH + SIDE + `for i = 2, #ARGV do push(who == 'h' and 'p' or 'h', ARGV[i]) end
redis.call('EXPIRE', KEYS[1], ${TTL}); return {who}`,
  poll: SIDE + `local n = tonumber(who == 'h' and r[3] or r[4]); local since = tonumber(ARGV[2])
if ARGV[3] == '1' then redis.call('EXPIRE', KEYS[1], ${TTL}) end
if since < 0 or n <= since then return {who, n} end
return {who, n, redis.call('LRANGE', KEYS[1] .. ':' .. who, 0, -1)}`,
};
// ---- cliente mínimo de Redis (protocolo RESP2) para bancos que só dão REDIS_URL; reaproveita uma conexão por instância
let conn = null;
function parse(buf, at) { // devolve [valor, próxima posição] ou null se ainda falta chegar parte da resposta
  const nl = buf.indexOf('\r\n', at); if (nl < 0) return null;
  const type = String.fromCharCode(buf[at]), line = buf.toString('utf8', at + 1, nl), next = nl + 2;
  if (type === '+') return [line, next];
  if (type === '-') return [new Error(line), next];
  if (type === ':') return [Number(line), next];
  const n = Number(line);
  if (n < 0) return [null, next];
  if (type === '$') return buf.length < next + n + 2 ? null : [buf.toString('utf8', next, next + n), next + n + 2];
  const list = []; let pos = next; // '*'
  for (let i = 0; i < n; i++) { const r = parse(buf, pos); if (!r) return null; list.push(r[0]); pos = r[1]; }
  return [list, pos];
}
function connect() {
  const u = new URL(REDIS), opt = { host: u.hostname, port: Number(u.port) || 6379 };
  const sock = u.protocol === 'rediss:' ? tls.connect({ ...opt, servername: u.hostname }) : net.connect(opt);
  const c = { sock, wait: [], buf: Buffer.alloc(0) };
  const fail = (e) => { if (conn === c) conn = null; sock.destroy(); for (const w of c.wait.splice(0)) w.no(e); };
  c.fail = fail;
  sock.setNoDelay(true); sock.setKeepAlive(true, 10000);
  sock.on('error', fail); sock.on('close', () => fail(new Error('conexão fechada')));
  sock.on('data', (d) => {
    c.buf = c.buf.length ? Buffer.concat([c.buf, d]) : d;
    let at = 0, r;
    while (at < c.buf.length && (r = parse(c.buf, at))) { at = r[1]; const w = c.wait.shift(); if (w) { if (r[0] instanceof Error) w.no(Object.assign(r[0], { reply: true })); else w.ok(r[0]); } }
    c.buf = c.buf.subarray(at);
  });
  const pass = decodeURIComponent(u.password), user = decodeURIComponent(u.username);
  if (pass) command(c, user ? ['AUTH', user, pass] : ['AUTH', pass]).catch(fail);
  return c;
}
function command(c, args) {
  return new Promise((ok, no) => {
    const t = setTimeout(() => c.fail(new Error('banco sem resposta')), 4000);
    c.wait.push({ ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } });
    c.sock.write(`*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join(''));
  });
}
async function run(name, room, ...args) {
  const cmd = ['EVAL', LUA[name], '1', 'kdpad:' + room, ...args.map(String)];
  if (REDIS) {
    for (let i = 0; ; i++) {
      // uma instância parada pode acordar com a conexão morta: tenta uma segunda vez com conexão nova
      try { conn ||= connect(); return await command(conn, cmd); } catch (e) { if (e.reply || i) throw e; }
    }
  }
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

async function handle(req) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return out({ ok: false, err: 'origem' }, 403);
  if (!REDIS && !(URL_ && TOKEN)) return out({ ok: false, err: 'sem banco' }, 500);
  const q = new URL(req.url).searchParams, op = q.get('op'), key = q.get('key') || '';
  if (op === 'new') {
    for (let i = 0; i < 5; i++) { const id = code(6), k = code(20); if (await run('new', id, k)) return out({ ok: true, room: id, key: k }); }
    return out({ ok: false, err: 'muitas salas' }, 503);
  }
  const room = (q.get('room') || '').toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(room)) return gone();
  if (op === 'join') {
    const k = code(20), seq = await run('join', room, k);
    return seq < 0 ? gone() : out({ ok: true, key: k, seq });
  }
  if (op === 'send') {
    const raw = await req.text(); let msgs = null;
    try { if (raw.length <= 32768) msgs = JSON.parse(raw); } catch { /* inválida */ }
    if (!Array.isArray(msgs) || msgs.length > 20) return out({ ok: false, err: 'mensagem' }, 400);
    const [who] = await run('send', room, key, ...msgs.map((m) => JSON.stringify(m)));
    return who ? out({ ok: true }) : gone();
  }
  if (op === 'poll') {
    // w = intervalo entre consultas pedido pelo aparelho: rápido jogando pela ponte, lento quando a ligação é direta
    const w = Math.min(5000, Math.max(50, Number(q.get('w')) || 250)), end = Date.now() + (w >= 1000 ? 25000 : 12000);
    let since = parseInt(q.get('since'), 10) || 0, first = true;
    for (;;) {
      const [who, seq, list] = await run('poll', room, key, since, first ? 1 : 0);
      if (!who) return gone();
      if (since < 0) since = seq;
      const msgs = [];
      for (const e of list || []) { const i = e.indexOf(':'); if (Number(e.slice(0, i)) > since) msgs.push(JSON.parse(e.slice(i + 1))); }
      if (msgs.length || Date.now() + w > end || req.signal?.aborted) return out({ ok: true, seq, msgs });
      first = false;
      await new Promise((r) => setTimeout(r, w));
    }
  }
  return out({ ok: false, err: 'operacao' }, 400);
}
const safe = async (req) => { try { return await handle(req); } catch (e) { console.error('relay', e); return out({ ok: false, err: 'servidor' }, 500); } };
export const GET = safe, POST = safe;
