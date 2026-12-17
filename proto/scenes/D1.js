'use strict';
// D1 «Мандарин → Лимон дизером»: крупный пиксель-мандарин вздрагивает, оранжевый «тает» порогом Байера
// (как тень на аватарке) и превращается в лимон с аватарки. Лимон вспыхивает и лопается на клетки,
// они разлетаются по contribution-сетке (спрайт стоит перед серединой сетки) и садятся словом
// «НЕ МАНДАРИН» (+ зелёные коммиты). Слово собирается обратно в оранжевый мандарин → луп («его путают всегда»).
const E = require('../engine');
const { PAL, tw, ease, easeOut, lerp, clamp, hash2, bayer, mix, gridText, spark, glow } = E;

const SEC = 9.5, FPS = 12, N = SEC * FPS, TAU = Math.PI * 2;
const W = 240, H = 135;
const CX = 120, CY = 67, R = 30;                      // центр и радиус фрукта — он стоит перед серединой сетки
const SH_Y = CY + R + 7, SH_RX = 29;                   // дизерная тень под фруктом (как на аватарке)
const GRID_X = 14, GRID_Y = 54, COLS = 53, ROWS = 7, STEP = 4; // сетка 53×7 по центру кадра (за фруктом)
const WORD = 'НЕ МАНДАРИН';
const K = 0.55;                                        // ширина дизерного фронта морфа (в долях прогресса)

// раскадровка (секунды): 0–0.5 покой · 0.5–1 вздрог · 1–3 дизер-морф · 3–3.3 лимон · 3.3–3.8 «вдох» ·
// 3.8 вспышка · 3.95–5.6 клетки летят и пишут слово · –7.6 слово горит · 7.6–8.9 обратная сборка ·
// 8.9–9.3 дизер-«заживление» в мандарин · 9.3–9.5 покой → луп
const TL = { sh0: 0.5, sh1: 1.0, m0: 1.0, m1: 3.0, inh0: 3.3, inh1: 3.8, fl0: 3.8, fly0: 3.95, stag: 1.0, fl: 0.5,
  ret0: 7.6, stag2: 0.7, fl2: 0.45, heal0: 8.9, heal1: 9.3 };

// ---------- статические карты (чистые, без времени) ----------
const MAND = new E.Img(W, H); E.mandarin(MAND, CX, CY, R, { leaf: false });
const LEMON = new E.Img(W, H); E.lemon(LEMON, CX, CY, R);
const BB = { x0: 72, y0: CY - 41, x1: 168, y1: CY + 41 };          // окно, где живут оба фрукта (с запасом на «вдох»)

// листик наклонный с прожилкой (движковый — прямоугольник)
(function leaf(buf) {
  const lx = Math.round(CX + R * 0.15), ly = Math.round(CY - R - 0.5);
  buf.rect(lx, ly - 2, 1, 3, PAL.mandDark);
  const cx = lx + 5.5, cy = ly - 3.5, rx = 6, ry = 2.6, a = -0.45, cs = Math.cos(a), sn = Math.sin(a);
  for (let y = Math.floor(cy - 6); y <= Math.ceil(cy + 6); y++) for (let x = Math.floor(cx - 8); x <= Math.ceil(cx + 8); x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
    if ((u * u) / (rx * rx) + (v * v) / (ry * ry) > 1) continue;
    buf.set(x, y, v > 0.6 || Math.abs(v) < 0.45 ? PAL.leafDark : PAL.leaf);
  }
})(MAND);

const SHADE = [PAL.lemonLight, PAL.lemon, PAL.lemonDark, PAL.lemonDeep].map((c) => E.hex(c).slice());
const MSHADE = [PAL.mandLight, PAL.mandarin, PAL.mandDark, PAL.mandDeep].map((c) => E.hex(c).slice());
const GREENS = [PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4].map((c) => E.hex(c).slice());
const WHITE = E.hex(PAL.white).slice();
const key = (r) => r[0] * 65536 + r[1] * 256 + r[2];
const SHADE_IDX = new Map(SHADE.map((r, i) => [key(r), i]));
const MSHADE_IDX = new Map(MSHADE.map((r, i) => [key(r), i]));

// «ударная» версия мандарина (на тон светлее) — мигает во время вздрога
const MAND_HIT = new E.Img(W, H);
const HIT = [E.hex(PAL.lemonLight).slice(), MSHADE[0], MSHADE[1], MSHADE[2]];
for (let i = 0; i < MAND.data.length; i += 3) {
  const k = MAND.data[i] * 65536 + MAND.data[i + 1] * 256 + MAND.data[i + 2], mi = MSHADE_IDX.get(k);
  const c = mi == null ? null : HIT[mi];
  if (!c) { MAND_HIT.data.set(MAND.data.subarray(i, i + 3), i); continue; }
  MAND_HIT.data[i] = c[0]; MAND_HIT.data[i + 1] = c[1]; MAND_HIT.data[i + 2] = c[2];
}

function at(buf, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return -1;
  const i = (y * W + x) * 3;
  return (buf.data[i] | buf.data[i + 1] | buf.data[i + 2]) ? i : -1;
}
function put(img, buf, i, x, y) {
  const j = (y * W + x) * 3;
  img.data[j] = buf.data[i]; img.data[j + 1] = buf.data[i + 1]; img.data[j + 2] = buf.data[i + 2];
}
// Морф: p = 0 — карта A, p = 1 — карта B. В каждой точке B ставится, если bayer(x,y) < q,
// q — прогресс с наклоном по диагонали (фронт «таяния» идёт слева направо и сверху вниз).
function morph(img, p, A, B, dx = 0, scx = 1, scy = 1) {
  const bw = BB.x1 - BB.x0, bh = BB.y1 - BB.y0;
  for (let y = BB.y0; y < BB.y1; y++) {
    const sy = scy === 1 ? y : Math.round(CY + (y - CY) / scy);
    const qy = K * 0.5 * (y - BB.y0) / bh;
    for (let x = BB.x0; x < BB.x1; x++) {
      const q = p * (1 + K) - qy - K * 0.5 * (x - BB.x0) / bw;
      if (q <= 0) { const i = at(A, x - dx, sy); if (i >= 0) put(img, A, i, x, y); continue; }
      const useB = q >= 1 || bayer(x, y, 4) < q;
      const sx = scx === 1 ? x - dx : Math.round(CX + (x - CX) / scx) - dx;
      const i = useB ? at(B, sx, sy) : at(A, sx, sy);
      if (i >= 0) put(img, useB ? B : A, i, x, y);
    }
  }
}

// ---------- клетки: лимон, нарезанный на блоки 4×4 (шаг сетки) ----------
const CELLS = [];
for (let j = -10; j <= 10; j++) for (let i = -12; i <= 12; i++) {
  const cxi = CX + 4 * i, cyi = CY + 4 * j;                     // центр клетки
  if (at(LEMON, cxi, cyi) < 0) continue;
  // цвет клетки — преобладающий в блоке 4×4 (чтобы дизерные переходы не давали «мозаику»)
  const cnt = new Map(), mcnt = new Map();
  for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) {
    const il = at(LEMON, cxi - 2 + xx, cyi - 2 + yy); if (il >= 0) { const k = key([LEMON.data[il], LEMON.data[il + 1], LEMON.data[il + 2]]); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const im = at(MAND, cxi - 2 + xx, cyi - 2 + yy); if (im >= 0) { const k = key([MAND.data[im], MAND.data[im + 1], MAND.data[im + 2]]); mcnt.set(k, (mcnt.get(k) || 0) + 1); }
  }
  const best = (m) => { let bk = null, bv = -1; for (const [k, v] of m) if (v > bv) { bv = v; bk = k; } return bk; };
  const lk = best(cnt), mk = best(mcnt);
  const lc = [lk >> 16, (lk >> 8) & 255, lk & 255];
  const mc = mk == null ? MSHADE[3] : [mk >> 16, (mk >> 8) & 255, mk & 255];
  CELLS.push({ i, j, hx: cxi - 2, hy: cyi - 2, lc, ls: SHADE_IDX.has(key(lc)) ? SHADE_IDX.get(key(lc)) : 1, mc });
}

// ---------- цели: слово клетками сетки + зелёные коммиты по краям (полоса слова остаётся тёмной) ----------
const WT = gridText({ cols: COLS }, WORD, 1);
const isWord = new Uint8Array(COLS * ROWS), nearW = new Uint8Array(COLS * ROWS);
for (const p of WT.cells) {
  isWord[p.r * COLS + p.c] = 1;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const c = p.c + dx, r = p.r + dy;
    if (c >= 0 && r >= 0 && c < COLS && r < ROWS) nearW[r * COLS + c] = 1;
  }
}
const NE_C1 = Math.floor((COLS - WT.width) / 2) + 4 + 1 + 3;   // последняя колонка «НЕ» (Н + пробел + Е)
const nGreen = CELLS.length - WT.cells.length;
const cand = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const k = r * COLS + c, end = c <= 1 || c >= COLS - 2;
  if (isWord[k]) continue;
  if (r >= 1 && r <= 5 && !end) continue;                         // полоса слова — только буквы
  let bonus = r === ROWS - 1 ? 0.75 : 0;                           // снизу зелени больше (как в GitHub)
  if (end) bonus += 0.4;
  cand.push({ c, r, score: hash2(c, r, 101) + bonus });
}
cand.sort((a, b) => b.score - a.score);
const targets = [
  ...WT.cells.map((p) => ({ c: p.c, r: p.r, kind: p.c <= NE_C1 ? 1 : 2 })),   // 1 = «НЕ» (лимон), 2 = «МАНДАРИН» (мандарин)
  ...cand.slice(0, nGreen).map((g) => ({ c: g.c, r: g.r, kind: 0 })),
].sort((a, b) => a.c - b.c || b.kind - a.kind || a.r - b.r);
const srcs = CELLS.slice().sort((a, b) => a.i - b.i || a.j - b.j);
let T_DONE = 0;
srcs.forEach((cell, k) => {
  const g = targets[k % targets.length];
  cell.tgt = g; cell.tx = GRID_X + STEP * g.c + 1.5; cell.ty = GRID_Y + STEP * g.r + 1.5;
  cell.dep = TL.fly0 + TL.stag * clamp((g.c - 2) / 50) + hash2(k, 1, 7) * 0.06;      // вылет: слева направо
  cell.dep2 = TL.ret0 + TL.stag2 * clamp((50 - g.c) / 50) + hash2(k, 2, 7) * 0.24;   // возврат: справа налево, с россыпью
  cell.tw = hash2(k, 3, 7) < 0.16; cell.twk = Math.floor(hash2(k, 4, 7) * 9);
  const gu = hash2(k, 5, 7);
  cell.gc = GREENS[gu < 0.22 ? 0 : 1 + Math.floor((gu - 0.22) * 2.56)];
  if (g.kind === 2) T_DONE = Math.max(T_DONE, cell.dep + TL.fl);
});
const WORDC = [null, SHADE[1], MSHADE[1]], TWINK = [GREENS[0], SHADE[0], MSHADE[0]];
const BLOB = new E.Img(W, H);                           // «клеточный» мандарин, в который собирается слово
for (const c of CELLS) BLOB.rect(c.hx, c.hy, 4, 4, c.mc);

// фон-сетка: тусклый «призрачный» граф (виден с первого кадра), клетки под словом и вокруг — пустые
const baseLvl = (c, r) => {
  if (isWord[r * COLS + c] || nearW[r * COLS + c]) return 0;
  const u = hash2(c, r, 5);
  return u < 0.3 ? 0 : u < 0.55 ? 1 : u < 0.75 ? 2 : u < 0.9 ? 3 : 4;
};
const DIM = [PAL.gh0, mix(PAL.gh1, PAL.bgDark, 0.74), mix(PAL.gh2, PAL.bgDark, 0.7), mix(PAL.gh3, PAL.bgDark, 0.64), mix(PAL.gh4, PAL.bgDark, 0.56)];

// ---------- кадр ----------
function fly(img, c, u, back) {
  const pos = (uu) => { const e = ease(uu); return [lerp(c.hx + 2, c.tx, e), lerp(c.hy + 2, c.ty, e)]; };
  const [x, y] = pos(u);
  img.rect(Math.round(x) - 1, Math.round(y) - 1, 3, 3, back ? (u < 0.12 ? WHITE : c.mc) : c.lc);
  for (let k = 1; k <= 2; k++) {                        // хвост из двух более тёмных «следов»
    const uu = u - 0.09 * k; if (uu <= 0) break;
    const [xx, yy] = pos(uu);
    img.rect(Math.round(xx), Math.round(yy), 2, 2, back ? MSHADE[2 + (k > 1 ? 1 : 0)] : SHADE[Math.min(3, c.ls + k)]);
  }
}
function drawGrid(img, s, f) {
  E.heatmap(img, GRID_X, GRID_Y, { colors: DIM, level: baseLvl });
  for (const c of CELLS) {
    const g = c.tgt, land = c.dep + TL.fl;
    if (s < land || s >= c.dep2) continue;
    const x = GRID_X + STEP * g.c, y = GRID_Y + STEP * g.r;
    let col = WORDC[g.kind] || c.gc;
    if (s < land + 0.17 || s >= c.dep2 - 0.08) col = WHITE;                                   // вспышка на посадке / перед взлётом
    else if (g.kind === 2 && s >= T_DONE && s < T_DONE + 0.09) col = WHITE;                    // «поп»: слово собрано
    else if (g.kind === 1 && Math.floor((s - T_DONE) / 0.75) !== Math.floor((s - T_DONE - 0.083) / 0.75) && s > T_DONE) col = WHITE; // «НЕ» подмигивает
    else if (c.tw && (f + c.twk) % (g.kind ? 9 : 13) === 0) col = TWINK[g.kind];               // огоньки-мерцание
    img.rect(x, y, 3, 3, col);
    if (g.kind && s < land + 0.3) spark(img, x + 1, y + 1, (s - land) / 0.3);
  }
}
function burst(img, s, t0, dur, x0, y0, r0, n, sp, seed, big) {
  if (s < t0 || s >= t0 + dur) return;
  const age = (s - t0) / dur;
  for (let i = 0; i < n; i++) {
    const a = hash2(i, 1, seed) * TAU, v = sp * (0.5 + 0.5 * hash2(i, 2, seed));
    const x = Math.round(x0 + Math.cos(a) * (r0 + v * age)), y = Math.round(y0 + Math.sin(a) * (r0 * 0.85 + v * 0.75 * age) + 10 * age * age);
    if (!big) spark(img, x, y, age);
    else {
      const r = Math.round(2 * (1 - age));
      if (r > 0) { img.rect(x - r, y, 2 * r + 1, 1, PAL.lemon); img.rect(x, y - r, 1, 2 * r + 1, PAL.lemon); }
      img.set(x, y, age < 0.5 ? PAL.white : PAL.lemon);
    }
  }
}
function ring(img, s) {
  const a = (s - TL.fl0) / 0.5; if (a < 0 || a >= 1) return;
  const rr = 8 + 78 * easeOut(a), col = a < 0.25 ? WHITE : a < 0.6 ? SHADE[1] : SHADE[2];
  for (let k = 0; k < 64; k++) { const an = k / 64 * TAU; img.set(Math.round(CX + Math.cos(an) * rr), Math.round(CY + Math.sin(an) * rr * 0.8), col); }
}

module.exports = {
  id: 'D1',
  title: 'D1 «Мандарин → Лимон дизером»',
  essence: 'Мандарин тает дизером в лимон, тот лопается на клетки и пишут «НЕ МАНДАРИН» в сетке; слово собирается обратно в мандарин.',
  fires: 'искры',
  seconds: SEC, fps: FPS, bg: PAL.bgDark,
  stripAt: [0.03, 0.225, 0.42, (T_DONE + 0.45) / SEC],
  cells: CELLS.length, greens: cand.slice(0, nGreen).length, tDone: T_DONE,
  draw(img, t) {
    const s = t * SEC, f = Math.floor(t * N);
    img.clear(PAL.bgDark);
    // тень: есть, пока фрукт (или его клетки) на месте
    let home = 0;
    if (s >= TL.fly0 && s < TL.heal0) for (const c of CELLS) if (s < c.dep || s >= c.dep2 + TL.fl2) home++;
    const sh = s < TL.fly0 || s >= TL.heal0 ? 1 : home / CELLS.length;
    if (sh > 0.02) E.shadow(img, CX, SH_Y, SH_RX * (0.6 + 0.4 * sh), PAL.gray3, 0.9 * sh);
    // свечение: «вдох» перед взрывом, вспышка, «заживление»
    const inh = ease(tw(s, TL.inh0, TL.inh1));
    if (inh > 0 && s < TL.fly0) glow(img, CX, CY, 34 + Math.round(14 * inh), PAL.lemon, 0.25 + 0.6 * inh);
    const fl = tw(s, TL.fl0, TL.fl0 + 0.25);
    if (fl > 0 && fl < 1) glow(img, CX, CY, 40, PAL.white, 0.85 * (1 - fl));
    const hl = tw(s, TL.heal0, TL.heal0 + 0.2);
    if (hl > 0 && hl < 1) glow(img, CX, CY, 44, PAL.mandarin, 0.6 * (1 - hl));
    drawGrid(img, s, f);
    // фрукт → клетки
    if (s < TL.fl0) {
      const shk = s >= TL.sh0 && s < TL.sh1, e = f % 2;                        // вздрог: ±1 px, сплющивание, «ударная» вспышка
      const dx = shk ? (e ? 1 : -1) : 0, q = shk ? (e ? 0.03 : -0.03) : 0;
      const sc = 1 + 0.12 * inh;
      morph(img, ease(tw(s, TL.m0, TL.m1)), shk && f % 3 === 0 ? MAND_HIT : MAND, LEMON, dx, (1 + q) * sc, (1 - q) * sc);
      if (shk && e) for (let k = 0; k < 8; k++) {                              // «!!!» — линии удивления вокруг
        const a = k / 8 * TAU + 0.39, x0 = CX + Math.cos(a) * (R + 6), y0 = CY + Math.sin(a) * (R + 6), x1 = CX + Math.cos(a) * (R + 13), y1 = CY + Math.sin(a) * (R + 13);
        img.line(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), PAL.white);
        img.line(Math.round(x0) + 1, Math.round(y0), Math.round(x1) + 1, Math.round(y1), PAL.white);
      }
    } else if (s < TL.heal0) {
      for (const c of CELLS) {
        if (s < TL.fly0) { img.rect(c.hx, c.hy, 3, 3, WHITE); continue; }     // вспышка: лимон «пикселизуется» белым
        if (s < c.dep2) {
          if (s < c.dep) img.rect(c.hx, c.hy, 4, 4, c.lc);                     // ещё дома
          else { const u = (s - c.dep) / TL.fl; if (u < 1) fly(img, c, u, false); }
        } else {
          const u = (s - c.dep2) / TL.fl2;
          if (u < 1) fly(img, c, u, true); else img.rect(c.hx, c.hy, 4, 4, c.mc);
        }
      }
    } else morph(img, ease(tw(s, TL.heal0, TL.heal1)), BLOB, MAND);
    // искры
    burst(img, s, TL.sh0, 0.45, CX, CY, R, 14, 60, 41, true);                  // вздрог
    const p = ease(tw(s, TL.m0, TL.m1));
    if (p > 0 && p < 1) for (let k = 0; k < 22; k++) {                         // с фронта «таяния»
      const fx = hash2(k, 1, 13), age = (p * (1 + K) - K * 0.5 - fx) / 0.22;
      if (age <= 0 || age >= 1) continue;
      const x = lerp(BB.x0 + 8, BB.x1 - 8, fx) + (hash2(k, 2, 13) - 0.5) * 12 * age, y = CY + (hash2(k, 3, 13) - 0.5) * 44 - 10 * age;
      spark(img, Math.round(x), Math.round(y), age);
    }
    burst(img, s, TL.fl0, 0.6, CX, CY, 6, 30, 110, 43);                        // взрыв
    ring(img, s);
    if (s >= T_DONE && s < TL.ret0) for (let k = 0; k < 12; k++) {             // огоньки над словом
      const w = WT.cells[Math.floor(hash2(k, 1, 17) * WT.cells.length)], age = ((s - T_DONE) / 0.9 + hash2(k, 2, 17)) % 1;
      spark(img, Math.round(GRID_X + STEP * w.c + 1.5 + Math.sin(age * TAU + k) * 1.5), Math.round(GRID_Y + STEP * w.r - 1 - age * 16), age, PAL.white, PAL.lemon);
    }
    burst(img, s, TL.heal0, 0.4, CX, CY, R, 12, 50, 47);                       // сборка
  },
};
