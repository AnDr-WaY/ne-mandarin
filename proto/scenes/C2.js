'use strict';
// C2 «Терминал»: пиксель-терминал печатает GIT COMMIT -M "НЕ МАНДАРИН", затем GIT PUSH —
// contribution-сетка зажигается волной слева направо, на клетках вспыхивают искры.
// Курсор мигает → очистка (текст уезжает вверх, сетка гаснет справа налево) → луп.
const E = require('../engine');
const { PAL, tw, hash2, heatmap, spark, lemon, mandarin, textWidth } = E;

const SEC = 10, COLS = 53, ROWS = 7;
// тайминги в секундах
const T = { type1: 0.67, enter1: 3.95, type2: 4.15, enter2: 4.85, wave0: 5.0, wave1: 7.6, clear0: 9.1, clear1: 9.45 };
const TWK = 1.25;                       // период мерцания искр: 10/1.25 = 8 целых циклов за луп

// геометрия. Строки терминала лежат в отдельном буфере-панели (под заголовком окна) и
// при очистке уезжают вверх, обрезаясь по верху панели — в движке нет clip-rect.
const SHELL_Y = 12, SHELL_W = 240;      // верх панели терминала (под заголовком окна)
const X = 10, PW = 12;                  // левый край текста, ширина приглашения "$ "
const Y1 = 4, YO1 = 17, Y2 = 25, YO2A = 38, YO2B = 45, Y3 = 52, Y4 = Y3 + 18;   // строки — от верха панели; Y4 ниже видимой части
const DIV = 78, HY = 83, GXC = 18, GYC = 92, LY = 123;
const BH = Y4 + 18;                     // высота буфера: панель + запас снизу для новой строки
const cellX = (c) => GXC + c * 4, cellY = (r) => GYC + r * 4;

// ---- печать посимвольно: момент появления каждого символа ----
const CMD1 = 'GIT COMMIT -M "НЕ МАНДАРИН"';
const CMD2 = 'GIT PUSH';
const WORD0 = CMD1.indexOf('Н'), WORD1 = CMD1.lastIndexOf('"');
function schedule(str, t0, dur) { const out = []; let tt = t0; for (let i = 0; i < str.length; i++) { tt += dur(i); out.push(tt); } return out; }
const TIME1 = schedule(CMD1, T.type1, (i) => (i < WORD0 ? 0.065 : i === WORD0 ? 0.3 : i < WORD1 ? 0.15 : 0.2));
const TIME2 = schedule(CMD2, T.type2, () => 0.065);
function visible(times, sec) { let n = 0; while (n < times.length && times[n] <= sec) n++; return n; }
const SEGS1 = [{ s: 'GIT COMMIT -M "', c: PAL.white }, { s: 'НЕ МАНДАРИН', c: PAL.lemon }, { s: '"', c: PAL.white }];
const SEGS2 = [{ s: 'GIT PUSH', c: PAL.white }];

// ---- сетка ----
function baseLevel(c, r) {
  let h = hash2(c, r, 21);
  if (r === 0 || r === 6) h *= 0.55;    // выходные тише
  return h < 0.10 ? 0 : h < 0.38 ? 1 : h < 0.68 ? 2 : h < 0.88 ? 3 : 4;
}
const litAt = (c) => T.wave0 + (T.wave1 - T.wave0) * c / (COLS - 1);
const offAt = (c) => T.clear0 + (T.clear1 - T.clear0) * (COLS - 1 - c) / (COLS - 1);
function cellState(c, r, sec) {
  const L = baseLevel(c, r);
  if (sec < litAt(c)) return { on: false, level: 0, flash: null, age: -1 };
  if (sec >= offAt(c)) return { on: false, level: 0, flash: sec - offAt(c) < 0.09 ? PAL.gh1 : null, age: -1 };
  const a = sec - litAt(c);
  let flash = null;
  if (a < 0.1) flash = PAL.white; else if (a < 0.25) flash = PAL.lemon;    // фронт волны: белый → жёлтый → остывает до зелёного
  if (a > 0.6 && hash2(c, r, 37) < 0.12) {
    const cyc = ((sec / TWK) + hash2(c, r, 41)) % 1;
    if (cyc < 0.12) flash = PAL.white;
  }
  return { on: true, level: L, flash, age: a };
}

// ---- мелкие хелперы сцены ----
const S2 = { scale: 2, spacing: 0.5 }, S1 = { scale: 1 };
// В шрифте движка $ читается как «G»: рисую свой со штрихом сверху и снизу (6×14).
const DOLLAR = ['.#.', '###', '#..', '.#.', '..#', '###', '.#.'];
function prompt(img, y) { img.sprite(X + 1, y - 2, DOLLAR, { '#': PAL.green }, 2); }
function cursor(img, x, y, on) { if (on) img.rect(x, y, 6, 10, PAL.white); }
// Рисует первые n символов строки из сегментов (свой цвет у сегмента). Возвращает x после них.
function typed(img, x, y, segs, n) {
  let left = n;
  for (const sg of segs) {
    if (left <= 0) break;
    const part = sg.s.slice(0, left);
    E.text(img, x, y, part, sg.c, S2);
    x += textWidth(part, 2, 0.5);
    left -= part.length;
  }
  return x;
}
function titleBar(img) {
  img.rect(0, 0, 240, 11, PAL.bgPanel);
  img.rect(0, 11, 240, 1, PAL.bgPanel2);
  img.circle(9, 6, 2, PAL.red); img.circle(17, 6, 2, PAL.yellow); img.circle(25, 6, 2, PAL.green);
  const s = 'НЕ-МАНДАРИН@GITHUB - BASH';
  E.text(img, Math.round(120 - textWidth(s, 1) / 2), 3, s, PAL.inkDim, S1);
}
function outCommit(img, y) {
  let x = X + E.text(img, X, y, '[MAIN 7F3A1C]', PAL.inkDim, S1);
  x += 4 + E.text(img, x + 4, y, '1 FILE CHANGED,', PAL.inkDim, S1);
  x += 6 + E.text(img, x + 6, y, '+1', PAL.green, S1);
  E.shadow(img, x + 15, y + 7, 6); lemon(img, x + 15, y + 3, 4); x += 27;
  x += 5 + E.text(img, x + 5, y, '-1', PAL.red, S1);
  E.shadow(img, x + 10, y + 7, 5); mandarin(img, x + 10, y + 3, 4); x += 17;
  return x;
}
function graph(img, sec) {
  const st = [];
  let count = 0;
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    const s = cellState(c, r, sec); st[c * ROWS + r] = s; if (s.on && s.level > 0) count++;
  }
  // заголовок панели: счётчик вкладов
  const x = GXC - 8 + E.text(img, GXC - 8, HY, 'ВКЛАДЫ ЗА ГОД: ', PAL.inkDim, S1);
  E.text(img, x, HY, String(count), PAL.lemon, S1);
  // легенда как на GitHub: под сеткой справа
  let lx = 232 - textWidth('БОЛЬШЕ', 1);
  E.text(img, lx, LY, 'БОЛЬШЕ', PAL.inkDim, S1);
  lx -= 4;
  for (let i = 4; i >= 0; i--) { lx -= 3; img.rect(lx, LY + 1, 3, 3, [PAL.gh0, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4][i]); lx -= 1; }
  lx -= 3;
  E.text(img, lx - textWidth('МЕНЬШЕ', 1), LY, 'МЕНЬШЕ', PAL.inkDim, S1);
  // дни недели
  [['ПН', 1], ['СР', 3], ['ПТ', 5]].forEach(([s, r]) => E.text(img, GXC - 3 - textWidth(s, 1), cellY(r) - 1, s, PAL.inkDim, S1));
  // сетка
  heatmap(img, GXC, GYC, { level: (c, r) => (st[c * ROWS + r].on ? st[c * ROWS + r].level : 0), flash: (c, r) => st[c * ROWS + r].flash });
  // искры: шлейф за фронтом волны (чуть взлетают) и редкие мерцания на зажжённых клетках
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    const s = st[c * ROWS + r];
    if (!s.on) continue;
    const px = cellX(c) + 1, py = cellY(r) + 1;
    if (s.level > 0 && s.age > 0.2 && s.age < 0.75 && hash2(c, r, 31) < 0.45) { const a = (s.age - 0.2) / 0.55; spark(img, px, py - Math.floor(a * 2), a); }
    if (s.age > 0.6 && hash2(c, r, 37) < 0.12) { const cyc = ((sec / TWK) + hash2(c, r, 41)) % 1; if (cyc < 0.4) spark(img, px, py - Math.floor(cyc * 4), cyc / 0.4); }
  }
}

module.exports = {
  id: 'C2',
  title: 'C2 «Терминал»',
  essence: 'Терминал печатает GIT COMMIT -M "НЕ МАНДАРИН" и GIT PUSH — сетка вкладов зажигается волной, на клетках искры; курсор мигает, очистка, луп.',
  fires: 'искры',
  seconds: SEC, fps: 12, bg: PAL.bgDark,
  stripAt: [0.02, 0.33, 0.64, 0.84],
  draw(img, t) {
    const sec = t * SEC;
    img.clear(PAL.bgDark);
    // очистка: содержимое панели уезжает вверх (линейно, как в терминале), снизу въезжает новая строка
    const dy = -Math.round(tw(sec, T.clear0, T.clear1) * (Y4 - Y1));
    const blinkOn = Math.floor(t * 30) % 2 === 0;                                // 1.5 Гц, периодично по лупу

    // ---- панель терминала: буфер с запасом внизу, строки рисуются на своих местах ----
    const sh = new E.Img(SHELL_W, BH, PAL.bgDark);
    // строка 1: $ GIT COMMIT -M "НЕ МАНДАРИН"
    prompt(sh, Y1);
    const cx1 = typed(sh, X + PW, Y1, SEGS1, visible(TIME1, sec));
    if (sec < T.enter1) cursor(sh, cx1 + 2, Y1, sec >= T.type1 || blinkOn);
    if (sec >= T.enter1) outCommit(sh, YO1);
    // строка 2: $ GIT PUSH
    if (sec >= T.enter1 + 0.15) {
      prompt(sh, Y2);
      const cx2 = typed(sh, X + PW, Y2, SEGS2, visible(TIME2, sec));
      if (sec < T.enter2) cursor(sh, cx2 + 2, Y2, sec >= T.type2 || blinkOn);
    }
    if (sec >= T.enter2) E.text(sh, X, YO2A, 'TO GITHUB.COM:НЕ-МАНДАРИН/НЕ-МАНДАРИН.GIT', PAL.inkDim, S1);
    if (sec >= T.wave1) {
      const x = X + E.text(sh, X, YO2B, '   7F3A1C..E4F5A6  ', PAL.inkDim, S1);
      E.text(sh, x, YO2B, 'MAIN → MAIN', PAL.green, S1);
      prompt(sh, Y3);
      if (sec < T.clear0) cursor(sh, X + PW + 2, Y3, blinkOn);
    }
    // новая пустая строка лежит ниже видимой части; при очистке въезжает и встаёт на место первой
    if (sec >= T.clear0) { prompt(sh, Y4); cursor(sh, X + PW + 2, Y4, blinkOn); }
    // перенос видимой части панели на холст; что уехало выше — обрезается (clip-rect в движке нет)
    const ROWB = SHELL_W * 3;
    for (let k = 0; k < BH; k++) { const ty = SHELL_Y + dy + k; if (ty < SHELL_Y || ty >= DIV) continue; img.data.set(sh.data.subarray(k * ROWB, (k + 1) * ROWB), ty * ROWB); }

    titleBar(img);                                   // заголовок окна
    img.rect(0, DIV, 240, 1, PAL.bgPanel2);          // граница панелей
    graph(img, sec);
  },
};
