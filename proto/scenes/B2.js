'use strict';
// B2 «Пламя / эквалайзер»: столбцы contribution-графа пляшут как эквалайзер, снизу поднимается
// demoscene-огонь (дизерный), искры собираются в слово «НЕ МАНДАРИН» над графиком, всё прогорает → луп.
const E = require('../engine');
const { PAL, tw, ease, easeOut, lerp, clamp, hash2, bayer, textBitmap, pnoise } = E;

const SEC = 8, TAU = Math.PI * 2;
// геометрия: сетка 53×7 по центру, слово над ней, огонь снизу
const GRID_X = 14, GRID_Y = 50, COLS = 53, ROWS = 7, STEP = 4;
const FIRE_TOP = 80, FIRE_BOT = 135, FIRE_H = FIRE_BOT - FIRE_TOP;
const WORD = 'НЕ МАНДАРИН', WSC = 3, TRAVEL = 0.55;
const WORD_W = E.textWidth(WORD, WSC), WORD_X = Math.round(120 - WORD_W / 2), WORD_Y = 9;
// «Холодный» граф: обычные уровни вклада, но в синеве (замёрзшая сетка, к ней луп и возвращается)
const COLD = [E.mix(PAL.bgPanel2, PAL.blue, 0.2), E.mix(PAL.bgPanel2, PAL.blue, 0.38), E.mix(PAL.bgPanel2, PAL.blue, 0.55), E.mix(PAL.bgPanel2, PAL.blue, 0.72), E.mix(PAL.bgPanel2, PAL.blue, 0.9)];
const coldLevel = (c, r) => Math.floor(Math.pow(hash2(c, r, 5), 1.6) * 5);
const FIRE = [null, PAL.fire4, PAL.fire3, PAL.fire2, PAL.fire1, PAL.fire0];

// такты (секунды): 0–0.4 холодная сетка · 0.4–1.7 огонь разгорается (от центра) · столбцы пляшут ·
// 2.9–5.9 искры собирают слово · 6.8–7.85 волна прогорания слева направо · холодная сетка → луп
const T_IGN = 0.4, T_IGN_DUR = 0.8, T_RISE = 0.5;
const T_DEP = 2.9, T_DEP_DUR = 2.3;
const T_BURN = 6.8, T_BURN_DUR = 0.65, T_FADE = 0.4;

// Блоки слова: каждый пиксель шрифта = блок WSC×WSC. «НЕ» остывает до лимонного, «МАНДАРИН» — до мандаринового.
const NE_W = E.textWidth('НЕ', 1);
const BLOCKS = (() => {
  const bm = textBitmap(WORD, 1), out = [], last = bm[0].length - 1;
  for (let j = 0; j < 5; j++) for (let i = 0; i < bm[0].length; i++) if (bm[j][i] === '#') {
    const k = out.length, x = WORD_X + i * WSC, nx = i / last;
    const col = clamp(Math.floor((x + 1.5 - GRID_X) / STEP), 0, COLS - 1);
    out.push({
      x, y: WORD_Y + j * WSC, nx, col, k,
      final: i < NE_W ? PAL.lemon : PAL.mandarin,
      dep: T_DEP + T_DEP_DUR * nx + (hash2(k, 1, 31) - 0.5) * 0.3,
      burn: T_BURN + T_BURN_DUR * nx,
      sx: GRID_X + col * STEP + 1.5 + (hash2(k, 2, 17) - 0.5) * 3,
      ph: hash2(k, 3, 19) * TAU,
    });
  }
  return out;
})();

// Сила огня в точке x: разгорается от центра к краям, гаснет волной слева направо.
function fireEnv(x, s) {
  const ig = T_IGN + T_IGN_DUR * Math.abs(x - 120) / 120;
  const bo = T_BURN + T_BURN_DUR * clamp(x / 240, 0, 1);
  return ease(tw(s, ig, ig + T_RISE)) * (1 - ease(tw(s, bo, bo + T_FADE)));
}
const colEnv = (c, s) => fireEnv(GRID_X + c * STEP + 1.5, s);
// Эквалайзер: сколько клеток зажжено в столбце (высота «пляшет» по pnoise).
function colLit(c, s) {
  const env = colEnv(c, s);
  return env <= 0 ? 0 : clamp(Math.round(env * ROWS * (0.08 + 0.92 * pnoise(c * 0.5, (s / SEC) * 4, 5))), 0, ROWS);
}
function cellColor(c, r, s, lit) {
  const k = ROWS - 1 - r;                      // клеток над нижней
  if (k >= lit) return null;
  if (k === lit - 1) return pnoise(c, (s / SEC) * 6, 8) > 0.45 ? PAL.fire0 : PAL.fire1;   // кончик мигает
  const f = k / lit;
  return f < 0.3 ? PAL.fire3 : f < 0.65 ? PAL.fire2 : PAL.fire1;
}

// Гладкий value-noise по решётке (интерполяция smoothstep).
function vnoise(u, v, seed) {
  const iu = Math.floor(u), iv = Math.floor(v);
  let fu = u - iu, fv = v - iv;
  fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv);
  return lerp(lerp(hash2(iu, iv, seed), hash2(iu + 1, iv, seed), fu), lerp(hash2(iu, iv + 1, seed), hash2(iu + 1, iv + 1, seed), fu), fv);
}
// Demoscene-огонь: решётка шума «едет» вниз (узор идёт вверх) ровно на целое число ячеек за луп → бесшовно.
// Цвет — квантование тепла по 5 ступеням палитры огня с дизером только на границах ступеней.
function drawFire(img, s, t) {
  const scroll = t * 243;                      // 27 ячеек по 9 px за луп
  for (let x = 0; x < 240; x++) {
    const env = fireEnv(x, s);
    if (env <= 0) continue;
    // языки: низкочастотная высота пламени по x, меняется во времени (4 ячейки за луп — периодично)
    const tongue = vnoise(x / 26 + 7, t * 4, 5);
    const hmax = env * (0.4 + 0.6 * tongue);
    for (let y = FIRE_BOT - 1; y >= FIRE_TOP; y--) {
      const hb = (FIRE_BOT - y) / FIRE_H;
      const prof = 1 - hb / hmax;
      if (prof <= 0) break;
      const sway = Math.sin((y * 0.11 + t * 2) * TAU) * 2;
      const u = (x + sway) / 6, v = (y + scroll) / 9;   // ячейки 6×9 px — языки вытянуты вверх
      const n = 0.65 * vnoise(u, v, 11) + 0.35 * vnoise(u * 2 + 5, v * (4 / 3) + 3, 23);
      const heat = Math.pow(prof, 0.55) * (0.45 + 0.85 * n) * (0.6 + 0.4 * env);
      const L = clamp(Math.floor(heat / 0.2 + (bayer(x, y, 4) - 0.5) * 0.4), 0, 5);
      if (L > 0) img.set(x, y, FIRE[L]);
    }
  }
}

// Искры из огня: 30 штук, период 1.6 с (5 циклов за луп), видны пока огонь в этой точке силён.
function drawFireSparks(img, s) {
  for (let j = 0; j < 30; j++) {
    const x0 = hash2(j, 1, 3) * 240;
    const env = fireEnv(x0, s);
    if (env < 0.5) continue;
    const age = (s / 1.6 + hash2(j, 2, 7)) % 1;
    const y = FIRE_BOT - 4 - age * (30 + 40 * hash2(j, 3, 9)) * env;
    const x = x0 + Math.sin(age * TAU * 1.5 + j * 1.3) * 3;
    img.set(Math.round(x), Math.round(y), age < 0.4 ? PAL.fire0 : age < 0.75 ? PAL.fire1 : PAL.fire2);
  }
}
// Искры с кончиков столбцов эквалайзера: 18 штук, период 1 с.
function drawTipSparks(img, s) {
  for (let j = 0; j < 18; j++) {
    const c = Math.floor(hash2(j, 4, 3) * COLS);
    if (colEnv(c, s) < 0.7) continue;
    const age = (s + hash2(j, 5, 7)) % 1;
    const lit = colLit(c, s - age);
    const x = GRID_X + c * STEP + 1.5 + Math.sin(age * TAU + j) * 2;
    const y = GRID_Y + (ROWS - lit) * STEP - 2 - age * (14 + 10 * hash2(j, 6, 9));
    img.set(Math.round(x), Math.round(y), age < 0.65 ? PAL.fire0 : PAL.fire2);
  }
}

function flySpark(img, x, y, u) {
  x = Math.round(x); y = Math.round(y);
  if (u < 0.2) { img.rect(x - 1, y, 3, 1, PAL.fire1); img.rect(x, y - 1, 1, 3, PAL.fire1); img.set(x, y, PAL.fire0); }
  else img.set(x, y, PAL.fire0);
}

// Слово: искры летят от кончиков столбцов к блокам, блок вспыхивает белым → жёлтый → свой цвет; в конце волна
// прогорания (красный → тёмно-красный → пусто) слева направо.
function drawWord(img, s) {
  const lit = [];
  for (const b of BLOCKS) {
    if (s < b.dep) continue;
    const u = (s - b.dep) / TRAVEL;
    if (u < 1) {
      const lit0 = colLit(b.col, b.dep), sy = GRID_Y + (ROWS - lit0) * STEP - 1;
      const tx = b.x + 1.5, ty = b.y + 1.5;
      for (const du of [0.1, 0]) {
        const uu = clamp(u - du, 0, 1);
        const x = lerp(b.sx, tx, ease(uu)) + Math.sin(uu * Math.PI) * Math.sin(uu * TAU + b.ph) * 3;
        const y = lerp(sy, ty, easeOut(uu));
        if (du) img.set(Math.round(x), Math.round(y), PAL.fire2); else flySpark(img, x, y, uu);
      }
      continue;
    }
    const age = s - b.dep - TRAVEL;
    let c;
    if (s >= b.burn) {
      const q = s - b.burn;
      if (q < 0.38) {                                   // уголёк падает из блока
        const a2 = q / 0.38;
        img.set(Math.round(b.x + 1.5 + Math.sin(a2 * Math.PI + b.ph) * 3), Math.round(b.y + 1.5 + a2 * a2 * 28), a2 < 0.5 ? PAL.fire1 : PAL.fire3);
      }
      if (q >= 0.22) continue;
      c = q < 0.11 ? PAL.fire3 : PAL.fire4;
    } else c = age < 0.12 ? PAL.fire0 : age < 0.3 ? PAL.fire1 : b.final;
    lit.push(b, c);
  }
  for (let i = 0; i < lit.length; i += 2) { const b = lit[i]; img.rect(b.x - 1, b.y - 1, WSC + 2, WSC + 2, PAL.black); }
  for (let i = 0; i < lit.length; i += 2) img.rect(lit[i].x, lit[i].y, WSC, WSC, lit[i + 1]);
}

module.exports = {
  id: 'B2',
  title: 'B2 «Пламя / эквалайзер»',
  essence: 'Граф горит: столбцы пляшут как эквалайзер над demoscene-огнём, искры складывают «НЕ МАНДАРИН», всё прогорает дотла.',
  fires: 'пламя',
  seconds: SEC, fps: 12, bg: PAL.bgDark,
  stripAt: [0.0, 0.2, 0.5, 0.8],
  draw(img, t) {
    const s = t * SEC;
    img.clear(PAL.bgDark);
    drawFire(img, s, t);
    drawFireSparks(img, s);
    E.heatmap(img, GRID_X, GRID_Y, {
      colors: COLD, level: coldLevel,
      flash: (c, r) => { const l = colLit(c, s); return l ? cellColor(c, r, s, l) : null; },
    });
    drawTipSparks(img, s);
    drawWord(img, s);
  },
};
