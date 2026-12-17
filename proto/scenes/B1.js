// B1 «Гирлянда» — клетки contribution-графа как лампочки на нитке.
// Волна зажигает лампочки и проявляет «НЕ МАНДАРИН»; внизу на нитке висят игрушки-мандарины,
// одна — лимон: мигает не в такт и ярче остальных. В конце лампочки «дышат», волна гаснет → луп.
const E = require('../engine');
const { PAL, tw, ease, easeOut, clamp, hash2, bayer, mix, glow, lemon, mandarin, pnoise } = E;

const COLS = 53, ROWS = 7, PITCH = 4, GW = 212, GH = 27;   // клетка 3 px + зазор 1 px
const GX = 14, GY = 37;                                      // сетка по центру, x 14..225, y 37..63
const WY = GY - 7, WSAG = 4;                                 // провод-нитка над сеткой: у краёв WY, провис к центру
const SY = GY + GH + 4, SAG = 8, SWAG = 80;                   // нитка игрушек: три «дуги» по 80 px, узлы у краёв и на x=80/160
const WORD = 'НЕ МАНДАРИН';
const TAU = Math.PI * 2;

// Тайминг (доли лупа; луп 9 с): 0–0.5 с тёмная → волна зажигает → лимон мигает → дыхание → волна гаснет → луп
const IN0 = 0.06, IN1 = 0.375, WLAG = 0.05;    // волна зажигания (слово вспыхивает следом за волной)
const OUT0 = 0.865, OUT1 = 0.962, WLEAD = 0.04; // волна гаснет справа налево (слово гаснет первым)
const BR0 = 0.65, BR1 = 0.86;                   // дыхание: 2 вдоха
const BL0 = 0.49, BL1 = 0.60;                   // лимон: выкл-вкл-выкл-вспышка (~5 с)

// ---------- статические таблицы (не состояние: константы сцены) ----------
const N = COLS * ROWS;
const isWord = new Uint8Array(N), waveU = new Float32Array(N), lvl = new Uint8Array(N), empty = new Uint8Array(N);
{
  const gt = E.gridText({ cols: COLS, rows: ROWS }, WORD, 1);
  for (const p of gt.cells) isWord[p.r * COLS + p.c] = 1;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    // координата волны: слева направо, фронт чуть наклонён (нижние ряды раньше) + «искра» ±2 колонки
    waveU[i] = clamp((c + 0.45 * (6 - r) + hash2(c, r, 7) * 2.2) / 57);
    lvl[i] = Math.floor(hash2(c, r, 5) * 3);
    empty[i] = hash2(c, r, 9) < 0.18 ? 1 : 0;          // «пустые» дни, как на реальном графике
  }
}
// ореол вокруг слова: расстояние до ближайшей лампочки-буквы
const AP = 7, AW = GW + 2 * AP, AH = GH + 2 * AP, AX = GX - AP, AY = GY - AP;
const aura = new Float32Array(AW * AH);
{
  const pts = [];
  for (let i = 0; i < N; i++) if (isWord[i]) pts.push([GX + (i % COLS) * PITCH + 1.5, GY + Math.floor(i / COLS) * PITCH + 1.5]);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
    let d = 1e9;
    for (const p of pts) { const dd = Math.hypot(x + AX + 0.5 - p[0], y + AY + 0.5 - p[1]); if (dd < d) d = dd; }
    const a = 1 - d / 9;
    aura[y * AW + x] = a > 0 ? a * a : 0;
  }
}
// игрушки на нижней нитке: мандарины r=4–5 на разных высотах, в центре — лимон (герой, крупнее)
const FRUITS = [
  { x: 20, r: 5, th: 3 }, { x: 45, r: 4, th: 10 }, { x: 70, r: 5, th: 3 }, { x: 95, r: 4, th: 10 },
  { x: 120, r: 8, th: 5, lemon: true },
  { x: 145, r: 4, th: 10 }, { x: 170, r: 5, th: 3 }, { x: 195, r: 4, th: 10 }, { x: 220, r: 5, th: 3 },
];
// статичные звёзды: «ночь» вокруг гирлянды, вне зоны света; 3 яркости
const STARC = [0.14, 0.4, 0.66].map((b) => mix(PAL.bgDark, PAL.inkDim, b));
const STARS = [];
for (let i = 0; i < 90; i++) {
  const x = Math.floor(hash2(i, 1, 11) * 240), y = Math.floor(hash2(i, 2, 11) * 135);
  if (y >= 22 && y <= 114) continue;
  const b = hash2(i, 3, 11);
  STARS.push({ x, y, li: b > 0.86 ? 2 : b > 0.5 ? 1 : 0, big: b > 0.93, ph: i * 1.7 });
}

const sag = (x, amount) => Math.round(amount * 4 * (x / 239) * (1 - x / 239));
const stringY = (x) => { const u = ((x % SWAG) + SWAG) % SWAG / SWAG; return SY + Math.round(SAG * 4 * u * (1 - u)); };
const wireY = (x) => WY + sag(x, WSAG);
const breathVal = (s) => (1 - Math.cos(TAU * 2 * s)) / 2;
function breath(t) { const s = tw(t, BR0, BR1); return s <= 0 || s >= 1 ? 0 : breathVal(s); }
// свет лимона: 1 — горит, 0 — погас, 1.5 — вспышка
function lemonL(t) {
  let L = 1;
  const s = tw(t, BR0, BR1);
  if (s > 0 && s < 1) L = breathVal(s) > 0.5 ? 0 : 1;   // антифаза к дыханию: не в такт
  const b = tw(t, BL0, BL1);
  if (b > 0 && b < 1) {
    if (b < 0.18 || (b >= 0.3 && b < 0.5)) L = 0;
    else if (b >= 0.5 && b < 0.72) L = 1.5;
  }
  return L;
}
// квантование в ступени: меньше цветов в кадре → GIF без переквантования
const qz = (v, steps) => Math.round(clamp(v) * steps) / steps;

module.exports = {
  id: 'B1',
  title: 'B1 «Гирлянда»',
  essence: 'Граф — гирлянда лампочек: волна света проявляет «НЕ МАНДАРИН», на нитке — мандарины и лимон, мигающий не в такт.',
  fires: 'лампочки',
  seconds: 9, fps: 12, bg: PAL.bgDark,
  stripAt: [0.02, 0.21, 0.555, 0.755],

  draw(img, t) {
    const br = qz(breath(t), 4);                 // дыхание в 5 ступеней
    const tf = Math.floor(t * 36) / 36;          // мерцание меняется раз в 3 кадра
    const WIRE = mix(PAL.gray2, PAL.bgDark, 0.42);
    const OFF = mix(PAL.bgPanel2, PAL.bgDark, 0.3);
    const AURA = mix(PAL.lampGlow, PAL.bgDark, 0.22);

    // фон: звёзды (крупные чуть подмигивают)
    for (const s of STARS) {
      const li = s.big ? Math.min(2, Math.floor(pnoise(s.ph, tf, 5) * 3)) : s.li;
      const c = STARC[li];
      img.set(s.x, s.y, c);
      if (s.big) { const d = mix(c, PAL.bgDark, 0.5); img.set(s.x - 1, s.y, d); img.set(s.x + 1, s.y, d); img.set(s.x, s.y - 1, d); img.set(s.x, s.y + 1, d); }
    }
    // провод над сеткой и нитка под ним (оба провисают)
    for (let x = 0; x < 240; x++) { img.set(x, wireY(x), WIRE); img.set(x, stringY(x), WIRE); }
    for (const f of FRUITS) img.set(f.x, stringY(f.x), PAL.gray1);   // узелки на нитке
    for (const kx of [80, 160]) { img.set(kx, SY, PAL.gray1); img.set(kx, SY - 1, PAL.gray1); }

    // --- общий уровень света слова (для дизерного ореола вокруг букв) ---
    const g = ease(tw(t, IN0 + WLAG, IN1 + WLAG)) * (1 - ease(tw(t, OUT0 - WLEAD, OUT1 - WLEAD)));
    if (g > 0) {
      const kb = 0.3 * (0.6 + 0.8 * br);
      img.fill(AX, AY, AW, AH, (x, y) => {
        const ux = clamp((x - GX) / GW * 0.93);                         // волна приходит в эту точку
        const gl = ease(tw(t, IN0 + (IN1 - IN0) * ux + WLAG, IN0 + (IN1 - IN0) * ux + WLAG + 0.06)) *
                   (1 - ease(tw(t, OUT0 + (OUT1 - OUT0) * (1 - ux) - WLEAD, OUT0 + (OUT1 - OUT0) * (1 - ux) - WLEAD + 0.04)));
        const a = aura[(y - AY) * AW + (x - AX)] * kb * gl;
        return a > 0.01 && bayer(x, y, 4) < a ? AURA : null;
      });
    }

    // --- лампочки ---
    // фон сетки — зелёные лампочки GitHub-уровней, слово — лимонно-жёлтые
    const DIM = [0, 1, 2].map((l) => mix(PAL.bgDark, PAL.gh2, 0.32 + l * 0.12 + 0.1 * br));
    const DIMC = [0, 1, 2].map((l) => mix(PAL.bgDark, PAL.gh1, 0.44 + l * 0.12 + 0.1 * br));
    const WR = mix(PAL.lemonDark, PAL.lemon, br);                     // буква: золотая → лимонная
    const WC = mix(PAL.lemon, PAL.lamp, Math.min(1, br * 2));          // центр лампочки: лимон → лампа → белее
    const WCC = br >= 0.75 ? mix(PAL.lamp, PAL.white, 0.6) : WC;
    const HALO = mix(PAL.lampGlow, PAL.lemonDark, 0.3 + 0.7 * br);
    const haloD = 0.36 + 0.36 * br;
    // 1) дизерные ореолы лампочек-букв
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (!isWord[i]) continue;
      const u = waveU[i];
      const tin = IN0 + (IN1 - IN0) * u + WLAG, tout = OUT0 + (OUT1 - OUT0) * (1 - u) - WLEAD;
      const a = tw(t, tin, tin + 0.03), b = tw(t, tout, tout + 0.015);
      const lit = easeOut(a) * (1 - ease(b));
      if (lit <= 0) continue;
      const x = GX + c * PITCH, y = GY + r * PITCH;
      const d = (haloD + 0.6 * (1 - a)) * lit;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) continue;
        const px = x + 1 + dx, py = y + 1 + dy;
        if (bayer(px, py, 4) < d) img.set(px, py, HALO);
      }
    }
    // 2) сами лампочки
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c, u = waveU[i], w = isWord[i];
      const tin = IN0 + (IN1 - IN0) * u, tout = OUT0 + (OUT1 - OUT0) * (1 - u);
      const a = tw(t, tin, tin + 0.02), b = tw(t, tout, tout + 0.015);
      const dim = ease(a) * (1 - ease(b)) * (1 - empty[i]);        // тусклая лампочка фона (пустые дни не горят)
      let wl = 0, pop = a > 0 && a < 1 ? 1 : 0;                             // вспышка при зажигании
      if (w) {
        const tinW = tin + WLAG, toutW = tout - WLEAD;
        const aw = tw(t, tinW, tinW + 0.03), bw = tw(t, toutW, toutW + 0.015);
        wl = qz(easeOut(aw) * (1 - ease(bw)), 2);                   // ступени: тусклая → половина → яркая
        if (aw > 0 && aw < 1) pop = 1;
      }
      const x = GX + c * PITCH, y = GY + r * PITCH;
      if (dim <= 0 && wl <= 0) {
        img.rect(x, y, 3, 3, OFF);
        continue;
      }
      // лёгкое живое мерцание: лампочка на ступень ярче/тусклее (существующими цветами)
      const fl = pnoise(c * 0.8 + r * 2.3, tf, 3) > 0.86;
      const li = fl ? Math.max(0, lvl[i] - 1) : Math.min(2, lvl[i] + 0);   // фон: на ступень тусклее
      const liB = fl ? Math.min(2, lvl[i] + 1) : lvl[i];                  // слово (пока тусклое): на ступень ярче
      let ring, core;
      if (wl > 0) {
        ring = mix(DIM[liB], WR, wl); core = fl ? PAL.white : mix(DIMC[liB], WCC, wl);
      } else { ring = DIM[li]; core = DIMC[li]; }
      if (pop) { ring = mix(ring, PAL.white, w ? 1 : 0.7); core = PAL.white; }
      img.rect(x, y, 3, 3, ring);
      img.set(x + 1, y + 1, core);
    }

    // --- игрушки на нитке ---
    for (const f of FRUITS) {
      const ys = stringY(f.x);
      const dx = Math.round(1.3 * Math.sin(TAU * 3 * t + f.x * 0.045));
      const cx = f.x + dx, cy = ys + 1 + f.th + f.r - 0.5;
      const u = clamp((f.x - GX) / GW);
      const tin = IN0 + (IN1 - IN0) * u + 0.02, tout = OUT0 + (OUT1 - OUT0) * (1 - u);
      const on = qz(ease(tw(t, tin, tin + 0.03)) * (1 - ease(tw(t, tout, tout + 0.03))), 2);
      const L = f.lemon ? lemonL(t) * on : on * (0.6 + 0.4 * br);
      if (L > 0) {
        if (f.lemon) {
          glow(img, cx, cy, f.r + 6, mix(PAL.lemon, PAL.bgDark, 0.1), 0.5 * Math.min(L, 1));
          if (L > 1) glow(img, cx, cy, f.r + 14, mix(PAL.lemon, PAL.bgDark, 0.4), 0.45 * (L - 1) / 0.5);
        } else glow(img, cx, cy, f.r + 5, mix(PAL.mandarin, PAL.bgDark, 0.18), 0.55 * L);
      }
      const k = qz(L, 2);
      if (f.lemon) {
        const fl = L > 1 ? 1 : 0;
        const base = mix(mix(PAL.lemonDark, PAL.bgDark, 0.5), PAL.lemon, k);
        const light = mix(mix(PAL.lemonDark, PAL.bgDark, 0.3), mix(PAL.lemonLight, PAL.white, fl), k);
        const dark = mix(mix(PAL.lemonDeep, PAL.bgDark, 0.42), PAL.lemonDark, k);
        const deep = mix(mix(PAL.lemonDeep, PAL.bgDark, 0.62), PAL.lemonDeep, k);
        const ty = Math.floor(cy - f.r * 0.86) - 1;
        img.line(f.x, ys + 1, cx, ty, PAL.gray3);
        img.set(cx, ty + 1, mix(PAL.gray2, PAL.bgDark, 0.3));            // патронок у лимона
        lemon(img, cx, cy, f.r, { tilt: -0.25, base, light, dark, deep });
      } else {
        const base = mix(mix(PAL.mandDark, PAL.bgDark, 0.5), PAL.mandarin, k);
        const light = mix(mix(PAL.mandDark, PAL.bgDark, 0.4), PAL.mandLight, k);
        const dark = mix(mix(PAL.mandDeep, PAL.bgDark, 0.5), PAL.mandDark, k);
        const deep = mix(mix(PAL.mandDeep, PAL.bgDark, 0.72), PAL.mandDeep, k);
        const lx = Math.round(cx + f.r * 0.15), ly = Math.round(cy - f.r - 0.5);
        img.line(f.x, ys + 1, lx, ly - 1, PAL.gray3);
        mandarin(img, cx, cy, f.r, { base, light, dark, deep, leaf: false });
        img.rect(lx, ly, 1, 2, dark);
        const lw = Math.max(2, Math.round(f.r * 0.6));
        img.rect(lx + 1, ly - 1, lw, 1, mix(mix(PAL.leafDark, PAL.bgDark, 0.55), PAL.leaf, k));
      }
    }
  },
};
