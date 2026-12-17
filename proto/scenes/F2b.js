// F2b «Две анимации: верх — город и люк»
// Верхняя половина: ночной пиксель-город, окна домов = contribution-сетка 53×7 (потухшая).
// Люк хлопает → лимон вылетает, летит по дуге, приземляется. От лимона расходится волна:
// окна загораются лампового-вспышкой и встают в зелёные уровни GitHub, зажигаются уличные фонари,
// на доме вспыхивает неон «НЕ МАНДАРИН». Затемнение (дизер в чёрный) → луп.
const E = require('../engine');
const { PAL, tw, ease, easeOut, easeIn, clamp, lerp, hash2, bayer, mix, pnoise, lemon, spark, textBitmap, glow, shadow } = E;
const TAU = Math.PI * 2;

const SEC = 10;                                   // луп 10 с, 12 fps
const COLS = 53, ROWS = 7, PITCH = 4;             // сетка окон: клетка 3 + зазор 1
const GX = 14, GY = 36;                           // x 14..225, y 36..62
const GROUND = 104;                               // тротуар
const MX = 56, MY = 122, MRX = 11, MRY = 3;       // люк на дороге
const LX = 126, LY = 117, LR = 8, HARC = 96;      // лимон: где лежит, радиус, высота дуги
const HX = LX, HY = 124;                          // центр волны (под лимоном)
const SS = 3, SY = 68;                            // неон: масштаб 3, верх букв
const WX0 = Math.round(120 - E.textWidth('НЕ МАНДАРИН', SS) / 2);

// тайминг (секунды)
const T_RAT0 = 0.6, T_OPEN0 = 0.8, T_OPEN1 = 0.95, T_CLOSE0 = 1.25, T_CLOSE1 = 1.38;
const T_FLY0 = 1.0, T_FLY1 = 3.0, T_B1E = 3.45, T_B2E = 3.75;
const T_SPARK = 4.3, T_WAVE0 = 4.5, T_WAVE1 = 6.1, T_SIGN = 5.6;
const OPEN = 1.75, RMAX = 162;                   // волна уходит за край: дальние окна тоже успевают отмигать

// ---------- цвета (PAL + mix, фиксированный набор) ----------
const F0 = PAL.building, F1 = mix(PAL.building, PAL.bgDark, 0.3);
const ROOF = PAL.building2;
const S0 = mix(PAL.bgDark, PAL.building2, 0.45), S1 = mix(PAL.bgDark, PAL.building2, 0.7);
const WINOFF = PAL.windowOff, LIT = [null, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4];
const PRE = mix(PAL.lampGlow, PAL.bgPanel, 0.3);          // = PULSE = CONE = LAMPG
const SIDE = mix(PAL.bgPanel, PAL.bgPanel2, 0.4);
const DOORC = mix(F0, PAL.bgDark, 0.5), BOARD = DOORC;
const FLR = mix(F0, ROOF, 0.4), EDGE = FLR;
const MOON = mix(PAL.lemonLight, PAL.white, 0.5), MOOND = mix(PAL.lemonLight, PAL.sky2, 0.55);
const STAR = [PAL.gray3, mix(PAL.bgDark, PAL.white, 0.85)];
const SILWIN = PAL.windowOff;
const CONE = PRE, LAMPG = PRE, PULSE = PRE;
const TANK = PAL.brickDark, TANKL = PAL.brick;
const BULK = F1;
const LGLOW = mix(PAL.lemon, PAL.bgDark, 0.2);
const TRAIL = [PAL.lemonLight, PAL.lemon, PAL.lemonDark, PAL.lemonDeep];
const NEON = [
  { s: 'НЕ', x: WX0, off: mix(PAL.lemonDeep, BOARD, 0.8), tube: PAL.lemon, hi: PAL.lemonLight, halo: mix(PAL.lampGlow, BOARD, 0.15) },
  { s: 'МАНДАРИН', x: WX0 + 36, off: mix(PAL.lemonDeep, BOARD, 0.8), tube: PAL.mandarin, hi: PAL.mandLight, halo: mix(PAL.mandDark, BOARD, 0.2) },
];

// ---------- статика ----------
const SILS = [[0, 16, 20, S1], [16, 46, 14, S0], [46, 74, 19, S1], [74, 104, 13, S0], [104, 136, 17, S1], [136, 176, 12, S0], [176, 204, 18, S1], [204, 240, 15, S0]];
const BLDS = [{ x0: 0, x1: 40, top: 30, f: F1, k: 1 }, { x0: 40, x1: 200, top: 24, f: F0, k: 0 }, { x0: 200, x1: 240, top: 28, f: F0, k: 0 }];
const LAMPS = [{ cx: 25, cy: 73, x: 20, dir: 1 }, { cx: 215, cy: 73, x: 220, dir: -1 }];

const BASE = new E.Img(240, 135, PAL.sky);
for (const [x0, x1, top, c] of SILS) {
  BASE.rect(x0, top, x1 - x0, 36 - top, c);
  BASE.fill(x0, top, x1 - x0, 36 - top, (x, y) => ((x - x0) % 5 === 2 && (y - top) % 4 === 2 && hash2(x, y, 21) < 0.22) ? SILWIN : null);
}
for (const b of BLDS) {
  BASE.rect(b.x0, b.top, b.x1 - b.x0, GROUND - b.top, b.f);
  BASE.rect(b.x0, b.top, b.x1 - b.x0, 1, ROOF);
  for (const yy of [86, 100]) BASE.rect(b.x0, yy, b.x1 - b.x0, 1, FLR);
  if (b.k === 0) BASE.fill(b.x0, b.top + 1, b.x1 - b.x0, GROUND - b.top - 1, (x, y) => (hash2(x, y, 41) < 0.05 ? FLR : null));
}
BASE.rect(40, 24, 1, GROUND - 24, ROOF); BASE.rect(199, 28, 1, GROUND - 28, ROOF);
// крыши: антенна, бак, выход
BASE.rect(12, 16, 1, 14, PAL.gray3); BASE.rect(10, 19, 5, 1, PAL.gray3); BASE.rect(11, 22, 3, 1, PAL.gray3);
BASE.rect(160, 16, 14, 8, TANK); BASE.rect(160, 16, 1, 8, TANKL); BASE.rect(161, 15, 12, 1, PAL.brickDark); BASE.rect(163, 14, 8, 1, PAL.brickDark); BASE.rect(165, 13, 4, 1, PAL.brickDark);
BASE.rect(52, 18, 18, 6, BULK); BASE.rect(52, 18, 18, 1, ROOF); BASE.rect(58, 20, 4, 4, WINOFF);
// первый этаж: двери, витрины
BASE.frame(115, 91, 10, 13, PAL.gray4); BASE.rect(116, 92, 8, 12, DOORC); BASE.rect(117, 93, 6, 2, WINOFF);
for (const sx of [56, 152]) { BASE.frame(sx, 90, 32, 11, PAL.gray4); BASE.rect(sx + 1, 91, 30, 9, WINOFF); BASE.rect(sx + 15, 91, 1, 9, PAL.gray4); BASE.rect(sx + 1, 101, 30, 1, ROOF); }
for (const dx of [6, 226]) { BASE.frame(dx, 94, 8, 10, PAL.gray4); BASE.rect(dx + 1, 95, 6, 9, DOORC); }
// щит вывески (тёмный, пока не горит)
BASE.frame(42, 65, 156, 21, PAL.gray4); BASE.rect(43, 66, 154, 19, BOARD);
// улица
BASE.rect(0, GROUND, 240, 9, SIDE);
for (let x = 0; x < 240; x += 12) BASE.rect(x, GROUND, 1, 8, PAL.bgPanel);
BASE.rect(0, GROUND, 240, 1, EDGE);
BASE.rect(0, 112, 240, 1, PAL.gray4);
BASE.rect(0, 113, 240, 22, PAL.bgDark);
BASE.dither(0, 113, 240, 22, PAL.bgPanel, (x, y) => clamp(1 - (y - 113) / 22) * 0.85);
for (let x = 4; x < 240; x += 20) BASE.rect(x, 128, 8, 1, PAL.gray4);
for (const p of LAMPS) {
  BASE.rect(p.x, 70, 1, GROUND - 70, PAL.gray3);
  BASE.rect(p.dir > 0 ? p.x : p.x - 5, 70, 6, 1, PAL.gray3);
  BASE.rect(p.cx, 71, 1, 1, PAL.gray3);
  BASE.rect(p.x - 1, 102, 3, 2, PAL.gray4);
}

// звёзды: только над силуэтами
const STARS = [];
for (let i = 0; i < 70; i++) {
  const x = Math.floor(hash2(i, 1, 31) * 240), y = Math.floor(hash2(i, 2, 31) * 30);
  let top = 24; for (const s of SILS) if (x >= s[0] && x < s[1]) top = Math.min(top, s[2]);
  if (y >= top - 1 || Math.hypot(x - 218, y - 9) < 8) continue;
  STARS.push({ x, y, li: hash2(i, 3, 31) > 0.7 ? 1 : 0, tw: hash2(i, 4, 31) < 0.35, ph: Math.floor(hash2(i, 5, 31) * 3) });
}
// окна: уровень (0 = пустой день) и расстояние от центра волны
const N = COLS * ROWS, lvl = new Uint8Array(N), dist = new Float32Array(N);
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const i = r * COLS + c;
  lvl[i] = hash2(c, r, 5) < 0.14 ? 0 : 1 + Math.floor(Math.pow(hash2(c, r, 6), 1.25) * 4);
  dist[i] = Math.hypot(GX + c * PITCH + 1.5 - HX, GY + r * PITCH + 1.5 - HY);
}
// маска неона: клетки 3×3 трубки + ореол (расстояние до трубки)
function neonMask(s, x0, y0) {
  const bm = textBitmap(s, 1), w = bm[0].length, W = w * SS, H = 5 * SS, m = new Uint8Array(W * H), cells = [];
  for (let j = 0; j < 5; j++) for (let i = 0; i < w; i++) if (bm[j][i] === '#') {
    cells.push([x0 + i * SS, y0 + j * SS]);
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) m[(j * SS + dy) * W + (i * SS + dx)] = 1;
  }
  const P = 3, halo = [];
  for (let y = -P; y < H + P; y++) for (let x = -P; x < W + P; x++) {
    if (x >= 0 && y >= 0 && x < W && y < H && m[y * W + x]) continue;
    let d = 1e9;
    for (let yy = Math.max(0, y - P); yy < Math.min(H, y + P + 1); yy++) for (let xx = Math.max(0, x - P); xx < Math.min(W, x + P + 1); xx++)
      if (m[yy * W + xx]) { const dd = Math.hypot(xx - x, yy - y); if (dd < d) d = dd; }
    if (d <= P + 0.5) halo.push([x0 + x, y0 + y, 1 - d / (P + 1)]);
  }
  return { cells, halo };
}
const NEONM = NEON.map((n) => neonMask(n.s, n.x, SY));
// мигание неона: [от, до, «НЕ», «МАНДАРИН»]
const SIGNSEQ = [[0, 0.1, 0, 1], [0.1, 0.25, 0, 0], [0.25, 0.7, 0, 1], [0.7, 0.78, 0, 0], [0.78, 0.9, 1, 1], [0.9, 0.98, 0, 1], [0.98, 1.3, 1, 1], [1.3, 1.38, 0, 0]];

// ---------- функции времени ----------
function hatchAngle(T) {
  if (T < T_RAT0) return 0;
  if (T < T_OPEN0) return 0.11 + 0.08 * Math.sin(T * 75);
  if (T < T_OPEN1) return OPEN * easeOut((T - T_OPEN0) / (T_OPEN1 - T_OPEN0));
  if (T < T_CLOSE0) return OPEN;
  if (T < T_CLOSE1) return OPEN * (1 - easeIn((T - T_CLOSE0) / (T_CLOSE1 - T_CLOSE0)));
  if (T < 1.46) return 0.4 * Math.sin(Math.PI * (T - T_CLOSE1) / 0.08);
  if (T < 1.54) return 0.2 * Math.sin(Math.PI * (T - 1.46) / 0.08);
  return 0;
}
const arc = (p) => ({ x: lerp(MX, LX, p), y: lerp(120, LY, p) - HARC * 4 * p * (1 - p) });
function lemonAt(T) {
  if (T < T_FLY0) return null;
  if (T < T_FLY1) {
    const p = (T - T_FLY0) / (T_FLY1 - T_FLY0), a = arc(p);
    const vx = (LX - MX) / (T_FLY1 - T_FLY0), vy = ((LY - 120) - HARC * 4 * (1 - 2 * p)) / (T_FLY1 - T_FLY0);
    return { x: a.x, y: a.y, tilt: 0.5 * Math.atan2(vy, vx), p };
  }
  if (T < T_FLY1 + 0.084) return { x: LX, y: LY + 1, tilt: 0, hit: true };
  if (T < T_B1E) { const q = (T - T_FLY1 - 0.084) / (T_B1E - T_FLY1 - 0.084); return { x: LX, y: LY - 64 * q * (1 - q), tilt: -0.25 + 0.6 * Math.sin(Math.PI * q) }; }
  if (T < T_B2E) { const q = (T - T_B1E) / (T_B2E - T_B1E); return { x: LX, y: LY - 20 * q * (1 - q), tilt: -0.25 + 0.3 * Math.sin(Math.PI * q) }; }
  const w = T - T_B2E;
  return { x: LX, y: LY, tilt: -0.25 + 0.35 * Math.sin(w * TAU * 2.2) * Math.exp(-w * 3.5), rest: true };
}
// яркость затемнения: 1 — нормально, 0 — чёрный (дизер). Луп: тёмное на склейке.
function fadeB(t) {
  if (t < 0.035) return t / 0.035;
  if (t >= 0.985) return 0;
  if (t >= 0.905) return 1 - (t - 0.905) / 0.08;
  return 1;
}
function signState(T) {
  const s = T - T_SIGN; if (s < 0) return [0, 0];
  for (const g of SIGNSEQ) if (s >= g[0] && s < g[1]) return [g[2], g[3]];
  return [1, 1];
}
function drawNeon(img, n, k, C, kh) {
  for (const c of n.cells) { img.rect(c[0], c[1], SS, SS, k <= 0 ? C.off : mix(C.off, C.tube, Math.min(1, k * 1.25))); if (k >= 1) img.set(c[0], c[1], C.hi); }
  if (k > 0) for (const h of n.halo) if (bayer(h[0], h[1], 4) < h[2] * k * (kh == null ? 0.85 : kh)) img.set(h[0], h[1], C.halo);
}
function drawHole(img, th, leak) {
  img.ellipse(MX, MY, MRX + 1, MRY + 1, PAL.gray4);
  if (th > 0.02) {
    img.ellipse(MX, MY, MRX, MRY, PAL.black);
    img.dither(MX - MRX, MY - MRY, MRX * 2 + 1, MRY, PAL.sewer, 0.5);
    if (leak) img.dither(MX - MRX, MY - MRY, MRX * 2 + 1, MRY * 2 + 1, PAL.lemonDark, 0.45 * leak);
  }
  const k = MRY * Math.cos(th) - MRX * Math.sin(th), cy = MY - MRY + k, ry = Math.max(1, Math.abs(k));
  img.ellipse(MX, cy, MRX, ry, PAL.gray3);
  if (ry >= 2) img.ellipse(MX, cy, MRX * 0.55, ry * 0.55, PAL.gray4);
  if (ry >= 3) img.rect(MX - 5, Math.round(cy), 11, 1, PAL.gray2);
  if (ry >= 6) img.rect(MX - 6, Math.round(cy - ry * 0.45), 6, 1, PAL.gray2);
}
function restoreRoad(img) {
  img.fill(MX - 14, MY - MRY - 1, 29, 2 * MRY + 3, (x, y) => {
    const dx = (x + 0.5 - MX) / MRX, dy = (y + 0.5 - MY) / MRY, d = dx * dx + dy * dy;
    return d > 1.7 ? BASE.get(x, y) : d > 1 ? PAL.gray4 : null;
  });
}
function puff(img, x, y, age, n, seed) {
  if (age < 0 || age >= 1) return;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.1 + 0.8 * hash2(i, seed, 3)), sp = 6 + 12 * hash2(i, seed, 4);
    const px = Math.round(x + Math.cos(a) * sp * age), py = Math.round(y - Math.sin(a) * sp * age * 0.6 + age * age * 6);
    if (bayer(px, py, 4) < 1 - age * 0.9) img.set(px, py, age < 0.4 ? PAL.gray2 : PAL.gray3);
  }
}

module.exports = {
  id: 'F2b',
  title: 'F2b «Две анимации: верх — город и люк»',
  essence: 'Окна ночного города = сетка. Лимон из люка приземляется — от него волной зажигаются окна-лампочки и неон «НЕ МАНДАРИН».',
  fires: 'лампочки',
  seconds: SEC, fps: 12, bg: PAL.bgDark,
  stripAt: [0.05, 0.13, 0.52, 0.74],

  draw(img, t) {
    const T = t * SEC;
    img.blit(BASE, 0, 0);
    // звёзды и луна
    const step = Math.floor(t * 36);
    for (const s of STARS) img.set(s.x, s.y, s.tw && (step + s.ph) % 3 === 0 ? STAR[0] : STAR[s.li]);
    img.circle(218, 9, 5, MOON);
    img.dither(213, 4, 11, 11, MOOND, (x, y) => ((x - 218) + (y - 9) > 2) ? 0.85 : 0);
    img.set(216, 7, MOOND); img.set(220, 10, MOOND);
    if (Math.floor(t * 12) % 2 === 0) { img.set(12, 15, PAL.red); img.set(13, 15, PAL.mandDark); }

    // --- волна от лимона ---
    const u = tw(T, T_WAVE0, T_WAVE1), R = u <= 0 ? -1 : RMAX * easeOut(u);
    if (u > 0 && u < 1) img.fill(0, 26, 240, 109, (x, y) => {
      const dd = Math.abs(Math.hypot(x + 0.5 - HX, y + 0.5 - HY) - R);
      return dd < 2 && bayer(x, y, 4) < (1 - dd / 2) * 0.75 * (1 - R / RMAX) ? PULSE : null;
    });
    // окна: 1) ореолы вспышек 2) клетки
    const tf = Math.floor(T * 6) / 6;
    for (let pass = 0; pass < 2; pass++) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c, d = dist[i], x = GX + c * PITCH, y = GY + r * PITCH, b = R - d;
      if (b < 0) {
        if (pass) { img.rect(x, y, 3, 3, WINOFF); if (d - R < 8) img.dither(x, y, 3, 3, PRE, (1 - (d - R) / 8) * 0.6); }
        continue;
      }
      if (lvl[i] === 0) { if (pass) img.rect(x, y, 3, 3, WINOFF); continue; }
      if (b < 13) { if (!pass) img.dither(x - 1, y - 1, 5, 5, LAMPG, 0.45); else { img.rect(x, y, 3, 3, PAL.lamp); img.set(x + 1, y + 1, PAL.white); } continue; }
      if (!pass) continue;
      const dip = hash2(c, r, 100 + Math.floor(T * 3)) < 0.04;
      img.rect(x, y, 3, 3, LIT[dip ? Math.max(1, lvl[i] - 1) : lvl[i]]);
    }
    // фонари
    for (const p of LAMPS) {
      const d = Math.hypot(p.cx - HX, p.cy - HY), on = R >= d, b = R - d;
      if (!on) { E.lamp(img, p.cx, p.cy, 1, PAL.lamp, PAL.lampGlow, false); continue; }
      if (b > 3) for (let y = 75; y < GROUND; y++) { const hw = 1 + (y - 75) * 7 / 29; img.dither(p.cx - hw, y, hw * 2 + 1, 1, CONE, 0.5 * (1 - (y - 75) / 32)); }
      E.lamp(img, p.cx, p.cy, 1, b < 9 ? PAL.white : PAL.lamp, PAL.lampGlow, true);
    }
    // неон
    const [ka, kb] = signState(T), buzz = (T > T_SIGN + 1.38 && Math.floor(T * 12 + 0.5) % 9 === 0) ? 0.6 : 1;
    drawNeon(img, NEONM[0], ka, NEON[0], buzz);
    drawNeon(img, NEONM[1], kb, NEON[1], buzz);

    // --- люк ---
    const th = hatchAngle(T);
    drawHole(img, th, T >= T_RAT0 && T < T_OPEN0 ? 0.5 + 0.5 * Math.sin(T * 75) : 0);
    if (T >= T_RAT0 && T < T_OPEN0) { puff(img, MX - 9, MY, ((T - T_RAT0) * 2.5) % 0.5, 3, 7); puff(img, MX + 9, MY, ((T - T_RAT0) * 2.5 + 0.25) % 0.5, 3, 8); }
    // --- лимон ---
    const L = lemonAt(T);
    if (L) {
      const hgt = 125 - L.y;
      if (L.p != null && L.p > 0) for (let k = 1; k <= 5; k++) { const pk = L.p - k * 0.018; if (pk <= 0) continue; const q = arc(pk); img.set(q.x, q.y, TRAIL[Math.min(3, k - 1)]); if (k <= 2) { img.set(q.x + 1, q.y, TRAIL[k]); img.set(q.x, q.y + 1, TRAIL[k]); } }
      shadow(img, L.x, 126, Math.max(2, 9 * (1 - hgt / 130)), PAL.gray2, 0.7 * (1 - hgt / 150));
      if (T >= T_WAVE0 + 0.2) glow(img, L.x, L.y, LR + 5, LGLOW, 0.25);
      const su = (T - T_SPARK) / 0.35;
      if (su > 0 && su < 1) glow(img, L.x, L.y, LR + 8, LGLOW, 0.6 * Math.sin(Math.PI * su));
      lemon(img, L.x, L.y, LR, { tilt: L.tilt });
      if (L.p != null && L.p < 0.03) restoreRoad(img);
      // искры на вылете
      if (T >= T_FLY0 && T < 1.4) { spark(img, MX - 8, MY - 4, (T - T_FLY0) / 0.3, PAL.lemonLight, PAL.lemonDark); spark(img, MX + 9, MY - 6, (T - T_FLY0 - 0.05) / 0.3, PAL.lemonLight, PAL.lemonDark); spark(img, MX + 2, MY - 14, (T - T_FLY0 - 0.1) / 0.3, PAL.lemonLight, PAL.lemonDark); }
      // искорки перед волной
      if (su > 0 && su < 1) { spark(img, L.x - 10, L.y - 5, su, PAL.white, PAL.lemon); spark(img, L.x + 11, L.y - 3, su - 0.12, PAL.white, PAL.lemon); spark(img, L.x - 3, L.y - 13, su - 0.24, PAL.white, PAL.lemon); }
    }
    // пыль: хлопок крышки и приземления
    puff(img, MX, MY + 1, (T - T_CLOSE1) / 0.25, 6, 1);
    puff(img, MX, MY + 1, (T - 1.54) / 0.3, 5, 4);
    puff(img, LX, 126, (T - T_FLY1) / 0.3, 8, 2);
    puff(img, LX, 126, (T - T_B1E) / 0.25, 5, 3);
    // затемнение дизером
    const b = fadeB(t);
    if (b < 1) img.fill(0, 0, 240, 135, (x, y) => (bayer(x, y, 4) >= b ? PAL.black : null));
  },
};
