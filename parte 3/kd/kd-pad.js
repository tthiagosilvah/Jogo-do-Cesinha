// Celular como controle: lado do computador (janela com o QR code, recepção dos comandos e entrega ao jogo).
// Caminho dos comandos: pad/relay.php (servido pelo kd_server.py neste computador, ou pelo PHP da hospedagem). Quando os dois
// aparelhos estão na mesma rede, a conversa passa a ser direta (WebRTC, sem servidor externo), com menos atraso.
import { qrSvg } from './kd-qr.js';

const RELAY = './pad/relay.php', SAVE = 'kd_pad_room', LOOK = 775, STALE = 4000;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };

export function createPad() {
  let room = null, key = null, urls = [], since = 0, polling = 0, wait = null, pc = null, dc = null, ui = null;
  let seen = null, st = null, lastAt = 0, lastTake = 0, hurt = false, told = '';
  const neutral = { x: 0, y: 0, jump: false, jumpPressed: false, swing: false, lookX: 0, lookY: 0 };
  const curve = (v) => Math.sign(v) * Math.abs(v) ** 1.6;

  async function call(op, body, q = '', signal) {
    const r = await fetch(`${RELAY}?op=${op}${room ? '&room=' + room + '&key=' + key : ''}${q}`, { method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal, body: body === undefined ? undefined : JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch { /* não é o relay */ }
    if (!j) throw Object.assign(new Error('sem relay'), { noRelay: true });
    if (!j.ok) throw Object.assign(new Error(j.err || 'erro'), { gone: j.err === 'sala' });
    return j;
  }
  const tell = (m) => { if (dc && dc.readyState === 'open') dc.send(JSON.stringify(m)); else if (room) call('send', [m]).catch(() => {}); };

  // ---- estado vindo do celular. Botões chegam como contadores: perder uma mensagem não perde um pulo
  function onMsg(m) {
    if (!m) return;
    if (m.t === 'join' || m.t === 'hi') { seen = null; told = ''; offer(); return; }
    if (m.t === 'rtc') { if (pc && m.sdp) pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(() => {}); return; }
    if (m.t !== 's') return;
    if (seen && seen.id === m.id && m.n <= seen.n) return; // chegou fora de ordem
    if (!seen || seen.id !== m.id) seen = { id: m.id, n: m.n, jc: m.jc, sc: m.sc, st: m.st };
    seen.n = m.n; st = m; lastAt = performance.now();
    if (!api.on) { api.on = true; lastTake = 0; hurry(); status(); toast('Controle conectado'); }
    if (m.st !== seen.st) { seen.st = m.st; pressStart(); }
  }
  function lost() { if (!api.on) return; api.on = false; st = null; status(); toast('Controle desconectado'); }
  function pressStart() {
    close();
    const b = document.getElementById('kd-menu-start') || [...document.querySelectorAll('.kd-board .kd-btn')].pop();
    if (b && !b.disabled) b.click();
  }
  setInterval(() => {
    if (!api.on) return;
    if (performance.now() - lastAt > STALE) { lost(); return; }
    const e = ((globalThis.__KD_RUNTIME__ || {}).state || {}).engine, g = e && e.player.state;
    const menu = !!document.getElementById('kd-menu-start') || !!document.querySelector('.kd-board'), swing = !g || !!g.canSwing, k = menu + '|' + swing;
    if (k !== told) { told = k; tell({ t: 'g', menu, swing }); }
    if (g) { if (g.hurt && !hurt) tell({ t: 'v', ms: 180 }); hurt = !!g.hurt; }
  }, 120);

  // ---- ligação direta (opcional: se não der, tudo segue pelo relay)
  async function offer() {
    if (pc) pc.close();
    pc = dc = null;
    if (typeof RTCPeerConnection !== 'function') return;
    try {
      const me = pc = new RTCPeerConnection({ iceServers: [] });
      dc = me.createDataChannel('c', { ordered: false, maxRetransmits: 0 });
      dc.onmessage = (e) => { try { onMsg(JSON.parse(e.data)); } catch { /* mensagem quebrada */ } };
      dc.onopen = () => { told = ''; };
      dc.onclose = () => { if (me === pc) hurry(); };
      await me.setLocalDescription(await me.createOffer());
      await Promise.race([new Promise((r) => { const f = () => me.iceGatheringState === 'complete' && r(); me.onicegatheringstatechange = f; f(); }), new Promise((r) => setTimeout(r, 1200))]);
      if (me === pc) await call('send', [{ t: 'rtc', sdp: me.localDescription.sdp }]);
    } catch (e) { console.info('[kd] controle: sem ligação direta', e); }
  }

  // intervalo das consultas na hospedagem (só o relay do Vercel usa): economiza o banco quando a ligação é direta ou ninguém joga
  const pace = () => (api.direct ? 3000 : api.on ? 60 : ui ? 400 : 4000);
  const hurry = () => { if (wait) wait.abort(); }; // a situação mudou: refaz a consulta com o novo intervalo
  async function poll() {
    const id = ++polling; let bad = 0;
    while (id === polling && room) {
      const ctl = wait = new AbortController();
      try {
        const r = await call('poll', undefined, '&since=' + since + '&w=' + pace(), ctl.signal); bad = 0;
        if (id !== polling) return;
        since = r.seq; for (const m of r.msgs) onMsg(m);
      } catch (e) {
        if (id !== polling) return;
        if (ctl.signal.aborted) continue;
        if (e.gone) { room = null; sessionStorage.removeItem(SAVE); lost(); if (ui) start(); return; }
        if (++bad > 30) { lost(); return; }
        await new Promise((r) => setTimeout(r, Math.min(4000, 300 * bad)));
      }
    }
  }
  async function start() {
    polling++; room = key = null; since = 0; status();
    try {
      const r = await call('new', {});
      room = r.room; key = r.key;
      const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
      urls = (r.bases && r.bases.length ? r.bases : [base]).map((b) => b + 'pad/#' + room);
      try { sessionStorage.setItem(SAVE, JSON.stringify({ room, key, urls })); } catch { /* sem armazenamento */ }
      poll(); status();
    } catch (e) { status(e.noRelay ? 'norelay' : 'erro'); }
  }

  // ---- janela
  function open() {
    if (ui) return;
    const back = el('div', 'kd-pad-back'), card = el('div', 'kd-card kd-pad-card');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Jogar com um controle');
    back.append(card); back.addEventListener('click', (e) => { if (e.target === back) close(); });
    const esc = (e) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', esc);
    ui = { back, card, esc, pick: 0 }; document.body.append(back);
    if (room) { hurry(); status(); } else start();
  }
  function close() { if (!ui) return; window.removeEventListener('keydown', ui.esc); ui.back.remove(); ui = null; }
  function status(err) {
    if (!ui) return;
    const c = ui.card; c.textContent = '';
    const x = btn('kd-pad-x', '×', close); x.setAttribute('aria-label', 'Fechar');
    c.append(x, el('h2', '', api.on ? 'Controle conectado' : 'Use o celular como controle'));
    if (err) {
      c.append(el('p', 'kd-pad-txt', err !== 'norelay' ? 'Não foi possível criar a ligação com o celular.' : /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) ? 'O servidor do jogo está numa versão antiga. Feche a janela preta do iniciar.bat, abra de novo e recarregue esta página.' : 'Esta hospedagem não faz a ligação com o celular: ela precisa aceitar PHP ou ser o Vercel com o banco Redis ligado. O jogo continua funcionando com teclado, mouse e toque.'), btn('kd-btn kd-btn--ghost', 'Tentar de novo', start));
      return;
    }
    if (api.on) {
      c.append(el('div', 'kd-pad-ok', '✓'), el('p', 'kd-pad-txt', 'O celular virou o seu controle. Use o analógico da esquerda para andar e o da direita para girar a câmera.'));
      if (document.getElementById('kd-menu-start')) c.append(btn('kd-btn', 'Iniciar', pressStart));
      c.append(btn('kd-btn kd-btn--ghost kd-btn--small', 'Conectar outro celular', () => { api.on = false; st = null; start(); }));
      return;
    }
    if (!room) { c.append(el('p', 'kd-pad-txt', 'Preparando o código…')); return; }
    const url = urls[ui.pick] || urls[0], q = el('div', 'kd-pad-qr'); q.innerHTML = qrSvg(url);
    const alt = el('p', 'kd-pad-txt');
    alt.append('Ou abra ', el('b', '', url.replace(/^https?:\/\//, '').replace(/#.*$/, '')), ' no celular e digite ', el('b', 'kd-pad-code', room));
    c.append(el('p', 'kd-pad-txt', 'Aponte a câmera do celular para o código:'), q, alt);
    if (urls.length > 1) {
      const w = el('label', 'kd-pad-net', 'Não abriu? Tente outra rede: '), s = el('select');
      urls.forEach((u, i) => { const o = el('option', '', new URL(u).host); o.value = i; o.selected = i === ui.pick; s.append(o); });
      s.onchange = () => { ui.pick = +s.value; status(); }; w.append(s); c.append(w);
    }
    if (urls[0].startsWith('http:')) c.append(el('p', 'kd-pad-txt kd-pad-min', 'O celular precisa estar no mesmo Wi-Fi deste computador. Se o Windows perguntar, permita o acesso do Python à rede.'));
    c.append(el('p', 'kd-pad-wait', 'Esperando o celular…'));
  }
  let tt = 0;
  function toast(text) {
    let t = document.getElementById('kd-pad-toast');
    if (!t) { t = el('div'); t.id = 'kd-pad-toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = text; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200);
  }

  const api = {
    on: false, open, close, onMsg,
    get room() { return room; }, get urls() { return urls; }, get direct() { return !!dc && dc.readyState === 'open'; },
    // chamado uma vez por quadro pela leitura de controles do jogo
    take() {
      const now = performance.now(), dt = lastTake ? Math.min(0.1, (now - lastTake) / 1000) : 0; lastTake = now;
      if (!st || !seen || now - lastAt > 1800) return neutral; // sem notícia do celular: solta tudo
      const jp = st.jc !== seen.jc, sp = st.sc !== seen.sc; seen.jc = st.jc; seen.sc = st.sc;
      return { x: st.x, y: st.y, jump: !!st.j, jumpPressed: jp, swing: sp, lookX: curve(st.rx) * LOOK * dt, lookY: curve(st.ry) * LOOK * 0.6 * dt };
    },
  };
  // página recarregada: volta para a mesma sala (o celular continua com o controle aberto)
  try {
    const s = JSON.parse(sessionStorage.getItem(SAVE));
    if (s && s.room) { ({ room, key, urls } = s); since = -1; poll(); tell({ t: 'hi?' }); }
  } catch { /* nada salvo */ }
  return api;
}
