// Boot do jogo com suporte às edições do editor.
// Lê kd-data/project.json (se existir), instala os ganchos e só então carrega o game.js original.
// Sem projeto salvo o jogo roda exatamente como antes.
import { createRuntime, loadProject } from './kd-runtime.js';

const params = new URLSearchParams(location.search);
// ?kdns=test é usado pelos testes automáticos (dados isolados em /kd-data-test/)
const ns = params.get('kdns');
const root = ns && /^[a-z0-9_-]{1,32}$/i.test(ns) ? `/kd-data-${ns}/` : './kd-data/';

// ?fase=N (1 a 5): começa direto nessa fase, sem passar pela tela inicial (botão "Testar esta fase" do editor)
const start = Math.floor(Number(params.get('fase')));
if (start >= 1 && start <= 5) globalThis.__KD_START__ = start - 1;

try {
  if (params.get('kdoriginal') !== '1') {
    const saved = await loadProject(root);
    if (saved) {
      const rt = createRuntime({ project: saved.project, zones: saved.zones, editorMode: false });
      globalThis.__KD_HOOKS__ = rt.hooks;
      globalThis.__KD_RUNTIME__ = rt;
      console.info('[kd] edições carregadas:', Object.keys(saved.zones).length, 'fase(s)');
    }
  }
} catch (e) {
  console.error('[kd] falha ao carregar edições — usando o jogo original', e);
  delete globalThis.__KD_HOOKS__;
}
try { globalThis.__KD_PAD__ = (await import('./kd-pad.js')).createPad(); } catch (e) { console.error('[kd] controle pelo celular indisponível', e); }
await import('../game.js');
if (globalThis.__KD_START__ !== undefined) {
  const t = setInterval(() => {
    const b = document.getElementById('kd-menu-start'), l = document.getElementById('kd-loading');
    if (b && (!l || l.classList.contains('kd-out'))) { clearInterval(t); b.click(); }
  }, 60);
}
