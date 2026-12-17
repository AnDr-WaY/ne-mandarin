'use strict';
// C1 «Сканер на конвейере»: конвейер везёт мандарины → сканер ставит ✓ → они падают в contribution-сетку
// зелёной волной. Лимон: красный X, штамп «НЕ МАНДАРИН», искры; сетка перестраивается в слово → сброс → луп.
const E = require('../engine');
const { PAL, tw, ease, easeIn, lerp, blink, pingpong, hash2, bayer, heatmap, gridText, lemon, mandarin, shadow, spark, lamp, glow, textWidth } = E;

const T = 10;
const SCAN_X = 120;                                   // ось сканера = центр холста
const BELT_Y = 46, BELT_H = 6;                        // лента
const SPEED = 64;                                     // px/с: за луп 640 px = 80 шагов ленты по 8 px → лента бесшовна
const TRAVEL = (SCAN_X + 4) / (SPEED * T);            // путь от бункера до сканера в долях лупа (≈0.194)
const R_BELT = 7, FALL = 0.06;                        // радиус фрукта на ленте, длительность падения
const GRID_X = 14, GRID_Y = 100, GC = 26, LAND_Y = 113; // сетка 53×7; её центр — под сканером
const MAND = [0, 0.085, 0.17];                        // вход трёх мандаринов
const R_WAVE = [10, 19, 28];                          // до какой колонки доходит волна после каждого ✓
const L = { enter: 0.36, x: 0.6075, fall0: 0.62, land: 0.68, burst: 0.74 }; // лимон: X, падение, приземление, взрыв
const REBUILD0 = 0.72, REBUILD1 = 0.755;              // зелень стекается к лимону
const W0 = 0.74, W1 = 0.81, RST0 = 0.94, RST1 = 0.985; // сетка пишет слово, потом сброс
const ST = { t0: 0.6075, t1: 0.625, tf: 0.634, end: 0.78 }; // штамп: удар, конец вспышки, исчезновение
const WORD = 'НЕ МАНДАРИН';
const WORD_CELLS = gridText({ cols: 53 }, WORD, 1);
const W_C0 = Math.floor((53 - WORD_CELLS.width) / 2), W_C1 = W_C0 + WORD_CELLS.width - 1;

// Лимон спрайтом: движковый lemon() при r=7 читается как «клубок», носики не видны. Палитра как у PAL.lemon*.
const LP = { B: PAL.lemon, L: PAL.lemonLight, D: PAL.lemonDark, E: PAL.lemonDeep };
const LEMON_BIG = ['....BBBBBB......', '..BBLLLLLLBB....', '.BLLLLLLBBBBB...', 'BLLLLLBBBBBBBBB.', 'BLLLLBBBBBBBBBBB', 'BLLLBBBBBBBBBDE.', '.BBBBBBBBDDDDE..', '..BBBDDDDDDDD...', '....DDDDDDDD....', '......EEEE......'];
const LEMON_SM = ['....BBBBB...', '..BBLLLLLBB.', '.BLLLLBBBBBB', '.BBBBBDDDDE.', '..DDDDDDDD..', '....EEEE....'];
const X5 = ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'];
const V5 = ['....#', '...##', '#.##.', '.##..', '.#...'];
const drawX = (img, x, y, sc, c) => img.sprite(x, y, X5, { '#': c }, sc);
const drawV = (img, x, y, sc, c) => img.sprite(x, y, V5, { '#': c }, sc);

const mArrive = (k) => MAND[k] + TRAVEL;
const mLand = (k) => mArrive(k) + FALL;
const lArrive = L.enter + TRAVEL;

// Все фрукты, видимые в момент t (на ленте или в падении).
function fruits(t) {
  const out = [];
  for (let k = 0; k < 3; k++) {
    const a = mArrive(k), l = mLand(k);
    if (t >= MAND[k] && t < a) out.push({ kind: 'm', k, x: -4 + 640 * (t - MAND[k]), y: BELT_Y - R_BELT, r: R_BELT, belt: true });
    else if (t >= a && t < l) { const p = (t - a) / FALL; out.push({ kind: 'm', k, x: SCAN_X, y: lerp(BELT_Y - R_BELT, LAND_Y, easeIn(p)), r: lerp(R_BELT, 3, p) }); }
  }
  if (t >= L.enter && t < lArrive) out.push({ kind: 'l', x: -4 + 640 * (t - L.enter), y: BELT_Y - 10, belt: true });
  else if (t >= lArrive && t < L.fall0) {
    const j = (Math.floor(t * T * 12) % 2) ? 1 : -1; // дрожит под лучом (по кадрам, чётное число за луп)
    out.push({ kind: 'l', x: SCAN_X + j, y: BELT_Y - 10, belt: true, scan: true });
  } else if (t >= L.fall0 && t < L.land) { const p = (t - L.fall0) / (L.land - L.fall0); out.push({ kind: 'l', x: SCAN_X, y: lerp(BELT_Y - 10, LAND_Y - 6, easeIn(p)) }); }
  return out;
}

// Радиус зелёной волны в сетке (в колонках от GC): растёт после каждого ✓, стекается к лимону перед словом.
function gridRadius(t) {
  let R = 0;
  for (let k = 0; k < 3; k++) {
    const p = tw(t, mLand(k), mLand(k) + 0.08);
    if (p > 0) R = Math.max(R, lerp(k ? R_WAVE[k - 1] : 0, R_WAVE[k], ease(p)));
  }
  return R * (1 - ease(tw(t, REBUILD0, REBUILD1)));
}
const waveOn = (t) => MAND.some((_, k) => t >= mLand(k) && t < mLand(k) + 0.08);
function lvl(c, r) { const u = hash2(c, r, 5); return u < 0.2 ? 0 : 1 + Math.floor((u - 0.2) / 0.2); }

// Вспышка искр: n искр из (x0,y0), age 0..1 на [t0, t0+dur].
function burst(img, t, t0, dur, x0, y0, n, sp, c1, c2, seed, up = 0) {
  if (t < t0 || t >= t0 + dur) return;
  const age = (t - t0) / dur;
  for (let i = 0; i < n; i++) {
    const a = hash2(i, 1, seed) * 6.28318, v = sp * (0.55 + 0.45 * hash2(i, 2, seed));
    spark(img, Math.round(x0 + Math.cos(a) * v * age), Math.round(y0 + Math.sin(a) * v * 0.6 * age + 6 * age * age - up * age), age, c1, c2);
  }
}

function drawBelt(img, t) {
  const off = Math.floor(640 * t) % 8;
  img.rect(0, BELT_Y, 240, BELT_H, PAL.bgPanel2);
  img.rect(0, BELT_Y, 240, 1, PAL.gray2);
  img.rect(0, BELT_Y + BELT_H - 1, 240, 1, PAL.bgPanel);
  for (let x = off - 8; x < 240; x += 8) img.rect(x, BELT_Y + 1, 2, BELT_H - 2, PAL.bgPanel);
  img.rect(SCAN_X - 6, BELT_Y + 1, 12, BELT_H - 2, PAL.black);           // люк под сканером
  img.frame(SCAN_X - 7, BELT_Y, 14, BELT_H, PAL.gray2);
  img.rect(22, BELT_Y + BELT_H, 3, 9, PAL.bgPanel);                      // ножки
  img.rect(214, BELT_Y + BELT_H, 3, 9, PAL.bgPanel);
  img.circle(234, BELT_Y + 3, 4, PAL.bgPanel); img.circle(234, BELT_Y + 3, 2, PAL.gray3); // ролик
  img.rect(0, 24, 5, 31, PAL.bgPanel); img.rect(4, 24, 1, 31, PAL.gray3); // бункер, из которого выезжают фрукты
  img.frame(0, 20, 9, 4, PAL.gray3);
}

function drawBeam(img, t) {
  const alarm = t >= lArrive && t < L.land;
  const good = MAND.some((_, k) => t >= mArrive(k) - 0.03 && t < mArrive(k) + 0.03);
  const col = alarm ? PAL.red : good ? PAL.gh1 : PAL.cyan;
  const amp = alarm ? 0.95 : good ? 0.85 : 0.5;
  const flick = 0.6 + 0.4 * blink(t, 24, 0.5);
  img.fill(SCAN_X - 7, 19, 15, BELT_Y - 19, (x, y) => {
    const d = Math.abs(x + 0.5 - SCAN_X) / 7;
    return bayer(x, y, 4) < amp * (1 - d * d) * flick ? col : null;
  });
  const ly = 19 + Math.floor(pingpong(t * 12) * (BELT_Y - 20));        // бегущая линия скана
  img.rect(SCAN_X - 9, ly, 19, 1, col);
}

function drawFruit(img, f, t) {
  const x = Math.round(f.x);
  if (f.belt) shadow(img, x, BELT_Y + 3, f.kind === 'm' ? 9 : 11, PAL.black, 0.8);
  if (f.kind === 'm') {
    if (f.belt && t >= mArrive(f.k) && t < mArrive(f.k) + 0.009) glow(img, SCAN_X, BELT_Y - R_BELT, 12, PAL.white, 0.9); // вспышка при ✓
    mandarin(img, f.x, f.y, f.r);
  } else img.sprite(x - 8, Math.round(f.y), LEMON_BIG, LP); // f.y — верх спрайта 16×10
}

function drawScanner(img, t) {
  const alarm = t >= lArrive && t < L.land, xed = t >= L.x;
  const frameCol = alarm && !xed && blink(t, 40, 0.5) ? PAL.red : xed && t < L.land ? PAL.red : PAL.gray2;
  const ly = 19 + Math.floor(pingpong(t * 12) * (BELT_Y - 20));
  img.rect(SCAN_X - 13, 18, 1, BELT_Y + BELT_H - 18 + 6, frameCol);
  img.rect(SCAN_X + 13, 18, 1, BELT_Y + BELT_H - 18 + 6, frameCol);
  img.rect(SCAN_X - 17, 11, 35, 7, PAL.bgPanel); img.frame(SCAN_X - 17, 11, 35, 7, alarm || xed ? PAL.red : PAL.gray2);
  E.text(img, SCAN_X - 15, 12, 'СКАН', PAL.inkDim, { scale: 1 });
  const lampOn = xed || (alarm ? blink(t, 40, 0.5) : true);
  lamp(img, SCAN_X + 12, 14, 1, xed || alarm ? PAL.red : PAL.gh1, xed || alarm ? PAL.red : PAL.lampGlow, lampOn);
  // дисплей результата над сканером
  if (MAND.some((_, k) => t >= mArrive(k) && t < mArrive(k) + 0.055)) { for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawV(img, SCAN_X - 5 + dx, dy, 2, PAL.black); drawV(img, SCAN_X - 5, 0, 2, PAL.gh1); }
  if (xed && t < L.land && blink(t, 24, 0.75)) { for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawX(img, SCAN_X - 5 + dx, dy, 2, PAL.black); drawX(img, SCAN_X - 5, 0, 2, PAL.red); }
}

function drawGrid(img, t) {
  const R = gridRadius(t), inWave = waveOn(t), inLemon = t >= L.land && t < L.burst;
  const geo = heatmap(img, GRID_X, GRID_Y, {
    empty: PAL.bgPanel,
    level: (c, r) => (Math.abs(c - GC) < R ? lvl(c, r) : 0),
    flash: (c, r) => {
      const d = Math.abs(c - GC);
      if (t >= L.burst && t < L.burst + 0.009 && d <= 2 && Math.abs(r - 3) <= 2) return PAL.white; // вспышка взрыва
      if (inLemon && d <= 1 && Math.abs(r - 3) <= 1) return blink(t, 12, 0.5) ? PAL.lemon : PAL.lemonLight; // клетка с лимоном
      if (inWave && d < R && d >= R - 1.5) return PAL.white; // фронт волны
      for (let k = 0; k < 3; k++) if (t >= mLand(k) && t < mLand(k) + 0.017 && c === GC && r === 3) return PAL.white;
      return null;
    },
  });
  // слово «НЕ МАНДАРИН» клетками: пишется слева направо, стоит с «огоньками», стирается справа налево
  const n = W_C1 - W_C0 + 1, wp = tw(t, W0, W1) * n, rp = tw(t, RST0, RST1) * n, writing = t >= W0 && t < W1;
  if (t >= W0 && rp < n) for (const p of WORD_CELLS.cells) {
    if (p.c - W_C0 >= wp || W_C1 - p.c < rp) continue;
    let col = PAL.lemon;
    if (writing && wp - (p.c - W_C0) < 2.5) col = PAL.white;
    else if (hash2(p.c, p.r, 31) < 0.14 && blink(t + hash2(p.c, p.r, 32), 6, 0.3)) col = PAL.lemonLight;
    img.rect(geo.cellX(p.c), geo.cellY(p.r), geo.cell, geo.cell, col);
  }
  // лимон, лежащий в сетке, и его свечение
  if (inLemon) {
    const b = tw(t, L.burst - 0.017, L.burst);
    glow(img, SCAN_X, LAND_Y - 2, 9 + Math.round(6 * b), PAL.lemon, 0.3 + 0.5 * b);
    img.sprite(SCAN_X - 6, LAND_Y - 5, LEMON_SM, LP);
  }
}

function drawStamp(img, t) {
  if (t < ST.t0 || t >= ST.end) return;
  const s = 3, w = textWidth(WORD, s), fw = w + 8, fx = 120 - fw / 2;
  const y = Math.round(lerp(50, 64, easeIn(tw(t, ST.t0, ST.t1))));
  const c = t < ST.tf ? PAL.white : PAL.red;
  img.rect(fx, y, fw, 21, PAL.bgDark);
  img.frame(fx, y, fw, 21, c);
  img.frame(fx + 2, y + 2, fw - 4, 17, c);
  E.text(img, 120 - w / 2, y + 3, WORD, c, { scale: s });
  return { fx, y, fw };
}

function drawHud(img, t) {
  const ok = MAND.filter((_, k) => t >= mArrive(k)).length, bad = t >= L.x ? 1 : 0;
  const flash = (t0) => t >= t0 && t < t0 + 0.025 ? PAL.white : PAL.gray3;
  img.rect(4, 3, 30, 13, PAL.bgPanel); img.frame(4, 3, 30, 13, flash(mArrive(ok - 1)));
  drawV(img, 8, 5, 2, PAL.gh1); E.text(img, 22, 5, String(ok), PAL.ink, { scale: 2 });
  img.rect(37, 3, 30, 13, PAL.bgPanel); img.frame(37, 3, 30, 13, flash(L.x));
  drawX(img, 41, 5, 2, PAL.red); E.text(img, 54, 5, String(bad), PAL.ink, { scale: 2 });
}

module.exports = {
  id: 'C1',
  title: 'C1 «Сканер на конвейере»',
  essence: 'Конвейер везёт мандарины, сканер ставит ✓ — они падают в сетку зелёными. Лимон: красный X, штамп, искры.',
  fires: 'искры',
  seconds: T, fps: 12, bg: PAL.bgDark,
  stripAt: [0.10, 0.31, 0.645, 0.87],
  draw(img, t) {
    img.clear(PAL.bgDark);
    drawBelt(img, t);
    drawBeam(img, t);
    for (const f of fruits(t)) drawFruit(img, f, t);
    drawScanner(img, t);
    drawGrid(img, t);
    const st = drawStamp(img, t);
    // искры
    for (let k = 0; k < 3; k++) {
      burst(img, t, mArrive(k), 0.035, SCAN_X, BELT_Y - R_BELT, 6, 10, PAL.white, PAL.gh1, 10 + k);
      burst(img, t, mLand(k), 0.05, SCAN_X, LAND_Y - 4, 8, 12, PAL.white, PAL.gh1, 20 + k, 4);
    }
    burst(img, t, L.x, 0.05, SCAN_X, BELT_Y - 6, 8, 12, PAL.white, PAL.red, 30);
    burst(img, t, L.land, 0.07, SCAN_X, LAND_Y - 2, 12, 18, PAL.white, PAL.lemon, 40, 5);
    burst(img, t, L.burst, 0.08, SCAN_X, LAND_Y - 1, 16, 22, PAL.white, PAL.lemon, 50);
    if (st) { // искры по углам штампа при ударе
      const a = tw(t, ST.t1, ST.t1 + 0.06);
      if (a > 0 && a < 1) for (const [cx, cy, sx, sy] of [[st.fx, st.y, -1, -1], [st.fx + st.fw - 1, st.y, 1, -1], [st.fx, st.y + 20, -1, 1], [st.fx + st.fw - 1, st.y + 20, 1, 1]])
        for (let i = 0; i < 2; i++) spark(img, cx + sx * (1 + i) * Math.round(a * 5), cy + sy * (1 - i) * Math.round(a * 3), a, PAL.white, PAL.red);
    }
    burst(img, t, ST.end, 0.06, 120, 74, 12, 60, PAL.white, PAL.red, 60);
    drawHud(img, t);
  },
};
