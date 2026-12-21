'use strict';
// D2b «Карточка профиля-глитч» — баннер Discord 600×240 (логический холст 200×80, ×3).
// Перенос сюжета D2: курсор печатает «МАНДАРИН», аватар глитчится в мандарин; глитч-полосы + RGB-сдвиг,
// слово зачёркивается и уходит в зачёркнутый слот «ошибки», печатается «НЕ МАНДАРИН», аватар снова лимон.
// Снизу contribution-сетка 53×7 (клетка 2 + зазор 1) вспыхивает лампочками волной, очистка сканлайном → луп.
// Чистая функция от t: только hash2/bayer/blink, никаких Math.random.
const E = require('../engine');
const { PAL, tw, ease, clamp, blink, hash2, bayer, textWidth, shadow, lemon, mandarin, heatmap } = E;

const W = 200, H = 80, FPS = 12, SEC = 9, N = FPS * SEC;

// --- геометрия (логические px) ---
const CARD = { x: 4, y: 6, w: 194, h: 47 };            // карточка 4..197 × 6..52 — внутри безопасной зоны; доведена до правого края, чтобы текст и сетка встали правее
const AV = { x: 8, y: 8, s: 26 };                     // рамка аватара, интерьер 24×24 (меньше, чтобы bio-текст не заезжал на него)
const IN = 24;
const TX = 43;                                         // левый край колонки имени
const Y_NAME = 11, Y_HANDLE = 18, Y_STRUCK = 23, Y_BIO = 36;   // bio 36..50 — ниже аватара карточки (аватар до строки 33)
const WRONG = 'МАНДАРИН', RIGHT = 'НЕ МАНДАРИН';
const S3 = 3, S2 = 2, BIO_S = 3, BIO_SP = 2 / 3;    // bio — большой текст (scale 3); межбуквенный зазор 2 px вместо 3, чтобы текст прижался правее к краю карточки
const SLOT_BOX = true;
const SLOT = { x: TX - 2, y: Y_STRUCK - 1, w: 0, h: 12 };   // рамка слота «ошибки» (текст + 1 px), w — ниже
const BIO_X = CARD.x + CARD.w - 2 - textWidth(RIGHT, BIO_S, BIO_SP);   // большой текст прижат к правому краю карточки (1 px до рамки): левый низ баннера во всплывающей карточке Discord закрыт аватаром профиля
SLOT.w = textWidth(WRONG, S2) + 4;
const GRID = { x: 39, y: 55, cell: 2, gap: 1, cols: 53 };   // 53×7 → 158×20: 39..196 — прижата к правому краю карточки, 55..74
// Безопасная зона: Discord показывает баннер во всплывающей карточке примерно как 2.83:1 (600×212 из 600×240) —
// сверху и снизу обрезается ~4.7 логических px. Всё содержимое — в строках 5..75, строки 0..4 и 76..79 — только фон.
const SAFE = { y0: 5, y1: 75 };

// --- расписание (кадры по 12 fps; 9 с = 108 кадров) ---
const SCH_WRONG = [10, 12, 14, 16, 18, 21, 24, 27];                   // печать «МАНДАРИН» 0.8–2.25 с
const SCH_RIGHT = [55, 57, 59, 61, 63, 65, 67, 69, 71, 73, 75];      // печать «НЕ МАНДАРИН» 4.6–6.25 с
const F_STRIKE0 = 39, F_STRIKE1 = 43;   // зачёркивание в bio 3.25–3.6 с
const F_JUMP = 49;     // 4.08 с — слово прыгает в зачёркнутый слот
const F_LEMON = 54;    // 4.5 с — аватар снова лимон
const F_WAVE0 = 84, F_WAVE1 = 92;   // волна лампочек 7.0–7.7 с
const F_WIPE = 99;     // 8.25 с — старт очистки (9 кадров до конца)
const G_FROM = 43, G_TO = 53;   // окно глитча

const frameOf = (t) => Math.floor(t * N + 1e-6) % N;
function typed(str, sched, f) { let n = 0; while (n < sched.length && f >= sched[n]) n++; return str.slice(0, n); }
function isKey(f) { return SCH_WRONG.includes(f) || SCH_RIGHT.includes(f); }

// Сила глитча 0..1 для кадра.
function glitchAmt(f) {
  if (f === 31 || f === 36) return 0.3;                        // подёргивания-предвестники
  if (f < G_FROM || f > G_TO) return 0;
  const a = (f - G_FROM) / (G_TO - G_FROM);
  const env = Math.sin(Math.PI * a);
  if (hash2(f, 7, 21) < 0.2) return 0.1;
  return env * (0.45 + 0.55 * hash2(f, 8, 22));
}

// --- аватар: слои лимона и мандарина, смешиваются дизером по прогрессу p ---
let LEMON = null, MAND = null;
function lemonLayer() {
  if (LEMON) return LEMON;
  const L = new E.Img(IN, IN, PAL.bgLight);
  shadow(L, 12, 19, 8);
  lemon(L, 12, 11, 7);
  return (LEMON = L);
}
function mandarinLayer() {
  if (MAND) return MAND;
  const M = new E.Img(IN, IN, PAL.bgLight);
  shadow(M, 12, 19, 8);
  mandarin(M, 12, 13, 7, { leaf: false });
  M.rect(13, 4, 1, 3, PAL.mandDark);   // черенок
  M.rect(14, 4, 4, 2, PAL.leaf);       // лист
  M.rect(14, 5, 4, 1, PAL.leafDark);
  return (MAND = M);
}
function avatarState(f) {
  if (f >= F_LEMON) return { p: 0, ghost: isKey(f) ? 1 : 0 };
  if (f >= F_JUMP) return { p: hash2(f, 3, 61) < 0.5 ? 1 : 0, ghost: 2 };
  const p = ease(tw(f, 16, 29));
  const g = glitchAmt(f);
  return { p, ghost: g > 0 ? 2 : isKey(f) ? 1 : 0 };
}
function avatarLayer(st) {
  const L = lemonLayer(), A = new E.Img(IN, IN, PAL.bgLight);
  if (st.p <= 0) { A.blit(L, 0, 0); return A; }
  if (st.p >= 1) { A.blit(mandarinLayer(), 0, 0); return A; }
  const M = mandarinLayer();
  for (let y = 0; y < IN; y++) for (let x = 0; x < IN; x++) {
    const pl = clamp(st.p * 1.3 - (x / IN) * 0.3);   // мандарин «заражает» слева направо
    A.set(x, y, bayer(x, y, 4) < pl ? M.get(x, y) : L.get(x, y));
  }
  return A;
}

// --- сетка ---
function baseLevel(c, r, salt) {
  const a = hash2(c, r, 3 + salt);
  if (a < 0.42) return 0;
  if (a < 0.70) return 1;
  if (a < 0.86) return 2;
  if (a < 0.95) return 3;
  return 4;
}
const isLamp = (c, r) => hash2(c, r, 51) < 0.4;
function twinkle(c, r, f) {
  return hash2(c, r, 41) < 0.06 && (f + Math.floor(hash2(c, r, 42) * 18)) % 18 === 0 ? PAL.lemon : null;
}
// Лампочка в клетке 2×2: светлая верхняя строка, лимонная нижняя — «лампочка» без ореола
// (ореол в зазорах 1 px при показе ~340 px сливается в шум — проверено на превью).
function lampCell(img, x, y) {
  img.rect(x, y, 2, 1, PAL.lamp);
  img.rect(x, y + 1, 2, 1, PAL.lemon);
}
function drawGrid(img, f, empty) {
  const wave = empty ? 0 : tw(f, F_WAVE0, F_WAVE1);
  const g = glitchAmt(f);
  const salt = g > 0.45 ? 100 + f : 0;
  const litCol = wave * (GRID.cols + 9) - 4;
  const geo = heatmap(img, GRID.x, GRID.y, {
    cell: GRID.cell, gap: GRID.gap, cols: GRID.cols,
    colors: [PAL.gh0, PAL.gh4, PAL.gh3, PAL.gh2, PAL.gh1],
    level: (c, r) => (wave > 0 && c < litCol && !isLamp(c, r)) ? 1 : baseLevel(c, r, salt),
    flash: (c, r) => {
      if (wave > 0 && wave < 1 && Math.abs(c - litCol) < 1.6) return PAL.white;   // фронт волны
      if (wave > 0) return null;
      return twinkle(c, r, f);
    },
  });
  if (wave > 0) {
    for (let r = 0; r < 7; r++) for (let c = 0; c < GRID.cols; c++) {
      if (c >= litCol || !isLamp(c, r)) continue;
      if (hash2(c, r, 60 + (f % 12)) < 0.06) continue;   // лёгкое мигание
      lampCell(img, geo.cellX(c), geo.cellY(r));
    }
  }
}

function drawBio(img, bio) {
  if (!bio) return;
  if (RIGHT.startsWith(bio)) {                         // «НЕ» лимонным, остальное белым
    const head = bio.slice(0, 2), tail = bio.slice(2);
    E.text(img, BIO_X, Y_BIO, head, PAL.lemon, { scale: BIO_S, spacing: BIO_SP });
    if (tail) E.text(img, BIO_X + textWidth('НЕ ', BIO_S, BIO_SP), Y_BIO, tail, PAL.white, { scale: BIO_S, spacing: BIO_SP });
  } else E.text(img, BIO_X, Y_BIO, bio, PAL.white, { scale: BIO_S, spacing: BIO_SP });
}

// mode: 'auto' | 'empty' | 'full'
function build(t, mode) {
  const img = new E.Img(W, H, PAL.bgDark);
  const f = frameOf(t);
  const empty = mode === 'empty';
  // карточка
  img.rect(CARD.x, CARD.y, CARD.w, CARD.h, PAL.bgPanel);
  img.frame(CARD.x, CARD.y, CARD.w, CARD.h, PAL.bgPanel2);
  img.rect(TX, Y_NAME, 44, 4, PAL.gray3);                 // имя (заглушка)
  img.rect(TX, Y_HANDLE, 28, 3, PAL.gray4);               // ник (заглушка)
  for (const dx of [0, 14, 28]) img.rect(150 + dx, Y_NAME + 1, 10, 3, PAL.gray4);   // счётчики
  // аватар
  img.frame(AV.x, AV.y, AV.s, AV.s, PAL.gray3);
  const st = empty ? { p: 0, ghost: 0 } : avatarState(f);
  const A = avatarLayer(st);
  if (st.ghost > 0) {
    for (let y = 0; y < IN; y++) for (let x = 0; x < IN; x++) {
      if (A.get(x, y) === PAL.bgLight) continue;
      img.set(AV.x + 1 + x - st.ghost, AV.y + 1 + y, PAL.red);
      img.set(AV.x + 1 + x + st.ghost, AV.y + 1 + y, PAL.blue);
    }
  }
  img.blit(A, AV.x + 1, AV.y + 1);
  // bio
  let bio = '', typing = false;
  if (!empty) {
    if (f >= SCH_WRONG[0] && f < F_JUMP) { bio = typed(WRONG, SCH_WRONG, f); typing = f <= SCH_WRONG[7] + 1; }
    else if (f >= SCH_RIGHT[0]) { bio = typed(RIGHT, SCH_RIGHT, f); typing = f <= SCH_RIGHT[10] + 1; }
  }
  drawBio(img, bio);
  // зачёркнутый слот «ошибки»
  if (!empty && f >= F_JUMP) {
    if (SLOT_BOX) {
      img.rect(SLOT.x, SLOT.y, SLOT.w, SLOT.h, E.mix(PAL.red, PAL.bgPanel, 0.84));
      img.frame(SLOT.x, SLOT.y, SLOT.w, SLOT.h, E.mix(PAL.red, PAL.bgPanel, 0.5));
    }
    E.text(img, TX, Y_STRUCK, WRONG, PAL.inkDim, { scale: S2 });
    img.rect(TX - 1, Y_STRUCK + 4, textWidth(WRONG, S2) + 2, 2, PAL.red);
  }
  // зачёркивание прямо в bio (до прыжка)
  if (!empty && f >= F_STRIKE0 && f < F_JUMP) {
    const p = tw(f, F_STRIKE0, F_STRIKE1);
    img.rect(BIO_X - 1, Y_BIO + 6, Math.round((textWidth(WRONG, BIO_S, BIO_SP) + 2) * p), 2, PAL.red);
  }
  // курсор
  if (typing || blink(t, 9)) {
    const cw = textWidth(bio, BIO_S, BIO_SP);
    if (BIO_X + cw + 5 <= CARD.x + CARD.w - 1) img.rect(BIO_X + cw + 3, Y_BIO, 2, 15, PAL.lemon);   // курсор после последней буквы
    else img.rect(BIO_X + cw - 6, Y_BIO + 15, 6, 1, PAL.lemon);                                   // строка заполнена: курсор-подчёркивание под последней буквой, внутри карточки
  }
  drawGrid(img, f, empty);
  return img;
}

function copyBlock(dst, src, sx, sy, dx, dy, w, h) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = src.get(sx + i, sy + j);
    if (c) dst.set(dx + i, dy + j, c);
  }
}

// Глитч-композиция: полосы кадра сдвигаются, RGB-сдвиг по кромкам, вырванные блоки, шумовые прямоугольники.
function compose(dst, src, f, scanY) {
  const g = glitchAmt(f);
  const rgb = g > 0.45 && hash2(f, 9, 23) < 0.65 ? (hash2(f, 10, 24) < 0.35 ? 2 : 1) : 0;
  const scanDx = scanY >= 0 && scanY < H ? Math.round((hash2(f, 1, 71) * 2 - 1) * 8) : 0;
  const S = src.data, D = dst.data;
  const BGS = [PAL.bgDark, PAL.bgPanel, PAL.bgLight].map((c) => E.hex(c));
  const isBg = (i) => { for (const b of BGS) if (S[i] === b[0] && S[i + 1] === b[1] && S[i + 2] === b[2]) return true; return false; };
  const RED = E.hex(PAL.red), BLUE = E.hex(PAL.blue);
  const wrap = (x) => (x < 0 ? 0 : x >= W ? W - 1 : x);   // не заворачиваем край кадра: у полос глитча крайние пиксели растягиваются, а не перелетают на другую сторону
  for (let y = 0; y < H; y++) {
    const band = Math.floor(y / 3);
    let sh = 0;
    if (g > 0 && hash2(band, f, 21) < 0.7 * g) sh = Math.round((hash2(band, f, 22) * 2 - 1) * 10 * g);
    if (scanDx && y > scanY && y < scanY + 4) sh += scanDx;
    const row = y * W * 3;
    for (let x = 0; x < W; x++) {
      const si = row + wrap(x + sh) * 3, di = row + x * 3;
      if (rgb && isBg(si)) {
        const l = row + wrap(x + sh - rgb) * 3, r = row + wrap(x + sh + rgb) * 3;
        if (!isBg(l)) { D[di] = RED[0]; D[di + 1] = RED[1]; D[di + 2] = RED[2]; continue; }
        if (!isBg(r)) { D[di] = BLUE[0]; D[di + 1] = BLUE[1]; D[di + 2] = BLUE[2]; continue; }
      }
      D[di] = S[si]; D[di + 1] = S[si + 1]; D[di + 2] = S[si + 2];
    }
  }
  if (g > 0.35) for (let k = 0; k < 3; k++) {
    if (hash2(f, k, 31) > 0.55) continue;
    const bx = 8 + Math.floor(hash2(f, k, 33) * 170), by = 6 + Math.floor(hash2(f, k, 34) * 62);
    const bw = 8 + Math.floor(hash2(f, k, 35) * 20), bh = 2 + Math.floor(hash2(f, k, 36) * 3);
    const dx = Math.round((hash2(f, k, 37) * 2 - 1) * 10);
    copyBlock(dst, src, bx + dx, by, bx, by, bw, bh);
  }
  if (g > 0.6) {
    const cols = [PAL.white, PAL.red, PAL.blue, PAL.cyan, PAL.lemon];
    for (let k = 0; k < 4; k++) {
      if (hash2(f, k, 41) > 0.6) continue;
      const bx = 8 + Math.floor(hash2(f, k, 42) * 184), by = 4 + Math.floor(hash2(f, k, 43) * 68);
      dst.rect(bx, by, 3 + Math.floor(hash2(f, k, 44) * 10), 1 + Math.floor(hash2(f, k, 45) * 2), cols[Math.floor(hash2(f, k, 46) * 5)]);
    }
  }
}

module.exports = {
  id: 'D2b',
  title: 'D2 «Карточка профиля-глитч» — баннер Discord',
  essence: 'Баннер 600×240: печатается «МАНДАРИН» (аватар — мандарин), глитч, зачёркивание → «НЕ МАНДАРИН», лимон; сетка — лампы.',
  fires: 'лампочки',
  seconds: SEC, fps: FPS, w: W, h: H, scale: 3, bg: PAL.bgDark,
  stripAt: [0.093, 0.25, 0.38, 0.463, 0.62, 0.88],
  posterAt: 96 / N,
  draw(img, t) {
    const f = frameOf(t);
    let clean, scanY = -1;
    if (f >= F_WIPE) {
      scanY = Math.min(H, Math.floor((f - F_WIPE + 1) * (H + 1) / 9));
      clean = build(t, 'full');
      if (scanY > 0) { const emp = build(t, 'empty'); clean.data.set(emp.data.subarray(0, scanY * W * 3), 0); }
      if (scanY < H) { clean.rect(0, scanY, W, 1, PAL.white); clean.dither(0, scanY + 1, W, 2, PAL.lemon, 0.5); }
    } else clean = build(t, 'auto');
    compose(img, clean, f, scanY);
    // глитч не выходит за поля: слева и справа от карточки всегда чистый фон
    img.rect(0, 0, CARD.x, H, PAL.bgDark);
    img.rect(CARD.x + CARD.w, 0, W - CARD.x - CARD.w, H, PAL.bgDark);
  },
};
