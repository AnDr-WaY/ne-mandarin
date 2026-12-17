'use strict';
// Фон «Сияние» (для сцены B5): полярное сияние за гирляндой.
// Две широкие медленные полосы-занавеса: нижняя (зелёная → циан) с волнистым нижним краем и верхняя
// (пурпурная → синий, бледнее). Дугой идут по верху кадра и спускаются по краям вниз; «ножки» мягче и тают
// на разной высоте. Края дизерные: непрерывная яркость → ступени через порог Байера.
// Под полосами редкие звёзды, снизу слабое отражение (горизонтальные штрихи). Вокруг полосы сетки фон тише
// (маска QUIET): сетка и слово остаются главным. Без персонажей.
//
// draw(img, t, opts) — чистая функция на весь холст 240×135; вызывается ПЕРЕД содержимым сцены.
//   opts = { zone: [left, top, right] — «тихая зона», куда полосы не заходят (по умолчанию над проводом B1
//             и сразу за краями сетки);
//            quiet: [x0, y0, x1, y1] — полоса сетки; в ~12 px от неё полосы бледнее;
//            reflect: y — с какой строки внизу слабое отражение }
//   По умолчанию — геометрия B1 (сетка x 14..225, y 37..63, провод y 30..34, игрушки до y≈97).
// Обход ограничения движка: нет хелпера «ступенчатая яркость через Байер» и pnoise имеет фиксированную
// скорость по t (3 и 5 циклов за луп) — здесь свои curtain()/level() и волны с целым числом циклов за луп.
const E = require('../engine');
const { PAL, mix, bayer, clamp, hash2, pnoise } = E;

const W = 240, H = 135, TAU = Math.PI * 2;
const RAD = 24;                                 // скругление углов дуги
const UA = 0.58, UB = 0.68;                     // в долях ширины дуги: нижний занавес 0..UA, небо UA..UB, верхний UB..1
const ENDA = [124, 112], ENDB = [100, 88];      // где тают ножки: [левая, правая] — нижний и верхний занавес
const GAMMA = 0.6;
const OPTS = { zone: [12, 24, 228], quiet: [10, 22, 230, 68], reflect: 100 };
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---------- геометрия: чистая функция от opts (кэш пересчитывается, только если opts изменились) ----------
// DIST — расстояние до тихой зоны, ALONG — путь вдоль дуги (от левого низа через верх к правому низу),
// SPAN — полная ширина дуги в этой точке (до края кадра), QUIET — 0..1, насколько здесь можно быть ярким.
let G = null;
function geom(o) {
  const key = JSON.stringify(o);
  if (G && G.key === key) return G;
  const L = o.zone[0], T = o.zone[1], R = o.zone[2], [QL, QT, QR, QB] = o.quiet;
  const DIST = new Float32Array(W * H), ALONG = new Float32Array(W * H), SPAN = new Float32Array(W * H), QUIET = new Float32Array(W * H);
  const arcL = H - T - RAD, topLen = R - L - 2 * RAD, cL = L + RAD, cT = T + RAD, cR = R - RAD;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + 0.5, py = y + 0.5, i = y * W + x;
    const dx = Math.max(0, QL - px, px - QR), dy = Math.max(0, QT - py, py - QB);
    const qa = 0.18 + 0.82 * sstep(0, 12, Math.hypot(dx, dy));
    const qb = 0.4 + 0.6 * sstep(0, 11, dy);
    QUIET[i] = Math.min(qa, qb) * (py > 70 ? 0.7 : 1);                // ножки тише дуги
    let d, s, rem;
    if (py >= cT) {                                                    // бока (ножки)
      if (px < L) { d = L - px; s = H - py; rem = px; }
      else if (px > R) { d = px - R; s = arcL + RAD * Math.PI + topLen + (py - cT); rem = W - px; }
      else continue;
    } else {                                                           // верх со скруглёнными углами
      const qx = clamp(px, cL, cR), vx = px - qx, vy = py - cT, len = Math.hypot(vx, vy);
      if (len <= RAD) continue;
      const nx = vx / len, ny = vy / len, bx = qx + RAD * nx, by = cT + RAD * ny;
      if (bx < cL) s = arcL + RAD * Math.atan2(cT - by, cL - bx);
      else if (bx > cR) s = arcL + RAD * Math.PI / 2 + topLen + RAD * (Math.PI / 2 - Math.atan2(cT - by, bx - cR));
      else s = arcL + RAD * Math.PI / 2 + (bx - cL);
      d = len - RAD; rem = 1e9;
      if (nx < -1e-6) rem = Math.min(rem, px / -nx);
      if (nx > 1e-6) rem = Math.min(rem, (W - px) / nx);
      if (ny < -1e-6) rem = Math.min(rem, py / -ny);
    }
    DIST[i] = d; ALONG[i] = s; SPAN[i] = d + rem;
  }
  G = { key, DIST, ALONG, SPAN, QUIET };
  return G;
}

// ---------- цвета (PAL + mix): 6 ступеней яркости (0 — фон) на каждый цвет ----------
const COLS = [
  mix(PAL.green, PAL.cyan, 0.5),          // зелёный сияния (холоднее сеточного)
  mix(PAL.cyan, PAL.blue, 0.12),          // циан
  mix(PAL.purple, PAL.neon, 0.2),         // пурпур
  mix(PAL.blue, PAL.purple, 0.25),        // синий
];
const shades = (c) => [null, mix(c, PAL.bgDark, 0.78), mix(c, PAL.bgDark, 0.55), mix(c, PAL.bgDark, 0.25), c, mix(c, PAL.white, 0.3)];
const SHA = [shades(COLS[0]), shades(COLS[1])];         // нижний занавес: зелёный → циан
const SHB = [shades(COLS[2]), shades(COLS[3])];         // верхний: пурпур → синий
const TEAL = mix(COLS[1], COLS[0], 0.35);               // отражение холоднее — без «травы»
const RSA = [shades(TEAL), shades(COLS[1])], RSB = [shades(COLS[2]), shades(COLS[3])];

// ---------- звёзды: под полосами (в зазоре над проводом), по краям под ниткой и внизу; 3 яркости ----------
const STARC = [mix(PAL.bgDark, PAL.ink, 0.3), mix(PAL.bgDark, PAL.ink, 0.7), mix(PAL.bgDark, PAL.white, 0.92)];
const STARS = [];
for (let i = 0; i < 140; i++) {
  const x = Math.floor(hash2(i, 1, 21) * W), y = Math.floor(hash2(i, 2, 21) * H);
  const ok = y < OPTS.zone[1] + 5 || (y >= OPTS.reflect + 4 && hash2(i, 4, 21) < 0.5) || ((x < 24 || x > W - 25) && y >= 80);
  if (!ok) continue;
  const b = hash2(i, 3, 21);
  STARS.push({ x, y, li: b > 0.86 ? 2 : b > 0.45 ? 1 : 0, big: b > 0.94, ph: i * 1.7 });
}

// Занавес в точке: f — 0..1 поперёк (0 — нижний край), spanPx — ширина занавеса в px, ew — ширина
// дизерного нижнего края в px. Возвращает яркость 0..1 и индекс цвета, либо null.
function curtain(f, spanPx, ew, fade0, fadeK, sec, ray, q, bth, split, splitW, k) {
  if (f < 0) return null;
  const inner = clamp(f * spanPx / ew);
  if (inner <= 0) return null;
  const B = k * inner * (1 - fadeK * sstep(fade0, 1, f)) * sec * ray * q;
  if (B <= 0) return null;
  return { b: B, ci: f + (bth - 0.5) * splitW >= split ? 1 : 0 };   // дизерный переход между двумя цветами
}
const level = (b, bth) => Math.min(5, (Math.pow(b, GAMMA) * 4 + bth) | 0);

function draw(img, t, opts) {
  const o = Object.assign({}, OPTS, opts || {});
  const { DIST, ALONG, SPAN, QUIET } = geom(o);
  const RY = o.reflect;
  img.clear(PAL.bgDark);
  // 1) звёзды (крупные чуть подмигивают)
  const tf = Math.floor(t * 36) / 36;
  for (const s of STARS) {
    const li = s.big ? Math.min(2, Math.floor(pnoise(s.ph, tf, 5) * 3)) : s.li;
    const c = STARC[li];
    img.set(s.x, s.y, c);
    if (s.big && li === 2) { const d = mix(c, PAL.bgDark, 0.55); img.set(s.x - 1, s.y, d); img.set(s.x + 1, s.y, d); img.set(s.x, s.y - 1, d); img.set(s.x, s.y + 1, d); }
  }
  // 2) полосы: дуга; волновая деформация + бегущие «секции» яркости + тонкие «лучи» занавеса.
  //    Всё периодично по t: фазы 1·2πt, 2·2πt, 3·2πt → последний кадр стыкуется с первым без склейки.
  const ph1 = TAU * t, ph2 = 2 * TAU * t, ph3 = 3 * TAU * t;
  img.fill(0, 0, W, H, (x, y) => {
    const i = y * W + x, D = SPAN[i];
    if (!D) return null;
    const s = ALONG[i], bth = bayer(x, y, 4);
    const amp = (1.6 + 0.11 * D) / D;                                // волна: ±4 px по верху, ±3 px на ножках (не доходит до сетки)
    const u = DIST[i] / D + amp * (0.69 * Math.sin(s * 0.072 + ph1) + 0.31 * Math.sin(s * 0.029 - ph2 + 1.7));
    const ray = 0.86 + 0.14 * (0.6 * Math.sin(s * 0.33 - ph3) + 0.4 * Math.sin(s * 0.21 + ph2 + 2));
    const ew = 2 + 3 * sstep(60, 84, y);                               // у ножек нижний край мягче
    const left = x < 120 ? 0 : 1;
    let c;
    if (u >= UB) {                                                     // верхний занавес: пурпур → синий
      const sec = 0.68 + 0.32 * (0.6 * Math.sin(s * 0.022 + ph1 + 2.1) + 0.4 * Math.sin(s * 0.014 - ph2 + 0.7));
      c = curtain((u - UB) / (1 - UB), (1 - UB) * D, ew, 0.15, 0.6, sec, ray, QUIET[i], bth, 0.5, 0.18, 0.95);
      if (!c) return null;
      if (y > 70) c.b *= 1 - sstep(ENDB[left] - 16, ENDB[left], y);    // ножка тает
    } else if (u >= UA) return null;                                   // небо между занавесами
    else {                                                             // нижний: зелёный → циан
      const sec = 0.72 + 0.28 * (0.6 * Math.sin(s * 0.028 - ph1) + 0.4 * Math.sin(s * 0.0113 + ph2 + 1.2));
      c = curtain(u / UA, UA * D, ew, 0.3, 0.6, sec, ray, QUIET[i], bth, 0.45, 0.14, 1);
      if (!c) return null;
      if (y > 70) c.b *= 1 - sstep(ENDA[left] - 16, ENDA[left], y);
    }
    if (c.b <= 0) return null;
    const lvl = level(c.b, bth);
    return lvl ? (u >= UB ? SHB : SHA)[c.ci][lvl] : null;
  });
  // 3) слабое отражение внизу: та же дуга зеркально и сжато, разбитая на горизонтальные штрихи, только по центру
  img.fill(0, RY, W, H - RY, (x, y) => {
    const yr = (y - RY + 0.5) / (H - RY);
    const u = yr + 0.04 * Math.sin(x * 0.09 + y * 0.5 - ph1) + 0.03 * Math.sin(x * 0.05 - ph2);
    if (u >= UB || u < 0) return null;
    const dash = sstep(0.42, 0.74, pnoise(y * 0.5 + x * 0.04, t, 6));    // штрихи 2–5 px высотой
    const fall = (1 - 0.75 * yr) * dash * sstep(24, 48, x) * (1 - sstep(192, 216, x)) * 0.55;
    const bth = bayer(x, y, 4);
    const c = u < UA ? curtain(u / UA, UA * (H - RY), 2, 0.3, 0.6, 1, 1, fall, bth, 0.3, 0.14, 1)
                     : curtain((u - UB) / (1 - UB), (1 - UB) * (H - RY), 2, 0.15, 0.6, 1, 1, fall, bth, 0.5, 0.18, 0.85);
    if (!c) return null;
    const lvl = Math.min(2, (c.b * 4 + bth) | 0);
    return lvl ? (u < UA ? RSA : RSB)[c.ci][lvl] : null;
  });
}

module.exports = { draw, name: 'aurora', OPTS };
