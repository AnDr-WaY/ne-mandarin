'use strict';
// Фон «Radiance» (аура из Dota 2): золотисто-оранжевые угольки и мелкие язычки пламени
// поднимаются, закручиваются и гаснут по всему кадру; снизу — слабый тёплый дизер-отблеск, как от костра.
//
// draw(img, t, opts) — чистая функция от t на весь холст 240×135 (заливает холст сама).
// Вызывать ДО содержимого базы, чтобы база легла поверх.
//   opts.quiet  — [{ y0, y1, feather, keep }]: полосы «тишины» (полоса сетки): внутри полосы видны только
//                 редкие мелкие угольки (thin), тусклые, без ореола и хвоста; keep — множитель яркости в полосе;
//                 feather — сколько пикселей занимает переход к полосе.
//   opts.amount — общая яркость (0..1.5), по умолчанию 1.
//   opts.glowY  — строка «источника» (провод гирлянды): над ней тёплая дизер-дымка ауры, гаснет вверх за ~8 px.
// Всё периодично по t: возраст уголька = frac(t·lives + phase), lives — целое; шум — E.pnoise от квантованного t.
const E = require('../engine');
const { PAL, mix, clamp, ease, bayer, hash2, pnoise } = E;

const TAU = Math.PI * 2, W = 240, H = 135;
const REFL_Y = 86;                                    // с этой строки начинает расти отблеск костра
// Байер 4×4 со сдвигом внутри каждого тайла 4×4: порог Байера, но без регулярной решётки
// изолированных точек на малой плотности (иначе тёплая дымка выглядит как сетка).
function jbayer(x, y) {
  const tx = x >> 2, ty = y >> 2;
  return bayer(x + ((hash2(tx, ty, 31) * 4) | 0), y + ((hash2(tx, ty, 32) * 4) | 0), 4);
}
const TURNS = 2.5;                                    // оборотов спирали за жизнь

// цвета — только PAL (+ mix); ступени остывания уголька (без плавных градиентов)
const HOT = mix(PAL.lampGlow, PAL.bgDark, 0.42);     // дизер-ореол горячего уголька (приглушённое золото)
const WARM = mix(PAL.mandDeep, PAL.bgDark, 0.4);      // дизер-ореол тёплого (тёмный апельсин)
const C3 = PAL.fire1;                                 // угорёк: золотой
const C2 = PAL.fire2;                                 // → оранжевый
const C1 = mix(PAL.fire3, PAL.mandDark, 0.5);         // → красно-оранжевый тлеющий
const C0 = mix(PAL.fire3, PAL.mandDeep, 0.5);         // → тёмно-красный, почти погас
const DULL = mix(PAL.lampGlow, PAL.bgDark, 0.45);     // тускло-золотой: единственный цвет угольков в полосе сетки
const T2 = mix(PAL.fire2, PAL.mandDark, 0.6);         // хвост-язычок: оранжевый → тёмный
const T3 = mix(PAL.mandDark, PAL.bgDark, 0.3);
const HAZE = mix(PAL.bgDark, PAL.mandDeep, 0.34);     // тёплая дымка по кадру и отблеск костра (один цвет — без стыка)

// Статическая таблица угольков (константы фона, не состояние): всё детерминировано через hash2.
const EM = [];
function addEmber(i, grp, y0a, y0b, la, lb, da, db) {
  const r = (k) => hash2(i, k, 21 + grp * 101), s = r(5);
  EM.push({
    grp,
    lives: la + Math.floor(r(3) * (lb - la + 1)),     // целое число жизней за луп → нет склейки
    ph: r(0),                                         // фаза рождения
    x0: r(1) * W,
    y0: y0a + r(2) * (y0b - y0a),                     // место рождения
    D: da + r(4) * (db - da),                         // путь вверх за жизнь, px
    amp: 1.5 + r(7) * 4,                              // размах покачивания, px
    n: 0.6 + r(8) * 1.6,                              // покачиваний за жизнь
    wind: (r(9) - 0.5) * 10,                          // снос за жизнь, px
    curl: 2.5 + r(10) * 3,                            // радиус спирали в конце жизни
    ph2: r(11),
    thin: r(12) < 0.3,                                // виден в полосе сетки
    fs: i * 1.37 + grp * 7.1,                         // seed мерцания
    fa: 0.15 + r(13) * 0.5,                           // момент вспышки
    tail: s < 0.46 ? 0 : s < 0.76 ? 2 : 4 + Math.floor(r(6) * 3),   // точка · хвостик · язычок (4–6 px)
  });
}
let _i = 0;
for (let k = 0; k < 44; k++) addEmber(_i++, 0, 100, 152, 2, 2, 95, 150);   // снизу, через весь кадр (от костра)
for (let k = 0; k < 54; k++) addEmber(_i++, 1, 20, 33, 3, 4, 18, 30);     // с провода гирлянды — верхнее поле, гаснут в кадре
for (let k = 0; k < 50; k++) addEmber(_i++, 2, 74, 142, 3, 4, 24, 60);    // нижнее поле, под ниткой

// путь уголька: вверх + покачивание + спираль, которая раскручивается во второй половине жизни,
// пока угорёк гаснет (затухание с a = 0.55 до 0.9 — «закручивается и гаснет»)
const curlR = (e, a) => ease(clamp((a - 0.45) / 0.55)) * e.curl;
function pathX(e, a) { const c = curlR(e, a); return e.x0 + e.amp * Math.sin(TAU * (e.n * a + e.ph)) + e.wind * a + c * Math.cos(TAU * (TURNS * a + e.ph2)); }
function pathY(e, a) { const c = curlR(e, a); return e.y0 - e.D * a + c * Math.sin(TAU * (TURNS * a + e.ph2)); }

const list = [];                                      //scratch: угольки текущего кадра (перезаписывается каждый кадр)

function draw(img, t, opts = {}) {
  const amount = opts.amount == null ? 1 : opts.amount;
  img.clear(PAL.bgDark);
  const tf = Math.floor(t * 36) / 36;                 // мерцание: 36 ступеней за луп (по 3 кадра при 12 fps), периодично
  const gy = opts.glowY;

  // 1) маска «тишины» по строкам: 1 — свободно, keep — внутри полосы, переход за feather px
  const mask = new Float32Array(H).fill(1), keepOf = new Float32Array(H);
  for (const b of opts.quiet || []) {
    const keep = b.keep == null ? 0.3 : b.keep, f = b.feather || 0;
    for (let y = 0; y < H; y++) {
      let m = 1;
      if (y >= b.y0 && y <= b.y1) m = keep;
      else { const d = y < b.y0 ? b.y0 - y : y - b.y1; if (d <= f) m = keep + (1 - keep) * (d / f); }
      if (m < mask[y]) { mask[y] = m; keepOf[y] = keep; }
    }
  }

  // 2) тёплая дымка по кадру (очень слабая) + отблеск костра снизу: один цвет, порог Байера;
  //    плотность меняется во времени (pnoise) и плавно растёт к нижнему краю (u²), без стыка
  img.fill(0, 0, W, H, (x, y) => {
    const u = clamp((y - REFL_Y) / (H - 1 - REFL_Y));
    let a = 0.035 * (0.3 + 0.7 * pnoise(x * 0.045 + y * 0.09, tf, 2));                     // едва заметная дымка по кадру
    if (gy != null && y < gy) a += 0.26 * Math.exp(-(gy - y) / 7) * (0.65 + 0.35 * pnoise(x * 0.06, tf, 5));   // аура у провода
    a += u * u * 0.42 * (0.55 + 0.45 * pnoise(x * 0.05, tf, 8));                             // отблеск костра
    a *= mask[y] * amount;
    return a > 0.004 && jbayer(x, y) < a ? HAZE : null;
  });

  // 3) угольки: считаем позиции и «тепло» (яркость с учётом полосы тишины)
  list.length = 0;
  for (const e of EM) {
    const a = (t * e.lives + e.ph) % 1;
    let env = ease(clamp(a / 0.1)) * (1 - ease(clamp((a - 0.55) / 0.35)));      // разгорается → гаснет
    if (env <= 0) continue;
    const x = pathX(e, a), y = pathY(e, a);
    if (y < -3 || y > H + 3 || x < -3 || x > W + 3) continue;
    env *= clamp((H + 2 - y) / 6) * clamp((x + 2) / 6) * clamp((W + 2 - x) / 6); // мягкий вход с краёв кадра
    if (env <= 0) continue;
    const yi = clamp(Math.round(y), 0, H - 1), m = mask[yi], k = keepOf[yi];
    const inCore = m <= k + 1e-6;
    if (inCore && !e.thin) continue;                     // в полосе сетки — только редкие мелкие
    const h = env * (0.6 + 0.4 * pnoise(e.fs, tf, 4)) * m * amount;
    if (h <= 0.03) continue;
    const hm = m >= 1 ? 1 : Math.pow((m - k) / (1 - k), 2);   // ореол/хвост исчезают раньше самого уголька
    list.push({ e, a, x, y, h, core: inCore, hm, flare: !inCore && Math.abs(a - e.fa) < 0.02 });
  }
  // 3a) дизерные ореолы (до самих угольков, чтобы не перекрывать их): точки вразброс — Байер 8×8,
  //    максимум плотности 0.42 (0.62 у горячего) у самого уголька, чтобы ореол не сливался с ним в «звёздочку»
  for (const p of list) {
    if (p.hm <= 0 || p.h < 0.12) continue;
    const R = p.h > 0.55 ? 3 : 2, col = p.h > 0.45 ? HOT : WARM, k = p.h > 0.72 ? 0.62 : 0.42;
    const x0 = Math.round(p.x), y0 = Math.round(p.y);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > R + 0.3 || d < 0.8) continue;
      const am = p.h * (1 - d / (R + 0.6)) * k * p.hm;
      if (bayer(x0 + dx, y0 + dy, 8) < am) img.set(x0 + dx, y0 + dy, col);
    }
  }
  // 3b) хвосты-язычки (точки пути чуть раньше — изгибаются следом) и сами угольки
  for (const p of list) {
    const e = p.e, L = p.core ? 0 : Math.round(e.tail * clamp(p.h * 1.6));
    const wide = e.tail >= 4;                            // язычок: основание шире (2 px), как маленькое пламя
    for (let j = L; j >= 1; j--) {
      const aj = p.a - j / e.D;
      if (aj < 0) break;
      const tx = Math.round(pathX(e, aj)), ty = Math.round(pathY(e, aj));
      img.set(tx, ty, j <= 1 ? C2 : j === 2 ? T2 : T3);
      if (wide && j <= 2) {                              // второй пиксель — в сторону, куда изгибается хвост
        const sx = tx + (Math.round(pathX(e, aj - 1 / e.D)) >= tx ? 1 : -1), c2 = img.get(sx, ty);
        if (c2 === PAL.bgDark || c2 === HAZE) img.set(sx, ty, j === 1 ? T2 : T3);
      }
    }
    const xi = Math.round(p.x), yi = Math.round(p.y);
    let c;
    if (p.core) c = DULL;
    else if (p.h >= 0.72) c = C3; else if (p.h >= 0.45) c = C2; else if (p.h >= 0.2) c = C1; else c = C0;
    if (p.flare) {                                       // короткая вспышка крестом
      img.set(xi - 1, yi, C2); img.set(xi + 1, yi, C2); img.set(xi, yi - 1, C2); img.set(xi, yi + 1, C2);
      c = PAL.fire0;
    }
    img.set(xi, yi, c);
  }
}

module.exports = { id: 'radiance', draw, EM };
