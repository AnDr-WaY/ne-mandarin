'use strict';
// Фон «Звездопад»: ночное небо с мерцающими звёздами и метеорами (для сцены B4; рисуется ДО содержимого базы).
//
// draw(img, t, opts) — чистая функция от t на весь холст 240×135 (заливает холст сама).
//   opts.quiet  — { y0, y1 }: «тихая» полоса (полоса сетки + зона под словом): в ней только ровное небо,
//                 без звёзд; головы метеоров, хвосты и вспышки в неё не заезжают (яркое не перекрывает буквы).
//   opts.amount — яркость метеоров (0..1.5), по умолчанию 1.
// Всё периодично по t: положение метеора = frac((t − t0)/dur), мерцание — E.pnoise от квантованного t.
// Гамма холодная (blue, cyan, white, gray1) + редкие тёплые звёзды в тон лампочкам (lamp/lampGlow).
const E = require('../engine');
const { PAL, tw, hash2, bayer, mix, pnoise } = E;

const W = 240, H = 135, TAU = Math.PI * 2;

// ---------- небо: ступенчатый градиент, переходы — порогом Байера; полоса сетки (y 30..69) — ровная, без дизера ----------
const SKYC = [
  PAL.bgDark,                                // зенит
  mix(PAL.bgDark, PAL.sky, 0.6),
  mix(PAL.bgDark, PAL.sky2, 0.42),           // внизу чуть светлее (еле заметно: фон тише гирлянды)
];
function skyV(y) {
  if (y < 28) return 0;
  if (y < 46) return (y - 28) / 18;
  if (y < 106) return 1;                     // плато: вся зона гирлянды и игрушек — ровная, без дизера
  if (y < 122) return 1 + (y - 106) / 16;
  return 2;
}
const SKY = new E.Img(W, H);
for (let y = 0; y < H; y++) {
  const v = skyV(y), k = Math.floor(v), f = v - k;
  for (let x = 0; x < W; x++) SKY.set(x, y, f > 0 && bayer(x, y, 4) < f ? SKYC[k + 1] : SKYC[k]);
}

// ---------- «млечная» пыль: тусклые точки вдоль диагонали, по которой летят метеоры (вверху и внизу) ----------
const DUSTC = mix(PAL.bgDark, PAL.gray3, 0.4);
const DUST = [];
for (const [yb, n, s0] of [[0, 230, 41], [106, 200, 43]]) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(hash2(i, 1, s0) * W);
    const y = yb + Math.floor(hash2(i, 2, s0) * (yb ? 30 : 28));
    const d = (y - (yb + (W - x) * 0.1 + (yb ? 0 : 1))) / 7;
    if (hash2(i, 3, s0) > Math.exp(-d * d) * 0.7) continue;
    DUST.push([x, y]);
  }
}

// ---------- звёзды: три зоны (небо над проводом, между игрушками — только тусклые, низ кадра) ----------
const COLD = [PAL.gray3, PAL.gray2, PAL.gray1, PAL.white];
const STARS = [];
{
  const zones = [[0, 41, 64, 3], [108, 133, 40, 3], [86, 104, 12, 1]];   // y0, y1, сколько, макс. яркость
  let s = 0;
  for (const [y0, y1, n, maxL] of zones) for (let i = 0; i < n; i++, s++) {
    const x = Math.floor(hash2(s, 1, 31) * W), y = y0 + Math.floor(hash2(s, 2, 31) * (y1 - y0 + 1));
    const b = hash2(s, 3, 31), k = hash2(s, 4, 31);
    let li = b > 0.9 ? 3 : b > 0.62 ? 2 : b > 0.3 ? 1 : 0;
    const cross = maxL >= 3 && k < 0.13;                 // мигают крестиком
    if (cross) li = Math.max(li, 2);
    STARS.push({ x, y, li: Math.min(li, maxL), warm: k >= 0.86 && k < 0.91, blue: k >= 0.91 && k < 0.97, cross,
      k: 2 + Math.floor(hash2(s, 6, 31) * 3), ph: hash2(s, 7, 31) * 6 });
  }
}
const starColor = (s, li) => (s.warm ? (li >= 2 ? PAL.lamp : PAL.lampGlow) : s.blue ? (li >= 2 ? PAL.waterLight : PAL.blue) : COLD[li]);

function drawStars(img, t) {
  const tf = Math.floor(t * 36) / 36;                    // мерцание меняется раз в 3 кадра
  for (const s of STARS) {
    let li = s.li;
    const n = pnoise(s.ph, tf, 5);
    if (n > 0.66) li = Math.min(3, li + 1); else if (n < 0.34) li = Math.max(0, li - 1);
    const c = starColor(s, li), dim = starColor(s, Math.max(0, li - 2));
    if (s.cross) {
      const b = Math.pow(Math.max(0, Math.sin(TAU * (s.k * t + s.ph / 6))), 3);
      const st = b > 0.5 ? 2 : b > 0.18 ? 1 : 0;         // 0 точка · 1 крестик · 2 большой крест
      img.set(s.x, s.y, st ? PAL.white : c);
      if (st >= 1) { img.set(s.x - 1, s.y, c); img.set(s.x + 1, s.y, c); img.set(s.x, s.y - 1, c); img.set(s.x, s.y + 1, c); }
      if (st === 2) { img.set(s.x - 2, s.y, dim); img.set(s.x + 2, s.y, dim); img.set(s.x, s.y - 2, dim); img.set(s.x, s.y + 2, dim); }
    } else img.set(s.x, s.y, c);
  }
}

// ---------- метеоры: летят слева-сверху → вниз-влево (параллельно), сгорают с вспышкой, не доезжая до провода/игрушек ----------
// x0,y0 — старт (может быть за кадром), sl — наклон (dy/dx), len — путь по x, t0 — старт (доли лупа), dur — длительность полёта
const METEORS = [
  { x0: 234, y0: -3, sl: 0.20, len: 128, t0: -0.06, dur: 0.17, big: 1 },
  { x0: 244, y0: 1, sl: 0.15, len: 112, t0: 0.10, dur: 0.16, big: 0 },
  { x0: 150, y0: -3, sl: 0.28, len: 92, t0: 0.21, dur: 0.15, big: 1 },
  { x0: 98, y0: -2, sl: 0.22, len: 64, t0: 0.33, dur: 0.11, big: 0 },
  { x0: 236, y0: -4, sl: 0.25, len: 104, t0: 0.47, dur: 0.16, big: 1 },
  { x0: 188, y0: -2, sl: 0.19, len: 116, t0: 0.61, dur: 0.16, big: 0 },
  { x0: 70, y0: -1, sl: 0.20, len: 50, t0: 0.72, dur: 0.09, big: 0 },
  { x0: 244, y0: 110, sl: 0.19, len: 112, t0: 0.03, dur: 0.16, big: 1 },
  { x0: 150, y0: 108, sl: 0.24, len: 92, t0: 0.27, dur: 0.14, big: 0 },
  { x0: 104, y0: 108, sl: 0.26, len: 80, t0: 0.52, dur: 0.13, big: 1 },
  { x0: 244, y0: 113, sl: 0.21, len: 112, t0: 0.75, dur: 0.16, big: 0 },
  { x0: 206, y0: 108, sl: 0.23, len: 84, t0: 0.90, dur: 0.12, big: 0 },
];

function drawMeteor(img, m, t, q, amt) {
  const u = (((t - m.t0) % 1) + 1) % 1 / m.dur;         // 0..1 полёт, 1..1.6 — вспышка и угасание хвоста
  if (u > 1.6) return;
  const hs = Math.min(u, 1);
  const fade = u <= 1 ? 1 : 1 - (u - 1) / 0.6;
  const hx = m.x0 - m.len * hs, hy = m.y0 + m.len * m.sl * hs;
  const hyp = Math.hypot(1, m.sl), inv = 1 / hyp, D = m.big ? 46 : 28;
  if (u <= 1) {
    const pre = tw(u, 0.84, 1);                         // разгар перед концом пути
    if (m.big || pre > 0) {                             // дизерный ореол головы
      const R = 2.6 + 1.6 * pre, ga = (0.4 + 0.6 * pre) * amt;
      img.fill(hx - 6, hy - 6, 13, 13, (x, y) => {
        const d = Math.hypot(x - hx, y - hy);
        return d > 0.5 && d <= R && bayer(x, y, 4) < ga * (1 - d / R) * q(y) ? (pre > 0.3 && d < 1.6 ? PAL.cyan : PAL.blue) : null;
      });
    }
    if (pre > 0) {                                      // крестик разгара
      const L = 1 + Math.round(2 * pre);
      for (let k = 1; k <= L; k++) {
        const c = k === 1 ? PAL.gray1 : k === 2 ? PAL.cyan : PAL.blue;
        img.set(hx - k, hy, c); img.set(hx + k, hy, c); img.set(hx, hy - k, c); img.set(hx, hy + k, c);
      }
    }
  }
  // хвост: за головой (вверх-вправо); яркость падает ступенями → дизер, у края хвоста — россыпь точек по бокам
  const dmax = Math.ceil(D * hyp);
  for (let d = 0; d <= dmax; d++) {
    const s = hs - d / m.len; if (s < 0) break;
    const x = Math.round(hx + d), y = Math.round(hy - m.sl * d);
    const a = Math.pow(1 - d * inv / D, 2.0) * fade * Math.min(1, s / 0.05) * q(y) * amt;
    if (a < 0.05) continue;
    const b = bayer(x, y, 4), p = (a - 0.05) / 0.32;
    let c;
    if (a > 0.84) c = PAL.white; else if (a > 0.56) c = PAL.gray1; else if (a > 0.32) c = PAL.cyan;
    else if (b < p * 0.4) c = PAL.cyan; else if (b < p) c = PAL.blue;
    if (c) img.set(x, y, c);
    if (a > 0.32) {                                      // сплошная часть: в 2 пикселя толщиной у головы
      const c2 = a > 0.84 ? PAL.gray1 : PAL.cyan;
      if ((m.big || a > 0.6) && q(y - 1) > 0) img.set(x, y - 1, c2);
      if (m.big && a > 0.84 && q(y + 1) > 0) img.set(x, y + 1, PAL.cyan);
    } else {                                             // дизерная часть: редкие точки по бокам линии
      const pp = p * (m.big ? 0.4 : 0.3);
      if (bayer(x, y - 1, 4) < pp * q(y - 1)) img.set(x, y - 1, PAL.blue);   // боковые точки — тоже вне тихой полосы
      if (bayer(x, y + 1, 4) < pp * q(y + 1)) img.set(x, y + 1, PAL.blue);
    }
  }
  if (u > 1) {                                          // вспышка на конце: крест + дизерный ореол, гаснут
    const f = (u - 1) / 0.6;
    const ex = Math.round(m.x0 - m.len), ey = Math.round(m.y0 + m.len * m.sl);
    const R = m.big ? 4 : 3, RH = R + 2, ha = (1 - f) * (1 - f) * 0.9 * amt;
    img.fill(ex - RH, ey - RH, 2 * RH + 1, 2 * RH + 1, (x, y) => {
      const d = Math.hypot(x - ex, y - ey);
      return d > 0.5 && d <= RH && bayer(x, y, 4) < ha * (1 - d / RH) * q(y) ? (d <= 2 && f < 0.25 ? PAL.cyan : PAL.blue) : null;
    });
    const L = Math.ceil(R * (1 - f));
    for (let k = 1; k <= L; k++) {
      const c = f < 0.35 ? (k <= 2 ? PAL.white : PAL.cyan) : f < 0.7 ? (k === 1 ? PAL.gray1 : PAL.cyan) : PAL.blue;
      img.set(ex - k, ey, c); img.set(ex + k, ey, c); img.set(ex, ey - k, c); img.set(ex, ey + k, c);
    }
    img.set(ex, ey, f < 0.4 ? PAL.white : f < 0.75 ? PAL.gray1 : PAL.cyan);
  }
}

function draw(img, t, opts = {}) {
  const qn = opts.quiet || { y0: 45, y1: 105 }, F = 3, amt = opts.amount == null ? 1 : opts.amount;
  const q = (y) => (y < qn.y0 - F ? 1 : y < qn.y0 ? (qn.y0 - y) / F : y <= qn.y1 ? 0 : y < qn.y1 + F ? (y - qn.y1) / F : 1);
  if (img.data && SKY.data && img.data.length === SKY.data.length) img.data.set(SKY.data); else img.blit(SKY, 0, 0);
  for (const p of DUST) img.set(p[0], p[1], DUSTC);
  drawStars(img, t);
  for (const m of METEORS) drawMeteor(img, m, t, q, amt);
}

module.exports = { draw, SKYC, METEORS };
