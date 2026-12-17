'use strict';
// F2a «Две анимации: низ — поездка по канализации».
// Нижняя половина хедера (строки 68..134): разрез кирпичной трубы. Камера едет вместе с потоком,
// лампочки на стенах мигают, на кирпичах — надпись «НЕ МАНДАРИН». Впереди свет люка: лимон
// подплывает, приседает и выпрыгивает вверх к свету → вспышка → темнота → луп.
const E = require('../engine');
const { PAL, tw, ease, lerp, clamp, hash2, bayer, textBitmap, textWidth, lemon, mandarin, glow } = E;

const SEC = 8, FPS = 12, N = SEC * FPS; // 96 кадров
const TAU = Math.PI * 2;
const TOP_MODE = process.env.F2A_TOP === 'blank' ? 'blank' : 'caption'; // чем занят верх, пока нет второй анимации

// ---------- геометрия ----------
const Y0 = 68;                                   // первая строка нижней половины
const CEIL_TOP = 69, CEIL_BOT = 79, WALL_TOP = 80, WATER_TOP = 120, BOT = 135;
const LAMP_Y = 83;
const KEY = PAL.neon;                            // «прозрачный» цвет для временных спрайтов

// ---------- прокрутка камеры: 5 px/кадр, перед люком плавно останавливается (кадры 58–72), после прыжка разгоняется ----------
const D = 336;                                   // px за луп = 7 периодов ламп (48) и 21 период кирпича (16)
const A = D / 67;
function vel(f) {
  if (f < 44) return A;
  if (f < 58) return A * (1 - ease((f - 44) / 14));
  if (f < 72) return 0;
  if (f < 88) return A * ease((f - 72) / 16);
  return A;
}
const O = (() => {
  const o = [0], sub = 16;
  for (let i = 1; i <= N; i++) { let s = 0; for (let k = 0; k < sub; k++) s += vel(i - 1 + (k + 0.5) / sub); o.push(o[i - 1] + s / sub); }
  const k = D / o[N];
  return o.map((v) => v * k);
})();
function scroll(f) { f = clamp(f, 0, N); const i = Math.min(N - 1, Math.floor(f)); return O[i] + (O[i + 1] - O[i]) * (f - i); }

// ---------- люк и лампочки ----------
const REST_X = 88;                               // где лимон ждёт под люком
const XH = Math.round(REST_X + O[58]);           // координата люка в трубе
const lampX = (k) => XH - 24 + 48 * k;           // лампочки каждые 48 px, по центру между ними — люк
const K0 = -9, K1 = 10;
const IGN = {}, OFF = {};
for (let k = K0; k <= K1; k++) {
  const X = lampX(k);
  let fe = Infinity;
  for (let f = 0; f <= N; f++) if (X - O[f] <= 246) { fe = f; break; }
  const j = k + 6;                               // лампочки, стоящие на экране в кадре 0: волна зажигания слева направо
  IGN[k] = j >= 0 && j <= 4 ? 1 + j : (fe <= 70 ? fe + 1 : Infinity);
  OFF[k] = 78 + 2 * (((j * 3 + 1) % 5 + 5) % 5);
}
function lampB(k, f) {
  if (f < IGN[k] || f >= OFF[k]) return 0;
  const e = f - IGN[k];
  if (e === 1 || e === 3) return 0;              // стартёры стробят при зажигании
  if (k7(k) <= 2 && ((f + Math.floor(hash2(k7(k), 2, 7) * 24)) % 24) < 2) return 0; // неустойчивые лампочки мигают
  return 1;
}
const k7 = (k) => ((k % 7) + 7) % 7;                                   // лампа k и k+7 — одна и та же на шве лупа
const dotOn = (k, f) => (((f * 2) % N) / N + hash2(k7(k), 1, 3)) % 1 < 0.7; // тусклый огонёк выключенной лампочки

// ---------- надпись «НЕ МАНДАРИН» на кирпичах (маска в координатах трубы) ----------
const WORD = 'НЕ МАНДАРИН', WORD_X = 164, WORD_Y = 86;
const WM = (() => {
  const bm = textBitmap(WORD, 1), w = bm[0].length * 2, h = 14, m = new Uint8Array(w * h);
  for (let j = 0; j < 5; j++) for (let i = 0; i < bm[0].length; i++) if (bm[j][i] === '#')
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) m[(j * 2 + dj) * w + i * 2 + di] = 2;
  for (let i = 0; i < w; i++) if (hash2(i, 1, 21) < 0.12) { // подтёки краски
    let last = -1; for (let j = 0; j < 10; j++) if (m[j * w + i] === 2) last = j;
    if (last >= 0) for (let d = 1; d <= 1 + Math.floor(hash2(i, 2, 22) * 3); d++) if (last + d < h) m[(last + d) * w + i] = 2;
  }
  const o = Uint8Array.from(m);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (m[j * w + i] === 2)
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && ii < w && jj >= 0 && jj < h && !o[jj * w + ii]) o[jj * w + ii] = 1; }
  return { m: o, w, h };
})();

// ---------- цвета: 4 ступени освещённости на семейство (0 = сливается с тьмой) ----------
const DK = PAL.bgDark;
const SH = {
  brick:  [DK, E.mix(PAL.brick, DK, 0.7), E.mix(PAL.brick, DK, 0.35), PAL.brick],
  light:  [DK, E.mix(PAL.brick, DK, 0.7), E.mix(PAL.brickLight, DK, 0.35), PAL.brickLight],
  mortar: [DK, E.mix(PAL.brickDark, DK, 0.7), E.mix(PAL.brickDark, DK, 0.35), PAL.brickDark],
  sewer:  [DK, E.mix(PAL.sewer, DK, 0.7), E.mix(PAL.sewer, DK, 0.35), PAL.sewer],
  sewerL: [DK, E.mix(PAL.sewer, DK, 0.7), E.mix(PAL.sewerLight, DK, 0.35), PAL.sewerLight],
  word:   [DK, E.mix(PAL.lemon, DK, 0.72), E.mix(PAL.lemon, DK, 0.3), PAL.lemon],
  stem:   [DK, PAL.gray4, E.mix(PAL.gray3, DK, 0.3), PAL.gray3],
};
const WATER = [DK, E.mix(PAL.water, DK, 0.45), PAL.water];
const WDEEP = [DK, E.mix(PAL.waterDark, DK, 0.45), PAL.waterDark];

// ---------- такты (кадры по 12 fps): 0–5 зажигание · 6–50 поездка и надпись · 50–52 свет люка · 58–66 лимон в свете ·
// 66–68 приседание · 68–74 прыжок · 74–88 вспышка и гашение ламп · 86–96 тьма с огоньками → луп
const litH = (f) => (f < 50 ? 0 : f < 52 ? 0.35 + 0.325 * (f - 50) : f < 80 ? 1 : f < 86 ? 1 - (f - 80) / 6 : 0);
const beamOn = (f) => clamp((f - 52) / 2) * litH(f);
const flash = (f) => (f < 74 ? 0 : f < 77 ? (f - 74) / 3 : f < 79 ? 1 : f < 87 ? 1 - (f - 79) / 8 : 0);

// ---------- лимон ----------
function lemonState(f) {
  const lock = XH - scroll(f), free = -16 + ((REST_X + 16) / 56) * f, blend = ease(tw(f, 48, 58));
  const wob = Math.sin(TAU * (f + 2) / 9);
  const st = { x: free + (lock - free) * blend, y: 118 + 1.6 * wob, sx: 1, sy: 1, tilt: -0.4 + 0.14 * Math.sin(TAU * (f + 2) / 9 + 1) };
  if (f >= 66 && f < 68) { const q = f === 66 ? 0.85 : 0.68; st.sy = q; st.sx = 1 + (1 - q) * 0.9; st.y = 119.5; st.tilt = -0.4; }
  else if (f >= 68) {
    const p = clamp((f - 67.5) / 7.5);
    if (p >= 1) return null;
    st.y = 118 - 64 * Math.pow(p, 1.7);
    if (p < 0.85) { st.sx = 0.84; st.sy = 1.3; }
    st.tilt = lerp(-0.4, -1.5, ease(Math.min(1, p * 1.4)));
  }
  return st;
}
// мандаринки в потоке (каждая ровно один раз пересекает экран за луп — позиция периодична)
const MW = 417, MV = MW / N;
const MAND = [{ x0: 68, ph: 0 }, { x0: 0, ph: 3 }];

// ---------- свет ----------
function sources(f) {
  const o = Math.round(scroll(f)), hx = XH - o, src = [];
  for (let k = K0; k <= K1; k++) {
    const b = lampB(k, f); if (b <= 0) continue;
    const x = lampX(k) - o; if (x > -70 && x < 310) src.push([x, LAMP_Y, b * 1.7, 58]);
  }
  const lh = litH(f);
  if (lh > 0) src.push([hx, 72, lh * 1.6, 100]);
  const L = lemonState(f);
  if (L && L.y < WATER_TOP + 2) src.push([Math.round(L.x), Math.round(Math.min(L.y, 118)), 0.4 * clamp((L.x + 16) / 24), 28]);
  return { src, hx, o, lh, L };
}
function bright(src, x, y) {
  let B = 0;
  for (const s of src) { const d = Math.hypot(x - s[0], y - s[1]); if (d < s[3]) { const q = 1 - d / s[3]; B += s[2] * q * Math.sqrt(q); } }
  return B > 1 ? 1 : B;
}
function beamD(x, y, hx, f) {
  const on = beamOn(f); if (on <= 0 || y < WALL_TOP || y > WATER_TOP + 6) return 0;
  const k = Math.min(1, (y - WALL_TOP) / 40), hw = 11 + 11 * k, u = Math.abs(x + 0.5 - hx) / hw;
  return u >= 1 ? 0 : on * (1 - 0.45 * k) * (1 - u * u) * 1.3;
}
const bcol = (X) => ((Math.floor(X / 16) % 21) + 21) % 21; // номер кирпича по кругу лупа
const lvl = (B, x, y) => Math.min(3, Math.max(0, Math.floor((B > 1 ? 1 : B) * 3 + 0.5 + (bayer(x, y, 4) - 0.5) * 0.7)));

// Спрайт из временного холста в img с масштабом (приседание/растяжение), с маской «под водой» и обрезкой по верхней границе.
function blitSpr(img, spr, cx, cy, sx, sy, waterMask) {
  const w = Math.round(spr.w * sx), h = Math.round(spr.h * sy), x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = spr.get(Math.floor(i / sx), Math.floor(j / sy));
    if (c === KEY || c === null) continue;
    const px = x0 + i, py = y0 + j;
    if (py < Y0) continue;
    if (waterMask && py >= WATER_TOP && bayer(px, py, 4) >= 0.45) continue;
    img.set(px, py, c);
  }
}

function drawBase(img, f, S) {
  const { src, hx, lh } = S, ff = Math.floor(f), bo = beamOn(f);
  for (let y = Y0; y < BOT; y++) {
    const isWater = y >= WATER_TOP;
    for (let x = 0; x < 240; x++) {
      if (y === Y0) { img.set(x, y, PAL.bgPanel2); continue; }
      const X = x + S.o;
      let fam = null, c = null;
      const dx = Math.round(x + 0.5 - hx);
      if (y <= CEIL_BOT && Math.abs(dx) <= 12) {                       // шахта люка
        if (Math.abs(dx) === 12) fam = SH.mortar;
        else if (lh > 0) {
          const t = (y - CEIL_TOP) / (CEIL_BOT - CEIL_TOP);
          c = t < 0.22 ? PAL.white : t < 0.5 ? PAL.lemonLight : PAL.lamp;
          if (dx >= 7 && dx <= 10 && (dx === 7 || dx === 10 || y === 71 || y === 75 || y === 79)) c = PAL.gray2; // лесенка
          if (bayer(x, y, 4) > lh * 1.15) c = DK;
        } else c = DK;
      }
      if (!fam && !c) {
        if (y <= CEIL_BOT) {                                            // свод: блоки в перевязку без сдвига
          const yy = y - CEIL_TOP;
          if (yy === 5 || X % 16 === 15) fam = SH.mortar;
          else fam = hash2(bcol(X), yy < 5 ? 0 : 1, 5) > 0.78 ? SH.light : SH.brick;
        } else if (!isWater) {                                          // задняя стенка: кирпичи 15×3 со сдвигом
          const R = Math.floor((y - WALL_TOP) / 4), yy = (y - WALL_TOP) % 4, Xo = X + (R % 2) * 8;
          if (yy === 3 || Xo % 16 === 15) fam = SH.mortar;
          else {
            const v = hash2(bcol(Xo), R, 5);
            if (y >= 110 && bayer(x, y, 4) < clamp((y - 109) / 9) * 0.95) fam = v > 0.8 ? SH.sewerL : SH.sewer; // сырой мох у воды
            else fam = v > 0.78 ? SH.light : SH.brick;
            const wi = X - WORD_X, wy = y - WORD_Y;
            if (wi >= 0 && wi < WM.w && wy >= 0 && wy < WM.h) { const m = WM.m[wy * WM.w + wi]; if (m === 2) fam = SH.word; else if (m === 1) fam = SH.mortar; }
          }
        } else {                                                        // вода
          const L = Math.min(2, Math.max(0, Math.floor((bright(src, x, y) + (bo ? beamD(x, y, hx, f) * 1.3 : 0)) * 2.4 + 0.5 + (bayer(x, y, 4) - 0.5) * 0.7)));
          const deep = y >= 128 || (y >= 125 && bayer(x, y, 4) < (y - 124) / 4);
          c = (deep ? WDEEP : WATER)[L];
          if (y === WATER_TOP && ((x + ff) % 12 + 12) % 12 < 3 && L >= 1) c = L >= 2 || bayer(x, y, 4) < 0.5 ? PAL.waterLight : WATER[1];
          img.set(x, y, c);
          continue;
        }
      }
      let B = bright(src, x, y) + (bo ? beamD(x, y, hx, f) * 1.2 : 0);
      if (y <= CEIL_BOT) B *= 0.78;                                     // свод чуть дальше от ламп
      else if (y < WALL_TOP + 2) B *= 0.5;                                // тень под сводом
      img.set(x, y, fam ? fam[lvl(B, x, y)] : c);
    }
  }
}

module.exports = {
  id: 'F2a',
  title: 'F2a «Две анимации: низ — поездка по канализации»',
  essence: 'Низ: поток несёт лимона по трубе мимо мигающих лампочек и надписи НЕ МАНДАРИН к свету люка → прыжок → вспышка',
  fires: 'лампочки',
  seconds: SEC, fps: FPS, bg: PAL.bgDark,
  stripAt: [0.08, 0.22, 0.62, 0.73],

  draw(img, t) {
    const f = t * N, ff = Math.floor(f), S = sources(f), { hx, L } = S, lh = S.lh, bo = beamOn(f);
    if (TOP_MODE === 'caption') {
      const s = 'ВЕРХНЯЯ ПОЛОВИНА - ВТОРАЯ АНИМАЦИЯ (F2B)';
      E.text(img, Math.round(120 - textWidth(s, 1) / 2), 30, s, PAL.inkDim, { scale: 1 });
    }
    drawBase(img, f, S);

    // лампочки: ножка, свет с дизерным ореолом; выключенная — тусклый мигающий огонёк
    for (let k = K0; k <= K1; k++) {
      const x = lampX(k) - S.o; if (x < -4 || x > 244) continue;
      const b = lampB(k, f);
      if (b > 0) {
        E.lamp(img, x, LAMP_Y, 1, PAL.lamp, PAL.lampGlow, true);
        const sl = SH.stem[lvl(bright(S.src, x, 81), x, 81)];
        img.rect(x, WALL_TOP, 1, 1, sl); img.rect(x - 2, LAMP_Y - 2, 5, 1, sl);
        for (let y = WATER_TOP; y < WATER_TOP + 10; y++) {              // отражение в воде
          const xx = x + ((y + ff) % 3) - 1;
          if (bayer(xx, y, 4) < 0.9 * (1 - (y - WATER_TOP) / 10)) img.set(xx, y, y === WATER_TOP ? PAL.lamp : PAL.lampGlow);
        }
      } else if (dotOn(k, f)) {
        img.rect(x, LAMP_Y - 1, 1, 3, PAL.lampGlow); img.rect(x - 1, LAMP_Y, 3, 1, PAL.lampGlow);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && bayer(x + dx, LAMP_Y + dy, 4) < 0.3) img.set(x + dx, LAMP_Y + dy, PAL.lampGlow);
      }
    }

    // луч из люка: дизер поверх кирпичей и пятно на воде
    if (bo > 0) {
      for (let y = WALL_TOP; y <= WATER_TOP + 7; y++) {
        const isW = y >= WATER_TOP, k = Math.min(1, (y - WALL_TOP) / 40), hw = 11 + 11 * k;
        for (let x = Math.floor(hx - hw - 1); x <= hx + hw + 1; x++) {
          if (x < 0 || x >= 240) continue;
          const u = Math.abs(x + 0.5 - hx) / hw; if (u >= 1) continue;
          const fall = isW ? 1 - (y - WATER_TOP) / 8 : 1 - 0.45 * k;
          const dens = bo * fall * (1 - u * u) * (isW ? 1.4 : 1.3), bth = bayer(x, y, 4);
          if (isW) { if (bth < dens) img.set(x, y, y <= WATER_TOP + 1 ? PAL.lemonLight : PAL.lamp); }
          else if (bth < (dens - 0.5) * 1.5) img.set(x, y, PAL.lamp);
          else if (bth < dens * 0.75) img.set(x, y, PAL.lampGlow);
        }
      }
    }

    // мандаринки в потоке (видны только там, где есть свет)
    const mspr = new E.Img(12, 12, KEY);
    for (const m of MAND) {
      const mx = ((MV * f + m.x0) % MW) - 60; if (mx < -6 || mx > 246) continue;
      const my = 120 + Math.round(Math.sin(TAU * f / 8 + m.ph));
      if (bright(S.src, Math.round(mx), 119) + (bo ? beamD(mx, 119, hx, f) * 1.3 : 0) < 0.1) continue;
      mspr.rect(0, 0, 12, 12, KEY); E.mandarin(mspr, 6, 6, 3, {});
      blitSpr(img, mspr, Math.round(mx), my, 1, 1, true);
    }

    // лимон: тень-ореол, спрайт с покачиванием/приседанием/прыжком, под водой виден сквозь дизер
    if (L) {
      const lspr = new E.Img(32, 32, KEY);
      E.lemon(lspr, 16, 16, 8, { tilt: L.tilt });
      if (L.y < WATER_TOP + 4) {
        const bl = bright(S.src, Math.round(L.x), Math.round(Math.min(L.y, 118))) + (bo ? beamD(L.x, Math.min(L.y, 118), hx, f) * 1.2 : 0);
        glow(img, L.x, L.y, 15, PAL.lemonDark, (0.06 + 0.3 * (1 - clamp(bl))) * clamp((L.x + 16) / 20));
      }
      blitSpr(img, lspr, L.x, L.y, L.sx, L.sy, L.y > WATER_TOP - 12);
      if (f < 66) for (let i = 0; i < 4; i++) {                        // след на воде
        const wx = Math.round(L.x - 8 - i * 3 + Math.sin(TAU * f / 6 + i)), wy = WATER_TOP + (i % 2);
        if (wx >= 0 && bayer(wx, wy, 4) < 0.6 - i * 0.1) img.set(wx, wy, PAL.waterLight);
      }
    }
    // брызги при прыжке
    if (f >= 68 && f < 78) {
      const tau = f - 68, sx = Math.round(XH - scroll(f));
      const VX = [-2.4, -1.3, 0.5, 1.6, 2.6, -0.3], VY = [3.4, 4.8, 5.4, 4.2, 3.0, 6.0];
      for (let i = 0; i < 6; i++) {
        const px = Math.round(sx + VX[i] * tau), py = Math.round(120 - VY[i] * tau + 0.5 * tau * tau);
        if (py < 121 && px >= 0 && px < 240) img.set(px, py, PAL.waterLight);
      }
      const r = 6 + tau * 3;
      for (const sgn of [-1, 1]) { const px = Math.round(sx + sgn * r); if (px >= 0 && px < 240 && bayer(px, 120, 4) < 0.7) img.set(px, 120, PAL.waterLight); }
    }

    // вспышка: дизер до белого с падением от люка; свет из шахты чуть заливает верхнюю половину
    const fw = flash(f);
    for (let y = 40; y < BOT; y++) for (let x = 0; x < 240; x++) {
      if (y < Y0) {
        const d = Math.hypot(x - hx, (y - Y0) * 1.5), dens = lh * 0.22 * Math.max(0, 1 - d / 30) + fw * 0.6 * Math.max(0, 1 - d / 50);
        if (dens > 0 && bayer(x, y, 8) < dens) img.set(x, y, fw > 0.3 ? PAL.white : PAL.lemonLight);
      } else if (fw > 0) {
        const fl = fw * clamp(1.3 - Math.hypot(x - hx, y - 72) / 260, 0, 1);
        if (fl > 0 && bayer(x, y, 8) < fl) img.set(x, y, PAL.white);
      }
    }
  },
};
