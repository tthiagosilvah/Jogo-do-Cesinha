// Mapeamento de controles do jogador (teclado e mouse), consultado pelo próprio game.js.
// O patch "KD-INPUT" (tools/patch_game.py) faz o teclado/mouse do jogo perguntar a globalThis.__KD_INPUT__
// qual ação cada evento dispara. Sem project.input (ou com active=false) o jogo usa a lógica original.
//
// Formato salvo em project.input:
//   { version: 1, keys: [{ code: 'KeyW', mods: [], action: 'forward' }, …],
//     mouse: [{ button: 0, mods: [], action: 'swing' }, …] }
// Ações: forward back left right jump blink swing | anim:<estado>[@duração]  (toca uma animação do jogador)

export const ACTIONS = {
  forward: 'Mover para frente', back: 'Mover para trás', left: 'Mover para a esquerda', right: 'Mover para a direita',
  jump: 'Pular (segurar = pulo mais alto)', blink: 'Teleporte (fora do jogo)', swing: 'Golpe de travesseiro (ataque)',
};
export const MODS = ['ctrl', 'shift', 'alt', 'meta'];
// teclas que outras partes do jogo já usam (chat/painel de frases/voz) — avisadas como conflito
export const RESERVED = {
  Escape: 'soltar o mouse / fechar chat', Enter: 'abrir o chat (online)', KeyT: 'painel de frases rápidas (online)', KeyV: 'voz (online)',
  Tab: 'navegação do navegador', F5: 'recarregar a página', F11: 'tela cheia', F12: 'ferramentas do navegador',
};
for (let i = 0; i <= 9; i++) RESERVED['Digit' + i] = 'escolher frase rápida (só com o painel de frases aberto)';

// Controles originais do game.js (iguais aos lidos do código por editor/js/studio/catalog.js)
export function originalInput() {
  const k = (code, action) => ({ code, mods: [], action });
  return {
    version: 1,
    keys: [
      k('KeyW', 'forward'), k('ArrowUp', 'forward'), k('KeyS', 'back'), k('ArrowDown', 'back'),
      k('KeyA', 'left'), k('ArrowLeft', 'left'), k('KeyD', 'right'), k('ArrowRight', 'right'),
      k('Space', 'jump'), k('ShiftLeft', 'blink'), k('KeyE', 'blink'), k('KeyF', 'swing'), k('KeyJ', 'swing'),
    ],
    mouse: [{ button: 0, mods: [], action: 'swing' }],
  };
}

const MOD_CODES = { ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'ctrl', ControlRight: 'ctrl', AltLeft: 'alt', AltRight: 'alt', MetaLeft: 'meta', MetaRight: 'meta' };
const normMods = (m) => MODS.filter((x) => Array.isArray(m) && m.includes(x));

export function isValidAction(a) {
  if (typeof a !== 'string') return false;
  if (ACTIONS[a]) return true;
  return /^anim:[A-Za-z0-9_\- .]{1,40}(@\d+(\.\d+)?)?$/.test(a);
}
export function parseAnimAction(a) {
  const m = /^anim:([^@]+)(?:@([\d.]+))?$/.exec(a || '');
  return m ? { anim: m[1], dur: m[2] ? +m[2] : 0 } : null;
}

export function normalizeInput(cfg) {
  if (!cfg || typeof cfg !== 'object') return null;
  const keys = (Array.isArray(cfg.keys) ? cfg.keys : []).filter((b) => b && typeof b.code === 'string' && b.code && isValidAction(b.action))
    .map((b) => ({ code: b.code, mods: normMods(b.mods), action: b.action }));
  const mouse = (Array.isArray(cfg.mouse) ? cfg.mouse : []).filter((b) => b && Number.isInteger(b.button) && b.button >= 0 && b.button <= 4 && isValidAction(b.action))
    .map((b) => ({ button: b.button, mods: normMods(b.mods), action: b.action }));
  return { version: 1, keys, mouse };
}

const KEY_NAMES = { Space: 'Espaço', ShiftLeft: 'Shift esq.', ShiftRight: 'Shift dir.', ControlLeft: 'Ctrl esq.', ControlRight: 'Ctrl dir.', AltLeft: 'Alt', AltRight: 'AltGr', MetaLeft: 'Win', MetaRight: 'Win dir.', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Tab: 'Tab', CapsLock: 'Caps Lock', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: 'Ç/;', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\ (ABNT)', IntlRo: '/ (ABNT)' };
export function keyLabel(code) {
  if (!code) return '—';
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  m = /^Digit(\d)$/.exec(code); if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code); if (m) return 'Num ' + m[1];
  return code;
}
export const MOUSE_NAMES = ['Botão esquerdo', 'Botão do meio', 'Botão direito', 'Botão lateral 4', 'Botão lateral 5'];
const MOD_LABEL = { ctrl: 'Ctrl', shift: 'Shift', alt: 'Alt', meta: 'Win' };
export function comboLabel(b) {
  const mods = (b.mods || []).map((m) => MOD_LABEL[m]);
  const main = b.code !== undefined ? keyLabel(b.code) : MOUSE_NAMES[b.button] || 'Mouse ' + b.button;
  return [...mods, main].join(' + ');
}
export const comboId = (b) => (b.code !== undefined ? 'k:' + b.code : 'm:' + b.button) + '|' + normMods(b.mods).join('+');

// conflitos: a mesma combinação ligada a ações diferentes; teclas reservadas pelo jogo/navegador
export function findConflicts(cfg) {
  const n = normalizeInput(cfg) || { keys: [], mouse: [] };
  const by = new Map();
  for (const b of [...n.keys, ...n.mouse]) { const id = comboId(b); if (!by.has(id)) by.set(id, { combo: comboLabel(b), binding: b, actions: new Set() }); by.get(id).actions.add(b.action); }
  const out = [];
  for (const v of by.values()) if (v.actions.size > 1) out.push({ type: 'duplicate', combo: v.combo, actions: [...v.actions], msg: `${v.combo} está ligado a ${v.actions.size} ações; só a primeira da lista funciona.` });
  for (const b of n.keys) if (RESERVED[b.code] && !(b.mods || []).length) out.push({ type: 'reserved', combo: comboLabel(b), actions: [b.action], msg: `${comboLabel(b)} também é usado por: ${RESERVED[b.code]}.` });
  for (const b of n.keys) if ((b.mods || []).some((m) => m === 'ctrl' || m === 'meta')) out.push({ type: 'browser', combo: comboLabel(b), actions: [b.action], msg: `${comboLabel(b)} pode ser capturado pelo navegador antes do jogo (atalhos com Ctrl/Win).` });
  for (const a of Object.keys(ACTIONS)) if (a !== 'blink' && !n.keys.some((b) => b.action === a) && !n.mouse.some((b) => b.action === a)) out.push({ type: 'unbound', combo: '', actions: [a], msg: `"${ACTIONS[a]}" está sem tecla: no teclado/mouse essa ação não poderá ser usada (os botões de toque continuam).` });
  return out;
}

// resolvedor usado pelo game.js
export function createInputResolver(cfg, { playAnim } = {}) {
  const n = normalizeInput(cfg);
  const pressedMods = (ev) => MODS.filter((m) => ev[m + 'Key']);
  // a tecla modificadora pressionada como tecla principal não conta como modificador dela mesma
  function match(list, ev, key) {
    const pressed = pressedMods(ev).filter((m) => MOD_CODES[ev.code] !== m);
    let best = null, bestScore = -1;
    for (const b of list) {
      if (key(b) === false) continue;
      const need = b.mods;
      if (!need.every((m) => pressed.includes(m))) continue;
      const extra = pressed.filter((m) => !need.includes(m));
      // modificadores a mais: só Shift é tolerado (como no original, que ignora só Ctrl/Alt/Win)
      if (extra.some((m) => m !== 'shift')) continue;
      const score = need.length * 2 + (extra.length ? 0 : 1);
      if (score > bestScore) { best = b; bestScore = score; }
    }
    return best;
  }
  const held = new Map(); // code -> ação pressionada (para soltar no keyup mesmo se o modificador já saiu)
  function run(action, repeat) {
    const a = parseAnimAction(action);
    if (!a) return action;
    if (!repeat && playAnim) playAnim(a.anim, a.dur);
    return 'handled';
  }
  const api = {
    active: !!n,
    config: n,
    down(ev) {
      if (!n) return undefined;
      const b = match(n.keys, ev, (x) => x.code === ev.code);
      if (!b) return null;
      held.set(ev.code, b.action);
      return run(b.action, ev.repeat);
    },
    up(ev) {
      if (!n) return [];
      const out = new Set();
      const h = held.get(ev.code); if (h) { out.add(h); held.delete(ev.code); }
      for (const b of n.keys) if (b.code === ev.code && ACTIONS[b.action]) out.add(b.action);
      return [...out].filter((a) => ACTIONS[a]);
    },
    mouse(ev) {
      if (!n) return undefined;
      const b = match(n.mouse, ev, (x) => x.button === ev.button);
      if (!b) return null;
      const r = run(b.action, false);
      // clique não tem "segurar": pulo vira toque único; movimento por clique não é suportado
      if (r === 'jump') return 'jumpTap';
      if (r === 'forward' || r === 'back' || r === 'left' || r === 'right') return null;
      return r;
    },
    // rótulos das dicas na tela do jogo (move/jump/blink/swing)
    hint(what) {
      if (!n) return null;
      if (what === 'move') {
        const f = ['forward', 'left', 'back', 'right'].map((a) => n.keys.find((b) => b.action === a && /^Key[A-Z]$/.test(b.code) && !b.mods.length));
        if (f.every(Boolean)) return f.map((b) => b.code.slice(3)).join('');
        const any = ['forward', 'left', 'back', 'right'].map((a) => n.keys.find((b) => b.action === a));
        return any.every(Boolean) ? any.map(comboLabel).join(' ') : null;
      }
      const b = n.keys.find((x) => x.action === what);
      return b ? comboLabel(b) : null;
    },
    describe() {
      if (!n) return null;
      const rows = [];
      for (const a of Object.keys(ACTIONS)) {
        if (a === 'blink') continue; // o teleporte saiu do jogo
        const ks = [...n.keys.filter((b) => b.action === a), ...n.mouse.filter((b) => b.action === a)].map(comboLabel);
        rows.push([ks.join(' / ') || '—', ACTIONS[a]]);
      }
      for (const b of [...n.keys, ...n.mouse]) { const p = parseAnimAction(b.action); if (p) rows.push([comboLabel(b), 'animação "' + p.anim + '"']); }
      return rows;
    },
  };
  return api;
}
