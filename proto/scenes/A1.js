'use strict';
// A1 «Змейка-стрик»
// Лимонная змейка ползёт по contribution-сетке 53×7 и ест мандарины: съеденный мандарин = зажжённая зелёная клетка,
// хвост растёт. На 7-м мандарине змейка загорается (пламя стрика), проходит по нижнему ряду и выжигает «НЕ МАНДАРИН».
// Слово гаснет клетка за клеткой → пустая сетка → луп. Всё — чистая функция от t.
const E = require('../engine');
const { PAL, hash2, heatmap, gridText, lemon, mandarin, shadow, flame, spark, textWidth, glow, pnoise, bayer } = E;

const FPS = 12, SECONDS = 10, NF = FPS * SECONDS;      // 120 кадров
const GX = 14, GY = 62, CELL = 3, STEP = 4;            // сетка 53×7: клетка 3 px + зазор 1, ширина 212 — по центру
const WORD = 'НЕ МАНДАРИН';
const F_ENTER = 10;                                    // кадр, когда голова появляется у правого края
const SWEEP_C0 = 18, F_SWEEP0 = 55;                    // голова на (18,6) в кадр 55, дальше +1 колонка за кадр
const F_OUT0 = 108, OUT_LEN = 7;                       // с 108-го кадра слово гаснет (клетка за клеткой)
const BURST_C = 26;                                    // колонки ≤ 26 вспыхивают разом от горящего тела при зажигании

// Путь (детерминированный): вход справа → зигзаг влево, 7 мандаринов → вниз на ряд 6 → проход вправо по нижнему ряду → выход.
const PATH = [], MAND = [];
(function build() {
  let c = 56, r = 3;
  const run = (dc, dr, n, mand) => {
    for (let i = 0; i < n; i++) { c += dc; r += dr; PATH.push({ c, r }); if (mand && i === n - 1) MAND.push({ c, r, step: PATH.length - 1 }); }
  };
  run(-1, 0, 4); run(-1, 0, 5, 1); run(-1, 0, 5, 1); run(0, -1, 1); run(-1, 0, 5, 1); run(-1, 0, 5, 1);
  run(0, 1, 2); run(-1, 0, 5, 1); run(-1, 0, 5, 1); run(0, -1, 1); run(-1, 0, 4, 1);
  run(0, 1, 3); run(1, 0, 39);
})();
const IGN_STEP = MAND[MAND.length - 1].step;           // 42
const F_IGN = F_ENTER + IGN_STEP;                      // 52 (4.33 с) — съеден 7-й мандарин, змейка загорается
const GREEN = new Map(MAND.map((m) => [m.c * 8 + m.r, m]));

const TXT = gridText({ cols: 53 }, WORD, 1);
const TXTSET = new Set(TXT.cells.map((p) => p.c * 8 + p.r));
const ignF = (c, r) => (c <= BURST_C
  ? F_IGN + (BURST_C - c) * 0.25 + hash2(c, r, 3) * 1.5
  : F_SWEEP0 + (c - SWEEP_C0) + hash2(c, r, 3) * 1.2);
const outF = (c, r) => F_OUT0 + (0.5 * (c / 49) + 0.5 * hash2(c, r, 7)) * OUT_LEN;
const greenOutF = (c, r) => F_OUT0 + hash2(c, r, 11) * OUT_LEN;

// Крестик «×» линиями: в шрифте mini5 глиф «×» читается как двоеточие.
function xmark(img, x, y, s, c) {
  for (const d of [0, 1]) {
    img.line(x + d, y, x + d + s - 1, y + s - 1, c);
    img.line(x + d + s - 1, y, x + d, y + s - 1, c);
  }
}

module.exports = {
  id: 'A1',
  title: 'A1 «Змейка-стрик»',
  essence: 'Лимонная змейка ест мандарины на сетке коммитов, на 7-м загорается и проходом выжигает «НЕ МАНДАРИН».',
  fires: 'пламя',
  seconds: SECONDS, fps: FPS, bg: PAL.bgDark,
  stripAt: [0.04, 0.3, 0.6, 0.86],
  draw(img, t) {
    const f = t * NF;                                  // «кадр» (дробный)
    const fi = Math.floor(f);
    const k = Math.floor(f - F_ENTER);                 // шаг головы по PATH (< 0 — ещё не вошла)
    const cx = (c) => GX + c * STEP, cy = (r) => GY + r * STEP;
    const eaten = MAND.filter((m) => k >= m.step).length;
    const burn = f >= F_IGN && f < F_OUT0 + 2;
    const len0 = 4 + eaten;                            // хвост растёт: +1 клетка за мандарин
    const len = burn ? Math.max(4, len0 - Math.floor((f - F_IGN) / 3)) : len0;  // горя, хвост истлевает

    // --- тень под сеткой: дизер, как на аватарке ---
    const sy0 = GY + 28;
    img.fill(GX - 2, sy0, 216, 6, (x, y) => (bayer(x, y, 4) < 0.5 * (1 - (y - sy0) / 6) ? PAL.black : null));

    // --- сетка: пустые клетки + коммиты на месте съеденных мандаринов ---
    heatmap(img, GX, GY, {
      colors: [PAL.bgPanel, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4],
      level: (c, r) => {
        const m = GREEN.get(c * 8 + r);
        if (!m || f < F_ENTER + m.step) return 0;
        const o = f - greenOutF(c, r);
        return o < 0 ? 1 : o < 1.5 ? 3 : o < 3 ? 4 : 0;
      },
      flash: (c, r) => {
        const m = GREEN.get(c * 8 + r);
        return m && f >= F_ENTER + m.step && f - (F_ENTER + m.step) < 1 ? PAL.white : null;
      },
    });

    // --- слово «НЕ МАНДАРИН» клетками сетки: белое каление → оранжево-жёлтый дизер → лимонное свечение → угли → гаснет ---
    for (const p of TXT.cells) {
      const ig = ignF(p.c, p.r), og = outF(p.c, p.r);
      if (f < ig || f >= og + 2) continue;
      const x = cx(p.c), y = cy(p.r), age = f - ig;
      if (f >= og) { img.rect(x, y, 3, 3, f - og < 1 ? PAL.fire3 : PAL.fire4); continue; }
      if (age < 2) img.rect(x, y, 3, 3, PAL.fire0);
      else if (age < 5) { img.rect(x, y, 3, 3, PAL.fire2); img.dither(x, y, 3, 3, PAL.fire1, (age - 2) / 3); }
      else {
        img.rect(x, y, 3, 3, PAL.lemon);
        if (p.r === 1) img.dither(x, y, 3, 3, PAL.lemonLight, 0.5);
        else if (p.r === 5) img.dither(x, y, 3, 3, PAL.lemonDark, 0.5);
        if (hash2(p.c, p.r, 9) < 0.2 && pnoise(p.c * 0.5, t, 4) > 0.55) img.dither(x, y, 3, 3, PAL.lemonLight, 0.6);
      }
    }

    // --- мандарины: впрыгивают по одному в первом такте, исчезают, когда голова на них ---
    MAND.forEach((m, i) => {
      const fp = 1 + i * 1.2, fe = F_ENTER + m.step;
      if (f < fp) return;
      const mx = cx(m.c) + 2, my = cy(m.r) + 2;
      if (f >= fe) { if (f - fe < 5) spark(img, mx, my, (f - fe) / 5); return; }
      const a = f - fp;
      if (a < 3) spark(img, mx, my, a / 3);
      mandarin(img, mx, my, a < 1 ? 2 : a < 2 ? 3 : 4);
    });

    // --- змейка: тело — жёлтые клетки сетки вплотную (шаг 4), голова — лимон как на аватарке ---
    if (k >= 0) {
      const n = Math.min(len, PATH.length);
      const alive = k < PATH.length;
      const hq = PATH[Math.min(k, PATH.length - 1)];
      const hx = cx(hq.c) + 2, hy = cy(hq.r) + 2;
      const blocks = [];
      for (let i = 0; i < n; i++) {
        const idx = k - i;
        if (idx < 0 || idx >= PATH.length) continue;
        const q = PATH[idx];
        if (q.c > 56) continue;
        blocks.push({ x: cx(q.c), y: cy(q.r), q, i });
      }
      const edge = burn ? PAL.fire3 : PAL.lemonDeep;
      blocks.forEach((b) => img.rect(b.x - 1, b.y - 1, 6, 6, edge));
      blocks.forEach((b) => {
        if (!burn) {
          const tail = b.i === len - 1;
          img.rect(b.x, b.y, 4, 4, tail ? PAL.lemonDark : PAL.lemon);
          if (!tail) { img.rect(b.x, b.y + 3, 4, 1, PAL.lemonDark); if (b.i % 2 === 0) img.rect(b.x, b.y, 4, 1, PAL.lemonLight); }
        } else {
          const hot = pnoise(b.q.c * 0.9 + b.q.r, t, 2) > 0.55;
          img.rect(b.x, b.y, 4, 4, b.i >= len - 2 ? PAL.fire2 : hot ? PAL.fire0 : PAL.fire1);
        }
      });
      if (!burn) {
        if (alive) { shadow(img, hx, hy + 6, 5, PAL.black, 0.5); lemon(img, hx, hy, 5); }
      } else {
        if (alive) { glow(img, hx, hy - 2, 11, PAL.fire2, 0.45); lemon(img, hx, hy, 5); }
        // пламя над каждой клеткой тела (поверх слова — это «горящий фронт») и над головой
        blocks.forEach((b) => flame(img, b.x - 1, b.y, 6, 4 + 3 * pnoise(b.q.c * 0.5, t, 6), t, (b.q.c * 7 + b.q.r) % 97));
        if (alive) flame(img, hx - 5, hy - 4, 11, 10, t, 5);
        // искры
        for (let i = 0; i < 6; i++) {
          const age = ((f - F_IGN) / 7 + i / 6) % 1;
          const idx = k - ((i * 2) % Math.max(1, len));
          if (idx < 0 || idx >= PATH.length) continue;
          const q = PATH[idx];
          spark(img, cx(q.c) + 1 + Math.round((hash2(i, 1, 4) - 0.5) * 6), cy(q.r) - 3 - Math.round(age * 9), age);
        }
      }
    }

    // --- язычки пламени на верхних кромках устоявшихся букв («огоньки») ---
    if (f >= F_SWEEP0 && f < F_OUT0 + 2) {
      for (const p of TXT.cells) {
        const ig = ignF(p.c, p.r), og = outF(p.c, p.r);
        if (f < ig + 5 || f >= og) continue;
        if (TXTSET.has(p.c * 8 + p.r - 1)) continue;
        if (hash2(p.c, p.r, 4) >= 0.35) continue;
        flame(img, cx(p.c) - 1, cy(p.r), 5, 3 + 3 * pnoise(p.c * 0.5, t, 5), t, (p.c * 3 + p.r) % 89);
      }
    }

    // --- HUD слева: СТРИК N (+ пламя, когда горит) ---
    const countdown = f >= F_OUT0;
    const shown = countdown ? Math.max(0, 7 - Math.floor(f - F_OUT0)) : eaten;
    const numVisible = !countdown || shown === 0 || fi % 2 === 0;
    E.text(img, 14, 10, 'СТРИК', PAL.inkDim, { scale: 2 });
    if (numVisible) E.text(img, 14, 24, String(shown), burn ? PAL.fire0 : PAL.lemon, { scale: 6 });
    if (burn) { glow(img, 48, 40, 14, PAL.fire2, 0.35); flame(img, 40, 50, 16, 24, t, 3); }

    // --- HUD справа: сколько мандаринов осталось (пока все не съедены) ---
    if (eaten < MAND.length && f >= 1) {
      const pop = Math.min(1, (f - 1) / 2);
      shadow(img, 184, 44, 6, PAL.gray4, 0.7);
      mandarin(img, 184, 36, 2 + 3 * pop);
      xmark(img, 196, 32, 9, PAL.inkDim);
      E.text(img, 212, 31, String(MAND.length - eaten), PAL.ink, { scale: 4 });
    }

    // --- всплывающие надписи: «ГОТОВ?» до входа, «ГОРИ!» при зажигании ---
    if (f < F_ENTER && fi % 4 < 2) {
      E.text(img, 120 - textWidth('ГОТОВ?', 3) / 2, 16, 'ГОТОВ?', PAL.lemon, { scale: 3, outline: PAL.black });
    }
    if (f >= F_IGN && f < F_IGN + 8) {
      const dx = (fi % 2) * 2 - 1;
      E.text(img, 120 - textWidth('ГОРИ!', 4) / 2 + dx, 14, 'ГОРИ!', PAL.fire0, { scale: 4, outline: PAL.fire3 });
    }

    // --- легенда внизу (до зажигания): мандарин → зелёная клетка ×7 ---
    if (f >= 1 && f < F_IGN) {
      const ly = 112;
      shadow(img, 100, ly + 7, 6, PAL.gray4, 0.7);
      mandarin(img, 100, ly, 5);
      E.text(img, 112, ly - 5, '→', PAL.inkDim, { scale: 2 });
      img.rect(124, ly - 3, 7, 7, PAL.gh1);
      E.text(img, 142, ly - 5, '7', PAL.ink, { scale: 2 });
      xmark(img, 133, ly - 4, 5, PAL.inkDim);
    }
  },
};
