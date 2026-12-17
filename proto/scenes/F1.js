'use strict';
// F1 «Разрез: канализация и город» — эскиз-прототип.
// Сверху ночной город (окна = сетка 53×7, неон «НЕ МАНДАРИН»), снизу разрез: грунт, шахта люка, кирпичный свод канализации с водой.
// По трубе идёт светящийся коммит → гейзер выбрасывает лимон из люка → город вспыхивает → лимон падает обратно → луп.
const E = require('../engine');
const { PAL, tw, easeOut, easeIn, lerp, clamp, mix, hash2, bayer, glow, lemon, mandarin, lamp, textWidth } = E;

const TAU = 6.28318;
const W = 240, H = 135;
const WALK = 59;              // поверхность тротуара (≈45% высоты)
const SOIL = 62;              // низ тротуара → грунт
const MASON = 80;             // верх кирпичной кладки
const WATER = 116, FLOOR = 127;
const MX = 120;               // ось люка
const SH0 = 108, SH1 = 132;   // проём шахты x 108..132; стены 106..107 и 133..134
const APEX = 37, REST = WATER - 5;
const COLS = 53, ROWS = 7, GX = 14, GY = 25;   // сетка: клетка 3, шаг 4
const SIGN_Y = 3;                             // верх текста вывески

// Тайминги (доли лупа; луп 10 с)
const T = { orb0: 0.10, orb1: 0.44, launch: 0.50, apex: 0.63, hover1: 0.83, land: 0.93, on0: 0.60, on1: 0.69, off0: 0.93, off1: 0.985 };

// ---------- цвета ----------
const MC = new Map();
function dm(c, k) { const key = c + k; let v = MC.get(key); if (!v) { v = mix(c, PAL.black, k); MC.set(key, v); } return v; }
const C = {
  tower: mix(PAL.sky2, PAL.building, 0.65),
  towerWinOff: mix(PAL.sky2, PAL.building2, 0.5),
  owl: mix(PAL.gh0, PAL.window, 0.55),
  mid: mix(PAL.building, PAL.sky2, 0.3),
  lobby: mix(PAL.building, PAL.building2, 0.5),
  edge: dm(PAL.brickDark, 0.72),
  pilDark: dm(PAL.brickDark, 0.35),
  mandDeep: dm(PAL.mandDeep, 0.4),
  lemonDeepDim: dm(PAL.lemonDeep, 0.45),
  signPink: mix(PAL.neon, PAL.white, 0.15),
  foam: mix(PAL.water, PAL.waterLight, 0.5),
  roof: mix(PAL.building2, PAL.gray3, 0.5),
  win: [0.12, 0.5, 0.87].map((k) => mix(PAL.windowOff, PAL.window, k)),           // витрины: 3 уровня
  twin: [0.35, 0.6, 0.85].map((k) => mix(mix(PAL.sky2, PAL.building2, 0.5), PAL.window, k)), // окна башен
  star: [0.35, 0.6, 0.85].map((k) => mix(PAL.sky, PAL.white, k)),
  half: [0, 1, 2, 3, 4].map((L) => mix(PAL.gh0, [PAL.gh0, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4][L], 0.5)),
  halfOwl: mix(C_owl(), PAL.gh2, 0.5),
};
function C_owl() { return mix(PAL.gh0, PAL.window, 0.55); }

// ---------- формы ----------
function brickAt(x, y, dark) {
  const row = Math.floor(y / 3), off = (row & 1) * 4, xx = x + off;
  const mortar = (xx & 7) === 0 || (y % 3) === 2;
  const h = hash2(Math.floor(xx / 8), row, 4);
  let c = h < 0.12 ? PAL.brickLight : h > 0.86 ? PAL.brickDark : PAL.brick;
  if (mortar) c = PAL.brickDark;
  return dark ? dm(c, dark) : c;
}
// Нижняя кромка кирпичного свода: арки шириной 48, пик y=84, пята y=94.
function ceilY(x) { const u = ((((x % 48) + 48) % 48) / 24) - 1; return 94 - Math.round(10 * Math.sqrt(Math.max(0, 1 - u * u))); }

// Волна света: [яркость 0..1 в точке x, вспышка фронта 0..1]
function wave(t, x) {
  const onF = lerp(-16, 256, tw(t, T.on0, T.on1)), offF = lerp(256, -16, tw(t, T.off0, T.off1));
  return [clamp((onF - x) / 10) * clamp((offF - x) / 10), clamp(1 - Math.abs(onF - x) / 10)];
}
// Вывеска зажигается в два шага: «МАНДАРИН» — на выброс (город повесил ярлык), «НЕ» — на апексе (лимон поправляет). Гаснут вместе.
const FL = [0, 1, 0, 1, 0, 1, 1, 1];
function ign(t, t0, len) { if (t < t0) return 0; const u = tw(t, t0, t0 + len); return u >= 1 ? 1 : FL[Math.min(7, Math.floor(u * 8))]; }
function signOn(t) {
  const v = tw(t, 0.95, 0.98), off = v <= 0 ? 1 : v >= 1 ? 0 : FL[7 - Math.min(7, Math.floor(v * 8))];
  return [off * ign(t, T.apex, 0.06), off * ign(t, T.launch, 0.05)];
}
function coverAngle(t) { return lerp(0, 1.85, easeOut(tw(t, 0.485, 0.50))) * (1 - easeIn(tw(t, 0.95, 0.975))); }
function orbX(t) { return Math.round(lerp(-10, MX, tw(t, T.orb0, T.orb1))); }

function lemonState(t) {
  let x = MX, y;
  const bob = Math.round(Math.sin(TAU * 4 * t) * 0.6);
  if (t < T.orb1) y = REST + bob;
  else if (t < T.launch) { const u = tw(t, T.orb1, T.launch); y = Math.round(lerp(REST, WALK - 4, u * u)); }
  else if (t < T.apex) { const u = tw(t, T.launch, T.apex); y = Math.round(lerp(WALK - 4, APEX, easeOut(u))); }
  else if (t < T.hover1) { const u = tw(t, T.apex, T.hover1); y = APEX + Math.round(1.5 * Math.sin(TAU * 3 * u)); x = MX + Math.round(2 * Math.sin(TAU * 2 * u)); }
  else if (t < T.land) { const u = tw(t, T.hover1, T.land); y = Math.round(lerp(APEX, REST, easeIn(u))); }
  else { const u = tw(t, T.land, T.land + 0.04); y = REST + Math.round((1 - u) * 3) + bob; }
  return { x, y, tilt: -0.4 + TAU * tw(t, T.launch, T.land) };
}
function lemonBright(t) { return Math.round(clamp(Math.min(tw(t, 0.42, 0.47), 1 - tw(t, 0.955, 0.985))) * 4) / 4; }

// ---------- неон ----------
const MASKS = new Map();
function neonMask(str, scale) {
  const key = str + '|' + scale;
  let m = MASKS.get(key);
  if (m) return m;
  const w = textWidth(str, scale), h = 5 * scale, tmp = new E.Img(w, h);
  tmp.text(0, 0, str, '#ffffff', { scale });
  m = { w, h, p: new Uint8Array(w * h) };
  for (let i = 0; i < w * h; i++) m.p[i] = tmp.data[i * 3] === 255 ? 1 : 0;
  MASKS.set(key, m);
  return m;
}
// b = 0 — погашенные трубки, 1 — горит (кайма + дизерный ореол).
function neon(img, x, y, str, scale, color, b) {
  const m = neonMask(str, scale);
  const P = (xx, yy) => (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) ? 0 : m.p[yy * m.w + xx];
  const off = mix(PAL.building2, color, 0.28);
  const letter = mix(off, color, b), edge = mix(off, dm(color, 0.5), b), halo = mix(PAL.black, dm(color, 0.45), b);
  for (let yy = -2; yy < m.h + 2; yy++) for (let xx = -2; xx < m.w + 2; xx++) {
    if (P(xx, yy)) { img.set(x + xx, y + yy, letter); continue; }
    if (b <= 0) continue;
    let near1 = false, near2 = false;
    for (let dy = -2; dy <= 2 && !near1; dy++) for (let dx = -2; dx <= 2; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (d === 1 && P(xx + dx, yy + dy)) { near1 = true; break; }
      if (d === 2 && P(xx + dx, yy + dy)) near2 = true;
    }
    if (near1) img.set(x + xx, y + yy, edge);
    else if (near2 && bayer(x + xx, y + yy, 4) < 0.55 * b) img.set(x + xx, y + yy, halo);
  }
}

// ---------- слои ----------
function drawSky(img, t) {
  img.rect(0, 0, W, WALK, PAL.sky);
  img.dither(0, 0, W, WALK, PAL.sky2, (x, y) => Math.pow(y / WALK, 2.2) * 0.95);
  for (let i = 0; i < 26; i++) {
    const sx = Math.floor(hash2(i, 1, 1) * W), sy = Math.floor(hash2(i, 2, 1) * 20);
    const k = 0.5 + 0.5 * Math.sin(TAU * (t * (1 + (i % 3))) + i);
    img.set(sx, sy, C.star[Math.min(2, Math.floor(k * 3))]);
  }
}
function drawTowers(img, t) {
  for (const [x0, top, w] of [[0, 10, 30], [28, 16, 16], [196, 14, 18], [212, 6, 28]]) {
    img.rect(x0, top, w, WALK - top, C.tower);
    for (let y = top + 2; y < 56; y += 4) for (let x = x0 + 1; x < x0 + w - 1; x += 4) {
      const [b] = wave(t, x);
      img.set(x, y, hash2(x, y, 12) < 0.4 ? C.twin[Math.round(b * 2)] : C.towerWinOff);
    }
  }
  img.rect(226, 1, 1, 5, PAL.gray3);
  img.set(226, 0, ((t * 4) % 1) < 0.3 ? PAL.red : dm(PAL.red, 0.55));
}
function drawBlock(img, t) {
  // три дома одной высоты, окна — сетка GitHub
  // средний дом выше (на нём вывеска), боковые ниже; окна — сетка GitHub
  img.rect(10, 24, 27, 28, PAL.building); img.rect(36, 22, 169, 30, C.mid); img.rect(204, 25, 27, 27, PAL.building);
  img.rect(10, 23, 27, 1, C.roof); img.rect(36, 20, 169, 1, C.roof); img.rect(204, 24, 27, 1, C.roof);
  img.rect(10, 24, 27, 1, PAL.building2); img.rect(36, 21, 169, 1, PAL.building2); img.rect(204, 25, 27, 1, PAL.building2);
  img.rect(35, 22, 2, 36, PAL.building2); img.rect(203, 22, 2, 36, PAL.building2);
  img.rect(10, 24, 1, 35, PAL.building2); img.rect(230, 25, 1, 34, PAL.building2);
  img.rect(16, 19, 8, 4, PAL.building); img.rect(16, 19, 8, 1, PAL.building2);   // будка на крыше
  img.rect(214, 21, 6, 3, PAL.building); img.rect(214, 21, 6, 1, PAL.building2); // вент
  // первый этаж: витрины
  img.rect(10, 52, 220, 7, C.lobby);
  for (let x = 18; x < 222; x += 12) { const [b] = wave(t, x); img.rect(x, 54, 6, 4, C.win[Math.round(b * 2)]); }
  // сетка 53×7
  const colors = [PAL.gh0, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = GX + c * 4, y = GY + r * 4;
    const h = hash2(c, r, 7), L = h < 0.26 ? 0 : h < 0.52 ? 1 : h < 0.74 ? 2 : h < 0.9 ? 3 : 4;
    const owl = hash2(c, r, 21) < 0.05, base = owl ? C.owl : PAL.gh0;
    const [b, f] = wave(t, x), q = Math.round(b * 2);
    let col = q === 2 ? colors[L] : q === 0 ? base : (owl ? C.halfOwl : C.half[L]);
    if (f > 0.3) col = PAL.lemonLight;
    img.rect(x, y, 3, 3, col);
  }
}
function drawSign(img, t) {
  img.rect(40, 1, 160, 19, PAL.black); img.frame(40, 1, 160, 19, PAL.building2);
  const [bNe, bMa] = signOn(t);
  neon(img, 45, SIGN_Y, 'НЕ', 3, PAL.lemon, bNe);
  neon(img, 81, SIGN_Y, 'МАНДАРИН', 3, C.signPink, bMa);
}
function drawStreetLamp(img, x, on) {
  if (on > 0.05) {
    glow(img, x, 50, 14, PAL.lampGlow, 0.4 * on);
    img.dither(x - 10, WALK, 21, 3, PAL.lampGlow, (xx) => 0.55 * on * (1 - Math.abs(xx + 0.5 - x) / 11));
  }
  img.rect(x, 51, 1, WALK - 51, PAL.gray3);
  img.rect(x - 1, 47, 3, 2, PAL.gray3);
  lamp(img, x, 50, 1, PAL.lamp, PAL.lampGlow, on > 0.4);
}
function drawSidewalk(img) { img.rect(0, WALK, W, 1, PAL.gray2); img.rect(0, WALK + 1, W, SOIL - WALK - 1, PAL.gray4); }
function drawUnderground(img) {
  img.rect(0, SOIL, W, H - SOIL, PAL.bgDark2);
  // грунт: крап, галька, закопанная труба
  img.fill(0, SOIL, W, MASON - SOIL, (x, y) => { const h = hash2(x, y, 5); return h < 0.015 ? PAL.brickDark : h < 0.09 ? PAL.gray4 : null; });
  img.rect(0, 70, W, 4, PAL.gray4); img.rect(0, 70, W, 1, PAL.gray3);
  for (let x = 20; x < W; x += 40) img.rect(x, 69, 2, 6, PAL.gray3);
  // кладка над арками
  img.fill(0, MASON, W, 94 - MASON, (x, y) => y < ceilY(x) ? (y === ceilY(x) - 1 ? PAL.brickLight : brickAt(x, y, 0)) : null);
  // дальняя стена тоннеля (тёмный кирпич)
  img.fill(0, MASON, W, WATER - MASON, (x, y) => y >= ceilY(x) ? (y === ceilY(x) ? C.edge : brickAt(x, y, 0.72)) : null);
  // пилястры под пятами арок
  for (let k = 0; k <= 5; k++) {
    const x = k * 48;
    img.fill(x - 1, 94, 3, WATER - 94, (xx, y) => (xx === x - 1 || xx === x + 1) ? C.pilDark : brickAt(xx + 100, y, 0.35));
  }
  // слив на стене
  for (const x of [60, 180]) { img.rect(x - 1, 102, 3, 2, PAL.gray3); img.set(x, 103, PAL.gray4); }
  // дно
  img.fill(0, FLOOR, W, H - FLOOR, (x, y) => brickAt(x, y + 10, 0.35));
}
function drawShaft(img) {
  for (let x = SH0; x <= SH1; x++) img.rect(x, WALK, 1, ceilY(x) - WALK, PAL.black);
  for (const [x, inner] of [[106, 107], [133, 134]]) {
    img.rect(x, WALK, 2, 27, PAL.brick); img.rect(inner, WALK, 1, 27, PAL.brickDark);
  }
}
function drawCover(img, t) {
  const a = coverAngle(t);
  if (a < 0.02) {
    img.rect(104, WALK - 2, 31, 3, PAL.gray1); img.rect(104, WALK, 31, 1, PAL.gray2);
    for (let x = 107; x <= 131; x += 6) img.rect(x, WALK - 2, 2, 2, PAL.gray3);
    img.rect(103, WALK - 2, 1, 3, PAL.black); img.rect(135, WALK - 2, 1, 3, PAL.black);
  } else {
    const ex = Math.round(134 - 30 * Math.cos(a)), ey = Math.round(WALK - 2 - 30 * Math.sin(a));
    img.line(134, WALK - 2, ex, ey, PAL.gray1); img.line(134, WALK - 1, ex, ey + 1, PAL.gray2); img.line(134, WALK, ex, ey + 2, PAL.gray3);
  }
}
function flowX(x0, t) { return Math.round((((x0 + 240 * t) % 240) + 240) % 240); }
function flowKey(x, t) { return Math.floor((((x - 240 * t) % 240) + 240) % 240); }
function drawWater(img, t) {
  img.rect(0, WATER, W, FLOOR - WATER, PAL.water);
  img.dither(0, WATER + 5, W, FLOOR - WATER - 5, PAL.waterDark, (x, y) => (y - WATER - 4) / 9);
  img.dither(0, WATER + 2, W, FLOOR - WATER - 5, C.foam, (x, y) => (hash2(flowKey(x, t), y, 33) < 0.07 ? 1 : 0));
  for (let x = 0; x < W; x++) {
    const h = hash2(flowKey(x, t), 0, 31);
    if (h < 0.34) img.set(x, WATER - 1, PAL.waterLight);
    if (h < 0.12) img.set(x, WATER, PAL.waterLight);
    if (h > 0.9) img.set(x, WATER + 1, PAL.waterLight);
  }
  img.rect(0, FLOOR, W, 1, PAL.waterDark);
  // мандарины плывут по течению
  for (let i = 0; i < 3; i++) {
    const x = flowX([30, 100, 176][i], t), y = WATER - 3 - Math.round(Math.sin(TAU * 2 * t + i * 2.1));
    if (x < -4 || x > W + 4) continue;
    mandarin(img, x, y, 4, { base: PAL.mandDark, light: PAL.mandarin, dark: PAL.mandDeep, deep: C.mandDeep, leaf: true });
  }
}
function drawDrips(img, t) {
  [60, 180].forEach((x, i) => {
    const p = (t * 3 + i * 0.5) % 1;
    if (p < 0.5) img.set(x, 104 + Math.round(10 * Math.pow(p / 0.5, 2)), PAL.waterLight);
    else if (p < 0.64) { img.set(x, WATER - 1, PAL.waterLight); img.set(x - 1, WATER - 1, PAL.waterLight); img.set(x + 1, WATER - 1, PAL.waterLight); }
  });
}
function drawTunnelLamps(img, t) {
  const ox = orbX(t), moving = t >= T.orb0 && t < T.launch;
  for (const lx of [48, 192]) {
    const [b] = wave(t, lx), near = moving ? clamp(1 - Math.abs(ox - lx) / 30) : 0, on = Math.max(b, near);
    if (on > 0.4) glow(img, lx, 100, 12, PAL.lampGlow, 0.3 * on);
    img.rect(lx, 94, 1, 3, PAL.gray3);
    lamp(img, lx, 98, 1, PAL.lamp, PAL.lampGlow, on > 0.4);
  }
}
function drawOrb(img, t) {
  if (t < T.orb0 || t >= T.launch + 0.005) return;
  const x = orbX(t), y = 111 - Math.round(Math.sin(TAU * 5 * t));
  const s = 1 - tw(t, T.orb1, T.launch - 0.01);
  if (s <= 0) return;
  glow(img, x, y, 24, PAL.sewerLight, 0.6 * s);
  glow(img, x, y, 9, PAL.gh1, 0.45 * s);
  if (t < T.orb1) { img.rect(x - 6, y - 1, 3, 3, PAL.gh3); img.rect(x - 11, y, 1, 1, PAL.gh4); }
  const n = s > 0.66 ? 5 : s > 0.33 ? 3 : 1;
  if (n === 5) { img.rect(x - 2, y - 2, 5, 5, PAL.gh2); img.rect(x - 1, y - 1, 3, 3, PAL.gh1); img.set(x, y, PAL.white); }
  else if (n === 3) { img.rect(x - 1, y - 1, 3, 3, PAL.gh1); img.set(x, y, PAL.white); }
  else img.set(x, y, PAL.white);
}
function drawGeyser(img, t) {
  let top = null;
  if (t >= T.orb1 && t < T.launch) top = lemonState(t).y + 5;
  else if (t >= T.launch && t < T.launch + 0.12) top = Math.round(lerp(WALK + 1, WATER, easeIn(tw(t, T.launch, T.launch + 0.12))));
  if (top != null && top < WATER) {
    img.rect(SH0, top, SH1 - SH0 + 1, WATER - top, PAL.water);
    for (let x = SH0 + 3; x < SH1; x += 5) for (let y = top; y < WATER; y++) if (((y + Math.floor(t * 96)) & 3) < 1) img.set(x, y, PAL.waterLight);
  }
  const jt = tw(t, T.launch, T.launch + 0.1);
  if (jt > 0 && jt < 1) {
    // струя над люком: гребень держится под лимоном, затем падает
    const jy = Math.round(lerp(lemonState(t).y + 4, WALK + 1, jt * jt));
    if (jy < WALK + 1) {
      const mid = Math.round(jy + (WALK - jy) * 0.5), hw = (y) => (y > mid ? 5 : y > jy + 3 ? 3 : 2);
      img.fill(MX - 5, jy, 11, WALK + 1 - jy, (x, y) => Math.abs(x + 0.5 - MX) <= hw(y) ? PAL.water : null);
      img.dither(MX - 5, jy, 11, WALK + 1 - jy, PAL.waterLight, (x, y) => 0.3 + 0.3 * Math.sin(y * 0.9 + jt * 12) + 0.2 * (1 - (y - jy) / Math.max(1, WALK - jy)));
    }
  }
  if (t >= T.launch - 0.005 && t < T.launch + 0.04) glow(img, MX, WALK, 18, PAL.waterLight, 0.5 * (1 - tw(t, T.launch, T.launch + 0.04)));
}
function droplets(img, t, t0, n, baseY, k) {
  const tau = (t - t0) * 10;
  if (tau <= 0 || tau > 1.3) return;
  for (let i = 0; i < n; i++) {
    const vx = (hash2(i, 1, 40) - 0.5) * 130 * k, vy = (60 + 50 * hash2(i, 2, 40)) * k;
    const px = Math.round(MX + vx * tau), py = Math.round(baseY - vy * tau + 110 * tau * tau);
    if (py > WALK) continue;
    if (py === WALK) { if (px < SH0 || px > SH1) img.set(px, WALK - 1, PAL.waterLight); continue; }
    img.set(px, py, hash2(i, 3, 40) < 0.5 ? PAL.waterLight : PAL.water);
  }
}
function drawLemon(img, t) {
  const { x, y, tilt } = lemonState(t), b = lemonBright(t);
  glow(img, x, y, 9 + Math.round(6 * b), b > 0.5 ? PAL.lemonDark : PAL.lemonDeep, 0.22 + 0.25 * b);
  lemon(img, x, y, 7, { tilt, base: mix(PAL.lemonDeep, PAL.lemon, b), light: mix(PAL.lemonDark, PAL.lemonLight, b), dark: mix(C.lemonDeepDim, PAL.lemonDark, b), deep: mix(C.lemonDeepDim, PAL.lemonDeep, b) });
}

module.exports = {
  id: 'F1',
  title: 'F1 «Разрез: канализация и город»',
  essence: 'Разрез улицы: сверху спящий город, снизу кирпичная канализация. Коммит по трубе выкидывает лимон из люка — город вспыхивает.',
  fires: 'лампочки',
  seconds: 10, fps: 12, bg: PAL.bgDark,
  stripAt: [0.0, 0.30, 0.545, 0.75],
  draw(img, t) {
    drawSky(img, t); drawTowers(img, t); drawBlock(img, t); drawSign(img, t);
    const [l1] = wave(t, 30), [l2] = wave(t, 210);
    drawStreetLamp(img, 30, l1); drawStreetLamp(img, 210, l2);
    drawSidewalk(img); drawUnderground(img); drawShaft(img);
    drawLemon(img, t);            // в шахте до выброса — низ уходит под воду
    drawWater(img, t); drawDrips(img, t); drawTunnelLamps(img, t);
    drawOrb(img, t); drawGeyser(img, t);
    if (t >= T.launch) drawLemon(img, t);   // в полёте — поверх воды и гейзера
    droplets(img, t, T.launch, 8, WALK - 2, 1);
    droplets(img, t, T.land, 6, WALK - 1, 0.55);
    if (t >= T.land && t < T.land + 0.03) img.dither(104, WALK - 2, 32, 2, PAL.waterLight, 0.5);
    drawCover(img, t);
  },
};
