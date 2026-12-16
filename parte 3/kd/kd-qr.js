// Gerador de QR code (sem dependências): texto em bytes, correção de erros nível M, versões 1 a 10 (até 213 bytes).
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]; // códigos de correção por bloco
const BLOCKS = [0, [[1, 16]], [[1, 28]], [[1, 44]], [[2, 32]], [[2, 43]], [[4, 27]], [[4, 31]], [[2, 38], [2, 39]], [[3, 36], [2, 37]], [[4, 43], [1, 44]]];
const ALIGN = [0, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

export function ecWords(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const q = new Array(g.length + 1).fill(0); g.forEach((c, k) => { q[k] ^= c; q[k + 1] ^= mul(c, EXP[i]); }); g = q; }
  const r = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) for (let k = 0; k < g.length; k++) r[i + k] ^= mul(g[k], f); }
  return r.slice(data.length);
}
const bch = (v, poly, bits) => {
  const top = 31 - Math.clz32(poly); let r = v << bits;
  while (r && 31 - Math.clz32(r) >= top) r ^= poly << (31 - Math.clz32(r) - top);
  return (v << bits) | r;
};
export const formatBits = (mask) => bch(mask, 0x537, 10) ^ 0x5412; // nível M = 00
export const versionBits = (v) => bch(v, 0x1f25, 12);
const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1, cap = 0;
  for (; v <= 10; v++) { cap = BLOCKS[v].reduce((s, [n, k]) => s + n * k, 0); if (bytes.length + (v < 10 ? 2 : 3) <= cap) break; }
  if (v > 10) throw new Error('texto longo demais para o QR code');
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
  for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 17 : 236);
  const blocks = []; let at = 0;
  for (const [n, k] of BLOCKS[v]) for (let i = 0; i < n; i++) { blocks.push(data.slice(at, at + k)); at += k; }
  const ecs = blocks.map((b) => ecWords(b, EC[v])), out = [];
  for (let i = 0; i < Math.max(...blocks.map((b) => b.length)); i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < EC[v]; i++) for (const e of ecs) out.push(e[i]);

  const N = 17 + 4 * v, m = Array.from({ length: N }, () => new Array(N).fill(null));
  const fix = (r, c, x) => { if (r >= 0 && c >= 0 && r < N && c < N) m[r][c] = x ? 1 : 0; };
  for (const [R, C] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); fix(R + r, C + c, d !== 2 && d < 4); }
  for (const r of ALIGN[v]) for (const c of ALIGN[v]) {
    if ((r === 6 && (c === 6 || c === N - 7)) || (c === 6 && r === N - 7)) continue; // já tem um marcador grande ali
    for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) fix(r + a, c + b, Math.max(Math.abs(a), Math.abs(b)) !== 1);
  }
  for (let i = 8; i < N - 8; i++) { fix(6, i, i % 2 === 0); fix(i, 6, i % 2 === 0); }
  const fmt = (M, f) => {
    for (let i = 0; i < 15; i++) {
      const b = (f >> i) & 1;
      if (i < 6) M[i][8] = b; else if (i < 8) M[i + 1][8] = b; else M[N - 15 + i][8] = b;
      if (i < 8) M[8][N - 1 - i] = b; else if (i < 9) M[8][7] = b; else M[8][14 - i] = b;
    }
    M[N - 8][8] = 1;
  };
  fmt(m, 0);
  if (v >= 7) { const b = versionBits(v); for (let i = 0; i < 18; i++) { const x = (b >> i) & 1, a = Math.floor(i / 3), c = N - 11 + (i % 3); m[a][c] = x; m[c][a] = x; } }
  const free = []; let up = true;
  for (let c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < N; i++) { const r = up ? N - 1 - i : i; for (const k of [c, c - 1]) if (m[r][k] === null) free.push([r, k]); } up = !up; }
  let best = null;
  for (let k = 0; k < 8; k++) {
    const M = m.map((r) => [...r]);
    free.forEach(([r, c], i) => { const b = i < out.length * 8 ? (out[i >> 3] >> (7 - (i & 7))) & 1 : 0; M[r][c] = b ^ (MASKS[k](r, c) ? 1 : 0); });
    fmt(M, formatBits(k));
    const p = penalty(M, N); if (!best || p < best.p) best = { p, M, mask: k };
  }
  return Object.assign(best.M, { version: v, mask: best.mask });
}
function penalty(M, N) {
  let p = 0, dark = 0;
  const line = (get) => {
    let run = 1; for (let i = 1; i <= N; i++) { if (i < N && get(i) === get(i - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } }
    for (let i = 0; i + 11 <= N; i++) { let s = ''; for (let k = 0; k < 11; k++) s += get(i + k); if (s === '10111010000' || s === '00001011101') p += 40; }
  };
  for (let r = 0; r < N; r++) {
    line((i) => M[r][i]); line((i) => M[i][r]);
    for (let c = 0; c < N; c++) { dark += M[r][c]; if (r && c && M[r][c] === M[r - 1][c] && M[r][c] === M[r][c - 1] && M[r][c] === M[r - 1][c - 1]) p += 3; }
  }
  return p + Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10;
}
export function qrSvg(text) {
  const m = qrMatrix(text), N = m.length; let d = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (m[r][c]) d += `M${c + 4},${r + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N + 8} ${N + 8}" shape-rendering="crispEdges" role="img" aria-label="QR code do controle"><path fill="#fff" d="M0,0h${N + 8}v${N + 8}h-${N + 8}z"/><path fill="#14082e" d="${d}"/></svg>`;
}
