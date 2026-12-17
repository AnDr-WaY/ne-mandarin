'use strict';
// F3 «Камера выныривает: труба → люк → город».
// Мир — один вертикальный разрез: внизу труба с водой, над ней шахта с лестницей, выше земля,
// тротуар и ночной город. Камера следует за лимоном: сначала по трубе (сдвиг по x),
// затем вверх по шахте (off: 0 → 135). Оба «мира» рисуются функциями от смещения камеры.
const E = require('../engine');
const { PAL, tw, ease, easeOut, lerp, clamp, hash2, pnoise, bayer, mix, blink } = E;

const W = 240, H = 135, TAU = Math.PI * 2;

// ---- мир (y мира: 0 = верх кадра трубы; город выше, с отрицательными y) ----
const GROUND = -12;                 // линия земли (тротуар)
const PAVE = 3;                     // толщина тротуара
const SHAFT_X0 = -16, SHAFT_X1 = 16, SHAFT_WALL = 3;   // шахта, мировые x
const PIPE_TOP = 34, PIPE_BOT = 98, WALL = 4;          // полость трубы и толщина стен
const WATER_Y = 86;
const CITY = 135;                   // подъём камеры до кадра города
const GRID_X0 = 14, GRID_TOP = 36;  // окна-сетка 53×7 в кадре города
const BASE = GROUND + CITY;         // линия земли в кадре города (123)
const LX = 112;                     // экранная x лимона в трубе и шахты после остановки

// ---- тайминг (доли лупа, 10 с) ----
const T = {
  scroll0: 0.02, scroll1: 0.37,   // плывём по трубе (0.2–3.7 с)
  lift0: 0.38,                    // гейзер подхватывает лимон
  rise0: 0.39, rise1: 0.65,       // камера поднимается по шахте (3.9–6.5 с)
  pop0: 0.535, pop1: 0.59,        // люк слетает
  exit: 0.55, land: 0.66,         // лимон вылетает и приземляется
  wave0: 0.67, wave1: 0.77,       // город вспыхивает волной
  sign: 0.745,                    // неон включается
  out0: 0.96, out1: 0.985,        // затемнение
};

// цвета-примеси (только PAL + mix)
const C = {
  earth: mix(PAL.brickDark, PAL.bgDark, 0.4),
  earthDark: mix(PAL.brickDark, PAL.black, 0.35),
  far: mix(PAL.sewer, PAL.black, 0.42),
  farMortar: mix(PAL.sewer, PAL.black, 0.26),
  farJoint: mix(PAL.sewer, PAL.black, 0.08),
  wallEdge: mix(PAL.sewer, PAL.black, 0.35),
  wallMortar: mix(PAL.sewerLight, PAL.sewer, 0.5),
  shaftFar: mix(PAL.brickDark, PAL.black, 0.5),
  shaftRow: mix(PAL.brickDark, PAL.black, 0.35),
  waterMix: mix(PAL.water, PAL.waterLight, 0.5),
  redDark: mix(PAL.red, PAL.black, 0.6),
  tubeOff: mix(PAL.lemonDeep, PAL.black, 0.55),
  mandOff: mix(PAL.mandDeep, PAL.black, 0.55),
  root: mix(PAL.leafDark, PAL.black, 0.45),
  roofLight: mix(PAL.building, PAL.white, 0.25),
  roofLight2: mix(PAL.building2, PAL.white, 0.25),
  roofLight3: mix(PAL.gray4, PAL.white, 0.25),
  sideDark: mix(PAL.building, PAL.black, 0.35),
  sideDark2: mix(PAL.building2, PAL.black, 0.35),
  sideDark3: mix(PAL.gray4, PAL.black, 0.35),
};

// ---- камера ----
function cam(t) {
  const x = tw(t, T.scroll0, T.scroll1);
  const s = 1 - Math.pow(1 - x, 1.8);                 // тормозим у шахты
  return { shift: 260 - 148 * s, off: CITY * ease(tw(t, T.rise0, T.rise1)) };
}

function waveAt(wx, t) { return Math.round(pnoise(wx * 0.11, t, 2) * 2 - 1); }
function bulge(t) { return 2 * ease(tw(t, T.scroll1, T.scroll1 + 0.03)); }

// ---- путь лимона ----
function lemonAt(t, c) {
  if (t < T.lift0) {
    const wx = LX - c.shift, surf = WATER_Y + waveAt(wx, t);
    return { x: LX, y: surf + c.off - 4 + 0.8 * Math.sin(TAU * t * 5), tilt: -0.4 + 0.12 * Math.sin(TAU * t * 4) };
  }
  if (t < T.exit) {
    return { x: LX, y: lerp(WATER_Y - 4, 70, ease(tw(t, T.lift0, T.lift0 + 0.02))), tilt: -0.4 + TAU * 2 * tw(t, T.lift0, T.exit) };
  }
  if (t < T.land) {
    const u = tw(t, T.exit, T.land);
    return { x: 48 * u + c.shift, y: -19 - 33 * Math.sin(Math.PI * u) + c.off, tilt: -0.4 + TAU * 2 + TAU * u };
  }
  return { x: 160 + 5 * easeOut(tw(t, T.land, T.land + 0.05)), y: -19 + c.off, tilt: -0.4 };
}

// ---- город: волна включения ----
function litAt(px, py, t) {
  const p = tw(t, T.wave0, T.wave1), d = Math.hypot(px - LX, py - 70) / 150;
  if (p < d) return 0;
  return p - d < 0.12 ? 2 : 1;
}
function signOn(t) {
  if (t < T.sign) return false;
  if (t < T.sign + 0.03) return Math.floor((t - T.sign) * 1000) % 14 < 8;
  return true;
}

const BUILDINGS = [
  { c0: 0, c1: 10, roof: 3, col: PAL.building, hi: C.roofLight, dk: C.sideDark },
  { c0: 10, c1: 20, roof: 0, col: PAL.building2, hi: C.roofLight2, dk: C.sideDark2 },
  { c0: 20, c1: 40, roof: 1, col: PAL.building, hi: C.roofLight, dk: C.sideDark },
  { c0: 40, c1: 50, roof: 0, col: PAL.building2, hi: C.roofLight2, dk: C.sideDark2 },
  { c0: 50, c1: 53, roof: 4, col: PAL.gray4, hi: C.roofLight3, dk: C.sideDark3 },
];

// Неоновая надпись: дизерный ореол вокруг глифов + трубка-обводка + яркое ядро.
function neonText(img, x, y, s, scale, core, tube, glowCol, amount) {
  const bm = E.textBitmap(s, 1), bw = bm[0].length * scale;
  const on = (xx, yy) => { const j = Math.floor((yy - y) / scale), i = Math.floor((xx - x) / scale); return j >= 0 && j < 5 && i >= 0 && i < bm[0].length && bm[j][i] === '#'; };
  for (let yy = Math.max(0, y - 3); yy < Math.min(H, y + 5 * scale + 3); yy++)
    for (let xx = Math.max(0, x - 3); xx < Math.min(W, x + bw + 3); xx++) {
      if (on(xx, yy)) continue;
      let dmin = 9;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (on(xx + dx, yy + dy)) { const d = Math.max(Math.abs(dx), Math.abs(dy)); if (d < dmin) dmin = d; }
      if (dmin <= 2 && bayer(xx, yy, 4) < amount * (1 - (dmin - 1) * 0.6)) img.set(xx, yy, glowCol);
    }
  E.text(img, x, y, s, core, { scale, outline: tube });
}

function drawCity(img, t, c) {
  const cy = c.off - CITY, gy = BASE + cy;
  if (gy <= 0) return;
  // небо с дизерным переходом
  img.rect(0, 0, W, gy, PAL.sky);
  const dy0 = Math.max(0, 8 + cy), dy1 = Math.min(gy, 40 + cy);
  if (dy1 > dy0) img.dither(0, dy0, W, dy1 - dy0, PAL.sky2, (x, y) => clamp((y - cy - 8) / 32));
  if (gy > 40 + cy) img.rect(0, 40 + cy, W, gy - 40 - cy, PAL.sky2);
  // звёзды и месяц
  for (let i = 0; i < 44; i++) {
    const sx = Math.floor(hash2(i, 1, 21) * W), sy = Math.floor(hash2(i, 2, 21) * 52);
    if (sx >= 28 && sx <= 212 && sy <= 27) continue;
    const dim = hash2(i, 3, 21) < 0.35 && !blink(t, 3 + (i % 3), 0.6);
    img.set(sx, sy + cy, dim ? PAL.inkDim : (hash2(i, 4, 21) < 0.4 ? PAL.white : PAL.ink));
  }
  img.circle(16, 13 + cy, 4, PAL.lemonLight); img.circle(18, 12 + cy, 4, PAL.sky);
  // корпуса домов
  for (const b of BUILDINGS) {
    const x0 = GRID_X0 + b.c0 * 4, x1 = GRID_X0 + b.c1 * 4, top = GRID_TOP + b.roof * 4 + cy;
    img.rect(x0, top, x1 - x0, BASE - top + cy, b.col);
    img.rect(x0, top, x1 - x0, 1, b.hi);
    img.rect(x1 - 1, top + 1, 1, BASE + cy - top - 1, b.dk);
  }
  // окна = сетка вкладов GitHub (53×7), по домам
  for (const b of BUILDINGS) {
    const x0 = GRID_X0 + b.c0 * 4, y0 = GRID_TOP + b.roof * 4 + cy;
    E.heatmap(img, x0, y0, {
      cols: b.c1 - b.c0, rows: 7 - b.roof,
      colors: [PAL.windowOff, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4],
      level: (cc, rr) => { const s = litAt(x0 + cc * 4 + 1.5, y0 - cy + rr * 4 + 1.5, t); return s === 0 ? 0 : 1 + Math.floor(hash2(b.c0 + cc, b.roof + rr, 3) * 4); },
      flash: (cc, rr) => (litAt(x0 + cc * 4 + 1.5, y0 - cy + rr * 4 + 1.5, t) === 2 ? PAL.lemonLight : null),
    });
  }
  // нижние этажи: обычные окна, двери
  for (const b of BUILDINGS) {
    const x0 = GRID_X0 + b.c0 * 4, x1 = GRID_X0 + b.c1 * 4;
    for (let wy = 68; wy <= 92; wy += 12) for (let wx = x0 + 3; wx + 4 <= x1 - 2; wx += 10) {
      const s = litAt(wx + 2, wy + 2, t);
      img.rect(wx, wy + cy, 4, 5, s === 2 ? PAL.lemonLight : s === 1 ? (hash2(wx, wy, 7) < 0.55 ? PAL.lamp : PAL.windowOff) : PAL.windowOff);
      img.rect(wx, wy + 5 + cy, 4, 1, PAL.gray3);
    }
    const bw = x1 - x0, dw = bw >= 40 ? 8 : 6, dx = x0 + Math.floor((bw - dw) / 2);
    img.rect(dx - 1, 110 + cy, dw + 2, BASE + cy - 110 - cy + 13, PAL.gray3);
    img.rect(dx, 111 + cy, dw, 12, PAL.windowOff);
    if (litAt(dx + dw / 2, 112, t)) img.rect(dx + 1, 112 + cy, dw - 2, 1, PAL.window);
  }
  // водонапорный бак на левом доме, антенна с красным огоньком на центральном
  img.rect(19, 46 + cy, 1, 2, PAL.gray2); img.rect(26, 46 + cy, 1, 2, PAL.gray2);
  img.rect(18, 40 + cy, 10, 6, PAL.gray3); img.rect(19, 39 + cy, 8, 1, PAL.gray2); img.rect(18, 45 + cy, 10, 1, PAL.gray4);
  img.rect(150, 30 + cy, 1, 10, PAL.gray2);
  if (litAt(150, 30, t) && blink(t, 4, 0.5)) img.set(150, 29 + cy, PAL.red); else img.set(150, 29 + cy, PAL.gray3);
  // фонари
  for (const lx of [44, 204]) {
    img.rect(lx, 84 + cy, 1, BASE - 84, PAL.gray2);
    img.rect(lx, 84 + cy, 4, 1, PAL.gray2);
    E.lamp(img, lx + 4, 86 + cy, 1, PAL.lamp, PAL.lampGlow, litAt(lx + 4, 86, t) > 0, PAL.windowOff);
  }
  // неоновая вывеска «НЕ МАНДАРИН» на стойках над крышами
  img.rect(66, 25 + cy, 2, 11, PAL.gray3); img.rect(174, 25 + cy, 2, 11, PAL.gray3);
  img.rect(30, 6 + cy, 180, 20, PAL.gray3); img.rect(31, 7 + cy, 178, 18, PAL.black);
  const on = signOn(t);
  E.mandarin(img, 42, 16 + cy, 5, on ? { leaf: true } : { base: C.mandOff, light: C.mandOff, dark: C.mandOff, deep: C.mandOff, leaf: false });
  img.line(35, 9 + cy, 49, 23 + cy, on ? PAL.red : C.redDark);
  if (on) neonText(img, 51, 9 + cy, 'НЕ МАНДАРИН', 3, PAL.lemonLight, PAL.lemon, PAL.lemonDark, 0.75);
  else E.text(img, 51, 9 + cy, 'НЕ МАНДАРИН', C.tubeOff, { scale: 3 });
}

// ---- текстуры земли и труб ----
function earthAt(wx, wy) {
  const h = hash2(wx, wy, 5);
  if (h < 0.015) return PAL.gray4;
  if (h < 0.065) return PAL.brickDark;
  if (h > 0.978) return C.earthDark;
  if (wy % 11 === 5 && bayer(wx, wy, 4) < 0.3) return C.earthDark;   // тонкие слои
  return C.earth;
}
function farWallAt(wx, wy) {
  const m = ((wx % 48) + 48) % 48;
  if (m < 4) return C.farJoint;
  if (wy % 6 === 0) return C.farMortar;
  const row = Math.floor(wy / 6);
  if ((((wx + (row & 1) * 6) % 12) + 12) % 12 === 0) return C.farMortar;
  return C.far;
}
function wallAt(wx, wy, top) {
  if (((wx % 48) + 48) % 48 < 4) return PAL.sewerLight;
  const inner = top ? wy === PIPE_TOP - 1 : wy === PIPE_BOT;
  const outer = top ? wy === PIPE_TOP - WALL : wy === PIPE_BOT + WALL - 1;
  if (outer) return C.wallEdge;
  if (inner) return PAL.sewerLight;
  if ((((wx + (wy & 1) * 4) % 8) + 8) % 8 === 0) return C.wallMortar;
  return PAL.sewer;
}
function shaftFarAt(wx, wy) { return wy % 6 === 3 ? C.shaftRow : C.shaftFar; }
function brickAt(wx, wy) {
  if ((((wx + (wy & 1) * 4) % 8) + 8) % 8 === 0) return PAL.brickDark;
  return hash2(wx >> 2, wy >> 1, 8) < 0.22 ? PAL.brickDark : PAL.brick;
}

function drawSewer(img, t, c) {
  const { shift, off } = c;
  const gy = GROUND + off;
  const y0 = Math.max(0, gy);
  if (y0 >= H) return;
  const sx0 = SHAFT_X0 + shift, sx1 = SHAFT_X1 + shift;
  const sv = sx1 > 0 && sx0 < W;
  // земля
  img.fill(0, y0, W, H - y0, (x, y) => earthAt(x - shift, y - off));
  // закопанные трубы и корни
  const bp = (xa, xb, ya, yb) => { if (xb + shift < 0 || xa + shift > W) return; img.rect(xa + shift, ya + off, xb - xa, yb - ya, PAL.gray4); img.rect(xa + shift, ya + off, xb - xa, 1, PAL.gray3); };
  bp(-150, -46, 20, 24); img.rect(-100 + shift, 19 + off, 2, 6, PAL.gray2);
  bp(46, 160, 4, 7); img.rect(100 + shift, 3 + off, 2, 5, PAL.gray2);
  for (const rx of [-128, -76, 70, 118]) for (let i = 0; i < 9; i++) {
    const dx = i % 4 === 1 ? 1 : i % 4 === 3 ? -1 : 0;
    img.set(rx + dx + shift, GROUND + PAVE + i + off, C.root);
    if (i > 3 && i % 3 === 0) img.set(rx + dx + 1 + shift, GROUND + PAVE + i + off, C.root);
  }
  // труба: дальняя стена, стены (верхняя — с разрывом под шахту)
  img.fill(0, Math.max(y0, PIPE_TOP + off), W, PIPE_BOT - PIPE_TOP, (x, y) => farWallAt(x - shift, y - off));
  const topWall = (xa, xb) => { if (xb > xa) img.fill(xa, PIPE_TOP - WALL + off, xb - xa, WALL, (x, y) => wallAt(x - shift, y - off, true)); };
  if (sv) { topWall(0, sx0); topWall(sx1, W); } else topWall(0, W);
  img.fill(0, PIPE_BOT + off, W, WALL, (x, y) => wallAt(x - shift, y - off, false));
  // шахта
  if (sv) {
    img.fill(sx0, gy, sx1 - sx0, PIPE_TOP - GROUND, (x, y) => shaftFarAt(x - shift, y - off));
    const open = t >= T.pop0 ? 1 : 0.3;
    img.dither(sx0, gy, sx1 - sx0, PIPE_TOP + off - gy, PAL.lamp, (x, y) => {
      const depth = y - gy; if (depth < 0) return 0;
      const hw = 13 + depth * 0.2, dx = Math.abs(x + 0.5 - shift);
      return 0.3 * open * (1 - depth / 64) * clamp((hw - dx) / 6, 0, 1);
    });
    const lx = shift - 13, lh = PIPE_TOP + off - gy - 1;
    img.rect(lx, gy + 1, 1, lh, PAL.gray2); img.rect(lx + 3, gy + 1, 1, lh, PAL.gray2);
    for (let wy = GROUND + 4; wy < PIPE_TOP; wy += 6) img.rect(lx, wy + off, 4, 1, PAL.gray2);
    for (const wy of [GROUND + 14, GROUND + 36]) { img.rect(shift + 13, wy + off, 3, 1, PAL.gray3); E.lamp(img, shift + 12, wy + off + 1, 1, PAL.lamp, PAL.lampGlow, true); }
  }
  // тротуар с разрывом под люк, кирпичные стены шахты до земли
  const pave = (xa, xb) => { if (xb > xa) { img.rect(xa, gy, xb - xa, PAVE, PAL.gray4); img.rect(xa, gy, xb - xa, 1, PAL.gray3); } };
  if (sv) { pave(0, sx0 - SHAFT_WALL); pave(sx1 + SHAFT_WALL, W); img.fill(sx0 - SHAFT_WALL, gy, SHAFT_WALL, PIPE_TOP - GROUND, (x, y) => brickAt(x - shift, y - off)); img.fill(sx1, gy, SHAFT_WALL, PIPE_TOP - GROUND, (x, y) => brickAt(x - shift, y - off)); }
  else pave(0, W);
  // лампочки на потолке трубы + световые конусы
  const k0 = Math.floor((0 - shift) / 48) - 1, k1 = Math.ceil((W - shift) / 48) + 1;
  for (let k = k0; k <= k1; k++) {
    const x = 48 * k + 24 + shift;
    if (x < -10 || x > W + 10) continue;
    img.dither(x - 7, PIPE_TOP + off + 5, 15, 24, PAL.lampGlow, (xx, yy) => { const d = yy - (PIPE_TOP + off + 4); return d < 24 && Math.abs(xx + 0.5 - x) <= 1 + d * 0.22 ? 0.1 * (1 - d / 24) : 0; });
    img.rect(x, PIPE_TOP + off, 1, 2, PAL.gray3);
    E.lamp(img, x, PIPE_TOP + off + 3, 1, PAL.lamp, PAL.lampGlow, true);
  }
}

function drawPipeLife(img, t, c) {
  const { shift, off } = c;
  if (off > CITY - 10) return;
  // мандарины плывут позади (дальние — первыми)
  const MAND = [[-95, 8, 3, 0.7, true], [-105, 18, 5, 0.3, false], [-180, 12, 4, 1.1, false], [-215, 25, 6, 2.0, false]];
  for (const [x0, v, r, ph, far] of MAND) {
    const wx = x0 + v * t * 10, sx = wx + shift;
    if (sx < -10 || sx > W + 10 || t > 0.46) continue;
    const sy = WATER_Y + waveAt(wx, t) + off - (far ? 2 : 3) + 0.8 * Math.sin(TAU * (t * 4 + ph));
    E.mandarin(img, sx, sy, r);
  }
  // лимон в трубе (вода потом закроет низ)
  const L = lemonAt(t, c);
  if (t < T.lift0) E.lemon(img, L.x, L.y, 7, { tilt: L.tilt });
  // вода
  const bl = bulge(t);
  for (let x = 0; x < W; x++) {
    const wx = x - shift;
    let surf = WATER_Y + waveAt(wx, t);
    if (t >= T.scroll1) surf -= Math.round(bl * Math.max(0, 1 - Math.abs(wx) / 18));
    const sy = surf + off;
    if (sy >= PIPE_BOT + off) continue;
    img.rect(x, sy, 1, PIPE_BOT + off - sy, PAL.water);
    img.set(x, sy, PAL.waterLight);
    if (bayer(x, sy + 1, 4) < 0.5) img.set(x, sy + 1, C.waterMix);
    img.rect(x, PIPE_BOT + off - 3, 1, 3, PAL.waterDark);
  }
  // струйки потока (экранные, точно периодичны)
  for (let k = 0; k < 14; k++) {
    const x = Math.floor((hash2(k, 1, 9) * 240 + t * 240) % 240);
    if (x < 1 || x >= W - 3) continue;
    img.rect(x, WATER_Y + 2 + off + (k % 3) * 2, 3, 1, PAL.waterLight);
  }
  // бурун вокруг лимона и искорки следа
  if (t < T.lift0) {
    const sy = L.y + 4;
    img.set(LX - 11, sy, PAL.waterLight); img.set(LX + 11, sy, PAL.waterLight);
    img.set(LX - 13, sy + 1, PAL.waterLight); img.set(LX + 13, sy + 1, PAL.waterLight);
    for (let k = 0; k < 3; k++) if (hash2(k, Math.floor(t * 12), 3) < 0.5) img.set(LX - 14 - k * 4, sy + (k % 2), PAL.waterLight);
  }
  // капли с потолка
  for (let k = 0; k < 5; k++) {
    const x = 48 * (k - 1) + 36 + shift;
    if (x < 0 || x >= W) continue;
    img.set(x, PIPE_TOP + 2 + ((k * 11 + t * 300) % 30) + off, PAL.waterLight);
  }
}

function drawSpout(img, t, c) {
  if (t < T.lift0 || t > 0.74) return;
  const { off } = c;
  const baseY = WATER_Y + off - 1;
  let topY;
  if (t < T.exit) topY = lemonAt(t, c).y + 5;
  else {
    const u1 = tw(t, T.exit, T.exit + 0.04), u2 = tw(t, T.exit + 0.04, 0.74);
    topY = (u2 > 0 ? lerp(-45, WATER_Y, u2 * u2) : lerp(-19, -45, easeOut(u1))) + off;
  }
  if (topY >= baseY) return;
  const x0 = LX - 7, hgt = baseY - topY + 2;
  img.rect(x0, topY, 14, hgt, PAL.water);
  img.rect(x0, topY, 2, hgt, PAL.waterDark); img.rect(x0 + 12, topY, 2, hgt, PAL.waterDark);
  const span = Math.max(1, baseY - topY - 2);
  for (let k = 0; k < 10; k++) {
    const yy = topY + ((((k * 23 + 200 - t * 900) % span) + span) % span);
    img.rect(x0 + 3 + (k * 5) % 8, Math.floor(yy), 1, 3, PAL.waterLight);
  }
  if (t >= T.exit) {  // корона фонтана, когда лимон уже улетел
    img.set(x0 - 1, topY + 2, PAL.waterLight); img.set(x0 + 14, topY + 2, PAL.waterLight);
    img.set(x0 - 2, topY + 5, PAL.waterLight); img.set(x0 + 15, topY + 5, PAL.waterLight);
    img.set(LX - 3, topY - 2, PAL.waterLight); img.set(LX + 3, topY - 1, PAL.waterLight); img.set(LX, topY - 3, PAL.waterLight);
  }
}

function drawHero(img, t, c) {
  if (t < T.lift0) return;
  const L = lemonAt(t, c), cy = c.off - CITY;
  if (t >= T.exit) {  // тень на тротуаре растёт к приземлению
    const hgt = BASE + cy - L.y, k = clamp(1 - hgt / 40, 0.2, 1);
    if (BASE + cy < H) E.shadow(img, L.x, BASE + cy - 1, Math.round(3 + 7 * k), PAL.gray2, 0.7 * k);
  }
  E.lemon(img, L.x, L.y, 7, { tilt: L.tilt });
}

function drawCover(img, t, c) {
  const { shift, off } = c, cy = off - CITY;
  if (t < T.pop0) {
    const shake = t > T.pop0 - 0.02 ? Math.round(Math.sin(t * 400)) : 0;
    const x = SHAFT_X0 + shift + shake, y = GROUND + off - 3;
    if (y > -4) {
      img.rect(x, y, SHAFT_X1 - SHAFT_X0, 3, PAL.gray3); img.rect(x, y, SHAFT_X1 - SHAFT_X0, 1, PAL.gray2);
      for (const hx of [-6, 0, 6]) img.set(hx + shift + shake, y + 1, PAL.lamp);
    }
    return;
  }
  if (t < T.pop1) {
    const u = tw(t, T.pop0, T.pop1), a = TAU * u;
    const cx = lerp(LX, 68, u), cyw = GROUND - 1.5 - 20 * Math.sin(Math.PI * u);
    const w = Math.max(3, Math.round(28 * Math.abs(Math.cos(a)))), h = Math.max(3, Math.round(28 * Math.abs(Math.sin(a))));
    img.rect(cx - w / 2, cyw - h / 2 + off, w, h, PAL.gray3); img.rect(cx - w / 2, cyw - h / 2 + off, w, 1, PAL.gray2);
    return;
  }
  img.ellipse(68, BASE - 1 + cy, 13, 3, PAL.gray3); img.ellipse(68, BASE - 1 + cy, 10, 2, PAL.gray4);
  for (const dx of [-6, -2, 2, 6]) img.rect(68 + dx, BASE - 2 + cy, 1, 1, PAL.gray2);
}

function drawSplash(img, t, c) {
  const u = tw(t, T.land, T.land + 0.045);
  if (u <= 0 || u >= 1) return;
  const cy = c.off - CITY, x = 160 + 5 * easeOut(tw(t, T.land, T.land + 0.05));
  for (let k = 0; k < 7; k++) {
    const s = (k - 3) / 3;
    img.set(x + Math.round(s * 16 * u), BASE + cy - 2 - Math.round(7 * Math.sin(Math.PI * u) * (1 - Math.abs(s))), PAL.waterLight);
  }
}

function draw(img, t) {
  const c = cam(t);
  img.clear(PAL.bgDark);
  drawCity(img, t, c);
  drawSewer(img, t, c);
  drawPipeLife(img, t, c);
  drawSpout(img, t, c);
  drawHero(img, t, c);
  drawCover(img, t, c);
  drawSplash(img, t, c);
  // вспышка света при выныривании (круг вокруг люка)
  const fl = Math.sin(Math.PI * tw(t, T.pop0, T.pop0 + 0.06));
  if (fl > 0) img.dither(0, 0, W, H, PAL.lamp, (x, y) => { const d = Math.hypot(x - LX, y - (GROUND + c.off)); return d < 30 ? 0.26 * fl * (1 - d / 30) : 0; });
  // затемнение → луп (дизер)
  const f = ease(tw(t, 0, 0.025)) * (1 - ease(tw(t, T.out0, T.out1)));
  if (f < 1) { const a = 1 - f; if (a >= 1) img.clear(PAL.black); else img.dither(0, 0, W, H, PAL.black, a, 4); }
}

module.exports = {
  id: 'F3',
  title: 'F3 «Камера выныривает: труба → люк → город»',
  essence: 'Камера плывёт за лимоном по трубе, взлетает с гейзером через люк в ночной город: окна = сетка, неон = «НЕ МАНДАРИН».',
  fires: 'лампочки',
  seconds: 10, fps: 12, bg: PAL.bgDark,
  stripAt: [0.1, 0.45, 0.6, 0.9],
  draw,
};
