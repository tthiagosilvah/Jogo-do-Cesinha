// KAYE Dream World — camada de compatibilidade entre o formato editável e o motor original.
// Usada pelo jogo (kd-bridge.js) e pelo editor (/editor/). Não depende de nada externo:
// usa o Three.js que já está dentro do game.js (recebido pelos ganchos).

import { createInputResolver } from './kd-input.js';

export const ZONE_FORMAT = 'kd-zone@1';
export const PROJECT_FORMAT = 'kd-project@1';
export const ZONE_COUNT = 5;

export const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(isNum);

// tamanho do personagem: cfg.size = [largura, altura, profundidade], multiplicadores sobre height/scale (padrão 1)
export function characterSize(cfg) {
  const s = cfg && cfg.size;
  return isVec3(s) && s.every((v) => v > 0) ? s.map((v) => Math.min(20, Math.max(0.05, v))) : [1, 1, 1];
}

export function emptyProject() {
  return { format: PROJECT_FORMAT, version: 1, zones: {}, characters: { player: null, npc: {} }, assets: [] };
}
export function emptyZoneFile(id, data) {
  return { format: ZONE_FORMAT, id, data: clone(data), env: {}, materials: {}, objects: {}, decor: {}, props: [], meta: { groups: {}, editorHidden: [] } };
}
export function normalizeZoneFile(zf, id) {
  const z = zf && typeof zf === 'object' ? zf : {};
  z.format = ZONE_FORMAT; z.id = id;
  for (const k of ['env', 'materials', 'objects', 'decor']) if (!z[k] || typeof z[k] !== 'object' || Array.isArray(z[k])) z[k] = {};
  if (!Array.isArray(z.props)) z.props = [];
  if (!z.meta || typeof z.meta !== 'object') z.meta = {};
  if (!z.meta.groups || typeof z.meta.groups !== 'object') z.meta.groups = {};
  if (!Array.isArray(z.meta.editorHidden)) z.meta.editorHidden = [];
  noTeleport(z.data, id);
  return z;
}
// O teleporte saiu do jogo. Fases salvas antes disso: tira as mensagens sobre ele, põe um apoio em cada vão que dependia dele
// (só se as duas pontas ainda estiverem no lugar original) e dá à Viviane a fala final editável. Roda uma vez (data.kdV2).
const STEPS = {
  3: [[{ id: 'kdPasso1', t: 'box', p: [10, 16, 523.6], s: [3.6, 1.4, 3.6], m: 'pillowMustard', round: 0.5 }, { ottoman: [10, 16.4, 516.7], pillowF1: [10, 15.5, 532.4] }],
    [{ id: 'kdPasso2', t: 'box', p: [9.75, -1.3, 21], s: [1.8, 1.6, 3], m: 'pillowMustard', round: 0.4 }, { pillow1: [0, -1.7, 21], pillowS1: [17.5, -1.3, 21] }],
    [{ id: 'kdPasso3', t: 'box', p: [-117.25, 13.1, 330], s: [1.8, 1.6, 3], m: 'pillowMustard', round: 0.4 }, { pillowE1: [-110, 13, 330], pillowE2: [-125, 13.2, 330] }],
    [{ id: 'kdPasso4', t: 'box', p: [3.75, 16.8, 470], s: [1.8, 1.6, 3], m: 'pillowMustard', round: 0.4 }, { cloudRest: [10, 17, 470], pillowS3: [-4, 16.8, 470] }]],
  4: [[{ id: 'kdPasso1', t: 'cyl', p: [29.2, 3.7, 41.3], r: 1.7, h: 0.6, m: 'leaf' }, { leaf3: [22.6, 3.7, 41], leaf4: [36, 3.7, 41.6] }],
    [{ id: 'kdPasso2', t: 'cyl', p: [76.6, 4.8, 49.4], r: 1.3, h: 1, m: 'saucer' }, { dock: [72.9, 4.25, 42.5], d2: [77.5, 5.1, 55] }]],
};
export const FINAL_LINE = { pt: 'Você conseguiu! Bem-vindo ao meu sonho.', en: 'You made it! Welcome to my dream.', ru: 'Ты дошёл! Добро пожаловать в мой сон.' };
export function noTeleport(data, id) {
  if (!data || typeof data !== 'object' || data.kdV2 || !STEPS[id]) return;
  data.kdV2 = 1;
  const about = (t) => !!t && /\bblink\b/i.test(t.en || '') && (!t.pt || /telep|brilho/i.test(t.pt));
  if (Array.isArray(data.hints)) data.hints = data.hints.filter((h) => !(h && (about(h.text) || about(h.keys))));
  for (const n of data.npcs || []) if (n && Array.isArray(n.say)) n.say = n.say.filter((l) => !about(l));
  const solids = Array.isArray(data.solids) ? data.solids : [], by = new Map(solids.map((s) => [String(s && s.id), s]));
  for (const [step, ends] of STEPS[id]) if (!by.has(step.id) && Object.entries(ends).every(([k, p]) => by.has(k) && isVec3(by.get(k).p) && by.get(k).p.every((v, i) => Math.abs(v - p[i]) < 0.01))) solids.push(clone(step));
  if (id === 4) for (const n of data.npcs || []) if (n && n.who === 'kareema' && !(n.say && n.say.length)) n.say = [clone(FINAL_LINE)];
}

// ---------------------------------------------------------------- validação
// Mesmas regras do validador interno do motor (DT) + identificadores únicos.
export function validSolid(t) {
  if (!t || typeof t !== 'object' || !isVec3(t.p)) return false;
  if (t.t === 'cyl') return isNum(t.r) && isNum(t.h) && t.r > 0 && t.h > 0;
  if (t.t === 'box') return isVec3(t.s) && t.s.every((v) => v > 0);
  if (t.t === 'ramp') return isVec3(t.s) && t.s.every((v) => v > 0) && ['+x', '-x', '+z', '-z'].includes(t.dir);
  return false;
}
export function validateZoneData(data, id) {
  const errors = [], warnings = [];
  if (!data || typeof data !== 'object') return { ok: false, errors: ['dados ausentes'], warnings };
  if (data.id !== id) errors.push(`id da fase deve ser ${id} (encontrado ${data.id})`);
  if (!Array.isArray(data.solids)) errors.push('solids precisa ser uma lista');
  const ids = new Set();
  (data.solids || []).forEach((s, i) => {
    if (!validSolid(s)) errors.push(`sólido #${i} (${s && s.id}) inválido`);
    if (s && ids.has(String(s.id))) errors.push(`id de sólido repetido: ${s.id}`);
    if (s) ids.add(String(s.id));
    if (s && s.move && !(isVec3(s.move.to) && s.move.period > 0)) warnings.push(`sólido ${s.id}: move inválido (será estático)`);
  });
  for (const key of ['stars', 'checkpoints']) {
    if (!Array.isArray(data[key])) { errors.push(`${key} precisa ser uma lista`); continue; }
    data[key].forEach((o, i) => { if (!o || !isVec3(o.p)) errors.push(`${key}[${i}] sem posição válida`); });
  }
  if (Array.isArray(data.checkpoints) && data.checkpoints.length === 0) errors.push('a fase precisa de ao menos 1 checkpoint');
  if (Array.isArray(data.stars) && data.stars.length > 256) errors.push('máximo de 256 estrelas por fase (limite do registro de progresso)');
  if (data.exit && !(isVec3(data.exit.p) && data.exit.r > 0)) errors.push('saída (exit) inválida');
  for (const key of ['bouncers', 'spinners', 'gates', 'water', 'hazards', 'portals', 'hints', 'npcs', 'enemies']) {
    if (data[key] !== undefined && !Array.isArray(data[key])) errors.push(`${key} precisa ser uma lista`);
  }
  if (Array.isArray(data.path)) data.path.forEach((p) => { if (!ids.has(String(p))) warnings.push(`path referencia sólido inexistente: ${p}`); });
  return { ok: errors.length === 0, errors, warnings };
}

// ---------------------------------------------------------------- utilitários 3D
export function cloneObject(src) {
  // Clone com religação de esqueletos (equivalente ao SkeletonUtils.clone, que não está no bundle).
  const out = src.clone(true);
  const srcList = [], outList = [];
  src.traverse((o) => srcList.push(o));
  out.traverse((o) => outList.push(o));
  const map = new Map();
  for (let i = 0; i < srcList.length; i++) map.set(srcList[i], outList[i]);
  for (let i = 0; i < srcList.length; i++) {
    const s = srcList[i], o = outList[i];
    if (!s.isSkinnedMesh || !s.skeleton) continue;
    const bones = s.skeleton.bones.map((b) => map.get(b) || b);
    o.bind(new s.skeleton.constructor(bones, s.skeleton.boneInverses), s.bindMatrix);
  }
  return out;
}

// Projeção em atlas 3x2 por normal dominante, no espaço do "dono" (holder). Usada na pintura 3D:
// editor e jogo geram exatamente as mesmas UVs, sem sobreposição entre faces opostas.
export function atlasGeometry(THREE, geometry, toOwner, box) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = g.attributes.position, n = pos.count;
  const uv = new Float32Array(n * 2);
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const size = box.getSize(new THREE.Vector3()), min = box.min;
  const nz = (x, i) => (size.getComponent(i) > 1e-6 ? (x - min.getComponent(i)) / size.getComponent(i) : 0.5);
  const cell = 0.98;
  for (let t = 0; t < n; t += 3) {
    a.fromBufferAttribute(pos, t).applyMatrix4(toOwner);
    b.fromBufferAttribute(pos, t + 1).applyMatrix4(toOwner);
    c.fromBufferAttribute(pos, t + 2).applyMatrix4(toOwner);
    const nrm = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    const ax = Math.abs(nrm.x), ay = Math.abs(nrm.y), az = Math.abs(nrm.z);
    let face, u0, v0;
    if (ax >= ay && ax >= az) face = nrm.x > 0 ? 0 : 1; else if (ay >= az) face = nrm.y > 0 ? 2 : 3; else face = nrm.z > 0 ? 4 : 5;
    for (let k = 0; k < 3; k++) {
      v.copy(k === 0 ? a : k === 1 ? b : c);
      if (face < 2) { u0 = nz(v.z, 2); v0 = nz(v.y, 1); if (face === 1) u0 = 1 - u0; else u0 = 1 - u0 * 1; }
      else if (face < 4) { u0 = nz(v.x, 0); v0 = nz(v.z, 2); if (face === 2) v0 = 1 - v0; }
      else { u0 = nz(v.x, 0); v0 = nz(v.y, 1); if (face === 5) u0 = 1 - u0; }
      const cx = face % 3, cy = Math.floor(face / 3);
      uv[(t + k) * 2] = (cx + 0.01 + u0 * cell) / 3;
      uv[(t + k) * 2 + 1] = (cy + 0.01 + v0 * cell) / 2;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.deleteAttribute('color');
  return g;
}

// Constrói as malhas de sobreposição da pintura para um "dono" (holder de sólido, nó de decoração ou prop).
export function buildPaintOverlay(THREE, owner, texture) {
  const meshes = [];
  owner.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(owner.matrixWorld).invert();
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  owner.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.kdPaint || o.userData.kdHelper) return;
    if (!o.geometry || !o.geometry.attributes.position) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    tmp.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    box.union(tmp);
    meshes.push(o);
  });
  if (!meshes.length || box.isEmpty()) return null;
  const group = new THREE.Group();
  group.name = 'kd-paint';
  group.userData.kdPaint = true; group.userData.kdRuntime = true; group.userData.dynamic = true;
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
  for (const m of meshes) {
    const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const g = atlasGeometry(THREE, m.geometry, rel, box);
    g.applyMatrix4(rel);
    const pm = new THREE.Mesh(g, mat);
    pm.userData.kdPaint = true; pm.userData.kdRuntime = true; pm.userData.noShadow = true;
    pm.renderOrder = 6;
    group.add(pm);
  }
  owner.add(group);
  return group;
}

// ---------------------------------------------------------------- runtime
// ---------------------------------------------------------------- transferência de pose ao vivo
// O boneco procedural do jogo (avatar) continua sendo animado pelo próprio jogo, invisível; a cada
// quadro a rotação de cada osso dele (relativa à pose de repouso) é copiada para o osso equivalente
// de um esqueleto Mixamo. As diferenças de pose de repouso (braços em T x braços abaixados) são
// compensadas alinhando a direção de cada osso. Assim estados sem clipe próprio (piscar, dano,
// emotes, sentar, montar) e NPCs sem animação usam exatamente as animações do jogo.
export const AVATAR_TO_MIXAMO = {
  hips: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head',
  shoulderL: 'LeftShoulder', upperArmL: 'LeftArm', forearmL: 'LeftForeArm', handL: 'LeftHand',
  shoulderR: 'RightShoulder', upperArmR: 'RightArm', forearmR: 'RightForeArm', handR: 'RightHand',
  thighL: 'LeftUpLeg', shinL: 'LeftLeg', footL: 'LeftFoot',
  thighR: 'RightUpLeg', shinR: 'RightLeg', footR: 'RightFoot',
};
// osso filho usado para a direção de cada osso (avatar / mixamo); sem entrada = herda o alinhamento do pai
const DIR_CHILD = {
  hips: ['spine', 'Spine'], spine: ['chest', 'Spine2'], chest: ['neck', 'Neck'], neck: ['head', 'Head'],
  shoulderL: ['upperArmL', 'LeftArm'], upperArmL: ['forearmL', 'LeftForeArm'], forearmL: ['handL', 'LeftHand'],
  shoulderR: ['upperArmR', 'RightArm'], upperArmR: ['forearmR', 'RightForeArm'], forearmR: ['handR', 'RightHand'],
  thighL: ['shinL', 'LeftLeg'], shinL: ['footL', 'LeftFoot'], thighR: ['shinR', 'RightLeg'], shinR: ['footR', 'RightFoot'],
};
const ALIGN_FROM = { handL: 'forearmL', handR: 'forearmR', footL: 'shinL', footR: 'shinR', head: null };

export function findMixamoBones(root) {
  const out = {};
  root.traverse((o) => {
    if (!o.isBone && o.type !== 'Bone' && !/hips|spine|neck|head|arm|leg|foot|hand|shoulder/i.test(o.name)) return;
    const n = o.name.replace(/^mixamorig[:_]?/i, '').replace(/^.*:/, '');
    if (!out[n]) out[n] = o;
  });
  return out;
}

export function createPoseFollower(THREE, src, dst) {
  // src: { root: Object3D do avatar, bones: {nome: Bone}, rest: {nome: Vector3 no espaço do root} }
  // dst: { root: Object3D de referência do modelo (frente = +Z como o avatar), bones: {Mixamo: Bone} }
  const pairs = [];
  const qInv = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), m1 = new THREE.Matrix4();
  const relQuat = (obj, rootInv, out) => obj.getWorldQuaternion(out).premultiply(rootInv);
  dst.root.updateWorldMatrix(true, true);
  const dstRootQ = dst.root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const dstRootM = new THREE.Matrix4().copy(dst.root.matrixWorld).invert();
  const dstPos = (b) => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(dstRootM);
  const align = {};
  for (const [a, m] of Object.entries(AVATAR_TO_MIXAMO)) {
    const sb = src.bones[a], db = dst.bones[m];
    if (!sb || !db) continue;
    let al = new THREE.Quaternion();
    const dc = DIR_CHILD[a];
    if (dc && src.rest[a] && src.rest[dc[0]] && dst.bones[dc[1]]) {
      const da = src.rest[dc[0]].clone().sub(src.rest[a]).normalize();
      const dm = dstPos(dst.bones[dc[1]]).sub(dstPos(db)).normalize();
      if (da.lengthSq() > 0.5 && dm.lengthSq() > 0.5) al.setFromUnitVectors(dm, da);
    } else if (a in ALIGN_FROM && ALIGN_FROM[a] && align[ALIGN_FROM[a]]) al = align[ALIGN_FROM[a]].clone();
    align[a] = al;
    pairs.push({ a, sb, db, rest: relQuat(db, dstRootQ, new THREE.Quaternion()), align: al, local0: db.quaternion.clone() });
  }
  // ordem hierárquica (pais primeiro) para que o mundo do pai esteja atualizado
  const depth = (o) => { let d = 0; while (o.parent) { d++; o = o.parent; } return d; };
  pairs.sort((x, y) => depth(x.db) - depth(y.db));
  const hips = pairs.find((p) => p.a === 'hips');
  const hipsRestDst = hips ? dstPos(hips.db) : null;
  const hipsRestSrc = src.rest.hips ? src.rest.hips.clone() : null;
  const hipsLocal0 = hips ? hips.db.position.clone() : null;
  // escala de deslocamento do quadril (altura do quadril do modelo / do avatar)
  const k = hipsRestDst && hipsRestSrc && Math.abs(hipsRestSrc.y) > 1e-4 ? hipsRestDst.y / hipsRestSrc.y : 1;
  const srcRootM = new THREE.Matrix4(), srcRootQ = new THREE.Quaternion();

  return {
    pairs: pairs.length,
    // weight 0..1: mistura com a pose atual (clipe) para transições suaves
    apply(weight = 1) {
      if (!pairs.length || weight <= 0) return;
      src.root.updateWorldMatrix(true, true);
      dst.root.updateWorldMatrix(true, false);
      srcRootQ.copy(src.root.getWorldQuaternion(q1)).invert();
      srcRootM.copy(src.root.matrixWorld).invert();
      const dRootQ = dst.root.getWorldQuaternion(new THREE.Quaternion());
      for (const p of pairs) {
        // delta do osso do avatar (pose de repouso = rotação identidade no espaço do root)
        relQuat(p.sb, srcRootQ, q1);
        // alvo global (espaço do root do modelo) = delta * alinhamento * repouso
        q2.copy(q1).multiply(p.align).multiply(p.rest);
        // para local: pai atual
        const par = p.db.parent;
        par.updateWorldMatrix(true, false);
        qInv.copy(par.getWorldQuaternion(new THREE.Quaternion())).invert().multiply(dRootQ);
        q2.premultiply(qInv);
        if (weight >= 1) p.db.quaternion.copy(q2); else p.db.quaternion.slerp(q2, weight);
        p.db.updateMatrixWorld(true);
      }
      if (hips && hipsRestSrc) {
        // deslocamento do quadril (agachar, quicar) no espaço do modelo
        hips.sb.getWorldPosition(v1).applyMatrix4(srcRootM).sub(hipsRestSrc).multiplyScalar(k).add(hipsRestDst);
        v2.copy(v1).applyMatrix4(dst.root.matrixWorld);
        const par = hips.db.parent; par.updateWorldMatrix(true, false);
        m1.copy(par.matrixWorld).invert(); v2.applyMatrix4(m1);
        if (weight >= 1) hips.db.position.copy(v2); else hips.db.position.lerp(v2, weight);
      }
    },
    reset() { for (const p of pairs) p.db.quaternion.copy(p.local0); if (hips) hips.db.position.copy(hipsLocal0); },
  };
}

// partes do avatar procedural (nomes dos ossos e posições de repouso a partir da skin)
export function avatarRig(THREE, avatar) {
  const obj = avatar && (avatar.object || avatar);
  if (!obj) return null;
  let mesh = null;
  obj.traverse((o) => { if (!mesh && o.isSkinnedMesh) mesh = o; });
  if (!mesh) return null;
  const sk = mesh.skeleton, bones = {}, rest = {};
  obj.updateWorldMatrix(true, true);
  const toRoot = new THREE.Matrix4().copy(obj.matrixWorld).invert().multiply(mesh.matrixWorld);
  sk.bones.forEach((b, i) => {
    bones[b.name] = b;
    const inv = sk.boneInverses[i];
    // pose de repouso: o inverso da matriz de bind do osso (só translação no avatar do jogo)
    const w = new THREE.Matrix4().copy(inv).invert();
    rest[b.name] = new THREE.Vector3().setFromMatrixPosition(w).applyMatrix4(toRoot);
  });
  return { root: obj, bones, rest, mesh };
}

// Remove o deslocamento acumulado do quadril (root motion): no jogo quem move o personagem é a física.
// Só tira a diferença entre o primeiro e o último quadro, então o balanço natural do clipe é mantido.
export function inPlaceClip(clip, hipRef = 1) {
  const c = clip.clone(); c.name = clip.name;
  for (const t of c.tracks) {
    if (!/hips?\.position$/i.test(t.name)) continue;
    const n = t.times.length; if (n < 2) continue;
    const v = t.values = t.values.slice(), t0 = t.times[0], span = t.times[n - 1] - t0 || 1;
    for (let ax = 0; ax < 3; ax++) {
      const drift = v[(n - 1) * 3 + ax] - v[ax];
      if (Math.abs(drift) < 0.05 * hipRef) continue;
      for (let i = 0; i < n; i++) v[i * 3 + ax] -= (drift * (t.times[i] - t0)) / span;
    }
  }
  return c;
}

// ---------------------------------------------------------------- fotos dos polaroids
// Os polaroids são planos quadrados que usam uma célula (126×126 px úteis) do atlas 512×256 criado pelo jogo;
// a foto ocupa 102×80 px dentro da célula. A foto nova é um plano próprio, exatamente sobre esse retângulo:
// a moldura, a fita e o material do polaroid não são alterados.
export const PHOTO_RECT = { w: 102 / 126, h: 80 / 126, y: 0.5 - 56 / 126 };
export const PHOTO_PX = [1020, 800];
// A fase "Acima das Nuvens" tem polaroids maiores, de outro atlas (256×256, 4 células de 128 px, foto de 108×86 px) e vistos
// dos dois lados. polaroidInfo devolve a janela da foto de cada tipo (frações do plano) ou null.
const PHOTO_RECT_SKY = { w: 108 / 128, h: 86 / 128, y: 0.5 - 53 / 128, both: true };
export function polaroidInfo(o) {
  if (!o || !o.isMesh || o.isInstancedMesh || !o.geometry || o.geometry.type !== 'PlaneGeometry') return null;
  const q = o.geometry.parameters, im = o.material && o.material.map && o.material.map.image, uv = o.geometry.attributes.uv;
  if (!q || q.width !== q.height || !im || !uv || uv.count !== 4) return null;
  const du = Math.abs(uv.getX(1) - uv.getX(0)), dv = Math.abs(uv.getY(0) - uv.getY(2));
  if (im.width === 512 && im.height === 256 && Math.abs(du - 126 / 512) < 0.002 && Math.abs(dv - 126 / 256) < 0.004) return { rect: PHOTO_RECT, cell: 126, inset: 0 };
  if (im.width === 256 && im.height === 256 && Math.abs(du - 0.5) < 0.002 && Math.abs(dv - 0.5) < 0.002) return { rect: PHOTO_RECT_SKY, cell: 128, inset: 0 };
  return null;
}
export const isPolaroid = (o) => !!polaroidInfo(o);
export function findPolaroid(root) { let f = null; if (root) root.traverse((o) => { if (!f && isPolaroid(o)) f = o; }); return f; }
// spec: { image, offset:[x,y] (fração da janela da foto), scale (1 = preencher), rotation (rad), bg, flip }
export function drawPhoto(ctx, w, h, img, spec = {}) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = spec.bg || '#FFFDF8'; ctx.fillRect(0, 0, w, h);
  if (!img || !(img.naturalWidth || img.width)) return;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const off = spec.offset || [0, 0], k = Math.max(w / iw, h / ih) * (spec.scale > 0 ? spec.scale : 1);
  ctx.translate(w / 2 + (off[0] || 0) * w, h / 2 - (off[1] || 0) * h);
  ctx.rotate(-(spec.rotation || 0)); // positivo = anti-horário, como no resto do editor
  ctx.scale(spec.flip ? -k : k, k);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -iw / 2, -ih / 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
const photoImages = new Map();
export function loadPhotoImage(url) {
  if (!photoImages.has(url)) photoImages.set(url, new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => { photoImages.delete(url); rej(new Error('imagem não carregou: ' + url)); }; i.src = url; }));
  return photoImages.get(url);
}
// cria/atualiza/remove a foto de um polaroid; devolve a malha da foto (ou null)
export function applyPhoto(THREE, mesh, spec, log = console.warn) {
  let ph = mesh.children.find((c) => c.userData.kdPhoto);
  if (!spec || !spec.image) { if (ph) { ph.removeFromParent(); ph.geometry.dispose(); ph.material.map.dispose(); ph.material.dispose(); } return null; }
  const RC = (polaroidInfo(mesh) || { rect: PHOTO_RECT }).rect;
  if (!ph) {
    const S = mesh.geometry.parameters.width, cv = document.createElement('canvas');
    cv.width = PHOTO_PX[0]; cv.height = PHOTO_PX[1];
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mat = new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    ph = new THREE.Mesh(new THREE.PlaneGeometry(RC.w * S, RC.h * S), mat);
    ph.position.set(0, RC.y * S, 0.004);
    if (RC.both) { const bk = new THREE.Mesh(ph.geometry, mat); bk.rotation.y = Math.PI; bk.position.z = -0.008; Object.assign(bk.userData, { kdPhoto: true, kdRuntime: true, dynamic: true, noShadow: true }); ph.add(bk); }
    Object.assign(ph.userData, { kdPhoto: true, kdRuntime: true, dynamic: true, noShadow: true });
    ph.receiveShadow = mesh.receiveShadow;
    mesh.add(ph);
    mesh.userData.dynamic = true; // não funde a moldura com a parede: a foto é filha dela
    drawPhoto(cv.getContext('2d'), cv.width, cv.height, null, spec);
  }
  const cv = ph.material.map.image, seq = ph.userData.kdSeq = (ph.userData.kdSeq || 0) + 1;
  loadPhotoImage(spec.image).then((img) => { if (seq !== ph.userData.kdSeq) return; drawPhoto(cv.getContext('2d'), cv.width, cv.height, img, spec); ph.material.map.needsUpdate = true; }).catch((e) => log(e.message));
  return ph;
}

// ---------------------------------------------------------------- letreiros de neon e cubos de letra
const SIGN_FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
// desenho igual ao do jogo (núcleo branco, contorno da cor); a letra diminui para o texto inteiro caber
export function drawSign(cv, spec) {
  const r = cv.getContext('2d'), W = cv.width, H = cv.height, text = [...String(spec.text ?? '')], vert = !!spec.vertical, color = spec.color || '#FF5FD2';
  r.setTransform(1, 0, 0, 1, 0, 0); r.globalAlpha = 1; r.clearRect(0, 0, W, H); r.textAlign = 'center'; r.textBaseline = 'middle';
  const U = (vert ? W : H) / 128; // o original foi desenhado com 128 px no lado menor
  let size = (vert ? 104 : 100) * U;
  if (vert) { const step = H / Math.max(1, text.length); size = Math.min(size, step * 0.84); }
  r.font = `800 ${size}px ${SIGN_FONT}`;
  const widest = vert ? Math.max(1, ...text.map((c) => r.measureText(c).width)) : Math.max(1, r.measureText(text.join('')).width);
  const room = vert ? W * 0.86 : W - 40 * U;
  if (widest > room) { size *= room / widest; r.font = `800 ${size}px ${SIGN_FONT}`; }
  const pass = (blur, fill) => {
    r.shadowColor = color; r.shadowBlur = blur * U; r.fillStyle = fill;
    if (vert) { const step = H / Math.max(1, text.length); text.forEach((c, i) => r.fillText(c, W / 2, step * (i + 0.5) + 4 * U)); } else r.fillText(text.join(''), W / 2, H / 2 + 6 * U);
  };
  pass(26, color); pass(10, color); pass(0, '#FFFFFF'); r.globalAlpha = 0.55; pass(0, color); r.globalAlpha = 1; r.shadowBlur = 0;
}
export function signOf(root) { let f = null; if (root) root.traverse((o) => { const m = o.isMesh && !Array.isArray(o.material) && o.material.map, s = m && m.userData && m.userData.kdSign; if (!f && s) f = { mesh: o, sign: o.userData.kdSign0 || s }; }); return f; }
// spec: { text, color, glow }. O material continua o mesmo (é ele que o jogo acende e pisca): só a textura troca
export function applySign(THREE, root, spec) {
  const f = signOf(root); if (!f) return false;
  const o = f.mesh, base = f.sign; o.userData.kdSign0 = base;
  const want = { text: spec && spec.text !== undefined ? spec.text : base.text, color: (spec && spec.color) || base.color, vertical: base.vertical };
  if (!o.userData.kdSignMap) {
    if (!spec) return true;
    const cv = document.createElement('canvas'); cv.width = base.vertical ? 256 : 1024; cv.height = base.vertical ? 1024 : 256;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.userData.kdSign = base;
    o.userData.kdSignMap = tex; o.material.map = tex; o.material.needsUpdate = true;
  }
  o.userData.kdSignColor = want.color; const tex = o.userData.kdSignMap; drawSign(tex.image, want); tex.needsUpdate = true;
  return true;
}
const LETTER_DEFAULT = { lD: ['D', '#FF5FD2'], lR: ['R', '#5FF3FF'], lE: ['E', '#FF5FD2'], lA: ['A', '#5FF3FF'], lM: ['M', '#FF5FD2'] };
export const letterDefault = (solid) => (solid && solid.m === 'letter' && LETTER_DEFAULT[solid.id] ? { char: LETTER_DEFAULT[solid.id][0], color: LETTER_DEFAULT[solid.id][1] } : null);
export function drawLetter(cv, spec) {
  const e = cv.getContext('2d'), k = cv.width / 128, c = spec.color || '#FF5FD2', ch = String(spec.char ?? '').slice(0, 3);
  e.setTransform(k, 0, 0, k, 0, 0); e.globalAlpha = 1; e.clearRect(0, 0, 128, 128);
  e.lineWidth = 6; e.strokeStyle = c; e.shadowColor = c; e.shadowBlur = 12 * k; e.strokeRect(9, 9, 110, 110);
  e.textAlign = 'center'; e.textBaseline = 'middle'; let s = 92; e.font = `800 ${s}px ${SIGN_FONT}`;
  const w = e.measureText(ch).width; if (w > 92) { s *= 92 / w; e.font = `800 ${s}px ${SIGN_FONT}`; }
  e.fillStyle = c; e.fillText(ch, 64, 70); e.shadowBlur = 0; e.fillStyle = '#FFFFFF'; e.globalAlpha = 0.75; e.fillText(ch, 64, 70); e.globalAlpha = 1;
}
// troca a letra de um cubo: as faces usam uma fatia (1/5) da textura comum das cinco letras
function applyLetter(THREE, root, spec, def) {
  root.traverse((o) => {
    const im = o.isMesh && o.material && !Array.isArray(o.material) && o.material.map && o.material.map.image;
    if (!im || im.width !== 640 || im.height !== 128) return;
    const g = o.geometry = o.geometry.clone(), uv = g.attributes.uv; let lo = 1;
    for (let i = 0; i < uv.count; i++) lo = Math.min(lo, uv.getX(i));
    const cell = Math.round(lo * 5); for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 5 - cell);
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; drawLetter(cv, { char: spec.char !== undefined ? spec.char : def.char, color: spec.color || def.color });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    o.material = o.material.clone(); o.material.map = tex; if (isNum(spec.glow)) o.material.color.setScalar(Math.max(0, spec.glow));
  });
}
// ---------------------------------------------------------------- brilho (lâmpadas, LEDs, telas)
// glow: { color (vazio = cores do próprio objeto), intensity, part (nome do material), light (ilumina em volta), power, distance }
export const GLOW_DEFAULT = { color: '', intensity: 2, part: '', light: true, power: 10, distance: 8 };
export function glowParts(root) { const s = new Set(); if (root) root.traverse((o) => { if (o.isMesh && !o.userData.kdPaint && !o.userData.kdHelper) for (const m of [].concat(o.material)) if (m && m.name) s.add(m.name); }); return [...s]; }
export function glowLight(THREE, glow, position) {
  const g = { ...GLOW_DEFAULT, ...glow };
  if (!g.light || !(g.power > 0)) return null;
  const l = new THREE.PointLight(g.color || '#FFE3B0', g.power, Math.max(0.1, g.distance), 2);
  l.userData.kdRuntime = true; l.userData.kdGlowLight = true; l.userData.dynamic = true;
  if (position) l.position.copy(position);
  return l;
}
export function applyGlow(THREE, root, glow, { light = true } = {}) {
  if (!glow || !root) return;
  const g = { ...GLOW_DEFAULT, ...glow }, k = Math.max(0, g.intensity), cache = new Map();
  const one = (m) => {
    if (!m || (g.part && m.name !== g.part)) return m;
    if (!cache.has(m)) {
      const c = m.clone();
      if (c.emissive) {
        const own = !!c.emissiveMap || m.emissive.r + m.emissive.g + m.emissive.b > 0.001;
        if (g.color) { c.emissive.set(g.color); if (!c.emissiveMap && c.map) c.emissiveMap = c.map; } // a cor escolhida, com o desenho do objeto
        else if (!own) { if (c.map) { c.emissive.set('#ffffff'); c.emissiveMap = c.map; } else c.emissive.copy(c.color || new THREE.Color('#ffffff')); }
        c.emissiveIntensity = k;
      } else if (c.color) { if (g.color) c.color.set(g.color); c.color.multiplyScalar(k); c.toneMapped = true; }
      c.needsUpdate = true; cache.set(m, c);
    }
    return cache.get(m);
  };
  const box = new THREE.Box3(), tmp = new THREE.Box3(); root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (!o.isMesh || o.userData.kdPaint || o.userData.kdHelper || o.userData.kdPhoto) return;
    const before = o.material; o.material = Array.isArray(before) ? before.map(one) : one(before);
    if (light && o.geometry && [].concat(before).some((m, i) => m !== [].concat(o.material)[i])) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); }
  });
  if (light && !box.isEmpty()) { const l = glowLight(THREE, g, root.worldToLocal(box.getCenter(new THREE.Vector3()))); if (l) root.add(l); }
}
// ---------------------------------------------------------------- animação de modelos importados
// prop.anim: ausente = toca a primeira animação do arquivo; { off:true } = parado; { clip:'*' } = todas juntas
export function pickClips(gltf, anim) {
  const list = (gltf && gltf.animations) || [];
  if (!list.length || (anim && anim.off) || anim === null) return [];
  if (anim && anim.clip === '*') return list;
  const named = anim && anim.clip && list.find((c) => c.name === anim.clip);
  if (named) return [named];
  return [list.find((c) => c.duration > 0.05 && !/t[-_ ]?pose|bind/i.test(c.name)) || list[0]];
}

export function createRuntime(opts = {}) {
  const S = {
    project: opts.project || emptyProject(),
    zones: {},                       // id -> zone file normalizado
    editorMode: !!opts.editorMode,
    originals: null,                 // cópia intocada dos dados originais (lr)
    engine: null, THREE: null,
    texCache: new Map(), pending: new Set(), warm: new Set(), playerReady: null, lights: [], lightZone: null, lightNext: 0,
    log: opts.log || ((...a) => console.warn('[kd]', ...a)),
    onZoneBuilt: opts.onZoneBuilt || null,
    mixers: new Set(),
    playerRig: null,
  };
  for (const [k, v] of Object.entries(opts.zones || {})) S.zones[k] = normalizeZoneFile(v, Number(k));

  const zf = (i) => S.zones[i] || null;

  // ---- controles: project.input -> globalThis.__KD_INPUT__ (lido pelo teclado/mouse do game.js, patch KD-INPUT)
  function applyInput() {
    const cfg = S.project && S.project.input;
    const r = createInputResolver(cfg, { playAnim: (n, d) => globalThis.__KD_ANIM__ && globalThis.__KD_ANIM__.play(n, d) });
    globalThis.__KD_INPUT__ = r;
    S.input = r;
    if (!S.editorMode && typeof document !== 'undefined') updateMenuControls();
    return r;
  }
  // lista "Controles" do menu principal (patch KD-GAME-MODS): mostra as teclas configuradas
  function updateMenuControls() {
    const rows = S.input && S.input.describe();
    if (!rows) return;
    const fill = (box) => {
      const ul = box.querySelector('ul'); if (!ul || ul.dataset.kdInput === '1') return;
      const tpl = ul.querySelector('li');
      if (!tpl) return;
      const keep = [...ul.querySelectorAll('li')].filter((li) => /Clique|Arrastar|Roda|Esc|Celular/.test(li.textContent));
      ul.textContent = '';
      for (const [k, v] of rows) { const li = tpl.cloneNode(true); li.children[0].textContent = k; li.children[1].textContent = v; ul.append(li); }
      for (const li of keep) ul.append(li);
      ul.dataset.kdInput = '1';
    };
    const now = document.getElementById('kd-menu-controls');
    if (now) fill(now);
    if (S.menuObs) return;
    S.menuObs = new MutationObserver(() => { const b = document.getElementById('kd-menu-controls'); if (b) fill(b); });
    const start = () => S.menuObs.observe(document.body, { childList: true, subtree: true });
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }
  applyInput();

  // ---- texturas (assíncronas: o material é criado já e recebe o mapa quando carregar)
  function texture(THREE, spec) {
    if (!spec) return null;
    const url = typeof spec === 'string' ? spec : spec.url;
    if (!url) return null;
    const key = url + '|' + JSON.stringify(typeof spec === 'string' ? {} : { r: spec.repeat, o: spec.offset, a: spec.rotation, c: spec.color === false });
    let t = S.texCache.get(key);
    if (t) return t;
    t = new THREE.Texture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (spec.color !== false) t.colorSpace = THREE.SRGBColorSpace;
    if (Array.isArray(spec.repeat)) t.repeat.set(spec.repeat[0] || 1, spec.repeat[1] || 1);
    if (Array.isArray(spec.offset)) t.offset.set(spec.offset[0] || 0, spec.offset[1] || 0);
    if (isNum(spec.rotation)) { t.rotation = spec.rotation; t.center.set(0.5, 0.5); }
    t.anisotropy = 4;
    const job = new Promise((done) => {
      const img = new Image();
      img.onload = async () => { try { t.image = S.editorMode ? img : await smallImage(img, isNum(spec.max) ? spec.max : 2048, true); t.needsUpdate = true; } catch (e) { t.image = img; t.needsUpdate = true; } done(); };
      img.onerror = () => { S.log('textura não carregou', url); done(); };
      img.src = url;
    });
    S.pending.add(job); job.then(() => S.pending.delete(job));
    S.texCache.set(key, t);
    return t;
  }

  // ---- desempenho
  // imagem no tamanho em que é usada, decodificada fora do quadro (o arquivo original não muda). canvas: mantém o flipY
  async function smallImage(img, max, canvas) {
    const w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h, 1));
    if (typeof createImageBitmap !== 'function' || !w || !h) return img;
    const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    const b = await createImageBitmap(img, k < 1 ? { ...o, resizeWidth: W, resizeHeight: H, resizeQuality: 'high' } : o);
    if (!canvas) return b;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').drawImage(b, 0, 0); b.close();
    return cv;
  }
  // texturas 4096 dos modelos importados: até 2048 na cor e 1024 nos mapas de relevo/brilho (metade em arquivos com muitas)
  async function shrinkModel(g, url) {
    if (!g || !g.scene || !/\/kd-data/.test(url)) return g;
    const use = new Map();
    g.scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (t && t.isTexture && t.image && t.source) { const c = k === 'map' || k === 'emissiveMap'; const u = use.get(t.source) || { c: false, t: new Set() }; u.c = u.c || c; u.t.add(t); use.set(t.source, u); } } });
    const many = use.size > 10 ? 0.5 : 1;
    await Promise.all([...use].map(async ([src, u]) => {
      const img = src.data; if (!img || !(img.width > 0) || (typeof HTMLImageElement !== 'undefined' && !(img instanceof HTMLImageElement) && !(typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap))) return;
      if ([...u.t].some((t) => t.flipY)) return;
      try { src.data = await smallImage(img, (u.c ? 2048 : 1024) * many, false); src.needsUpdate = true; } catch (e) { S.log('textura não reduzida', url, e); }
    }));
    return g;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrame = () => Promise.race([new Promise((r) => requestAnimationFrame(r)), wait(120)]);
  // antes de mostrar a fase: espera modelos e imagens, envia as texturas aos poucos e desenha um quadro completo (monta os
  // shaders e as malhas de tudo, até do que ainda está escondido). A tela está coberta: as travadas ficam aqui, não no jogo.
  async function readyZone(zone, id) {
    const e = S.engine; if (!e || S.editorMode) return;
    await Promise.race([Promise.all([S.playerReady, ...S.pending]), wait(15000)]);
    const key = id + '|' + e.post.tier; if (S.warm.has(key)) return; S.warm.add(key);
    await nextFrame(); await nextFrame(); // personagens dos checkpoints entram no primeiro quadro da fase
    const tex = new Set(), undo = [];
    const roots = [zone.group, e.player.holder];
    for (const r of roots) r.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (t && t.isTexture && t.image && !t.isRenderTargetTexture && t.version > 0) tex.add(t); } });
    let t0 = performance.now();
    for (const t of tex) { try { e.renderer.initTexture(t); } catch (x) { S.log('envio de textura', x); } if (performance.now() - t0 > 10) { await wait(0); t0 = performance.now(); } }
    const set = (o, k, v) => { if (o[k] !== v) { const old = o[k]; undo.push(() => { o[k] = old; }); o[k] = v; } };
    const avatar = e.player.avatar && e.player.avatar.object;
    const full = () => {
      set(e.player.holder, 'visible', true);
      for (const r of roots) r.traverse((o) => { if (o === avatar) return; if (o.isMesh || o.isPoints || o.isSprite) set(o, 'frustumCulled', false); if (o.userData.kdAppear || o.name === 'kd-mao' || o.userData.kdFx) set(o, 'visible', true); });
    };
    const back = () => { while (undo.length) undo.pop()(); };
    try {
      full(); e.post.compile(); back();
      const end = performance.now() + 8000; // compilação em paralelo: espera sem travar
      while (performance.now() < end && e.renderer.info.programs.some((p) => p.isReady && !p.isReady())) await wait(30);
      const p = e.player.state; full(); e.post.render(0, p.x, p.y, p.z);
    } finally { back(); }
    await nextFrame();
  }
  // qualidade automática: lembra por 3 dias até onde este computador aguenta, em vez de começar alto e cair a cada partida
  const TIERS = ['low', 'mid', 'high', 'ultra'], TIER_KEY = 'kd_tier_cap';
  function tierCap(k) {
    try { const c = JSON.parse(localStorage.getItem(TIER_KEY)); if (c && Date.now() - c.t < 3 * 864e5 && TIERS.indexOf(c.v) >= 0 && TIERS.indexOf(c.v) < TIERS.indexOf(k)) return c.v; } catch {}
    return k;
  }
  function tierDown(v) { if (document.hidden || !document.hasFocus()) return; try { localStorage.setItem(TIER_KEY, JSON.stringify({ v: v === 'low' ? 'mid' : v, t: Date.now() })); } catch {} }

  // ---- luz do cenário nos personagens: cada personagem recebe até 4 fontes próximas (letreiros, lâmpadas, lava, portais, anel do
  // checkpoint, brilhos do editor), um contorno da cor do céu/sol e o escurecimento de contato nos pés. É calculada no
  // shader do próprio personagem: não cria luzes novas na cena. cfg.sceneLight: false desliga; número = força
  const LN = 4; let WHITE = null;
  function lightSources() {
    const e = S.engine, z = e && e.current && e.current(); if (!z) return [];
    if (S.lightZone === z && performance.now() < S.lightNext) return S.lights;
    S.lightZone = z; S.lightNext = performance.now() + 4000; // as poucas que se movem são relidas de tempos em tempos
    const THREE = S.THREE, out = [], d = z.data || {}, add = (a, b, color, r, p) => out.push({ a: new THREE.Vector3().fromArray(a), b: new THREE.Vector3().fromArray(b || a), c: new THREE.Color(color), r, p });
    const up = (p, y) => [p[0], p[1] + y, p[2]];
    for (const c of d.checkpoints || []) add(up(c.p, 0.12), null, '#FFC55A', 2.6, 0.55);
    if (d.exit) add(up(d.exit.p, 1.1), null, '#FFE2A8', 6, 0.7);
    for (const p of d.portals || []) add(p.p, null, p.color || '#9AD8FF', 5.5, 0.9);
    if (d.id === 2) for (const h of d.hazards || []) if (h.min && h.max) add([h.min[0], h.max[1], h.min[2]], h.max, '#FF6A1E', 13, 1.2); // lava: superfície inteira
    const ob = (zf(d.id) || {}).objects || {};
    for (const s of [...(d.solids || []), ...(d.bouncers || [])]) {
      if (s.m === 'lantern' || s.m === 'lamp') add(s.p, null, '#FFC987', 6, 0.85);
      const l = letterDefault(s); if (l) add(s.p, null, ((ob['s:' + s.id] || {}).letter || {}).color || l.color, 8, 0.8);
    }
    const v = new THREE.Vector3(), sc = new THREE.Vector3(), box = new THREE.Box3();
    z.group.updateMatrixWorld(true);
    z.group.traverse((o) => {
      if (o.userData.kdGlowLight) { o.getWorldPosition(v); add(v.toArray(), null, o.color, o.distance || 8, Math.min(2, o.intensity / 10)); }
      else if (o.isSprite && o.visible && o.material.blending === THREE.AdditiveBlending) { o.getWorldPosition(v); o.getWorldScale(sc); if (sc.x > 0.5 && sc.x < 14) add(v.toArray(), null, o.material.color, Math.min(9, 2 + sc.x * 1.3), 0.6 * Math.min(1, o.material.opacity + 0.2)); }
      else if (o.isMesh && !Array.isArray(o.material) && o.material.map && o.material.map.userData.kdSign) { const sg = (o.userData.kdSignMap && o.userData.kdSignColor) || o.material.map.userData.kdSign.color; box.setFromObject(o); add(box.min.toArray(), box.max.toArray(), sg || '#FF5FD2', 11, 0.9); }
    });
    // lâmpadas, lanternas e estrelas repetidas (malhas instanciadas sem sombreado = brilham sozinhas)
    const im = new THREE.Matrix4();
    z.group.traverse((o) => {
      const m = o.material; if (!o.isInstancedMesh || !m || Array.isArray(m) || !m.isMeshBasicMaterial || o.count > 150 || !o.visible || (m.transparent && m.opacity < 0.6)) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const bs = o.geometry.boundingSphere, cm = m.color, sat = Math.max(cm.r, cm.g, cm.b); if (sat < 0.25) return;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); im.premultiply(o.matrixWorld); const r = bs.radius * im.getMaxScaleOnAxis(); if (r < 0.12 || r > 1.6) continue; v.copy(bs.center).applyMatrix4(im); const c = o.instanceColor ? new THREE.Color().fromBufferAttribute(o.instanceColor, i).multiply(cm) : cm; add(v.toArray(), null, c, 2.2 + r * 4, 0.35 + Math.min(0.35, r * 0.5)); }
    });
    for (const l of out) { const m = Math.max(l.c.r, l.c.g, l.c.b); if (m > 1) l.c.multiplyScalar(1 / m); }
    return (S.lights = out);
  }
  function createCharLight(THREE, root, cfg, anchor) {
    if (cfg.sceneLight === false) return null;
    const power = isNum(cfg.sceneLight) ? Math.max(0, cfg.sceneLight) : 1;
    const u = {
      kdLA: { value: Array.from({ length: LN }, () => new THREE.Vector3()) }, kdLB: { value: Array.from({ length: LN }, () => new THREE.Vector3()) },
      kdLC: { value: Array.from({ length: LN }, () => new THREE.Vector4(0, 0, 0, 1)) }, kdRim: { value: new THREE.Color(0, 0, 0) }, kdFill: { value: new THREE.Color(0, 0, 0) }, kdFeet: { value: new THREE.Vector2(0, 0) },
    }, done = new Map();
    const lit = (m) => {
      if (!m || m.transparent || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) || m.userData.kdLit) return m;
      if (done.has(m)) return done.get(m);
      const own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey'), prev = own ? m.onBeforeCompile : null, key = own ? m.customProgramCacheKey() : '', c = own ? m : m.clone();
      c.userData = { ...c.userData, kdLit: true };
      c.onBeforeCompile = (sh, r) => {
        if (prev) prev.call(c, sh, r);
        Object.assign(sh.uniforms, u);
        sh.vertexShader = 'varying vec3 vKdW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vKdW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = `varying vec3 vKdW;\nuniform vec3 kdLA[${LN}];\nuniform vec3 kdLB[${LN}];\nuniform vec4 kdLC[${LN}];\nuniform vec3 kdRim;\nuniform vec3 kdFill;\nuniform vec2 kdFeet;\n` + sh.fragmentShader.replace('#include <opaque_fragment>', `{
            vec3 kN = normalize((vec4(normal, 0.0) * viewMatrix).xyz), kV = normalize(cameraPosition - vKdW), kL = kdFill * (0.7 + 0.3 * kN.y) * (0.75 + 0.25 * dot(kN, kV));
            for (int i = 0; i < ${LN}; i++) {
              vec3 q = clamp(vKdW, kdLA[i], kdLB[i]) - vKdW; float d = length(q), a = max(0.0, 1.0 - d / kdLC[i].w);
              float w = clamp(dot(kN, q / max(d, 0.001)) * 0.6 + 0.4, 0.0, 1.0);
              kL += kdLC[i].rgb * a * a * w * w;
            }
            float kF = pow(1.0 - clamp(dot(kN, kV), 0.0, 1.0), 3.0);
            outgoingLight *= mix(1.0, mix(0.66, 1.0, smoothstep(0.0, 0.38, vKdW.y - kdFeet.x)), kdFeet.y);
            outgoingLight += diffuseColor.rgb * kL + kdRim * kF * (0.4 + 0.6 * clamp(kN.y * 0.5 + 0.5, 0.0, 1.0)) * (diffuseColor.rgb * 0.75 + 0.06);
          }
          #include <opaque_fragment>`);
      };
      c.customProgramCacheKey = () => key + '|kd-luz-2'; c.needsUpdate = true;
      done.set(m, c); return c;
    };
    root.traverse((o) => { if (o.isMesh && !o.userData.kdHelper) { o.castShadow = o.receiveShadow = true; o.material = Array.isArray(o.material) ? o.material.map(lit) : lit(o.material); } });
    if (!done.size) return null;
    const c = new THREE.Vector3(), q = new THREE.Vector3(), feet = new THREE.Vector3(), tmp = new THREE.Color();
    return {
      uniforms: u,
      step(dt, grounded) {
        anchor.getWorldPosition(feet); c.copy(feet); c.y += 0.9;
        const best = lightSources().map((l) => { const d = q.copy(c).clamp(l.a, l.b).distanceTo(c); return [d < l.r ? l.p * (1 - d / l.r) ** 2 : 0, l]; }).filter((x) => x[0] > 0.002).sort((x, y) => y[0] - x[0]);
        // as que sobram entram e saem pela mais fraca, com a força que passa do limite: sem saltos
        const floor = best.length > LN ? best[LN][0] : 0;
        for (let i = 0; i < LN; i++) {
          const b = best[i]; if (!b) { u.kdLC.value[i].set(0, 0, 0, 1); continue; }
          const l = b[1], k = l.p * 1.5 * power * (b[0] - floor) / b[0];
          u.kdLA.value[i].copy(l.a); u.kdLB.value[i].copy(l.b); u.kdLC.value[i].set(l.c.r * k, l.c.g * k, l.c.b * k, l.r);
        }
        const env = S.engine && S.engine.env;
        if (env && env.hemi && env.sun) { tmp.copy(env.sun.color).multiplyScalar(Math.min(1.2, env.sun.intensity * 0.35)); u.kdRim.value.copy(env.hemi.color).multiplyScalar(Math.min(0.9, env.hemi.intensity * 0.3)).add(tmp).multiplyScalar(0.6 * power); }
        if (env && env.hemi && env.sun) { // cena escura (noite, caverna): preenchimento para o rosto não sumir
          const lum = (x) => x.r * 0.3 + x.g * 0.59 + x.b * 0.11, L = lum(env.hemi.color) * env.hemi.intensity + lum(env.sun.color) * env.sun.intensity * 0.5;
          u.kdFill.value.copy(env.hemi.color).lerp(WHITE || (WHITE = new THREE.Color('#FFF3E6')), 0.55).multiplyScalar(Math.min(0.42, Math.max(0, 1.7 - L) * 0.36) * power);
        }
        u.kdFeet.value.x = feet.y; u.kdFeet.value.y += ((grounded ? 1 : 0) - u.kdFeet.value.y) * Math.min(1, (dt || 0.016) * 10);
      },
    };
  }
  // sombra de contato suave dos NPCs quando a qualidade não tem sombras de verdade (o jogador já tem a dele)
  let blobTex = null;
  function npcBlob(THREE, owner) {
    if (!blobTex) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(30,16,40,.62)'); g.addColorStop(0.5, 'rgba(30,16,40,.32)'); g.addColorStop(1, 'rgba(30,16,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); blobTex = new THREE.CanvasTexture(cv); blobTex.colorSpace = THREE.SRGBColorSpace; }
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    b.rotation.x = -Math.PI / 2; b.position.y = 0.025; Object.assign(b.userData, { kdRuntime: true, kdKeep: true, kdHelper: true, noShadow: true, noAO: true, dynamic: true });
    owner.add(b); return b;
  }

  // ---- materiais
  const TYPES = { lambert: 'MeshLambertMaterial', phong: 'MeshPhongMaterial', standard: 'MeshStandardMaterial', basic: 'MeshBasicMaterial' };
  function buildMaterial(THREE, base, spec) {
    if (!spec || typeof spec !== 'object') return base;
    let m;
    const type = spec.type && TYPES[spec.type] ? spec.type : 'keep';
    if (type === 'keep' && base && base.isMaterial) m = base.clone();
    else {
      const Ctor = THREE[TYPES[type === 'keep' ? 'lambert' : type]];
      m = new Ctor();
      if (base && base.isMaterial) {
        if (base.color && m.color) m.color.copy(base.color);
        m.vertexColors = !!base.vertexColors; m.side = base.side;
        if ('flatShading' in base && 'flatShading' in m) m.flatShading = base.flatShading;
        if (base.map && 'map' in m) m.map = base.map;
        m.transparent = base.transparent; m.opacity = base.opacity;
      }
    }
    if (typeof spec.color === 'string' && m.color) m.color.set(spec.color);
    if (typeof spec.emissive === 'string' && m.emissive) m.emissive.set(spec.emissive);
    if (isNum(spec.emissiveIntensity) && 'emissiveIntensity' in m) m.emissiveIntensity = spec.emissiveIntensity;
    if (isNum(spec.roughness) && 'roughness' in m) m.roughness = spec.roughness;
    if (isNum(spec.metalness) && 'metalness' in m) m.metalness = spec.metalness;
    if (isNum(spec.shininess) && 'shininess' in m) m.shininess = spec.shininess;
    if (isNum(spec.opacity)) { m.opacity = spec.opacity; m.transparent = spec.opacity < 1 || !!spec.transparent; if (m.transparent) m.depthWrite = spec.opacity > 0.95; }
    if (spec.vertexColors === false) m.vertexColors = false;
    if (spec.doubleSide) m.side = THREE.DoubleSide;
    if (spec.map && 'map' in m) { m.map = texture(THREE, spec.map); if (spec.map.tint !== true && m.color && typeof spec.color !== 'string') m.color.set('#ffffff'); m.vertexColors = false; }
    if (spec.normalMap && 'normalMap' in m) { m.normalMap = texture(THREE, { ...spec.normalMap, color: false }); const s = isNum(spec.normalMap.scale) ? spec.normalMap.scale : 1; m.normalScale = new THREE.Vector2(s, s); }
    if (spec.heightMap && 'bumpMap' in m) { m.bumpMap = texture(THREE, { ...spec.heightMap, color: false }); m.bumpScale = isNum(spec.heightMap.scale) ? spec.heightMap.scale : 1; }
    if (spec.roughnessMap && 'roughnessMap' in m) m.roughnessMap = texture(THREE, { ...spec.roughnessMap, color: false });
    m.userData = { ...(m.userData || {}), kdMat: true };
    m.needsUpdate = true;
    return m;
  }
  function applyMaterialTo(THREE, root, spec, cache = new Map()) {
    if (!spec) return;
    root.traverse((o) => {
      if (!o.isMesh || o.userData.kdPaint || o.userData.kdHelper) return;
      const one = (mat) => { if (!cache.has(mat)) cache.set(mat, buildMaterial(THREE, mat, spec)); return cache.get(mat); };
      o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
    });
  }

  // ---- malha padrão de um sólido (equivalente visual ao construtor interno)
  function rampGeometry(THREE, dir) {
    const g = new THREE.BufferGeometry();
    // cunha unitária subindo para +z; girada conforme a direção
    const P = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5]];
    const F = [[0, 2, 1], [0, 3, 2], [0, 1, 5], [0, 5, 4], [3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5]];
    const pos = [];
    for (const f of F) for (const i of f) pos.push(...P[i]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const rot = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[dir] || 0;
    if (rot) g.rotateY(rot);
    return g;
  }
  function defaultMesh(THREE, kit, solid, mat) {
    if (solid.t === 'cyl') { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 28), mat); m.scale.set(solid.r, solid.h, solid.r); return m; }
    if (solid.t === 'ramp') { const m = new THREE.Mesh(rampGeometry(THREE, solid.dir), mat); m.scale.set(solid.s[0], solid.s[1], solid.s[2]); return m; }
    if (isNum(solid.round) && solid.round > 0.01 && kit.RoundedBoxGeometry) {
      const r = Math.min(solid.round, solid.s[0] / 2, solid.s[1] / 2, solid.s[2] / 2);
      return new THREE.Mesh(new kit.RoundedBoxGeometry(solid.s[0], solid.s[1], solid.s[2], 2, r), mat);
    }
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); m.scale.set(solid.s[0], solid.s[1], solid.s[2]); return m;
  }
  function solidSize(s) { return s.t === 'cyl' ? [s.r * 2, s.h, s.r * 2] : s.s.slice(); }

  // ---- modelos
  function fitModel(THREE, gltf, target, opts = {}) {
    const src = gltf && (gltf.scene || gltf.scenes && gltf.scenes[0]);
    if (!src) return null;
    const inner = cloneObject(src);
    const rot = opts.rotation || [0, 0, 0];
    inner.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    const pivot = new THREE.Group(); pivot.add(inner);
    const wrap = new THREE.Group(); wrap.add(pivot);
    wrap.userData.kdRuntime = true; wrap.userData.kdModel = opts.asset || true; wrap.userData.dynamic = true;
    pivot.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(pivot, true);
    const size = bb.getSize(new THREE.Vector3()), center = bb.getCenter(new THREE.Vector3());
    const mode = opts.fit || 'stretch';
    let sx = 1, sy = 1, sz = 1;
    if (target && mode !== 'none' && size.x > 1e-6 && size.y > 1e-6 && size.z > 1e-6) {
      if (mode === 'stretch') { sx = target[0] / size.x; sy = target[1] / size.y; sz = target[2] / size.z; }
      else { const u = Math.min(target[0] / size.x, target[1] / size.y, target[2] / size.z); sx = sy = sz = u; }
    }
    const mul = opts.scale || [1, 1, 1];
    sx *= mul[0] || 1; sy *= mul[1] || 1; sz *= mul[2] || 1;
    if (mode === 'none') {
      const pv = opts.pivot || [0, 0, 0];
      pivot.position.set(-(pv[0] || 0), -(pv[1] || 0), -(pv[2] || 0));
    } else {
      pivot.position.copy(center).multiplyScalar(-1);
      if (opts.align === 'bottom' && target) wrap.position.y = -target[1] / 2 + (size.y * sy) / 2;
    }
    wrap.scale.set(sx, sy, sz);
    const off = opts.offset || [0, 0, 0];
    wrap.position.x += off[0] || 0; wrap.position.y += off[1] || 0; wrap.position.z += off[2] || 0;
    if (isNum(opts.rotY)) wrap.rotation.y = opts.rotY;
    wrap.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = !o.isSkinnedMesh; } });
    if (opts.material) applyMaterialTo(THREE, wrap, opts.material);
    return wrap;
  }
  function playAnim(THREE, obj, gltf, anim, onUpdate) {
    const clips = pickClips(gltf, anim);
    if (!clips.length) return null;
    const mixer = new THREE.AnimationMixer(obj);
    for (const c of clips) mixer.clipAction(c).play();
    mixer.timeScale = anim && isNum(anim.speed) ? anim.speed : 1;
    mixer.update(0);
    if (onUpdate) onUpdate((dt) => mixer.update(Math.min(0.1, Math.max(0, dt || 0))));
    return mixer;
  }

  // ---- assets que a fase precisa (pré-carregados pelo próprio motor antes de montar a fase)
  function zoneAssetUrls(i) {
    const z = zf(i), out = new Set();
    const add = (u) => { if (typeof u === 'string' && /\.(glb|gltf)([?#].*)?$/i.test(u)) out.add(u); };
    if (z) {
      for (const o of Object.values(z.objects)) if (o && o.model) add(o.model.asset);
      for (const d of Object.values(z.decor)) {
        if (!d) continue;
        if (d.model) add(d.model.asset);
        for (const ins of Object.values(d.instances || {})) if (ins && ins.model) add(ins.model.asset);
      }
      for (const p of z.props) if (p && p.kind === 'model') add(p.asset);
    }
    // personagens valem para todas as fases (mesmo sem edições salvas na fase)
    // (só os NPCs que existem nesta fase; o Bob aparece nos checkpoints de todas as fases menos a primeira)
    const ch = S.project.characters || {};
    if (!S.editorMode && ch.player && ch.player.model && ch.player.active !== false) { add(ch.player.model); for (const h of ch.player.handProps || []) if (h && !h.off) add(h.asset); }
    const data = (z && z.data) || (S.originals && S.originals[i]) || null;
    const present = new Set(((data && data.npcs) || []).map((n) => n && n.who));
    if (i !== 0) present.add('bob');
    for (const [who, c] of Object.entries(ch.npc || {})) if (c && c.model && (!data || present.has(who))) add(c.model);
    return out;
  }

  // ---- caminho determinístico dos nós de decoração
  function walkDecor(root, fn) {
    const rec = (node, path) => {
      node.children.forEach((ch, i) => {
        if (ch.userData.kdRuntime) return;
        const p = path ? path + '/' + i : String(i);
        fn(ch, p);
        rec(ch, p);
      });
    };
    rec(root, '');
  }
  const r1 = (x) => Math.round(x * 10) / 10;
  function decorSig(THREE, node) {
    const v = new THREE.Vector3();
    node.getWorldPosition(v);
    const t = node.isInstancedMesh ? 'I' + node.count : node.isMesh ? 'M' : 'G' + node.children.length;
    return t + '@' + r1(v.x) + ',' + r1(v.y) + ',' + r1(v.z);
  }

  // ---- aplicação pós-decoração
  function applyZone(i, ctx, zoneGroup) {
    const THREE = ctx.THREE, kit = ctx.kit, assets = ctx.assets || {};
    let z = zf(i);
    const report = { decorApplied: 0, decorSkipped: [], slots: 0, props: 0, npcs: 0, missingAssets: [] };
    const getModel = (url) => { const g = url && assets['kd:' + url]; if (!g && url) report.missingAssets.push(url); return g || null; };
    const decorRoot = ctx.group;
    decorRoot.updateMatrixWorld(true);
    // identificadores da decoração
    const decorNodes = new Map();
    walkDecor(decorRoot, (node, path) => { node.userData.kdDecor = path; node.userData.kdSig0 = decorSig(THREE, node); node.userData.kdKind = node.userData.kdKind || 'decor'; decorNodes.set(path, node); });
    S.lastDecor = decorNodes;
    // fase sem edições salvas: nada de objetos/decoração, mas os personagens substituídos valem igual
    if (!z) z = emptyZoneFile(i, null);
    const propsRoot = new THREE.Group();
    propsRoot.name = 'kd-props'; propsRoot.userData.kdRuntime = true; propsRoot.userData.dynamic = true;
    zoneGroup.add(propsRoot);

    // sólidos: slots de modelo, pintura
    zoneGroup.traverse((o) => {
      const id = o.userData.kdSlot;
      if (!id) return;
      const sid = id.slice(2), ov = z.objects[id] || z.objects[sid];
      const solid = (ctx.data.solids || []).find((s) => String(s.id) === sid) || (ctx.data.bouncers || []).find((s) => String(s.id) === sid);
      const g = ov && ov.model && getModel(ov.model.asset);
      if (!g || !solid) return;
      const size = solid.t ? solidSize(solid) : solid.s;
      const m = fitModel(THREE, g, size, { ...ov.model, material: ov.material });
      if (m) { o.add(m); playAnim(THREE, m, g, ov.model.anim, ctx.onUpdate); applyGlow(THREE, o, ov.glow); report.slots++; }
    });

    // decoração
    for (const [path, d] of Object.entries(z.decor)) {
      if (!d) continue;
      const node = decorNodes.get(path);
      if (!node) { report.decorSkipped.push(path + ' (não existe)'); continue; }
      if (d.sig && d.sig !== decorSig(THREE, node)) { report.decorSkipped.push(path + ' (assinatura diferente)'); continue; }
      if (d.transform) {
        const t = d.transform;
        if (isVec3(t.p)) node.position.fromArray(t.p);
        if (isVec3(t.r)) node.rotation.set(t.r[0], t.r[1], t.r[2]);
        if (isVec3(t.s)) node.scale.fromArray(t.s);
        node.updateMatrixWorld(true);
      }
      if (d.material) applyMaterialTo(THREE, node, d.material);
      if (d.photo) { const pm = findPolaroid(node); if (pm) applyPhoto(THREE, pm, d.photo, S.log); else S.log('foto: ' + path + ' não é um polaroid'); }
      if (d.sign && !applySign(THREE, node, d.sign)) S.log('letreiro: ' + path + ' não é um letreiro');
      if (d.glow && !d.model) applyGlow(THREE, node, d.glow);
      if (d.hidden) node.visible = false;
      if (d.model) {
        const g = getModel(d.model.asset);
        if (g) {
          node.updateMatrixWorld(true);
          const bb = new THREE.Box3().setFromObject(node);
          const holder = new THREE.Group();
          holder.userData.kdRuntime = true; holder.userData.kdReplaceOf = path;
          if (!bb.isEmpty()) bb.getCenter(holder.position);
          const size = bb.isEmpty() ? null : bb.getSize(new THREE.Vector3()).toArray();
          const m = fitModel(THREE, g, size, d.model);
          if (m) { holder.add(m); propsRoot.add(holder); playAnim(THREE, m, g, d.model.anim, ctx.onUpdate); applyGlow(THREE, holder, d.glow); }
          node.visible = false;
        }
      }
      if (d.instances && node.isInstancedMesh) {
        const mtx = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
        const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        for (const [k, ins] of Object.entries(d.instances)) {
          const idx = Number(k);
          if (!ins || !(idx >= 0 && idx < node.count)) continue;
          node.getMatrixAt(idx, mtx);
          if (ins.model) {
            const g = getModel(ins.model.asset);
            if (g) {
              const world = new THREE.Matrix4().multiplyMatrices(node.matrixWorld, mtx);
              if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
              world.decompose(p, q, s);
              const gs = node.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(s);
              const gc = node.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(world);
              const holder = new THREE.Group();
              holder.userData.kdRuntime = true; holder.userData.kdReplaceOf = path + '#' + idx;
              holder.position.copy(gc);
              holder.quaternion.copy(q);
              const m = fitModel(THREE, g, [Math.abs(gs.x), Math.abs(gs.y), Math.abs(gs.z)], ins.model);
              if (m) { holder.add(m); propsRoot.add(holder); playAnim(THREE, m, g, ins.model.anim, ctx.onUpdate); }
            }
          }
          if (ins.hidden || ins.model) node.setMatrixAt(idx, zero);
          else if (ins.matrix && ins.matrix.length === 16) node.setMatrixAt(idx, mtx.fromArray(ins.matrix));
        }
        node.instanceMatrix.needsUpdate = true;
        if (node.computeBoundingSphere) node.computeBoundingSphere();
      }
      report.decorApplied++;
    }

    // props adicionados (modelos, decalques/imagens, primitivas)
    for (const p of z.props) {
      const obj = buildProp(THREE, kit, p, getModel, ctx.onUpdate, decorNodes);
      if (obj) { propsRoot.add(obj); report.props++; }
    }

    // luz dos sólidos que brilham (a malha já saiu acesa do meshFor; aqui só a luz em volta)
    for (const s of [...(ctx.data.solids || []), ...(ctx.data.bouncers || [])]) {
      const ov = z.objects[(s.t ? 's:' : 'b:') + s.id];
      if (!ov || !ov.glow || ov.model || ov.visualHidden) continue;
      const l = glowLight(THREE, ov.glow); if (!l) continue;
      let at = null; zoneGroup.traverse((o) => { if (!at && String(o.userData.kdId) === String(s.id) && (o.userData.kdKind === 'solid' || o.userData.kdKind === 'bouncer')) at = o; });
      if (at) at.add(l); else { l.position.fromArray(s.p); propsRoot.add(l); }
    }

    // pintura 3D
    const paintTargets = [];
    zoneGroup.traverse((o) => {
      const uid = o.userData.kdKind === 'solid' && o.userData.kdId ? 's:' + o.userData.kdId : o.userData.kdDecor !== undefined && o.userData.kdKind === 'decor' ? 'd:' + o.userData.kdDecor : null;
      if (!uid) return;
      const ov = uid[0] === 's' ? z.objects[uid] : z.decor[uid.slice(2)];
      if (ov && ov.paint && ov.paint.texture) paintTargets.push([o, ov.paint.texture]);
    });
    for (const [o, url] of paintTargets) buildPaintOverlay(THREE, o, texture(THREE, { url }));

    // personagens (NPCs) substituídos
    const npcCfg = (S.project.characters && S.project.characters.npc) || {};
    const replaceNpcs = () => {
      zoneGroup.traverse((o) => { const c = o.userData.kdNpc && npcCfg[o.userData.kdNpc]; if (c && !c.model && c.size) sizeNpc(o, characterSize(c)); });
      const npcs = [];
      zoneGroup.traverse((o) => { if (o.userData.kdNpc && !o.userData.kdCharacterApi && !o.userData.kdCharacterFailed && npcCfg[o.userData.kdNpc] && npcCfg[o.userData.kdNpc].model) npcs.push(o); });
      for (const o of npcs) {
        if (attachCharacter(THREE, o, npcCfg[o.userData.kdNpc], getModel, ctx.onUpdate, { npc: true, state: npcStates(THREE, o, npcCfg[o.userData.kdNpc]) })) report.npcs++;
        else o.userData.kdCharacterFailed = true;
      }
    };
    replaceNpcs();
    const appearing = () => zoneGroup.traverse((o) => { if (o.userData.kdNpc && !o.userData.kdAppear) { const a = appearCfg(o.userData.kdNpc, npcCfg[o.userData.kdNpc]); if (a) o.userData.kdAppear = npcAppear(THREE, o, a, ctx.onUpdate); } });
    // NPCs criados depois da decoração (o Bob dos checkpoints): troca no primeiro quadro da fase
    if (ctx.onUpdate) {
      let done = false;
      ctx.onUpdate(() => { if (!done) { done = true; replaceNpcs(); if (!S.editorMode) appearing(); } });
    }
    return report;
  }

  function buildProp(THREE, kit, p, getModel, onUpdate, decorNodes) {
    if (!p || typeof p !== 'object') return null;
    let obj = null;
    if (p.kind === 'decorClone') {
      // cópia de um objeto procedural da decoração (duplicar decoração)
      const node = decorNodes && decorNodes.get(p.src);
      if (!node || (p.sig && p.sig !== (node.userData.kdSig0 || decorSig(THREE, node)))) { S.log('cópia de decoração sem origem compatível:', p.src); return null; }
      obj = new THREE.Group();
      let c;
      if (node.isInstancedMesh && isNum(p.instance)) c = new THREE.Mesh(node.geometry, node.material);
      else { c = node.clone(true); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); c.visible = true; }
      c.traverse((o) => { delete o.userData.kdDecor; delete o.userData.kdKind; });
      // a cópia de um polaroid tem a própria foto (a do original não é compartilhada)
      const oldPh = []; c.traverse((o) => { if (o.userData.kdPhoto) oldPh.push(o); });
      for (const o of oldPh) o.removeFromParent();
      if (p.photo) { const pm = findPolaroid(c); if (pm) applyPhoto(THREE, pm, p.photo, S.log); }
      obj.add(c);
      if (p.sign) { c.traverse((o) => { if (o.isMesh && o.material.map && o.material.map.userData.kdSign) { o.material = o.material.clone(); delete o.userData.kdSignMap; } }); applySign(THREE, c, p.sign); }
      if (p.material) applyMaterialTo(THREE, obj, p.material);
    } else if (p.kind === 'model') {
      const g = getModel(p.asset);
      if (!g) return null;
      obj = new THREE.Group();
      const m = fitModel(THREE, g, null, { fit: 'none', pivot: p.pivot, material: p.material, asset: p.asset });
      if (!m) return null;
      obj.add(m);
      playAnim(THREE, m, g, p.anim, onUpdate);
    } else if (p.kind === 'decal') {
      const mat = new THREE.MeshLambertMaterial({ map: texture(THREE, { url: p.image }), transparent: true, alphaTest: 0.02, opacity: isNum(p.opacity) ? p.opacity : 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: p.doubleSide ? THREE.DoubleSide : THREE.FrontSide, depthWrite: false });
      if (p.unlit) { mat.dispose(); }
      const m2 = p.unlit ? new THREE.MeshBasicMaterial({ map: texture(THREE, { url: p.image }), transparent: true, alphaTest: 0.02, opacity: isNum(p.opacity) ? p.opacity : 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: p.doubleSide ? THREE.DoubleSide : THREE.FrontSide, depthWrite: false, toneMapped: false }) : mat;
      obj = new THREE.Group();
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m2);
      plane.renderOrder = 7;
      obj.add(plane);
      if (p.board) {
        const bm = buildMaterial(THREE, new THREE.MeshLambertMaterial({ color: p.board.color || '#FFF6E9' }), p.board.material);
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.06, p.board.depth || 0.08), bm);
        back.position.z = -(p.board.depth || 0.08) / 2 - 0.005;
        obj.add(back);
      }
    } else if (['box', 'cyl', 'sphere', 'plane'].includes(p.kind)) {
      const geo = p.kind === 'box' ? new THREE.BoxGeometry(1, 1, 1) : p.kind === 'cyl' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 28) : p.kind === 'sphere' ? new THREE.SphereGeometry(0.5, 24, 16) : new THREE.PlaneGeometry(1, 1);
      const base = new THREE.MeshLambertMaterial({ color: '#FFF6E9' });
      obj = new THREE.Group();
      obj.add(new THREE.Mesh(geo, buildMaterial(THREE, base, p.material || {})));
    } else return null;
    obj.name = p.name || p.id;
    obj.userData.kdKind = 'prop'; obj.userData.kdProp = String(p.id); obj.userData.dynamic = true;
    if (isVec3(p.p)) obj.position.fromArray(p.p);
    if (isVec3(p.r)) obj.rotation.set(p.r[0], p.r[1], p.r[2]);
    if (isVec3(p.s)) obj.scale.fromArray(p.s);
    if (p.glow) applyGlow(THREE, obj, p.glow);
    if (p.hidden) obj.visible = false;
    if (p.paint && p.paint.texture) buildPaintOverlay(THREE, obj, texture(THREE, { url: p.paint.texture }));
    return obj;
  }

  // ---- personagens: troca de modelo preservando o objeto (posição, comportamento, falas)
  // modelo de personagem: escala por altura (metros) e pés no chão, além de escala/pivô/offset manuais
  function characterModel(THREE, g, cfg) {
    const m = fitModel(THREE, g, null, { fit: 'none', pivot: cfg.pivot, scale: cfg.scale ? [cfg.scale, cfg.scale, cfg.scale] : undefined, offset: cfg.offset, rotY: cfg.rotY, material: cfg.material, asset: cfg.model });
    if (!m) return null;
    if (isNum(cfg.height) && cfg.height > 0 || cfg.ground) {
      // cfg.fitClip: mede altura e chão na pose desse clipe (modelos cuja pose de repouso não é "em pé")
      const fc = cfg.fitClip && (g.animations || []).find((c) => c.name === cfg.fitClip), saved = [];
      if (fc) {
        m.traverse((o) => saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
        saved.shift(); // o próprio m é o que está sendo ajustado
        new THREE.AnimationMixer(m).clipAction(fc).play().getMixer().update(0);
      }
      m.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(m, true);
      const h = bb.max.y - bb.min.y;
      if (!bb.isEmpty() && h > 1e-6) {
        if (isNum(cfg.height) && cfg.height > 0) m.scale.multiplyScalar(cfg.height / h);
        if (cfg.ground) {
          m.updateMatrixWorld(true);
          const b2 = new THREE.Box3().setFromObject(m, true);
          m.position.y += ((cfg.offset && cfg.offset[1]) || 0) - b2.min.y;
        }
      }
      for (const [o, p, q, s] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); }
    }
    m.userData.kdCharacter = true;
    const off = (cfg.offset && cfg.offset[1]) || 0;
    m.userData.kdFit = { s: m.scale.clone(), off, lift: m.position.y - off };
    sizeModel(m, characterSize(cfg));
    return m;
  }
  // aplica largura/altura/profundidade a partir do tamanho base; os pés continuam no chão
  function sizeModel(m, size) {
    const f = m.userData.kdFit;
    m.scale.set(f.s.x * size[0], f.s.y * size[1], f.s.z * size[2]);
    m.position.y = f.off + f.lift * size[1];
  }
  // tamanho de um NPC na cena. Visual original (sem GLB): escala o objeto todo, com largura = profundidade,
  // porque o boneco gira por dentro para olhar o jogador e entortaria com medidas diferentes
  function sizeNpc(obj, size) {
    const a = obj.userData.kdCharacterApi;
    if (a) a.setSize(size); else obj.scale.set(size[0], size[1], size[0]);
  }

  // ---- piscar: modelos com olhos pintados na textura trazem em extras.kdBlink o contorno de cada olho (pose de
  // repouso) e a cor da pele; o shader desenha a pálpebra descendo. cfg.blink: {off, min, max} em segundos.
  const BLINK_CLOSE = 0.08, BLINK_HOLD = 0.05, BLINK_OPEN = 0.13;
  function createBlinker(THREE, root, cfg) {
    const amount = { value: 0 };
    let found = 0;
    root.traverse((o) => {
      const info = o.isMesh && (o.userData.kdBlink || (o.geometry.userData && o.geometry.userData.kdBlink));
      if (!info || !Array.isArray(info.eyes) || info.eyes.length !== 2 || Array.isArray(o.material)) return;
      found++;
      const E = info.eyes, u = {
        kdBlink: amount,
        kdEye: { value: E.map((e) => new THREE.Vector4(e.c[0], e.c[1], e.rx, 0)) },
        kdEyeH: { value: E.map((e) => new THREE.Vector2(e.up, e.down)) },
        kdSkinT: { value: E.map((e) => new THREE.Vector3(...e.top)) },
        kdSkinB: { value: E.map((e) => new THREE.Vector3(...e.bottom)) },
      };
      const m = o.material = o.material.clone();
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = 'varying vec3 vKdP;\nvarying vec3 vKdN;\nuniform vec4 kdEye[2];\n' + sh.vertexShader.replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
          vKdP = position;
          { vec4 e = position.x < 0.5 * (kdEye[0].x + kdEye[1].x) ? kdEye[0] : kdEye[1];
            vec3 kn = normalize(vec3(clamp((position.xy - e.xy) / e.z, -1.5, 1.5) * vec2(0.35, 0.3), 1.0));
            #ifdef USE_SKINNING
              kn = (skinMatrix * vec4(kn, 0.0)).xyz;
            #endif
            vKdN = normalMatrix * kn; }`);
        sh.fragmentShader = 'varying vec3 vKdP;\nvarying vec3 vKdN;\nuniform float kdBlink;\nuniform vec4 kdEye[2];\nuniform vec2 kdEyeH[2];\nuniform vec3 kdSkinT[2];\nuniform vec3 kdSkinB[2];\n' + sh.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
          float kdLid = 0.0;
          if (kdBlink > 0.001 && vKdP.z > 0.0) for (int i = 0; i < 2; i++) {
            vec2 d = vKdP.xy - kdEye[i].xy; float rx = kdEye[i].z, x = d.x / rx;
            float bow = max(0.0, 1.0 - x * x);
            float up = kdEyeH[i].x * pow(bow, 0.75), low = -kdEyeH[i].y * bow;
            float edge = mix(up, low, kdBlink);
            float top = up + 0.0075 * sqrt(bow) + 0.001;
            float side = 1.0 - smoothstep(0.98, 1.18, abs(x));
            float a = side * (1.0 - smoothstep(top - 0.0055, top, d.y)) * smoothstep(edge - 0.0006, edge + 0.0006, d.y);
            a *= smoothstep(0.0, 0.12, kdBlink);
            float g = clamp((d.y - low) / max(0.001, top - low), 0.0, 1.0);
            vec3 skin = mix(kdSkinB[i], kdSkinT[i], g);
            float lash = (1.0 - smoothstep(0.0006, 0.0017, abs(d.y - edge))) * (1.0 - smoothstep(0.9, 1.08, abs(x))) * smoothstep(0.0, 0.12, kdBlink);
            float crease = (1.0 - smoothstep(0.0, 0.0016, abs(d.y - up * 0.8 - 0.001))) * bow * 0.08;
            vec3 c = skin * (1.0 - crease) * mix(0.93, 0.8, smoothstep(0.35, 1.0, g));
            diffuseColor.rgb = mix(diffuseColor.rgb, c * diffuse, a);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.008, 0.007), lash * 0.9);
            kdLid = max(kdLid, a);
          }`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (kdLid > 0.0) normal = normalize(mix(normal, normalize(vKdN), kdLid));`);
      };
      m.customProgramCacheKey = () => 'kd-blink-1';
      m.needsUpdate = true;
    });
    if (!found) return null;
    const c = cfg.blink || {};
    const min = Math.max(0.3, isNum(c.min) ? c.min : 2), max = Math.max(min, isNum(c.max) ? c.max : 5.5);
    const wait = () => min + Math.random() * (max - min);
    let left = wait(), t = -1, forced = null;
    return {
      amount, get eyes() { return found; },
      now() { t = 0; },
      force(v) { forced = v; if (isNum(v)) amount.value = v; }, // v 0..1 fixa a pálpebra; null volta ao automático
      step(dt) {
        if (forced !== null) return;
        if (t < 0) { if (c.off) { amount.value = 0; return; } left -= dt; if (left > 0) return; t = 0; } else t += dt;
        const open = t - BLINK_CLOSE - BLINK_HOLD, s = (v) => v * v * (3 - 2 * v);
        if (open >= BLINK_OPEN) { amount.value = 0; t = -1; left = Math.random() < 0.15 ? 0.12 : wait(); return; } // às vezes pisca duas vezes
        amount.value = open > 0 ? 1 - s(open / BLINK_OPEN) : s(Math.min(1, t / BLINK_CLOSE));
      },
    };
  }

  // cfg: model, height/ground/scale/pivot/offset/rotY, anims {estado: clipe}, follow:'avatar' (estados sem
  // clipe copiam ao vivo a pose do boneco original), attach:'pivot' (NPC: dentro do pivô que gira para o
  // jogador), faceLoops [clipes de rosto sempre tocando], once [clipes que tocam uma vez], clipSpeed {clipe: x}
  function attachCharacter(THREE, owner, cfg, getModel, onUpdate, opts = {}) {
    const g = getModel(cfg.model);
    if (!g) return false;
    const first = owner.children.find((c) => !c.isMesh && !c.userData.kdRuntime);
    const host = cfg.attach === 'pivot' && first ? first : owner;
    const m = characterModel(THREE, g, cfg);
    if (!m) return false;
    host.add(m);
    m.updateMatrixWorld(true);
    const blinker = createBlinker(THREE, m, cfg);
    // pose de repouso do modelo (antes de qualquer clipe), para criar o seguidor de pose quando preciso
    const restPose = [];
    m.traverse((o) => { if (o.isBone) restPose.push([o, o.quaternion.clone(), o.position.clone()]); });
    let mixer = null, current = null;
    const clips = new Map((g.animations || []).map((c) => [c.name, c]));
    const extra = cfg.extraAnimations || [];
    if (extra.length) for (const e of extra) { const a = getModel(e.asset); if (a) for (const c of a.animations || []) if (!clips.has(c.name)) clips.set(c.name, retargetClip(c, cfg.boneMap)); }
    // cfg.inPlace: clipes sem deslocamento próprio (o jogo já move o personagem)
    if (cfg.inPlace) { const hip = findMixamoBones(m).Hips, ref = hip ? hip.position.length() || 1 : 1; for (const [n, c] of clips) clips.set(n, inPlaceClip(c, ref)); }
    // os clipes de rosto mandam nas próprias trilhas: sem isso o mixer faria a média com os outros clipes
    const face = new Set((cfg.faceLoops || []).filter((f) => clips.has(f))), faceTracks = new Set();
    for (const f of face) for (const t of clips.get(f).tracks) faceTracks.add(t.name);
    if (faceTracks.size) for (const [n, c] of clips) if (!face.has(n) && c.tracks.some((t) => faceTracks.has(t.name))) { const c2 = c.clone(); c2.tracks = c2.tracks.filter((t) => !faceTracks.has(t.name)); clips.set(n, c2); }
    const once = new Set(cfg.once || []), clipSpeed = cfg.clipSpeed || {};
    const ensureMixer = () => (mixer = mixer || new THREE.AnimationMixer(m));
    // transição: cfg.crossfade (s, padrão 0.18) ou cfg.stateFade[estado] para entrar nesse estado
    const fadeFor = (state) => { const f = cfg.stateFade && cfg.stateFade[state]; return isNum(f) && f >= 0 ? f : isNum(cfg.crossfade) && cfg.crossfade >= 0 ? cfg.crossfade : 0.18; };
    let fadeNext = null, startNext = 0;
    const play = (name) => {
      if (!name || name === current || !clips.has(name)) return;
      ensureMixer();
      const next = mixer.clipAction(clips.get(name));
      const prev = current && mixer.existingAction(clips.get(current));
      next.reset();
      next.setLoop(once.has(name) ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = once.has(name);
      next.timeScale = isNum(clipSpeed[name]) ? clipSpeed[name] : 1;
      if (startNext > 0) next.time = Math.min(startNext, Math.max(0, clips.get(name).duration - 0.01));
      next.play();
      const fd = fadeNext !== null ? fadeNext : fadeFor(null);
      if (prev) { if (fd > 0) prev.crossFadeTo(next, fd, false); else prev.stop(); }
      current = name;
    };
    // objetos na mão (cfg.handProps): aparecem só nos estados pedidos (ex.: travesseiro no golpe)
    const hand = opts.handModels && opts.handModels.length ? handProps(THREE, m, host, opts.handModels) : null;
    const light = createCharLight(THREE, m, cfg, owner), blob = opts.npc ? npcBlob(THREE, owner) : null;
    let shownState = 'idle';
    // seguidor de pose (boneco original -> esqueleto do modelo)
    let follower = null, fw = 0, fwTarget = 0, followTried = false;
    const avatarObj = () => {
      if (opts.avatar) return opts.avatar();
      let a = null; host.traverse((o) => { if (!a && o.name === 'avatar' && o !== m) a = o; });
      return a;
    };
    const ensureFollower = () => {
      if (follower || cfg.follow !== 'avatar') return follower;
      const av = avatarObj();
      if (!av) return null;
      const rig = avatarRig(THREE, av);
      if (!rig) { if (!followTried) S.log('personagem ' + (cfg.name || cfg.model) + ': boneco original sem esqueleto'); followTried = true; return null; }
      const saved = restPose.map(([b]) => [b, b.quaternion.clone(), b.position.clone()]);
      for (const [b, q, p] of restPose) { b.quaternion.copy(q); b.position.copy(p); }
      follower = evenScale(() => createPoseFollower(THREE, rig, { root: host, bones: findMixamoBones(m) }));
      for (const [b, q, p] of saved) { b.quaternion.copy(q); b.position.copy(p); }
      if (!follower.pairs) { S.log('personagem ' + (cfg.name || cfg.model) + ': esqueleto sem ossos Mixamo reconhecidos'); follower = null; }
      return follower;
    };
    const anims = cfg.anims || {};
    for (const f of cfg.faceLoops || []) if (clips.has(f)) { ensureMixer().clipAction(clips.get(f)).play(); }
    // cfg.hold {estado: s}: ação curta (golpe, dano) continua até esse tempo mesmo que o estado do jogo acabe
    // antes; só o visual — a lógica do jogo não muda. cfg.stateStart {estado: s}: ponto do clipe onde começa.
    const PASSIVE = new Set(['near', 'idle', 'run', 'jump', 'fall', 'swim', 'swimIdle']);
    let clock = 0, heldState = null, heldUntil = 0, lastState = null;
    const holdState = (state) => {
      const h = cfg.hold && cfg.hold[state];
      if (isNum(h) && h > 0) { if (lastState !== state) heldUntil = clock + h; heldState = state; }
      lastState = state;
      return heldState && PASSIVE.has(state) && clock < heldUntil ? heldState : state;
    };
    // cfg.clipLift {clipe: m}: ajuste de altura por clipe (ex.: nado, em que o quadril do clipe fica no chão)
    let baseY = m.position.y, sizeY = characterSize(cfg)[1], lift = 0;
    const setSize = (size) => { sizeModel(m, size); baseY = m.position.y; sizeY = size[1]; m.position.y += lift; };
    // a cópia de pose mede rotações no mundo: durante ela o modelo fica com escala igual nos três eixos
    const evenScale = (fn) => { const s = m.scale.clone(); if (Math.abs(s.x - s.y) + Math.abs(s.z - s.y) < 1e-6) return fn(); m.scale.setScalar(s.y); const r = fn(); m.scale.copy(s); m.updateMatrixWorld(true); return r; };
    const setState = (state) => {
      state = shownState = holdState(state);
      if (state === 'swimIdle' && !anims.swimIdle) state = 'swim';
      fadeNext = fadeFor(state);
      startNext = (cfg.stateStart && cfg.stateStart[state]) || 0;
      const want = anims[state];
      if (want && clips.has(want)) {
        // volta da pose copiada para o mesmo clipe de uma vez só (ex.: acenar de novo): recomeça
        if (want === current && once.has(want) && fwTarget === 1) mixer.existingAction(clips.get(want)).reset().play();
        play(want); fwTarget = 0; return;
      }
      if (cfg.follow === 'avatar' && ensureFollower()) { fwTarget = 1; return; }
      play(anims.idle || (clips.size && !cfg.follow ? [...clips.keys()].find((n) => !(cfg.faceLoops || []).includes(n)) : null));
      fwTarget = 0;
    };
    setState('idle');
    const hide = () => { for (const ch of host.children) if (ch !== m && !ch.userData.kdKeep) ch.visible = false; };
    hide();
    const step = (dt) => {
      dt = Math.min(0.1, Math.max(0, dt || 0));
      clock += dt;
      if (cfg.hideOriginal !== false) hide();
      if (opts.state) setState(opts.state());
      if (mixer) mixer.update(dt * (cfg.speed || 1));
      fw += Math.sign(fwTarget - fw) * Math.min(Math.abs(fwTarget - fw), dt / 0.15);
      if (cfg.clipLift) { const want = (1 - fw) * sizeY * ((current && cfg.clipLift[current]) || 0); lift += (want - lift) * Math.min(1, dt * 10); m.position.y = baseY + lift; }
      if (follower && fw > 0.001) evenScale(() => follower.apply(fw));
      if (light) light.step(dt, opts.grounded ? opts.grounded() : true);
      if (blob) blob.visible = !(S.engine && S.engine.post && S.engine.post.realShadows);
      if (hand) hand.step(dt, shownState);
      if (opts.after) opts.after(dt, shownState, m, fw);
      if (blinker) blinker.step(dt);
    };
    if (onUpdate) onUpdate(step);
    const api = { play, setState, step, setSize, blinker, hand, light, get state() { return shownState; }, clips: [...clips.keys()], model: m, get following() { return fw; }, get current() { return current; }, get action() { return mixer && current ? mixer.existingAction(clips.get(current)) : null; } };
    owner.userData.kdCharacterApi = api;
    return api;
  }
  // item: { model (gltf), bone, states, size (maior lado, fração da altura do personagem), offset, rotation (rad), no osso }
  function handProps(THREE, m, host, list) {
    const bones = findMixamoBones(m), items = [];
    host.updateWorldMatrix(true, true);
    const bb = new THREE.Box3().setFromObject(m, true), tall = (bb.max.y - bb.min.y) / Math.max(1e-6, host.getWorldScale(new THREE.Vector3()).y) || 1;
    for (const it of list) {
      const b = bones[it.bone || 'RightHand']; if (!b || !it.model) continue;
      const inner = fitModel(THREE, it.model, [1, 1, 1], { fit: 'uniform', asset: it.asset }); if (!inner) continue;
      // o osso tem a escala do esqueleto: desfaz para que 1 = 1 metro no espaço do personagem
      const rel = new THREE.Matrix4().copy(host.matrixWorld).invert().multiply(b.matrixWorld), k = 1 / Math.cbrt(Math.abs(rel.determinant()) || 1);
      const g = new THREE.Group(); g.name = 'kd-mao'; g.userData.kdRuntime = true; g.userData.kdKeep = true; g.add(inner); b.add(g); g.visible = false;
      const size = (it.size || 0.4) * tall, o = it.offset || [0, 0, 0], r = it.rotation || [0, 0, 0];
      const item = { g, full: size * k, on: 0, states: new Set(it.states || ['attack']) };
      if (it.grip === 'corner') item.swing = cornerGrip(THREE, host, bones, b, g, inner, size);
      if (!item.swing) { g.position.set(o[0] * size * k, o[1] * size * k, o[2] * size * k); g.rotation.set(r[0], r[1], r[2]); }
      items.push(item);
    }
    return {
      items, force: null,
      step(dt, state) {
        for (const i of items) {
          const want = this.force === true || i.states.has(state) ? 1 : 0, was = i.on;
          i.on += Math.sign(want - i.on) * Math.min(Math.abs(want - i.on), dt / (want ? 0.09 : 0.14));
          i.g.visible = i.on > 0.01; i.g.scale.setScalar(Math.max(0.001, i.on) * i.full);
          if (i.swing && i.g.visible) i.swing(dt, was <= 0.01);
        }
      },
    };
  }
  // objeto macio seguro por uma das pontas (grip:'corner'): a ponta fica dentro da mão e o resto acompanha o movimento com um
  // pequeno atraso, sempre do lado de fora do corpo (tronco, cabeça e pernas são tratados como uma coluna que ele não atravessa)
  function cornerGrip(THREE, host, B, hand, g, inner, size) {
    const V = () => new THREE.Vector3(), mid = B.RightHandMiddle1 || B.RightHandIndex1; if (!mid || !B.Hips || !B.Head) return null;
    // ponta do travesseiro: no plano dele (eixo mais fino = espessura), o vértice mais longe do centro numa diagonal
    g.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), pts = [], v = V(), bb = new THREE.Box3();
    inner.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position, st = Math.max(1, Math.floor(p.count / 6000)); for (let i = 0; i < p.count; i += st) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); pts.push(v.clone()); bb.expandByPoint(v); } });
    if (!pts.length) return null;
    const sz = bb.getSize(V()), cen = bb.getCenter(V()), ax = ['x', 'y', 'z'].sort((a, b) => sz[a] - sz[b]), [t, a, b] = ax;
    let best = null;
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const sc = (p) => i * (p[a] - cen[a]) / sz[a] + j * (p[b] - cen[b]) / sz[b], top = Math.max(...pts.map(sc)), near = pts.filter((p) => sc(p) > top - 0.05), c = V(); near.forEach((p) => c.add(p)); c.multiplyScalar(1 / near.length);
      const th = Math.max(...near.map((p) => p[t])) - Math.min(...near.map((p) => p[t])), far = c.distanceTo(cen) + near.length / pts.length * 4 - (th > sz[t] * 0.9 ? 1 : 0); // prefere a ponta com tecido, não a etiqueta
      if (!best || far > best.far) best = { far, c };
    }
    const I = cen.clone().sub(best.c); I[t] = 0; const diag = I.length() * 2; I.normalize();
    const N = V(); N[t] = 1; const X = N.clone().cross(I), q0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, N, I)).invert(); // miolo -> +Z, face -> +Y
    const grip = best.c.clone().addScaledVector(I, 0.07), piv = new THREE.Group(); piv.quaternion.copy(q0); piv.position.copy(grip).applyQuaternion(q0).negate(); g.add(piv); piv.add(inner);
    // palma: entre o pulso e a base dos dedos, no espaço do osso da mão
    g.position.copy(mid.position).multiplyScalar(0.9);
    if (B.RightHandIndex1 && B.RightHandPinky1) { const P = B.RightHandIndex1.position.clone().sub(B.RightHandPinky1.position).cross(mid.position).normalize(); g.position.addScaledVector(P, mid.position.length() * 0.28); }
    const len = diag * size, D = V(), F = V(), p0 = V(), last = V(), vel = V(), h = V(), m1 = V(), hip = V(), head = V(), pt = V(), out = V(), q = new THREE.Quaternion(), qb = new THREE.Quaternion(), want = V(), M = new THREE.Matrix4(), side = V();
    const R = 0.2 * (host.getWorldScale(V()).y || 1);
    return (dt, first) => {
      hand.updateWorldMatrix(true, true); hand.getWorldPosition(h); mid.getWorldPosition(m1); g.getWorldPosition(p0);
      B.Hips.getWorldPosition(hip); B.Head.getWorldPosition(head);
      vel.copy(p0).sub(last).multiplyScalar(1 / Math.max(dt, 0.008)); last.copy(p0); if (first || vel.length() > 25) vel.set(0, 0, 0);
      want.copy(m1).sub(h).normalize(); want.y -= 0.25; want.addScaledVector(vel, -0.07).normalize();
      if (first) D.copy(want); else D.lerp(want, 1 - Math.exp(-16 * dt)).normalize();
      // fora do corpo: cada ponto do eixo do travesseiro a uma distância mínima da coluna pés-quadril-cabeça
      for (let k = 0; k < 8; k++) {
        let worst = 0, at = 0;
        for (const f of [0.3, 0.5, 0.7, 0.9, 1]) {
          pt.copy(p0).addScaledVector(D, len * f); const y = (pt.y - hip.y) / Math.max(0.01, head.y - hip.y), c = Math.min(1, Math.max(0, y)); if (y > 1.75) continue;
          side.copy(hip).lerp(head, c); side.y = pt.y; side.subVectors(pt, side); const miss = R + 0.09 - side.length(); if (miss > worst) { worst = miss; at = f; out.copy(side); }
        }
        if (worst < 0.004) break;
        if (out.lengthSq() < 1e-4) { side.copy(hip); side.y = p0.y; out.subVectors(p0, side); } out.y = 0; out.normalize(); D.addScaledVector(out, worst / (len * at) * 1.15).normalize();
      }
      // a face olha para o corpo: as pontas laterais passam ao lado dele
      pt.copy(p0).addScaledVector(D, len * 0.5); side.copy(hip); side.y = pt.y; F.subVectors(pt, side); F.addScaledVector(D, -F.dot(D)); if (F.lengthSq() < 1e-4) F.set(0, 1, 0).addScaledVector(D, -D.y); F.normalize();
      side.copy(F).cross(D).normalize(); M.makeBasis(side, F, D); q.setFromRotationMatrix(M);
      g.quaternion.copy(hand.getWorldQuaternion(qb).invert().multiply(q)); g.updateWorldMatrix(false, true);
    };
  }
  // ---- estados dos NPCs: idle (parado), near (jogador chegou perto: cumprimenta e repete de tempos em tempos) e
  // react (o jogo chamou react(): fala, checkpoint, cena final). Mesmos tempos da Kareema original; cfg.greetEvery (s)
  // muda a repetição. O react() vem do objeto do jogo, registrado em __KD_NPCS__ (patch KD-NPC do game.js).
  const NPC_NEAR = 6.5, NPC_WAVE = 2.6, NPC_EVERY = 6.5;
  function npcStates(THREE, obj, cfg) {
    const pos = new THREE.Vector3(), every = isNum(cfg.greetEvery) && cfg.greetEvery > 0 ? cfg.greetEvery : NPC_EVERY;
    const reactDur = obj.userData.kdNpc === 'kareema' ? 2.8 : 0.95;
    const npc = globalThis.__KD_NPCS__ && globalThis.__KD_NPCS__.get(obj);
    let clk = 0, lastWave = -1e9, was = false, wave = 0, since = 0, react = 0, last = null;
    if (npc && typeof npc.react === 'function') { const orig = npc.react; npc.react = function () { const own = (cfg.anims || {}).react || !(cfg.anims || {}).near; if (own || clk - lastWave > 8) { react = reactDur; lastWave = clk; since = 0; } return orig.apply(this, arguments); }; }
    return () => {
      const now = performance.now(), dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000); last = now; clk += dt;
      const pl = S.engine && S.engine.player && S.engine.player.holder;
      const near = !!pl && obj.getWorldPosition(pos).distanceTo(pl.position) < NPC_NEAR;
      wave = Math.max(0, wave - dt); react = Math.max(0, react - dt);
      if (near) { since += dt; if (!was || since > every) { since = 0; if (clk - lastWave > 8) { wave = NPC_WAVE; lastWave = clk; } } } else since = 0;
      was = near;
      const a = cfg.anims || {};
      if (react > 0 && (a.react || !a.near)) return 'react';
      return react > 0 || wave > 0 ? 'near' : 'idle';
    };
  }
  // ---- aparecer: o personagem dos checkpoints (Bob/Sonic) fica invisível até o jogador chegar perto e surge com um
  // facho de luz, anéis e partículas; some quando o jogador se afasta. cfg.appear: false = sempre visível, ou {near, far, color}
  function appearCfg(who, cfg) {
    const a = cfg && cfg.appear;
    if (a === false || (who !== 'bob' && !a)) return null;
    return { near: 7.5, far: 17, color: '#38B6FF', spark: '#FFE27A', ...(a && typeof a === 'object' ? a : {}) };
  }
  function npcAppear(THREE, obj, a, onUpdate) {
    const base = obj.scale.clone(), DUR = 0.95, pos = new THREE.Vector3(), st = { state: 'off', t: 0 };
    const fx = () => S.engine && S.engine.ctx && S.engine.ctx.fx, sound = (n) => { try { S.engine.ctx.sound(n); } catch {} };
    obj.visible = false;
    // facho: cilindro aberto com degradê (aditivo), só existe durante o efeito
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64;
    const c = cv.getContext('2d'), gr = c.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = gr; c.fillRect(0, 0, 4, 64);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false };
    const fxG = new THREE.Group(); fxG.visible = false; Object.assign(fxG.userData, { kdFx: true, kdRuntime: true, dynamic: true, noShadow: true });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 3.4, 28, 1, true), new THREE.MeshBasicMaterial({ ...add, map: tex, color: a.color })); beam.position.y = 1.7;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3.4, 20, 1, true), new THREE.MeshBasicMaterial({ ...add, map: tex, color: '#FFFFFF' })); core.position.y = 1.7;
    const rings = [0, 1, 2].map(() => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.035, 8, 40), new THREE.MeshBasicMaterial({ ...add, color: a.spark })); r.rotation.x = Math.PI / 2; return r; });
    for (const m of [beam, core, ...rings]) { m.userData.noShadow = true; m.userData.noAO = true; m.userData.dynamic = true; m.renderOrder = 5; fxG.add(m); }
    const ensure = () => { if (!fxG.parent && obj.parent) { obj.parent.add(fxG); } fxG.position.copy(obj.position); };
    const burst = (y, color, n, v, up, size, life) => { const f = fx(); if (f) f.burst(pos.x, pos.y + y, pos.z, color, n, v, up, 5, size, life, 0); };
    const ring = (y, color, r0, r1, life) => { const f = fx(); if (f) f.ring(pos.x, pos.y + y, pos.z, color, r0, r1, life); };
    const start = () => { st.state = 'in'; st.t = 0; st.step = 0; ensure(); fxG.visible = true; obj.visible = true; obj.scale.copy(base).multiplyScalar(0.001); sound('blink'); burst(0.15, a.color, 16, 2.6, 3.4, 0.17, 0.7); ring(0.08, a.color, 0.2, 1.7, 0.55); };
    const leave = () => { st.state = 'out'; st.t = 0; burst(0.7, a.color, 14, 2.2, 1.4, 0.15, 0.5); ring(0.1, a.color, 0.9, 0.2, 0.35); };
    const step = (dt) => {
      dt = Math.min(0.1, Math.max(0, dt || 0)); obj.getWorldPosition(pos);
      const pl = S.engine && S.engine.player && S.engine.player.holder; if (!pl) return;
      const d = pl.position.distanceTo(pos);
      if (st.state === 'off') { obj.visible = false; if (d < a.near && pl.visible) start(); return; }
      if (st.state === 'on') { if (d > a.far) leave(); return; }
      st.t += dt;
      if (st.state === 'out') { const k = Math.max(0, 1 - st.t / 0.28); obj.scale.set(base.x * k, base.y * (2 - k) * (k > 0 ? 1 : 0), base.z * k); if (k <= 0) { st.state = 'off'; obj.visible = false; obj.scale.copy(base); } return; }
      const t = Math.min(1, st.t / DUR), g = Math.min(1, Math.max(0, (st.t - 0.16) / 0.55)), B = 1.9; // cresce passando um pouco do tamanho e volta
      const grow = g <= 0 ? 0.001 : 1 + (B + 1) * Math.pow(g - 1, 3) + B * Math.pow(g - 1, 2), sq = Math.sin(g * Math.PI) * 0.22;
      obj.scale.set(base.x * grow * (1 - sq * 0.5), base.y * grow * (1 + sq), base.z * grow * (1 - sq * 0.5));
      obj.rotation.y += (1 - g) * (1 - g) * Math.PI * 5;
      const f = t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 1.5);
      beam.material.opacity = f * 0.75; core.material.opacity = f * 0.7; beam.scale.set(1 + t * 0.5, 1, 1 + t * 0.5); core.scale.set(1 - t * 0.7, 1, 1 - t * 0.7);
      rings.forEach((r, i) => { const k = Math.min(1, Math.max(0, (st.t - i * 0.13) / 0.62)); r.position.y = 0.05 + k * 2.1; r.scale.setScalar(1.25 - k * 0.75); r.material.opacity = Math.sin(Math.PI * k) * 0.95; });
      if (st.step === 0 && st.t > 0.3) { st.step = 1; burst(0.9, a.spark, 18, 3.2, 2.2, 0.16, 0.75); burst(0.5, '#FFFFFF', 8, 2, 1.6, 0.12, 0.5); }
      if (st.step === 1 && st.t > 0.62) { st.step = 2; ring(0.06, a.spark, 0.3, 2.2, 0.5); burst(0.1, a.color, 10, 3, 0.6, 0.14, 0.45); }
      if (t >= 1) { st.state = 'on'; fxG.visible = false; obj.scale.copy(base); }
    };
    if (onUpdate) onUpdate(step);
    return { get state() { return st.state; }, step };
  }
  function retargetClip(clip, boneMap) {
    if (!boneMap || !Object.keys(boneMap).length) return clip;
    const c = clip.clone();
    for (const t of c.tracks) {
      const dot = t.name.indexOf('.');
      const bone = t.name.slice(0, dot), prop = t.name.slice(dot);
      if (boneMap[bone]) t.name = boneMap[bone] + prop;
    }
    return c;
  }

  // ---- jogador substituído (estados do jogo → clipes do GLB)
  // remove o modelo instalado no jogador (para reinstalar após mudanças no editor / modo de teste)
  function uninstallPlayer() {
    if (S.playerOwner) { S.playerOwner.removeFromParent(); S.playerOwner = null; }
    S.playerGen = (S.playerGen || 0) + 1;
    S.playerRig = null;
    if (S.engine && S.engine.player.holder) delete S.engine.player.holder.add;
    const a = S.engine && S.engine.player.avatar;
    if (a && a.object) a.object.visible = true;
  }
  // "nadar parado" não existe na máquina de estados do jogo: é o nado com velocidade quase zero
  function playerState(api) { const a = api.player.anim; return a === 'swim' && api.player.state.speed < 0.8 ? 'swimIdle' : a; }
  function installPlayer(api) {
    const cfg = S.project.characters && S.project.characters.player;
    if (!cfg || !cfg.model || cfg.active === false) return; // active:false = jogar com o boneco original
    const gen = S.playerGen = (S.playerGen || 0) + 1;
    const THREE = api.THREE;
    const holder = api.player.holder, av = () => { const a = api.player.avatar; return a && a.object ? a.object : null; };
    let owner = null, apiC = null, last = performance.now();
    // o boneco original nunca aparece: fica oculto desde que é criado, mesmo enquanto o modelo carrega
    const old = (ch) => ch !== owner && !ch.userData.kdKeep && ch.type !== 'Mesh';
    const hideOld = () => { for (const ch of holder.children) if (old(ch)) ch.visible = false; const a = av(); if (a) a.visible = false; };
    holder.add = function (...o) { Object.getPrototypeOf(holder).add.apply(this, o); for (const ch of o) if (old(ch)) ch.visible = false; return this; };
    const giveUp = (e) => { if (gen !== S.playerGen) return; S.playerGen++; delete holder.add; const a = av(); if (a) a.visible = true; S.log('modelo do jogador não carregou', e); };
    const tick = () => {
      if (gen !== S.playerGen) return;
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      hideOld();
      const a = av();
      // mesmo referencial do boneco original (para a cópia de pose)
      if (owner && a && a.parent === holder) { owner.position.copy(a.position); owner.quaternion.copy(a.quaternion); }
      if (apiC) apiC.step(dt);
      requestAnimationFrame(tick);
    };
    hideOld(); requestAnimationFrame(tick);
    const X = globalThis.__KD_EXPORTS__, load = (u) => (api.assets && api.assets.load ? api.assets.load(u) : new X.GLTFLoader().loadAsync(u));
    const items = (cfg.handProps || []).filter((i) => i && i.asset && !i.off);
    S.playerReady = Promise.all([load(cfg.model), ...items.map((i) => load(i.asset).catch(() => null))]).then(([g, ...hm]) => {
      if (gen !== S.playerGen) return;
      if (!g) throw new Error(cfg.model);
      owner = new THREE.Group(); owner.name = 'kd-player-model'; owner.userData.kdKeep = true; holder.add(owner);
      S.playerOwner = owner;
      const ride = createRide(THREE, owner, cfg);
      apiC = attachCharacter(THREE, owner, { ...cfg, hideOriginal: false, attach: null }, () => g, null, { avatar: av, state: () => playerState(api), grounded: () => api.player.state.grounded, handModels: items.map((i, k) => ({ ...i, model: hm[k] })).filter((i) => i.model), after: ride });
      if (!apiC) throw new Error('sem malha');
      S.playerRig = apiC;
    }).catch(giveUp);
  }
  // ---- montado no dragão (estado "ride"): as mãos vão para o pescoço do dragão em vez de segurar o ar. O ponto de apoio de
  // cada mão é achado uma vez na malha do dragão (já animada) e preso ao osso daquele lugar: acompanha o voo. Os braços
  // chegam lá por cinemática inversa de dois ossos; se faltar alcance, o tronco se inclina.
  function createRide(THREE, owner, cfg) {
    if (cfg.rideGrip === false) return null;
    const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
    let w = 0, grip = null, B = null, fingers = [], rideT = 0, next = 0.42;
    const wp = (b, o) => b.getWorldPosition(o);
    const turn = (bone, dq) => { const q = bone.getWorldQuaternion(Q()).premultiply(dq), pq = bone.parent.getWorldQuaternion(Q()).invert(); bone.quaternion.copy(pq.multiply(q)); bone.updateMatrixWorld(true); };
    const frame = () => { const q = owner.getWorldQuaternion(Q()); return { f: V().set(0, 0, 1).applyQuaternion(q), u: V().set(0, 1, 0).applyQuaternion(q), l: V().set(1, 0, 0).applyQuaternion(q) }; };
    const findDragon = () => { let best = null, bd = 12; const o0 = wp(owner, V()), p = V(); S.engine.scene.traverse((o) => { if (o.userData.kdNpc === 'dragon') { const d = wp(o, p).distanceTo(o0); if (d < bd) { bd = d; best = o; } } }); return best; };
    const seated = () => { const d = findDragon(), n = d && globalThis.__KD_NPCS__ && globalThis.__KD_NPCS__.get(d); return !n || !n.getSeat || rideT > 2 || n.getSeat(V()).distanceTo(wp(S.engine.player.holder, V())) < 0.12; };
    function findGrip(m) {
      B = findMixamoBones(m);
      const dr = findDragon(); if (!dr || !B.RightArm || !B.RightForeArm || !B.RightHand || !B.LeftArm || !B.LeftForeArm || !B.LeftHand) return null;
      dr.updateWorldMatrix(true, true); owner.updateWorldMatrix(true, true);
      const { f, u, l } = frame(), hip = wp(B.Hips, V()), R = 1.6, tris = [];
      const shown = (o) => { for (let x = o; x && x !== dr.parent; x = x.parent) { if (x.parent && x.parent.isLOD) { if (x.parent.levels[0].object !== x) return false; } else if (!x.visible) return false; } return true; }; // sempre a malha detalhada
      dr.traverse((o) => {
        if (!o.isMesh || !shown(o) || o.material.transparent || !o.geometry.attributes.position) return;
        const pos = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : pos.count, P = new Float32Array(pos.count * 3), v = V();
        for (let i = 0; i < pos.count; i++) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).sub(hip); P[i * 3] = v.dot(l); P[i * 3 + 1] = v.dot(u); P[i * 3 + 2] = v.dot(f); }
        for (let i = 0; i < n; i += 3) {
          const t3 = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
          if (t3.every((k) => Math.abs(P[k * 3]) < R && Math.abs(P[k * 3 + 1]) < R && P[k * 3 + 2] > -0.2 && P[k * 3 + 2] < R)) tris.push({ o, t3, p: t3.map((k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]]) });
        }
      });
      // altura da superfície em (x, z) no espaço do cavaleiro (eixos: esquerda, cima, frente)
      const surf = (x, z) => {
        let y = -Infinity, hit = null;
        for (const t of tris) {
          const [a, b, c] = t.p, d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue;
          const i = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, j = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, k = 1 - i - j;
          if (i < -1e-4 || j < -1e-4 || k < -1e-4) continue;
          const h = i * a[1] + j * b[1] + k * c[1]; if (h > y && h < 0.75) { y = h; hit = t; }
        }
        return hit && { y, hit };
      };
      const out = {};
      for (const side of ['Left', 'Right']) {
        const sg = side === 'Left' ? 1 : -1, sh = wp(B[side + 'Arm'], V()), el = wp(B[side + 'ForeArm'], V()), wr = wp(B[side + 'Hand'], V()), len = sh.distanceTo(el) + el.distanceTo(wr);
        const s3 = sh.clone().sub(hip), S3 = [s3.dot(l), s3.dot(u), s3.dot(f)];
        let best = null;
        // de preferência segura a crista que fica na frente do cavaleiro, uma mão de cada lado
        for (let z = 0.14; z <= 0.62; z += 0.03) {
          const c = surf(0, z), side0 = surf(sg * 0.26, z); if (!c || (side0 && c.y - side0.y < 0.13)) continue;
          for (const drop of [0.07, 0.1, 0.13]) {
            const y = c.y - drop; let x = 0, hit = c.hit;
            for (let q = 0.01; q < 0.24; q += 0.01) { const h = surf(sg * q, z); if (!h || h.y < y) break; x = q; hit = h.hit; }
            const d = Math.hypot(sg * x - S3[0], y - S3[1], z - S3[2]), cost = Math.abs(d / len - 0.84) + (d > len * 1.25 ? 3 : 0) + Math.abs(drop - 0.1) * 0.5;
            if (!best || cost < best.cost) best = { cost, x: sg * Math.max(x, 0.03), y, z, t: hit, crest: true };
          }
        }
        if (!best || best.cost > 0.45) for (let z = 0.16; z <= 0.75; z += 0.03) for (const x of [0.1, 0.14, 0.18]) {
          const h = surf(sg * x, z); if (!h) continue;
          const d = Math.hypot(sg * x - S3[0], h.y - S3[1], z - S3[2]);
          const cost = Math.abs(d / len - 0.88) + (d > len * 1.25 ? 3 : 0) + Math.abs(x - 0.14) * 0.6;
          if (!best || cost < best.cost) best = { cost, x: sg * x, y: h.y, z, t: h.hit };
        }
        if (!best || best.cost > 2.5) return null;
        const o = best.t.o, [a, b, c] = best.t.p.map((p) => V().fromArray(p)), nr = b.sub(a).cross(c.sub(a)).normalize(); if (nr.y < 0) nr.negate();
        if (best.crest) nr.set(sg, 0.28, 0).normalize();
        // osso que mais puxa aquele triângulo
        let bone = o; if (o.isSkinnedMesh) { const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, vi = best.t.t3[0]; let bw = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(vi, k) > bw) { bw = sw.getComponent(vi, k); bone = o.skeleton.bones[si.getComponent(vi, k)]; } }
        const toW = (p) => hip.clone().addScaledVector(l, p.x).addScaledVector(u, p.y).addScaledVector(f, p.z), dirW = (p) => V().addScaledVector(l, p.x).addScaledVector(u, p.y).addScaledVector(f, p.z);
        bone.updateWorldMatrix(true, false);
        const inv = new THREE.Matrix4().copy(bone.matrixWorld).invert(), pt = toW(new THREE.Vector3(best.x, best.y, best.z)), nw = dirW(nr);
        out[side] = { bone, p: pt.clone().applyMatrix4(inv), n: pt.clone().addScaledVector(nw, 0.1).applyMatrix4(inv), len, sg };
      }
      return out;
    }
    const want = V(), up = V();
    function solve(side, g, k) {
      const A = B[side + 'Arm'], E = B[side + 'ForeArm'], H = B[side + 'Hand'], { f, u, l } = frame();
      g.bone.updateWorldMatrix(true, false);
      want.copy(g.p).applyMatrix4(g.bone.matrixWorld); up.copy(g.n).applyMatrix4(g.bone.matrixWorld).sub(want).normalize();
      // pulso: um pouco acima da superfície e atrás do ponto onde a palma encosta
      const tan = f.clone().addScaledVector(up, -f.dot(up)).normalize(), T = want.clone().addScaledVector(up, g.len * 0.085).addScaledVector(tan, -g.len * 0.13);
      const s = wp(A, V()), e = wp(E, V()), h = wp(H, V()), a = s.distanceTo(e), b = e.distanceTo(h);
      T.lerpVectors(h, T, k);
      const st = T.clone().sub(s), d = Math.min(st.length(), (a + b) * 0.995), dir = st.normalize(); T.copy(s).addScaledVector(dir, d);
      // cotovelo para fora e para baixo
      const pole = l.clone().multiplyScalar(g.sg * 0.75).addScaledVector(u, -0.7).addScaledVector(f, -0.35); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const x = (a * a - b * b + d * d) / (2 * d), y = Math.sqrt(Math.max(0, a * a - x * x)), e2 = s.clone().addScaledVector(dir, x).addScaledVector(pole, y);
      const aim = (bone, from, p0, p1) => turn(bone, Q().setFromUnitVectors(p0.clone().sub(from).normalize(), p1.clone().sub(from).normalize()));
      const eG = e.clone().sub(s).lerp(e2.clone().sub(s), k).normalize().multiplyScalar(a).add(s); // entrada suave
      aim(A, s, e, eG); const eN = wp(E, V()); aim(E, eN, wp(H, V()), T);
      // palma na superfície, dedos para a frente
      const ix = B[side + 'HandIndex1'], pk = B[side + 'HandPinky1'], md = B[side + 'HandMiddle1'];
      if (ix && pk && md) {
        const h0 = wp(H, V()), F = wp(md, V()).sub(h0).normalize(), P = wp(ix, V()).sub(wp(pk, V())).cross(F).multiplyScalar(g.sg < 0 ? 1 : -1).normalize();
        const basis = (z, y0) => { const y1 = y0.clone().addScaledVector(z, -y0.dot(z)).normalize(), xx = y1.clone().cross(z); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, y1, z)); };
        const F2 = tan.clone().addScaledVector(l, -g.sg * 0.25).addScaledVector(up, -0.18).normalize();
        turn(H, Q().slerp(basis(F2, up.clone().negate()).multiply(basis(F, P).invert()), k));
        // dedos fechados em volta do apoio
        const axis = F2.clone().cross(up.clone().negate()).normalize(), curl = Q().setFromAxisAngle(axis, 0.34 * k);
        for (const fg of ['Index', 'Middle', 'Ring', 'Pinky']) for (const n of [1, 2, 3]) { const b1 = B[side + 'Hand' + fg + n]; if (b1) turn(b1, curl); }
      }
    }
    return (dt, state, m) => {
      const on = state === 'ride';
      if (!on && w <= 0) { rideT = 0; next = 0.42; if (grip) for (const [b, q] of fingers) b.quaternion.copy(q); grip = null; return; }
      rideT = on ? rideT + dt : 0;
      if (on && !grip && rideT > next && seated()) { next = rideT + 0.6; // só depois de sentar (o estado começa ainda no ar)
        try { grip = findGrip(m); fingers = Object.entries(B).filter(([n]) => /Hand(Index|Middle|Ring|Pinky)\d/.test(n)).map(([, b]) => [b, b.quaternion.clone()]); } catch (e) { S.log('apoio no dragão', e); } }
      w = Math.max(0, Math.min(1, w + (on ? (grip ? dt / 0.35 : 0) : -dt / 0.2)));
      if (!grip) return;
      const k = w * w * (3 - 2 * w);
      for (const [b, q] of fingers) b.quaternion.copy(q);
      owner.updateWorldMatrix(true, true);
      // falta de alcance: inclina o tronco para a frente
      const sp = B.Spine; let need = 0;
      for (const side of ['Left', 'Right']) { const g = grip[side]; g.bone.updateWorldMatrix(true, false); need = Math.max(need, want.copy(g.p).applyMatrix4(g.bone.matrixWorld).distanceTo(wp(B[side + 'Arm'], up)) / g.len - 0.93); }
      if (sp) { const lean = Math.min(0.6, 0.16 + Math.max(0, need) * 1.5) * k; turn(sp, Q().setFromAxisAngle(frame().l, lean)); if (B.Neck) turn(B.Neck, Q().setFromAxisAngle(frame().l, -lean * 0.7)); }
      for (const side of ['Left', 'Right']) solve(side, grip[side], k);
    };
  }

  // ---- envoltório dos módulos de estilo
  function deepMerge(a, b) {
    if (!b || typeof b !== 'object') return a;
    const out = Array.isArray(a) ? a.slice() : { ...(a || {}) };
    for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && a && typeof a[k] === 'object' ? deepMerge(a[k], v) : v;
    return out;
  }
  function wrapModule(mod, i) {
    const w = Object.assign({}, mod);
    Object.defineProperty(w, 'sky', { enumerable: true, get() { const z = zf(i); return z && z.env && z.env.sky ? deepMerge(mod.sky, z.env.sky) : mod.sky; } });
    Object.defineProperty(w, 'water', { enumerable: true, get() { const z = zf(i); return z && z.env && z.env.water ? deepMerge(mod.water || {}, z.env.water) : mod.water; } });
    Object.defineProperty(w, 'assets', {
      enumerable: true, get() {
        const out = { ...(mod.assets || {}) };
        for (const u of zoneAssetUrls(i)) out['kd:' + u] = u;
        return out;
      },
    });
    const matCache = new Map();
    w.materialFor = (key, kit) => {
      const z = zf(i), spec = z && z.materials[key];
      const base = mod.materialFor ? mod.materialFor(key, kit) : undefined;
      if (!spec) return base;
      const ck = key + JSON.stringify(spec);
      if (!matCache.has(ck)) matCache.set(ck, buildMaterial(kit.THREE, base && base.isMaterial ? base : kit.mat('#FFF6E9'), spec));
      return matCache.get(ck);
    };
    w.meshFor = (solid, kit) => {
      const z = zf(i);
      const uid = (solid.t ? 's:' : 'b:') + solid.id;
      const ov = z && (z.objects[uid] || (solid.t && z.objects[solid.id]));
      if (ov && ov.model && ov.model.asset) {
        const slot = new kit.THREE.Group();
        slot.userData.dynamic = true; slot.userData.kdSlot = uid; slot.userData.kdRuntime = true;
        return slot;
      }
      let r = mod.meshFor ? mod.meshFor(solid, kit) : null;
      if (ov && ov.visualHidden) { const g = new kit.THREE.Group(); g.userData.kdRuntime = true; return g; }
      // material compartilhado (zone.materials[chave]): o estilo costuma montar a malha com o material
      // da chave diretamente; troca-se pelo mesmo material ajustado (ou, se não achar, aplica no objeto todo)
      const keySpec = z && solid.m && z.materials[solid.m];
      if (r && keySpec && !(ov && ov.material)) {
        let base = null; try { base = mod.materialFor ? mod.materialFor(solid.m, kit) : null; } catch {}
        const repl = w.materialFor(solid.m, kit);
        let swapped = 0;
        if (base && base.isMaterial && repl && repl !== base) r.traverse((o) => { if (o.isMesh && o.material === base) { o.material = repl; swapped++; } });
        if (!swapped) applyMaterialTo(kit.THREE, r, keySpec);
      }
      if (ov && ov.material) {
        if (!r && (!solid.hide || ov.forceVisual)) r = defaultMesh(kit.THREE, kit, solid.t ? solid : { ...solid, t: 'box' }, w.materialFor(solid.m, kit) || kit.mat('#FFF6E9'));
        if (r) applyMaterialTo(kit.THREE, r, ov.material);
      }
      const ld = ov && ov.letter && letterDefault(solid);
      if (ld && r) applyLetter(kit.THREE, r, ov.letter, ld);
      if (ov && ov.glow) {
        if (!r && !solid.hide) r = defaultMesh(kit.THREE, kit, solid.t ? solid : { ...solid, t: 'box' }, w.materialFor(solid.m, kit) || kit.mat('#FFF6E9'));
        if (r) applyGlow(kit.THREE, r, ov.glow, { light: false });
      }
      return r;
    };
    w.decorate = (ctx) => {
      const z = zf(i);
      const deferred = [];
      const needDefer = S.editorMode || (z && Object.keys(z.decor).length > 0);
      let ctx2 = ctx;
      if (needDefer) {
        const realKit = ctx.kit;
        const proxyKit = Object.create(realKit, {
          mergeStatic: {
            value: (g, e) => {
              if (S.editorMode) return 0;
              const snap = new Set(); g.traverse((o) => { if (o.isMesh) snap.add(o); });
              deferred.push({ g, e, snap }); return 0;
            },
          },
        });
        ctx2 = Object.create(ctx, { kit: { value: proxyKit } });
      }
      if (mod.decorate) mod.decorate(ctx2);
      const zoneGroup = ctx.group.parent || ctx.group;
      let report = null;
      try { report = applyZone(i, ctx, zoneGroup); } catch (e) { S.log('falha aplicando edições da fase ' + i, e); }
      if (report && (report.decorSkipped.length || report.missingAssets.length)) S.log('fase ' + i + ':', report);
      // fusões adiadas: mesma otimização do original, depois de aplicar os overrides
      for (const d of deferred) {
        const marked = [];
        d.g.traverse((o) => { if (o.isMesh && !d.snap.has(o) && !o.userData.dynamic) { o.userData.dynamic = true; marked.push(o); } });
        const flags = new Map();
        d.g.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) { const f = flags.get(o.material.uuid) || [false, false]; flags.set(o.material.uuid, [f[0] || o.castShadow, f[1] || o.receiveShadow]); } });
        try { ctx.kit.mergeStatic(d.g, d.e); } catch (e) { S.log('mergeStatic adiado', e); }
        for (const o of marked) o.userData.dynamic = false;
        d.g.traverse((o) => { if (o.userData.merged && o.material) { const f = flags.get(o.material.uuid); if (f) { o.castShadow = f[0]; o.receiveShadow = f[1]; } } });
      }
      if (S.onZoneBuilt) try { S.onZoneBuilt(i, zoneGroup, report); } catch (e) { S.log(e); }
    };
    return w;
  }

  // fases salvas antes da tradução guardam só {en,ru}: completa com o português do jogo (pelo texto em inglês)
  function fillPt(data, orig) {
    const map = new Map(), walk = (o, f) => { if (!o || typeof o !== 'object') return; if (typeof o.en === 'string') f(o); for (const v of Object.values(o)) walk(v, f); };
    walk(S.originals, (o) => { if (o.pt) map.set(o.en, o.pt); });
    walk(data, (o) => { if (!o.pt && map.has(o.en)) o.pt = map.get(o.en); });
    return orig;
  }
  const hooks = {
    zones(list) {
      S.originals = list.map((z) => clone(z));
      return list.map((orig, i) => {
        const z = zf(i);
        if (!z || !z.data) return orig;
        const v = validateZoneData(z.data, i);
        if (!v.ok) { S.log('dados editados da fase ' + i + ' inválidos — usando o original', v.errors); return orig; }
        fillPt(z.data, orig);
        return z.data;
      });
    },
    modules(mods) { return mods.map((m, i) => wrapModule(m, i)); },
    model: (g, url) => shrinkModel(g, url),
    ready: (zone, id) => readyZone(zone, id),
    tier: tierCap, tierDown,
    engine(api) { S.engine = api; S.THREE = api.THREE; try { installPlayer(api); } catch (e) { S.log('player', e); } },
  };

  return {
    hooks, state: S, buildMaterial, applyMaterialTo, fitModel, characterModel, sizeNpc, attachCharacter, buildProp, decorSig, walkDecor, texture, defaultMesh, solidSize, retargetClip,
    setZoneFile(i, z) { if (z) S.zones[i] = normalizeZoneFile(z, i); else delete S.zones[i]; },
    getZoneFile(i) { return zf(i); },
    setProject(p) { S.project = p || emptyProject(); applyInput(); },
    // modo de teste do editor: instala/remove o modelo configurado no jogador do motor
    reinstallPlayer() { uninstallPlayer(); if (S.engine) installPlayer(S.engine); },
    uninstallPlayer,
    applyInput,
    clearTextureCache() { S.texCache.clear(); },
  };
}

// ---------------------------------------------------------------- carregamento do projeto salvo
export async function loadProject(root = '/kd-data/') {
  const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(u + ' HTTP ' + r.status); return r.json(); };
  let project;
  try { project = await get(root + 'project.json'); } catch { return null; }
  if (!project || project.format !== PROJECT_FORMAT) return null;
  const zones = {};
  await Promise.all(Object.entries(project.zones || {}).map(async ([k, file]) => {
    try { zones[k] = await get(root + file); } catch (e) { console.warn('[kd] fase', k, 'não carregou', e); }
  }));
  return { project, zones };
}
