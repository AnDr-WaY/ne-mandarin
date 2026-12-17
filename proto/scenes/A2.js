'use strict';
// A2 «Тетрис-коммиты».
// В стакан (contribution-сетка 53×7) сверху падают блоки-коммиты: лимонно-жёлтые и мандариново-оранжевые.
// Когда неделя (столбец) сложена — сверху падает искра, столбец вспыхивает и превращается в зелёные клетки,
// а клетки слова остаются лимонными: из графа проступает «НЕ МАНДАРИН». Потом всё осыпается искрами → луп.
// Всё детерминировано: расписание падения считается один раз при загрузке, draw(img, t) — чистая функция от t.
const E = require('../engine');
const { PAL, hash2, tw, mix, bayer, spark, gridText } = E;

const FPS = 12, SECONDS = 8.5, N = Math.round(FPS * SECONDS); // 102 кадра
const X0 = 14, Y0 = 104, PITCH = 4, COLS = 53, ROWS = 7;   // сетка 212×27 внизу стакана
const WELL = { x0: 13, y0: 33, x1: 225, y1: 130 };         // внутренность стакана (включительно)
const EMPTY = E.mix(PAL.bgPanel, PAL.bgPanel2, 0.5);
const GH = [PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4];
const LEMON_PAL = { base: PAL.lemon, light: PAL.lemonLight, dark: PAL.lemonDark, deep: PAL.lemonDeep };
const MAND_PAL = { base: PAL.mandarin, light: PAL.mandLight, dark: PAL.mandDark, deep: PAL.mandDeep };
const FLASH = { lemon: { base: PAL.lemonLight, light: PAL.white, dark: PAL.lemon, deep: PAL.lemonDark },
                mandarin: { base: PAL.mandLight, light: PAL.white, dark: PAL.mandarin, deep: PAL.mandDark } };

const SPAWN0 = 1, SPAWN_STEP = 2;   // первый блок на 3-м кадре, дальше каждые 2 кадра
const FALL_PX = 12;                 // шаг падения, px за кадр (3 клетки)
const SPARK_FRAMES = 7;             // искра летит до вершины столбца 7 кадров
const CRUMBLE = 82;                 // 6.83 с — начало осыпания
const LETTER_CRUMBLE = 89;          // буквы держатся дольше

const cellX = (c) => X0 + c * PITCH, cellY = (r) => Y0 + r * PITCH;
const level = (c, r) => Math.min(3, Math.floor(hash2(c, r, 3) * 4));

// ---------- расписание ----------
// Макро-клетка = 2×2 клетки сетки; macro-строка 0 → строки сетки 1–2, строка 2 → строки 5–6. Строка 0 — для искр.
const M = (mc, mr) => [[2 * mc, 2 * mr + 1], [2 * mc + 1, 2 * mr + 1], [2 * mc, 2 * mr + 2], [2 * mc + 1, 2 * mr + 2]];
const MR = (c0, c1, r0, r1) => { const out = []; for (let a = c0; a <= c1; a++) for (let b = r0; b <= r1; b++) out.push(...M(a, b)); return out; };

function buildSchedule() {
  const raw = [];
  const P = (g, shape, step, cells) => raw.push({ g, shape, step, cells });
  const MOTIFS = ['B', 'A', 'C', 'B', 'A', 'C'];
  for (let g = 0; g < 6; g++) {
    const B = 4 * g, m = MOTIFS[g];
    if (m === 'A') { P(g, 'O', 0, MR(B, B + 1, 1, 2)); P(g, 'O', 1, MR(B + 2, B + 3, 1, 2)); P(g, 'I', 2, MR(B, B + 3, 0, 0)); }
    else if (m === 'B') {
      P(g, 'O', 0, MR(B + 1, B + 2, 1, 2));
      P(g, 'J', 1, [...MR(B, B, 0, 2), ...MR(B + 1, B + 1, 0, 0)]);
      P(g, 'L', 1, [...MR(B + 3, B + 3, 0, 2), ...MR(B + 2, B + 2, 0, 0)]);
    } else {
      P(g, 'L', 0, [...MR(B, B, 1, 1), ...MR(B, B + 2, 2, 2)]);
      P(g, 'J', 1, [...MR(B + 1, B + 3, 1, 1), ...MR(B + 3, B + 3, 2, 2)]);
      P(g, 'I', 2, MR(B, B + 3, 0, 0));
    }
  }
  P(6, 'D', 0, MR(25, 25, 1, 2));
  P(6, 'J', 1, [...MR(24, 24, 0, 2), ...MR(25, 25, 0, 0)]);
  P(7, 'I', 0, [[52, 4], [52, 5], [52, 6]]);
  P(7, 'I', 1, [[52, 1], [52, 2], [52, 3]]);
  raw.sort((a, b) => a.g - b.g || a.step - b.step);   // волна слева направо, внутри группы — по опоре

  // проверка: каждая клетка строк 1–6 покрыта ровно один раз
  const cover = new Map();
  for (const p of raw) for (const [c, r] of p.cells) { const k = c + ',' + r; cover.set(k, (cover.get(k) || 0) + 1); }
  for (let c = 0; c < COLS; c++) for (let r = 1; r < ROWS; r++) if (cover.get(c + ',' + r) !== 1) throw new Error('tiling hole at ' + c + ',' + r);

  const comp = new Array(COLS).fill(-1);
  const pieces = raw.map((p, k) => {
    const cs = p.cells.map((q) => q[0]), rs = p.cells.map((q) => q[1]);
    const cmin = Math.min(...cs), cmax = Math.max(...cs), rmin = Math.min(...rs), rmax = Math.max(...rs);
    const fy = cellY(rmin), fh = (rmax - rmin + 1) * PITCH - 1;
    const D0 = fy + fh - WELL.y0;                 // от «полностью скрыт над стаканом» до места
    const steps = Math.ceil(D0 / FALL_PX);
    const spawn = SPAWN0 + SPAWN_STEP * k, land = spawn + steps;
    for (let c = cmin; c <= cmax; c++) comp[c] = Math.max(comp[c], land);
    const kind = k % 3 === 1 ? 'mandarin' : 'lemon';
    return { k, g: p.g, shape: p.shape, cells: p.cells, set: new Set(p.cells.map((q) => q[0] + ',' + q[1])),
             cmin, cmax, rmin, rmax, fy, fh, D0, steps, stepPx: D0 / steps, spawn, land, kind,
             pal: kind === 'lemon' ? LEMON_PAL : MAND_PAL };
  });
  const sparkAt = [], lockAt = [];
  for (let c = 0; c < COLS; c++) { sparkAt[c] = comp[c] + 1 + ((c * 7) % 8) * 0.3; lockAt[c] = sparkAt[c] + SPARK_FRAMES; }
  return { pieces, comp, sparkAt, lockAt };
}
const S = buildSchedule();
const PIECES = S.pieces, LOCK = S.lockAt, SPARK_AT = S.sparkAt;
const LAST_LOCK = Math.max(...LOCK);
const FIRST_LOCK = Math.min(...LOCK);

// клетки слова в сетке
const LETTERS = new Set(gridText({ cols: COLS }, 'НЕ МАНДАРИН', 1).cells.map((p) => p.c + ',' + p.r));
const isLetter = (c, r) => LETTERS.has(c + ',' + r);
// кадр, в котором клетка осыпается
const leaveAt = (c, r) => (isLetter(c, r) ? LETTER_CRUMBLE + c * 0.1 : CRUMBLE + c * 0.16 + (ROWS - 1 - r) * 0.3);

// заголовок «НЕ МАНДАРИН» сверху (dim → загорается по мере запирания столбцов)
const TITLE = 'НЕ МАНДАРИН';
const TS = 3, TY = 9, TITLE_CX = 114;
const CHAR_COLS = []; { let x = 0; for (const ch of TITLE) { CHAR_COLS.push(x); x += (E.FONT[ch] ? E.FONT[ch][0].length : 2) + 1; } }
const TITLE_W = CHAR_COLS[TITLE.length - 1] + E.FONT[TITLE[TITLE.length - 1]][0].length;
const TX = Math.round(TITLE_CX - (TITLE_W * TS) / 2);
const C0 = Math.floor((COLS - TITLE_W) / 2);

// ---------- примитивы с клипом по стакану ----------
function R(img, x, y, w, h, c) {
  const x0 = Math.max(x, WELL.x0), y0 = Math.max(y, WELL.y0), x1 = Math.min(x + w, WELL.x1 + 1), y1 = Math.min(y + h, WELL.y1 + 1);
  if (x1 > x0 && y1 > y0) img.rect(x0, y0, x1 - x0, y1 - y0, c);
}
function RF(img, x, y, w, h, fn) {
  for (let yy = Math.max(y, WELL.y0); yy < Math.min(y + h, WELL.y1 + 1); yy++)
    for (let xx = Math.max(x, WELL.x0); xx < Math.min(x + w, WELL.x1 + 1); xx++) { const c = fn(xx, yy); if (c) img.set(xx, yy, c); }
}
// Блок-полимино: клетки 4×4 (3 px + пропуск), тёмный контур, светлая грань сверху/слева, тёмная снизу/справа, дизер в «тени».
function drawPoly(img, p, dy, pal, texture) {
  for (const [c, r] of p.cells) R(img, cellX(c) - 1, cellY(r) + dy - 1, 5, 5, pal.deep);
  for (const [c, r] of p.cells) R(img, cellX(c), cellY(r) + dy, 4, 4, pal.base);
  for (const [c, r] of p.cells) {
    const x = cellX(c), y = cellY(r) + dy;
    const up = p.set.has(c + ',' + (r - 1)), lf = p.set.has((c - 1) + ',' + r), dn = p.set.has(c + ',' + (r + 1)), rt = p.set.has((c + 1) + ',' + r);
    if (!up) R(img, x, y, 4, 1, pal.light);
    if (!lf) R(img, x, y, 1, 4, pal.light);
    if (!dn) R(img, x, y + 3, 4, 1, pal.dark);
    if (!rt) R(img, x + 3, y, 1, 4, pal.dark);
    if (texture) {
      const k = (c - p.cmin + 0.5) / (p.cmax - p.cmin + 1) + (r - p.rmin + 0.5) / (p.rmax - p.rmin + 1);
      if (k > 1) RF(img, x, y, 3, 3, (px, py) => (bayer(px, py, 2) < (k - 1) * 0.5 ? pal.dark : null));
    }
  }
}
function dtext(img, x, y, s, color, scale, keep) {
  const w = E.textWidth(s, scale), h = 5 * scale, tmp = new E.Img(w, h);
  tmp.text(0, 0, s, color, { scale });
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = tmp.get(i, j); if (c !== '#000000' && bayer(x + i, y + j, 2) < keep) img.set(x + i, y + j, c); }
}

// спрайты фруктов рисуют через set/rect — даём им «холст» с клипом по стакану
const clipImg = (img) => ({
  set(x, y, c) { x = Math.floor(x); y = Math.floor(y); if (x >= WELL.x0 && x <= WELL.x1 && y >= WELL.y0 && y <= WELL.y1) img.set(x, y, c); },
  rect(x, y, w, h, c) { R(img, x, y, w, h, c); },
});
function drawFruitPiece(img, p, dy) {
  const cx = cellX(p.cmin) + 7, cy = cellY(p.rmin) + 7 + dy;
  if (p.kind === 'lemon') E.lemon(clipImg(img), cx, cy + 1, 6); else E.mandarin(clipImg(img), cx, cy, 7, {});
}

// ---------- слои ----------
function drawWell(img) {
  img.rect(11, WELL.y0 - 1, 2, 135 - WELL.y0 + 1, PAL.bgPanel2);
  img.rect(WELL.x1 + 1, WELL.y0 - 1, 2, 135 - WELL.y0 + 1, PAL.bgPanel2);
  img.rect(11, WELL.y1 + 1, WELL.x1 + 3 - 11, 2, PAL.bgPanel2);
  // дизерная тень вдоль стен
  img.dither(WELL.x0, WELL.y0, 1, Y0 - 1 - WELL.y0, PAL.bgPanel, 0.5, 2);
  img.dither(WELL.x1, WELL.y0, 1, Y0 - 1 - WELL.y0, PAL.bgPanel, 0.5, 2);
  // пустой стакан-сетка
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) img.rect(cellX(c), cellY(r), 3, 3, EMPTY);
}
function drawPieces(img, f) {
  for (const p of PIECES) {
    if (f < p.spawn) continue;
    const n = f - p.spawn;
    if (n < p.steps) {
      for (const [c, r] of p.cells) img.fill(cellX(c), cellY(r), 3, 3, (px, py) => (bayer(px, py, 2) < 0.34 ? p.pal.light : null)); // призрак места
      if (p.shape === 'O') drawFruitPiece(img, p, -Math.round(p.D0 - p.stepPx * n)); else drawPoly(img, p, -Math.round(p.D0 - p.stepPx * n), p.pal, false);
    } else {
      if (p.cells.every(([c]) => f >= LOCK[c])) continue;    // столбцы уже заперты — их рисует drawLocked
      drawPoly(img, p, 0, n - p.steps < 2 ? FLASH[p.kind] : p.pal, true);
    }
  }
}
function drawLocked(img, f) {
  for (let c = 0; c < COLS; c++) {
    const L = LOCK[c];
    if (f < L) continue;
    const ph = f - L;
    img.rect(cellX(c) - 1, Y0 - 1, c < COLS - 1 ? 5 : 4, ROWS * PITCH + 1, PAL.bgDark);
    for (let r = 0; r < ROWS; r++) {
      const F = leaveAt(c, r), x = cellX(c), y = cellY(r);
      img.rect(x, y, 3, 3, EMPTY);
      if (f >= F) continue;                                      // клетка улетела искрой, стакан снова пустой
      if (ph < 2) { img.rect(x, y, 3, 3, PAL.white); continue; } // вспышка
      let col = isLetter(c, r) ? PAL.lemon : GH[level(c, r)];
      if (isLetter(c, r) && f >= LAST_LOCK + 4 && f < CRUMBLE) { const d = x + y - (f - LAST_LOCK - 4) * 7; if (d >= 0 && d < 8 && bayer(x, y, 2) < 0.7) col = PAL.lemonLight; }
      const keep = f >= F - 2 ? (F - f) / 3 : 1;
      img.fill(x, y, 3, 3, (px, py) => {
        if (bayer(px, py, 2) >= keep) return null;              // осыпается дизером
        if (ph === 2 && bayer(px, py, 4) < 0.5) return PAL.white; // вспышка растворяется
        return col;
      });
    }
  }
}
function drawSparks(img, f) {
  // искра-довершитель летит в столбец
  for (let c = 0; c < COLS; c++) {
    const s = SPARK_AT[c];
    if (f < s || f >= LOCK[c]) continue;
    const n = f - s, x = cellX(c) + 1, y = Math.round(WELL.y0 + 3 + n * ((Y0 + 1 - WELL.y0 - 3) / SPARK_FRAMES));
    const arm = n === 0 ? 2 : 1;                                // рождается звездой, летит крестом
    img.rect(x - arm, y, arm * 2 + 1, 1, PAL.fire2); img.rect(x, y - arm, 1, arm * 2 + 1, PAL.fire2);
    img.set(x, y, PAL.fire0);
    for (let k = 1; k <= 3; k++) if (y - 3 * k > WELL.y0) img.set(x, y - 3 * k, k === 1 ? PAL.fire1 : k === 2 ? PAL.fire2 : PAL.fire3);
    if (n % 2 === 1) { img.set(x - 1, y - 1, PAL.fire1); img.set(x + 1, y + 1, PAL.fire1); }
  }
  // вспышка запирания: три искры вверх
  for (let c = 0; c < COLS; c++) {
    const L = LOCK[c];
    if (f < L || f >= L + 5) continue;
    const lem = [...Array(ROWS).keys()].some((r) => isLetter(c, r));
    for (let j = 0; j < 3; j++) {
      const age = (f - L + j * 0.7) / 5;
      spark(img, cellX(c) + 1 + Math.round((j - 1) * 5 * age), Y0 + 1 - Math.round(12 * age), age,
            lem ? PAL.lemonLight : PAL.fire0, lem ? PAL.lemonDark : PAL.fire2);
    }
  }
  // огоньки на готовом графе
  for (let c = 0; c < COLS; c++) {
    if (f < LOCK[c] + 3) continue;
    for (let r = 0; r < ROWS; r++) {
      if (hash2(c, r, 7) >= 0.035 || f >= leaveAt(c, r)) continue;
      const cyc = (f + Math.floor(hash2(c, r, 8) * 12)) % 12;
      if (cyc >= 6) continue;
      const lem = isLetter(c, r);
      spark(img, cellX(c) + 1, cellY(r) + 1, cyc / 6, lem ? PAL.lemonLight : PAL.white, lem ? PAL.lemon : PAL.gh1);
    }
  }
  // угольки: над запертыми столбцами поднимаются искры
  for (let c = 0; c < COLS; c++) {
    if (hash2(c, 0, 4) >= 0.66) continue;
    const m0 = Math.ceil((LOCK[c] + 2) / 12);
    for (let m = m0; ; m++) {
      const st = m * 12 + Math.floor(hash2(c, m, 9) * 12);
      if (st + 12 > CRUMBLE) break;
      const age = (f - st) / 12;
      if (age < 0 || age >= 1) continue;
      const x = cellX(c) + 1 + Math.round((hash2(c, m, 10) - 0.5) * 10 * age), y = Y0 - 2 - Math.round(26 * age);
      spark(img, x, y, age, hash2(c, m, 11) < 0.3 ? PAL.fire0 : PAL.fire1, PAL.fire2);
    }
  }
  // осыпание: клетка → искра
  for (let c = 0; c < COLS; c++) {
    if (f < LOCK[c]) continue;
    for (let r = 0; r < ROWS; r++) {
      const F = leaveAt(c, r), age = (f - F) / 6;
      if (f < F || age >= 1) continue;
      const lem = isLetter(c, r);
      spark(img, cellX(c) + 1 + Math.round((hash2(c, r, 5) - 0.5) * 10 * age), cellY(r) + 1 + Math.round(12 * age * age), age,
            lem ? PAL.lemonLight : PAL.fire0, lem ? PAL.lemonDark : PAL.fire2);
    }
  }
}
function drawTitle(img, f) {
  const fade = tw(f, CRUMBLE, CRUMBLE + 8);
  const shine = f >= LAST_LOCK + 4 && f < CRUMBLE ? (f - LAST_LOCK - 4) * 7 : -100;
  for (let k = 0; k < TITLE.length; k++) {
    const ch = TITLE[k];
    if (ch === ' ') continue;
    const g = E.FONT[ch], col = Math.min(COLS - 1, C0 + CHAR_COLS[k]);
    const litAt = LOCK[col] + 2, lit = f >= litAt;
    const base = lit ? mix(PAL.lemon, PAL.inkDim, fade) : PAL.inkDim;
    for (let j = 0; j < 5; j++) for (let i = 0; i < g[j].length; i++) {
      if (g[j][i] !== '#') continue;
      const px = TX + (CHAR_COLS[k] + i) * TS, py = TY + j * TS;
      let c = base;
      if (lit && f - litAt < 3) c = PAL.lemonLight;
      else if (lit && shine >= 0) { const d = px + py - shine; if (d >= 0 && d < 10 && bayer(px, py, 2) < 0.7) c = PAL.lemonLight; }
      img.rect(px, py, TS, TS, c);
    }
  }
}
function drawCounter(img, f) {
  // «НЕДЕЛИ 00/53»: считает запертые столбцы; при осыпании растворяется и начинается заново
  let shown = LOCK.filter((L) => f >= L + 2).length, keep = 1;
  if (f >= CRUMBLE && f < CRUMBLE + 6) { shown = COLS; keep = (CRUMBLE + 6 - f) / 6; }
  else if (f >= CRUMBLE + 6 && f < CRUMBLE + 12) { shown = 0; keep = (f - CRUMBLE - 5) / 6; }
  else if (f >= CRUMBLE + 12) shown = 0;
  const num = String(shown).padStart(2, '0') + '/53';
  const nx = 233 - E.textWidth(num, 2), lx = 233 - E.textWidth('НЕДЕЛИ', 1);
  dtext(img, lx, 6, 'НЕДЕЛИ', PAL.inkDim, 1, f >= CRUMBLE && f < CRUMBLE + 6 ? keep : 1);
  dtext(img, nx, 13, num, shown === COLS ? PAL.lemon : PAL.ink, 2, keep);
}
function drawNext(img, f) {
  // окно «NEXT»: что упадёт дальше — лимон, мандарин или искра; когда всё сложено — лимон (это и есть ответ)
  img.rect(7, 4, 26, 26, PAL.bgPanel2);
  img.rect(8, 5, 24, 24, PAL.bgDark2);
  E.text(img, 20 - Math.floor(E.textWidth('NEXT', 1) / 2), 24, 'NEXT', PAL.inkDim, { scale: 1 });
  const cx = 20, cy = 13;
  let mode, since;
  const idx = PIECES.findIndex((p) => p.spawn > f);
  if (f >= N - 6) { mode = PIECES[0].kind; since = f - (N - 6); }
  else if (idx >= 0) { mode = PIECES[idx].kind; since = f - (idx > 0 ? PIECES[idx - 1].spawn : -9); }
  else if (f < LAST_LOCK + 3) { mode = 'spark'; since = f - PIECES[PIECES.length - 1].spawn; }
  else if (f < CRUMBLE) { mode = 'lemon'; since = f - (LAST_LOCK + 3); }
  else mode = 'none';
  if (mode === 'none') {  // лимон в окне лопается искрами
    for (let j = 0; j < 5; j++) { const age = (f - CRUMBLE + j * 0.4) / 5; if (age < 1) spark(img, cx + Math.round((j - 2) * 5 * age), cy - Math.round(6 * age), age, PAL.lemonLight, PAL.lemonDark); }
    return;
  }
  const bob = mode === 'lemon' && f >= LAST_LOCK + 3 ? Math.round(Math.sin((f - LAST_LOCK - 3) * 0.5)) : 0;
  if (mode === 'lemon') E.lemon(img, cx, cy + bob, 7);
  else if (mode === 'mandarin') E.mandarin(img, cx, cy + bob, 7, {});
  else { const a = (f % 6) / 6; spark(img, cx, cy, a, PAL.fire0, PAL.fire2); }
  if (since >= 0 && since < 4) spark(img, cx, cy, since / 4, PAL.white, PAL.lemonLight);
}

module.exports = {
  id: 'A2',
  title: 'A2 «Тетрис-коммиты»',
  essence: 'Блоки-коммиты падают в стакан-сетку; неделя вспыхивает и зеленеет, из графа проступает «НЕ МАНДАРИН». Осыпается искрами.',
  fires: 'искры',
  seconds: SECONDS, fps: FPS, bg: PAL.bgDark,
  stripAt: [0.08, 0.31, 0.62, 0.83],
  draw(img, t) {
    const f = Math.floor(t * N + 0.5) % N;
    img.clear(PAL.bgDark);
    drawTitle(img, f);
    drawCounter(img, f);
    drawNext(img, f);
    drawWell(img);
    drawPieces(img, f);
    drawLocked(img, f);
    drawSparks(img, f);
  },
};
