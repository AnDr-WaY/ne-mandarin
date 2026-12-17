'use strict';
// D2 «Карточка профиля-глитч».
// Пиксель-карточка профиля (аватар-лимон + строка bio). Курсор печатает «МАНДАРИН», аватар глитчится в мандарин,
// затем глитч-полосы + RGB-сдвиг: слово зачёркивается и уходит в зачёркнутый слот «ошибки»,
// печатается «НЕ МАНДАРИН», аватар снова лимон. Снизу contribution-сетка вспыхивает лампочками волной,
// потом очистка сканлайном → луп. Всё — чистая функция от t.
const E = require('../engine');
const { PAL, tw, ease, easeOut, clamp, blink, hash2, bayer, textWidth, shadow, lemon, mandarin, lamp, heatmap } = E;

const W = 240, H = 135, FPS = 12, SEC = 9, N = FPS * SEC;

// --- геометрия ---
const CARD = { x: 10, y: 12, w: 220, h: 74 };        // карточка 10..230 × 12..86
const AV = { x: 16, y: 28, s: 42 };                   // рамка аватара, интерьер 40×40
const IN = 40;
const TX = 66;                                        // левый край текстовой колонки
const Y_NAME = 20, Y_HANDLE = 30, Y_STRUCK = 40, Y_BIO = 54, Y_STAT = 75;
const GRID = { x: 14, y: 98 };                        // сетка 212×27 → 14..226 × 98..125
const WRONG = 'МАНДАРИН', RIGHT = 'НЕ МАНДАРИН';
const S3 = 3, S2 = 2;

// --- расписание (в кадрах по 12 fps; 9 с = 108 кадров) ---
const SCH_WRONG = [12, 15, 17, 20, 23, 25, 28, 30];              // печать «МАНДАРИН» 1.0–2.5 с
const SCH_RIGHT = [58, 60, 62, 64, 66, 68, 70, 71, 72, 74, 76];  // печать «НЕ МАНДАРИН» 4.8–6.3 с
const F_JUMP = 53;     // 4.42 с — слово прыгает в зачёркнутый слот, аватар — лимон
const F_WIPE = 98;     // 8.17 с — старт очистки
const G_FROM = 43, G_TO = 53; // окно глитча

const frameOf = (t) => Math.floor(t * N + 1e-6) % N;
function typed(str, sched, f) { let n = 0; while (n < sched.length && f >= sched[n]) n++; return str.slice(0, n); }
function isKey(f) { return SCH_WRONG.includes(f) || SCH_RIGHT.includes(f); }

// Сила глитча 0..1 для кадра (детерминированно по номеру кадра).
function glitchAmt(f) {
  if (f === 40 || f === 45) return 0.3;                      // подёргивания-предвестники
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
  shadow(L, 20, 32, 13);
  lemon(L, 20, 19, 11);
  return (LEMON = L);
}
function mandarinLayer() {
  if (MAND) return MAND;
  const M = new E.Img(IN, IN, PAL.bgLight);
  shadow(M, 20, 32, 13);
  mandarin(M, 20, 21, 11, { leaf: false });
  M.rect(22, 9, 1, 2, PAL.mandDark);   // черенок
  M.rect(23, 7, 7, 3, PAL.leaf);        // лист
  M.rect(23, 9, 7, 1, PAL.leafDark);
  return (MAND = M);
}
function avatarState(f) {
  if (f >= 55) return { p: 0, ghost: isKey(f) ? 1 : 0 };
  if (f >= 50) return { p: hash2(f, 3, 61) < 0.5 ? 1 : 0, ghost: 2 };
  const sec = f / FPS;
  const p = ease(tw(sec, 1.35, 2.55));
  const g = glitchAmt(f);
  return { p, ghost: g > 0 ? 2 : isKey(f) ? 1 : 0 };
}
function avatarLayer(st) {
  const L = lemonLayer(), A = new E.Img(IN, IN, PAL.bgLight);
  if (st.p <= 0) { A.blit(L, 0, 0); return A; }
  const M = mandarinLayer();
  for (let y = 0; y < IN; y++) for (let x = 0; x < IN; x++) {
    const pl = clamp(st.p * 1.3 - (x / IN) * 0.3);   // мандарин «заражает» слева направо
    A.set(x, y, bayer(x, y, 4) < pl ? M.get(x, y) : L.get(x, y));
  }
  return A;
}

// --- сетка ---
function baseLevel(c, r, salt) {
  const a = hash2(c, r, 3 + salt);           // 0: 42%, 1: 28%, 2: 16%, 3: 9%, 4: 5%
  if (a < 0.42) return 0;
  if (a < 0.70) return 1;
  if (a < 0.86) return 2;
  if (a < 0.95) return 3;
  return 4;
}
// Клетка становится лампочкой, когда волна прошла.
const isLamp = (c, r) => hash2(c, r, 51) < 0.38;
function twinkle(c, r, f) {
  return hash2(c, r, 41) < 0.06 && (f + Math.floor(hash2(c, r, 42) * 18)) % 18 === 0 ? PAL.lemon : null;
}
function drawGrid(img, f, sec, empty) {
  const wave = empty ? 0 : tw(sec, 6.8, 7.5);          // волна лампочек слева направо
  const g = glitchAmt(f);
  const salt = g > 0.45 ? 100 + f : 0;                 // во время глитча уровни «шумят»
  const litCol = wave * 62 - 4;
  const geo = heatmap(img, GRID.x, GRID.y, {
    colors: [PAL.gh0, PAL.gh4, PAL.gh3, PAL.gh2, PAL.gh1],
    level: (c, r) => (wave > 0 && c < litCol && !isLamp(c, r)) ? 1 : baseLevel(c, r, salt),
    flash: (c, r) => {
      if (wave > 0 && wave < 1 && Math.abs(c - litCol) < 1.6) return PAL.white; // фронт волны
      if (wave > 0) return null;
      return twinkle(c, r, f);
    },
  });
  if (wave > 0) {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 53; c++) {
      if (c >= litCol || !isLamp(c, r)) continue;
      if (hash2(c, r, 60 + (f % 12)) < 0.07) continue;  // лёгкое мигание
      const cx = geo.cellX(c) + 1, cy = geo.cellY(r) + 1;
      lamp(img, cx, cy, 1);
      img.set(cx, cy, PAL.white);
    }
  }
}

function drawBio(img, bio) {
  if (!bio) return;
  if (RIGHT.startsWith(bio)) {                         // «НЕ» лимонным, остальное белым
    const head = bio.slice(0, 2), tail = bio.slice(2);
    E.text(img, TX, Y_BIO, head, PAL.lemon, { scale: S3 });
    if (tail) E.text(img, TX + textWidth(head, S3) + S3, Y_BIO, tail, PAL.white, { scale: S3 });
  } else E.text(img, TX, Y_BIO, bio, PAL.white, { scale: S3 });
}

// mode: 'auto' | 'empty' | 'full'
function build(t, mode) {
  const img = new E.Img(W, H, PAL.bgDark);
  const f = frameOf(t), sec = f / FPS;
  const empty = mode === 'empty';
  // карточка
  img.rect(CARD.x, CARD.y, CARD.w, CARD.h, PAL.bgPanel);
  img.frame(CARD.x, CARD.y, CARD.w, CARD.h, PAL.bgPanel2);
  img.rect(TX, Y_NAME, 56, 5, PAL.gray3);
  img.rect(TX, Y_HANDLE, 34, 3, PAL.gray4);
  for (const dx of [0, 26, 52]) img.rect(TX + dx, Y_STAT, 20, 3, PAL.gray4);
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
    E.text(img, TX, Y_STRUCK, WRONG, PAL.inkDim, { scale: S2 });
    img.rect(TX - 1, Y_STRUCK + 4, textWidth(WRONG, S2) + 2, 2, PAL.red);
  }
  // зачёркивание прямо в bio (до прыжка)
  if (!empty && f >= 48 && f < F_JUMP) {
    const p = tw(sec, 4.0, 4.33);
    img.rect(TX - 1, Y_BIO + 6, Math.round((textWidth(WRONG, S3) + 2) * p), 2, PAL.red);
  }
  // курсор
  if (typing || blink(t, 9)) img.rect(TX + textWidth(bio, S3) + 1, Y_BIO, 2, 15, PAL.lemon);
  drawGrid(img, f, sec, empty);
  return img;
}

function copyBlock(dst, src, sx, sy, dx, dy, w, h) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = src.get(sx + i, sy + j);
    if (c) dst.set(dx + i, dy + j, c);
  }
}

// Глитч-композиция: полосы кадра сдвигаются, RGB-сдвиг, вырванные блоки, шумовые прямоугольники.
function compose(dst, src, f, scanY) {
  const g = glitchAmt(f);
  const rgb = g > 0.45 && hash2(f, 9, 23) < 0.65 ? (hash2(f, 10, 24) < 0.35 ? 2 : 1) : 0;
  const scanDx = scanY >= 0 && scanY < H ? Math.round((hash2(f, 1, 71) * 2 - 1) * 10) : 0;
  const S = src.data, D = dst.data;
  // «Передний план» = всё, что не фон страницы / карточки / аватара — для PAL-кромок RGB-сдвига.
  const BGS = [PAL.bgDark, PAL.bgPanel, PAL.bgLight].map((c) => E.hex(c));
  const isBg = (i) => { for (const b of BGS) if (S[i] === b[0] && S[i + 1] === b[1] && S[i + 2] === b[2]) return true; return false; };
  const RED = E.hex(PAL.red), BLUE = E.hex(PAL.blue);
  const wrap = (x) => ((x % W) + W) % W;
  for (let y = 0; y < H; y++) {
    const band = Math.floor(y / 4);
    let sh = 0;
    if (g > 0 && hash2(band, f, 21) < 0.7 * g) sh = Math.round((hash2(band, f, 22) * 2 - 1) * 14 * g);
    if (scanDx && y > scanY && y < scanY + 6) sh += scanDx;
    const row = y * W * 3;
    for (let x = 0; x < W; x++) {
      const si = row + wrap(x + sh) * 3, di = row + x * 3;
      if (rgb && isBg(si)) {
        // кромки: красная с одной стороны формы, синяя с другой (только цвета PAL, без смешения каналов)
        const l = row + wrap(x + sh - rgb) * 3, r = row + wrap(x + sh + rgb) * 3;
        if (!isBg(l)) { D[di] = RED[0]; D[di + 1] = RED[1]; D[di + 2] = RED[2]; continue; }
        if (!isBg(r)) { D[di] = BLUE[0]; D[di + 1] = BLUE[1]; D[di + 2] = BLUE[2]; continue; }
      }
      D[di] = S[si]; D[di + 1] = S[si + 1]; D[di + 2] = S[si + 2];
    }
  }
  if (g > 0.35) for (let k = 0; k < 3; k++) {
    if (hash2(f, k, 31) > 0.55) continue;
    const bx = 12 + Math.floor(hash2(f, k, 33) * 196), by = 16 + Math.floor(hash2(f, k, 34) * 112);
    const bw = 8 + Math.floor(hash2(f, k, 35) * 24), bh = 2 + Math.floor(hash2(f, k, 36) * 4);
    const dx = Math.round((hash2(f, k, 37) * 2 - 1) * 14);
    copyBlock(dst, src, bx + dx, by, bx, by, bw, bh);
  }
  if (g > 0.6) {
    const cols = [PAL.white, PAL.red, PAL.blue, PAL.cyan, PAL.lemon];
    for (let k = 0; k < 4; k++) {
      if (hash2(f, k, 41) > 0.6) continue;
      const bx = 10 + Math.floor(hash2(f, k, 42) * 210), by = 14 + Math.floor(hash2(f, k, 43) * 116);
      dst.rect(bx, by, 3 + Math.floor(hash2(f, k, 44) * 12), 1 + Math.floor(hash2(f, k, 45) * 2), cols[Math.floor(hash2(f, k, 46) * 5)]);
    }
  }
}

module.exports = {
  id: 'D2',
  title: 'D2 «Карточка профиля-глитч»',
  essence: 'Карточка профиля: курсор печатает «МАНДАРИН», аватар глитчится в мандарин; глитч, зачёркивание, «НЕ МАНДАРИН», лимон; сетка вспыхивает лампочками.',
  fires: 'лампочки',
  seconds: SEC, fps: FPS, bg: PAL.bgDark,
  stripAt: [0.046, 0.287, 0.454, 0.491, 0.648, 0.852],
  draw(img, t) {
    const f = frameOf(t);
    let clean, scanY = -1;
    if (f >= F_WIPE) {
      scanY = Math.min(H, Math.floor((f - F_WIPE) * (H + 1) / 9));
      clean = build(t, 'full');
      if (scanY > 0) { const emp = build(t, 'empty'); clean.data.set(emp.data.subarray(0, scanY * W * 3), 0); }
      if (scanY < H) { clean.rect(0, scanY, W, 1, PAL.white); clean.dither(0, scanY + 1, W, 2, PAL.lemon, 0.5); }
    } else clean = build(t, 'auto');
    compose(img, clean, f, scanY);
  },
};
