// O3 «Искры» — тест «Огоньки»: одна базовая сцена, три смысла (O1 пламя / O2 лампочки / O3 искры).
// Отличается от O1/O2 ТОЛЬКО блоком между метками «ОГОНЬКИ» (проверяется diff-ом файлов).
// База: тёмный фон · сетка GitHub 53×7 по центру · заголовок «НЕ МАНДАРИН» сверху (буквы загораются вслед за волной) ·
// аватар-лимон в углу. За луп (8 с) волна зажигания идёт по сетке слева направо и оставляет зажжёнными клетки
// слова «НЕ МАНДАРИН» (фон притушен), затем волна гаснет справа налево → луп.
// ОГОНЬКИ = ИСКРЫ: при зажигании клетки из неё разлетаются искры (E.spark), клетка мигает и опускается до обычного
// уровня. Волна — полоса искр, слово — лимонные клетки, которые потрескивают искрами; при затухании — шипят.


const E = require('../engine');
const { PAL, tw, ease, easeOut, lerp, clamp, hash2, bayer, mix, gridText, lemon, shadow, textWidth, textBitmap, pnoise } = E;

const SEC = 8, TAU = Math.PI * 2;
const COLS = 53, ROWS = 7, CELL = 3, GAP = 1, PITCH = CELL + GAP;
const GX = 14, GY = 54;                                   // сетка 212×27: x 14..225, y 54..80
const WORD = 'НЕ МАНДАРИН', TSC = 3, TY = 6;              // заголовок 153×15 px, y 6..20
const cellX = (c) => GX + c * PITCH, cellY = (r) => GY + r * PITCH;
const DIM = 0.3;                                          // насколько притушен зелёный фон, пока слово зажжено

// Тайминг (доли лупа): 0–0.05 покой · 0.05–0.36 волна зажигания → · 0.36–0.70 слово зажжено · 0.70–0.93 волна гаснет ← · хвосты остывания → луп
const IN0 = 0.05, IN1 = 0.36, OUT0 = 0.70, OUT1 = 0.93;
// момент (доля лупа), когда фронт зажигания / затухания проходит колонку c; фронты выходят за края на 2 колонки
const tIn = (c) => IN0 + (IN1 - IN0) * (c + 2) / 57;
const tOut = (c) => OUT1 - (OUT1 - OUT0) * (c + 2) / 57;

// --- статические таблицы (константы сцены, не состояние) ---
const N = COLS * ROWS;
const GH = [PAL.gh0, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4];
const isWord = new Uint8Array(N), GREEN = new Array(N), DIMG = new Array(N), SEED = new Uint8Array(N);
{
  for (const p of gridText({ cols: COLS, rows: ROWS }, WORD, 1).cells) isWord[p.r * COLS + p.c] = 1;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, L = Math.floor(Math.pow(hash2(c, r, 5), 1.5) * 5);
    GREEN[i] = GH[L]; DIMG[i] = mix(PAL.bgDark, GH[L], DIM); SEED[i] = Math.floor(hash2(c, r, 21) * 32);
  }
}
// буквы заголовка и «их» колонки сетки: буква загорается, когда фронт проходит под ней
const TITLE = (() => {
  const bm = textBitmap(WORD, 1), c0 = Math.floor((COLS - bm[0].length) / 2), letters = [];
  let i = 0, x = Math.round(120 - textWidth(WORD, TSC) / 2);
  for (const ch of WORD) {
    const w = (E.FONT[ch] || E.FONT._space)[0].length;
    letters.push({ ch, x, col: c0 + i + (w >> 1) });
    i += w + 1; x += (w + 1) * TSC;
  }
  return letters;
})();

// Для колонки: s.tin / s.tout — СЕКУНДЫ с момента, как фронт зажигания / затухания прошёл колонку (−1 — ещё не дошёл).
// lit — «клетка слова зажжена» 0..1 · g — множитель обычного зелёного уровня (1 — покой, DIM — слово зажжено)
const litOf = (s) => easeOut(clamp(s.tin / 0.25)) * (1 - ease(clamp(s.tout / 0.35)));
const gqOf = (s) => Math.round(clamp((1 - ease(clamp(s.tin / 0.45)) * (1 - ease(clamp(s.tout / 0.4))) - DIM) / (1 - DIM)) * 4) / 4;
const baseOf = (i, s) => mix(DIMG[i], GREEN[i], gqOf(s));

function drawTitle(img, col) {
  for (const L of TITLE) E.text(img, L.x, TY, L.ch, mix(PAL.ink, PAL.lemon, Math.round(litOf(col[L.col]) * 4) / 4), { scale: TSC, outline: PAL.black });
}
function drawGridBase(img, col) {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) img.rect(cellX(c), cellY(r), CELL, CELL, baseOf(r * COLS + c, col[c]));
}
function drawCorner(img, col) {          // легенда как на GitHub (справа внизу) и аватар-лимон (слева внизу)
  const y = 127, g = gqOf(col[COLS - 1]), lw = textWidth('МЕНЬШЕ', 1), rw = textWidth('БОЛЬШЕ', 1);
  let x = 226 - lw - 5 - (5 * PITCH - GAP) - 5 - rw;
  E.text(img, x, y, 'МЕНЬШЕ', PAL.inkDim, { scale: 1 }); x += lw + 5;
  for (let l = 0; l < 5; l++) img.rect(x + l * PITCH, y + 1, CELL, CELL, mix(mix(PAL.bgDark, GH[l], DIM), GH[l], g));
  x += 5 * PITCH - GAP + 5;
  E.text(img, x, y, 'БОЛЬШЕ', PAL.inkDim, { scale: 1 });
  shadow(img, 21, 121, 11, PAL.shadow, 0.8);
  lemon(img, 21, 113, 8);
}

// === ОГОНЬКИ ===
const LIFE = 0.45, FLASH_S = 0.3, HOLD0 = IN1 * SEC, HOLD1 = OUT0 * SEC;
const CRACK = new Float32Array(N);    // момент повторной вспышки клетки слова внутри удержания (с от начала удержания; −1 — нет)
for (let i = 0; i < N; i++) CRACK[i] = hash2(i, 3, 51) < 0.4 ? hash2(i, 4, 53) * (HOLD1 - HOLD0 - 0.6) : -1;
// Вспышка: n искр разлетаются из (cx, cy); age0 — секунды с начала вспышки.
function burst(img, cx, cy, age0, n, salt) {
  for (let j = 0; j < n; j++) {
    const life = LIFE * (0.8 + 0.4 * hash2(salt, j, 43)), age = age0 / life;
    if (age >= 1) continue;
    const ang = ((j + hash2(salt, j, 31) * 0.8) / n) * TAU + hash2(salt, j, 37);
    const d = easeOut(age) * (6 + hash2(salt, j, 41) * 9);
    E.spark(img, Math.round(cx + Math.cos(ang) * d), Math.round(cy + Math.sin(ang) * d), age);
  }
}
function drawFires(img, t, col) {
  const ts = t * SEC;
  // 1) клетки слова: белая вспышка при зажигании → опускаются до обычного уровня (слово — лимонный, фон — приглушённый)
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, s = col[c];
    if (!isWord[i] || s.tin < 0) continue;
    let f = s.tin < FLASH_S ? 1 - s.tin / FLASH_S : 0;
    const cr = CRACK[i];
    if (cr >= 0) { const u = ts - (HOLD0 + cr); if (u >= 0 && u < 0.14) f = Math.max(f, 1 - u / 0.14); }
    const L = litOf(s);
    if (L <= 0 && f <= 0) continue;
    img.rect(cellX(c), cellY(r), CELL, CELL, mix(mix(baseOf(i, s), PAL.lemon, L), PAL.white, Math.round(f * 3) / 3));
  }
  // 2) искры поверх: разлетаются из каждой клетки при зажигании; пока слово зажжено — потрескивают; при затухании — шипят
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, s = col[c];
    if (s.tin < 0) continue;
    const cx = cellX(c) + 1, cy = cellY(r) + 1, w = isWord[i];
    if (s.tin < LIFE * 1.2) burst(img, cx, cy, s.tin, w ? 3 : 2, i);
    const cr = CRACK[i];
    if (cr >= 0) { const u = ts - (HOLD0 + cr); if (u >= 0 && u < LIFE * 1.2) burst(img, cx, cy, u, 2, i + 101); }
    if (w && s.tout >= 0 && s.tout < LIFE * 1.2) burst(img, cx, cy, s.tout, 2, i + 202);
  }
}
// === КОНЕЦ ОГОНЬКИ ===

module.exports = {
  id: "O3",
  title: "Огоньки-тест O3 «Искры»",
  essence: "Из каждой клетки при зажигании летят искры, она мигает и опускается до обычного уровня; «НЕ МАНДАРИН» остаётся; ←.",
  fires: "искры",
  seconds: SEC, fps: 12, bg: PAL.bgDark,
  stripAt: [0.1, 0.27, 0.55, 0.8],
  draw(img, t) {
    img.clear(PAL.bgDark);
    const col = [];
    for (let c = 0; c < COLS; c++) col.push({ tin: t >= tIn(c) ? (t - tIn(c)) * SEC : -1, tout: t >= tOut(c) ? (t - tOut(c)) * SEC : -1 });
    drawTitle(img, col);
    drawGridBase(img, col);
    drawFires(img, t, col);
    drawCorner(img, col);
  },
};