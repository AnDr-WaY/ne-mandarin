// O2 «Лампочки» — тест «Огоньки»: одна базовая сцена, три смысла (O1 пламя / O2 лампочки / O3 искры).
// Отличается от O1/O3 ТОЛЬКО блоком между метками «ОГОНЬКИ» (проверяется diff-ом файлов).
// База: тёмный фон · сетка GitHub 53×7 по центру · заголовок «НЕ МАНДАРИН» сверху (буквы загораются вслед за волной) ·
// аватар-лимон в углу. За луп (8 с) волна зажигания идёт по сетке слева направо и оставляет зажжёнными клетки
// слова «НЕ МАНДАРИН» (фон притушен), затем волна гаснет справа налево → луп.
// ОГОНЬКИ = ЛАМПОЧКИ: клетки — лампочки с дизерным ореолом (E.lamp). Волна — полоса вспышек, слово — лампочки, которые дышат.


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
const FLASH_S = 0.45;                // лампочка на фронте: 0.1 с горит в полную, 0.35 с гаснет
const K = new Float32Array(N), H = new Float32Array(N), G = new Float32Array(N), FRESH = new Uint8Array(N);   // ядро / ореол / широкое свечение / свежая вспышка
// E.lamp умеет только «вкл/выкл», а его ореол (2 px) на клетке 3 px между соседями почти не виден. Поэтому:
// ореол E.lamp воспроизведён тут с плотностью k (узор тот же: bayer 4, порог 0.6 − (d−r)·0.25; при k = 1 вызывается сам E.lamp),
// а «дыхание» — широкое дизерное свечение E.glow (r=5), которое разгорается на вдохе.
function halo(img, cx, cy, k, glow) {
  if (k >= 0.999) { E.lamp(img, cx, cy, 1, PAL.lamp, glow, true); return; }
  img.fill(cx - 3, cy - 3, 7, 7, (x, y) => { const d = Math.max(Math.abs(x - cx), Math.abs(y - cy)); return d > 1 && bayer(x, y, 4) < (0.6 - (d - 1) * 0.25) * k ? glow : null; });
}
function drawFires(img, t, col) {
  // дыхание: 3 вдоха за время, пока слово зажжено; на краях окна амплитуда 0 → без склейки. 5 ступеней.
  const B = Math.round((1 - Math.cos(TAU * 3 * tw(t, IN1, OUT0))) * 2) / 4;
  const CORE = mix(PAL.lemon, PAL.white, 0.15 + 0.6 * B);        // нить лампочки
  const GLOW = mix(PAL.lampGlow, PAL.lemon, 0.5 * B);            // ореол и свечение
  // 1) уровни: слово — лампочки (ядро 80…100%, ореол 35…100%, свечение 0…100% — и есть вдох), фронт — любая клетка вспыхивает и гаснет
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, s = col[c], L = isWord[i] ? litOf(s) : 0;
    let k = L * (0.8 + 0.2 * B), h = L * (0.35 + 0.65 * B), g = L * B, fr = 0;
    if (s.tin >= 0 && s.tin < FLASH_S) {
      const kf = s.tin < 0.1 ? 1 : 1 - (s.tin - 0.1) / 0.35;
      if (kf > k) { k = h = kf; g = Math.max(g, kf * 0.7); fr = s.tin < 0.12 ? 1 : 0; }
    }
    K[i] = k; H[i] = h; G[i] = g; FRESH[i] = fr;
  }
  // 2) широкое свечение, 3) все ореолы, 4) все ядра — так свет соседа не пачкает ядро лампы
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    if (G[i] >= 0.03) E.glow(img, cellX(c) + 1, cellY(r) + 1, 5, GLOW, 0.5 * ease(G[i]));
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    if (H[i] >= 0.03) halo(img, cellX(c) + 1, cellY(r) + 1, ease(H[i]), GLOW);
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    if (K[i] < 0.03) continue;
    img.rect(cellX(c), cellY(r), CELL, CELL, FRESH[i] ? PAL.white : mix(baseOf(i, col[c]), CORE, Math.round(ease(K[i]) * 4) / 4));   // 4 ступени → меньше цветов
    if (!FRESH[i] && isWord[i] && B >= 0.75 && K[i] >= 0.98) img.set(cellX(c) + 1, cellY(r) + 1, PAL.white);   // на вдохе — белая точка нити
  }
}
// === КОНЕЦ ОГОНЬКИ ===

module.exports = {
  id: "O2",
  title: "Огоньки-тест O2 «Лампочки»",
  essence: "Волна зажигает клетки-лампочки с дизерным ореолом → и оставляет светиться «НЕ МАНДАРИН»; лампочки дышат; гаснет ← → луп.",
  fires: "лампочки",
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