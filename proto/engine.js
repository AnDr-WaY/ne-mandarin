'use strict';
// Зависимостей нет: только Node. Логическое разрешение сцены 240x135, апскейл целочисленный.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PAL = {
  bgDark: '#0d1117', bgDark2: '#161b22', bgPanel: '#21262d', bgPanel2: '#30363d',
  bgLight: '#f6f8fa', white: '#ffffff', black: '#000000',
  ink: '#c9d1d9', inkDim: '#8b949e', shadow: '#6e7681',
  gh0: '#161b22', gh1: '#9be9a8', gh2: '#40c463', gh3: '#30a14e', gh4: '#216e39', gh0Light: '#ebedf0',
  lemon: '#ffd23f', lemonLight: '#fff3a8', lemonDark: '#e0a800', lemonDeep: '#a86e00',
  mandarin: '#ff8c1a', mandLight: '#ffc46b', mandDark: '#d95f00', mandDeep: '#8f3a00',
  leaf: '#3fb950', leafDark: '#2a8a3e',
  fire0: '#fff8c2', fire1: '#ffd23f', fire2: '#ff8c1a', fire3: '#e5484d', fire4: '#7d1a1a',
  red: '#f85149', green: '#3fb950', blue: '#58a6ff', purple: '#bc8cff', cyan: '#39c5cf', yellow: '#e3b341',
  lamp: '#fff1a8', lampGlow: '#d29922', neon: '#ff79c6',
  brick: '#91463a', brickDark: '#5e2b23', brickLight: '#b86a5c',
  sewer: '#243b30', sewerLight: '#3d5c4a', water: '#1f6feb', waterDark: '#0d419d', waterLight: '#8cc7ff',
  sky: '#0b1a33', sky2: '#132a52', building: '#1f2733', building2: '#2b3646', window: '#ffd23f', windowOff: '#11161f',
  gray1: '#d0d7de', gray2: '#8c959f', gray3: '#484f58', gray4: '#30363d',
};

const HEX = new Map();
function hex(c) {
  if (Array.isArray(c)) return c;
  let v = HEX.get(c);
  if (v) return v;
  const s = c.slice(1);
  v = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  HEX.set(c, v);
  return v;
}
function rgb(a) {
  return '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return rgb([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

// ---------- Bayer ----------
function bayerMatrix(n) {
  let m = [[0]];
  while (m.length < n) {
    const s = m.length, nm = [];
    for (let y = 0; y < s * 2; y++) {
      const row = [];
      for (let x = 0; x < s * 2; x++) row.push(m[y % s][x % s] * 4 + [0, 2, 3, 1][Math.floor(y / s) * 2 + Math.floor(x / s)]);
      nm.push(row);
    }
    m = nm;
  }
  return m;
}
const BAYER = { 2: bayerMatrix(2), 4: bayerMatrix(4), 8: bayerMatrix(8) };
// Порог 0..1 в точке (x,y). amount > bayer(x,y) => точка ставится.
function bayer(x, y, order = 4) {
  const m = BAYER[order] || BAYER[4], n = m.length;
  return (m[((y | 0) % n + n) % n][((x | 0) % n + n) % n] + 0.5) / (n * n);
}

// ---------- время / шум (всё периодично по t, поэтому луп бесшовный) ----------
const lerp = (a, b, x) => a + (b - a) * x;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// Прогресс 0..1 между моментами t0 и t1 (t в долях лупа).
const tw = (t, t0, t1) => clamp((t - t0) / (t1 - t0));
const ease = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const easeIn = (x) => x * x * x;
const pingpong = (x) => (x % 1 < 0.5 ? (x % 1) * 2 : 2 - (x % 1) * 2);
// Мигание: n вспышек за луп, duty — доля «включено».
const blink = (t, n, duty = 0.5) => ((t * n) % 1) < duty;
// Гладкий периодичный шум 0..1 по координате x, меняется во времени t.
function pnoise(x, t, seed = 0) {
  return 0.5 + 0.25 * Math.sin(6.28318 * (x * 0.37 + t * 3) + seed * 1.7) + 0.25 * Math.sin(6.28318 * (x * 0.91 - t * 5) + seed * 3.1);
}
function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761) ^ Math.imul(y | 0, 668265) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------- холст ----------
class Img {
  constructor(w, h, bg) {
    this.w = w; this.h = h; this.data = new Uint8Array(w * h * 3);
    if (bg) this.rect(0, 0, w, h, bg);
  }
  set(x, y, c) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const [r, g, b] = hex(c), i = (y * this.w + x) * 3;
    this.data[i] = r; this.data[i + 1] = g; this.data[i + 2] = b;
  }
  get(x, y) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const i = (y * this.w + x) * 3;
    return rgb([this.data[i], this.data[i + 1], this.data[i + 2]]);
  }
  clear(c) { this.rect(0, 0, this.w, this.h, c); }
  rect(x, y, w, h, c) {
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.floor(x + w), y1 = Math.floor(y + h);
    const [r, g, b] = hex(c);
    for (let yy = Math.max(0, y0); yy < Math.min(this.h, y1); yy++) {
      const base = (yy * this.w) * 3;
      for (let xx = Math.max(0, x0); xx < Math.min(this.w, x1); xx++) {
        const i = base + xx * 3; this.data[i] = r; this.data[i + 1] = g; this.data[i + 2] = b;
      }
    }
  }
  frame(x, y, w, h, c) {
    this.rect(x, y, w, 1, c); this.rect(x, y + h - 1, w, 1, c);
    this.rect(x, y, 1, h, c); this.rect(x + w - 1, 1 - 1 + y, 1, h, c);
  }
  line(x0, y0, x1, y1, c) {
    x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.floor(x1); y1 = Math.floor(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  // Заполненный эллипс по центрам пикселей.
  ellipse(cx, cy, rx, ry, c) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, c);
      }
  }
  circle(cx, cy, r, c) { this.ellipse(cx, cy, r, r, c); }
  // Дизер: доля amount (0..1) пикселей области красится в c. amount может быть функцией (x,y)=>0..1.
  dither(x, y, w, h, c, amount, order = 4) {
    const [r, g, b] = hex(c), fn = typeof amount === 'function' ? amount : null, a = fn ? 0 : amount;
    for (let yy = Math.floor(y); yy < Math.floor(y + h); yy++)
      for (let xx = Math.floor(x); xx < Math.floor(x + w); xx++) {
        const am = fn ? fn(xx, yy) : a;
        if (am <= 0) continue;
        if (am >= 1 || bayer(xx, yy, order) < am) {
          if (xx < 0 || yy < 0 || xx >= this.w || yy >= this.h) continue;
          const i = (yy * this.w + xx) * 3; this.data[i] = r; this.data[i + 1] = g; this.data[i + 2] = b;
        }
      }
  }
  // fn(x,y) -> цвет | null
  fill(x, y, w, h, fn) {
    for (let yy = Math.floor(y); yy < Math.floor(y + h); yy++)
      for (let xx = Math.floor(x); xx < Math.floor(x + w); xx++) {
        const c = fn(xx, yy);
        if (c) this.set(xx, yy, c);
      }
  }
  // rows: массив строк, pal: {'#': цвет, '.': null}
  sprite(x, y, rows, pal, scale = 1) {
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const c = pal[row[i]]; if (c) this.rect(x + i * scale, y + j * scale, scale, scale, c); } });
  }
  blit(src, x, y) {
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) { const c = src.get(i, j); if (c) this.set(x + i, y + j, c); }
  }
  text(x, y, str, c, o = {}) {
    const scale = o.scale || 1, spacing = o.spacing == null ? 1 : o.spacing, s = String(str).toUpperCase();
    const pass = (color, dx, dy) => {
      let cx = x;
      for (const ch of s) {
        const g = FONT[ch] || (ch === ' ' ? FONT._space : FONT['?']);
        for (let j = 0; j < g.length; j++) for (let i = 0; i < g[j].length; i++) if (g[j][i] === '#') this.rect(cx + i * scale + dx, y + j * scale + dy, scale, scale, color);
        cx += (g[0].length + spacing) * scale;
      }
    };
    if (o.outline) {
      const w = o.outlineWidth || 1;
      for (let dy = -w; dy <= w; dy++) for (let dx = -w; dx <= w; dx++) if (dx || dy) pass(o.outline, dx, dy);
    }
    pass(c, 0, 0);
    return textWidth(s, scale, spacing);
  }
  textWidth(str, scale = 1, spacing = 1) { return textWidth(str, scale, spacing); }
  // Целочисленный апскейл (nearest neighbour).
  scaled(scale) {
    const out = new Img(this.w * scale, this.h * scale);
    for (let Y = 0; Y < out.h; Y++) {
      const sy = Math.floor(Y / scale), srow = sy * this.w * 3, drow = (Y * out.w) * 3;
      for (let X = 0; X < out.w; X++) {
        const si = srow + Math.floor(X / scale) * 3, di = drow + X * 3;
        out.data[di] = this.data[si]; out.data[di + 1] = this.data[si + 1]; out.data[di + 2] = this.data[si + 2];
      }
    }
    return out;
  }
  toPNG() { return encodePNG(this.w, this.h, this.data); }
  save(file, scale = 1) {
    fs.mkdirSync(require('path').dirname(file), { recursive: true });
    fs.writeFileSync(file, (scale === 1 ? this : this.scaled(scale)).toPNG());
    return file;
  }
}

// ---------- PNG ----------
let CRC_T = null;
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  if (!CRC_T) { CRC_T = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c; } }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgbBuf) {
  const stride = w * 3, raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (stride + 1)] = 0; raw.set(rgbBuf.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- шрифт mini5: высота 5, ширина 1..5, заглавные (нижние приводятся к заглавным) ----------
const F = {
  A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', C: '.##|#..|#..|#..|.##', D: '##.|#.#|#.#|#.#|##.', E: '###|#..|##.|#..|###', F: '###|#..|##.|#..|#..',
  G: '.##|#..|#.#|#.#|.##', H: '#..#|#..#|####|#..#|#..#', I: '###|.#.|.#.|.#.|###', J: '..#|..#|..#|#.#|.#.', K: '#..#|#.#.|##..|#.#.|#..#', L: '#..|#..|#..|#..|###',
  M: '#...#|##.##|#.#.#|#...#|#...#', N: '#..#|##.#|#.##|#..#|#..#', O: '###|#.#|#.#|#.#|###', P: '##.|#.#|##.|#..|#..', Q: '###|#.#|#.#|###|..#', R: '##.|#.#|##.|#.#|#.#',
  S: '.##|#..|.#.|..#|##.', T: '###|.#.|.#.|.#.|.#.', U: '#..#|#..#|#..#|#..#|.##.', V: '#.#|#.#|#.#|#.#|.#.', W: '#...#|#...#|#.#.#|##.##|#...#', X: '#.#|#.#|.#.|#.#|#.#',
  Y: '#.#|#.#|.#.|.#.|.#.', Z: '###|..#|.#.|#..|###',
  0: '###|#.#|#.#|#.#|###', 1: '.#.|##.|.#.|.#.|###', 2: '##.|..#|.#.|#..|###', 3: '###|..#|.##|..#|###', 4: '#.#|#.#|###|..#|..#', 5: '###|#..|###|..#|###',
  6: '.##|#..|###|#.#|###', 7: '###|..#|.#.|.#.|.#.', 8: '###|#.#|###|#.#|###', 9: '###|#.#|###|..#|##.',
  '.': '.|.|.|.|#', ',': '.|.|.|#|#', ':': '.|#|.|#|.', ';': '.|#|.|#|#', '!': '#|#|#|.|#', '?': '##.|..#|.#.|...|.#.', '-': '...|...|###|...|...', '_': '...|...|...|...|###',
  '/': '..#|.#.|.#.|.#.|#..', '\\': '#..|.#.|.#.|.#.|..#', '"': '#.#|#.#|...|...|...', "'": '#|#|.|.|.', '(': '.#|#.|#.|#.|.#', ')': '#.|.#|.#|.#|#.', '[': '##|#.|#.|#.|##', ']': '##|.#|.#|.#|##',
  '<': '..#|.#.|#..|.#.|..#', '>': '#..|.#.|..#|.#.|#..', '=': '...|###|...|###|...', '+': '...|.#.|###|.#.|...', '*': '...|#.#|.#.|#.#|...', '#': '.#.|###|.#.|###|.#.', '$': '.#.|###|#..|###|.#.',
  '%': '##.|..#|.#.|#..|.##', '@': '.##.|#..#|#.##|#...|.##.', '→': '...|..#|###|..#|...', '✓': '..#|..#|.#.|#..|...', '×': '...|#.#|...|#.#|...', '♥': '#.#|###|###|.#.|...', '…': '.|.|.|.|#',
  А: '.#.|#.#|###|#.#|#.#', Б: '###|#..|###|#.#|###', В: '##.|#.#|##.|#.#|##.', Г: '###|#..|#..|#..|#..', Д: '.###.|..#..|..#..|.#.#.|#...#',
  Е: '###|#..|##.|#..|###', Ж: '#.#.#|#.#.#|#####|#.#.#|#.#.#', З: '###|..#|.##|..#|###', И: '#..#|#.##|##.#|#..#|#..#', Й: '#..#|#.##|##.#|#..#|#..#',
  К: '#..#|#.#.|##..|#.#.|#..#', Л: '..##|.#.#|.#.#|#..#|#..#', М: '#...#|##.##|#.#.#|#...#|#...#', Н: '#..#|#..#|####|#..#|#..#', О: '###|#.#|#.#|#.#|###',
  П: '####|#..#|#..#|#..#|#..#', Р: '##.|#.#|##.|#..|#..', С: '.##|#..|#..|#..|.##', Т: '###|.#.|.#.|.#.|.#.', У: '#.#|#.#|.#.|.#.|#..',
  Ф: '..#..|.###.|#.#.#|.###.|..#..', Х: '#.#|#.#|.#.|#.#|#.#', Ц: '#..#|#..#|#..#|####|...#', Ч: '#.#|#.#|###|..#|..#', Ш: '#.#.#|#.#.#|#.#.#|#.#.#|#####',
  Щ: '#.#.#|#.#.#|#.#.#|#####|....#', Ъ: '##..|#...|###.|#.#.|###.', Ы: '##..#|#.#.#|##..#|#.#.#|##..#', Ь: '#..|#..|###|#.#|###', Э: '.##|..#|###|..#|.##',
  Ю: '#.###|#.#.#|#####|#.#.#|#.###', Я: '###|#.#|###|..#|.#.',
};
const FONT = {};
for (const k of Object.keys(F)) FONT[k] = F[k].split('|');
FONT._space = ['..', '..', '..', '..', '..'];
FONT['Ё'] = FONT['Е'];
// Переопределение глифов: setGlyph('Д', ['#####', ...]) или файл proto/font.json вида {"Д": ["#####", ...]} — 5 строк одинаковой ширины.
function setGlyph(ch, rows) {
  if (!Array.isArray(rows) || (rows.length !== 5 && rows.length !== 7) || rows.some((r) => typeof r !== 'string' || r.length !== rows[0].length)) throw new Error('glyph must be 5 (or 7) strings of equal width');
  FONT[ch] = rows.slice();
}
try {
  const fp = path.join(__dirname, 'font.json');
  if (fs.existsSync(fp)) for (const [ch, rows] of Object.entries(JSON.parse(fs.readFileSync(fp, 'utf8')))) setGlyph(ch, rows);
} catch (e) { console.error('font.json: ' + e.message); }

function textBitmap(str, spacing = 1) {
  const str5 = String(str).toUpperCase();
  const glyphs = [...str5].map((ch) => FONT[ch] || (ch === ' ' ? FONT._space : FONT['?']));
  const n = Math.max(5, ...glyphs.map((g) => g.length));   // 5 строк, либо 7 — если в слове есть высокая буква (ножки ниже базовой)
  const rows = Array.from({ length: n }, () => '');
  let first = true;
  for (const g of glyphs) {
    if (!first) for (let j = 0; j < n; j++) rows[j] += '.'.repeat(spacing);
    for (let j = 0; j < n; j++) rows[j] += g[j] || '.'.repeat(g[0].length);
    first = false;
  }
  return rows;
}
function textWidth(str, scale = 1, spacing = 1) {
  let w = 0, first = true;
  for (const ch of String(str).toUpperCase()) {
    const g = FONT[ch] || (ch === ' ' ? FONT._space : FONT['?']);
    if (!first) w += spacing;
    w += g[0].length; first = false;
  }
  return w * scale;
}

// ---------- сетка GitHub (53x7 по умолчанию) ----------
// o: cols, rows, cell, gap, level(c,r)=>0..4, colors[5], empty, mode 'github'|'dither', flash(c,r)=>цвет|null, order
function heatmap(img, x0, y0, o = {}) {
  const cols = o.cols || 53, rows = o.rows || 7, cell = o.cell || 3, gap = o.gap == null ? 1 : o.gap;
  const colors = o.colors || [PAL.gh0, PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4];
  const empty = o.empty || colors[0], level = o.level || (() => 0), flash = o.flash || null;
  const cellX = (c) => x0 + c * (cell + gap), cellY = (r) => y0 + r * (cell + gap);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const L = Math.round(clamp(level(c, r) || 0, 0, 4));
    if (o.mode === 'dither') { img.rect(cellX(c), cellY(r), cell, cell, empty); if (L > 0) img.dither(cellX(c), cellY(r), cell, cell, colors[3], L / 4, o.order || 4); }
    else img.rect(cellX(c), cellY(r), cell, cell, colors[L]);
    if (flash) { const f = flash(c, r); if (f) img.rect(cellX(c), cellY(r), cell, cell, f); }
  }
  return { x: x0, y: y0, cols, rows, cell, gap, cellX, cellY, w: cols * (cell + gap) - gap, h: rows * (cell + gap) - gap };
}
// Клетки сетки, которые занимает текст (высота букв 5 строк, по центру по ширине). row — с какой строки сетки начинать.
function gridText(geo, str, row = 1) {
  const bm = textBitmap(str, 1), out = [], c0 = Math.floor((geo.cols - bm[0].length) / 2);
  const r0 = Math.max(0, Math.min(row, geo.rows - bm.length));   // высокие буквы (7 строк) поднимают слово, чтобы влезть в сетку
  for (let j = 0; j < bm.length; j++) for (let i = 0; i < bm[j].length; i++) if (bm[j][i] === '#' && c0 + i >= 0 && c0 + i < geo.cols) out.push({ c: c0 + i, r: r0 + j, i });
  return { cells: out, width: bm[0].length };
}

// ---------- спрайты-хелперы ----------
// Тень как на аватарке: серый дизер. Рисовать ДО фрукта.
function shadow(img, cx, y, rx, color = PAL.gray2, amount = 0.7, order = 4) {
  img.fill(cx - rx, y - rx * 0.3, rx * 2 + 1, rx * 0.6 + 1, (x, yy) => {
    const dx = (x + 0.5 - cx) / rx, dy = (yy + 0.5 - y) / (rx * 0.3);
    const d = dx * dx + dy * dy;
    return d <= 1 && bayer(x, yy, order) < amount * (1 - d * 0.6) ? color : null;
  });
}
// Лимон с бликом и дизерными переходами. r = радиус (при r<5 упрощается).
function lemon(img, cx, cy, r, o = {}) {
  const base = o.base || PAL.lemon, light = o.light || PAL.lemonLight, dark = o.dark || PAL.lemonDark, deep = o.deep || PAL.lemonDeep;
  const tilt = o.tilt == null ? -0.4 : o.tilt, cs = Math.cos(tilt), sn = Math.sin(tilt);
  const rx = r * 1.22, ry = r * 0.86, nub = r * 0.3, R = Math.ceil(r * 1.7);
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
    const u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
    let inside = (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1;
    for (const s of [-1, 1]) { const nx = s * rx * 0.95; if (!inside && (u - nx) * (u - nx) + v * v <= nub * nub) inside = true; }
    if (!inside) continue;
    const s = -(dx * 0.55 + dy * 0.8) / (r * 0.95);
    let c;
    if (r < 5) c = s > 0.55 ? light : s < -0.6 ? dark : base;
    else if (s > 0.5) c = light;
    else if (s > 0.15) c = bayer(x, y, 4) < (s - 0.15) / 0.35 ? light : base;
    else if (s > -0.25) c = base;
    else if (s > -0.6) c = bayer(x, y, 4) < (-0.25 - s) / 0.35 ? dark : base;
    else c = deep;
    img.set(x, y, c);
  }
}
// Мандарин: круг с листиком.
function mandarin(img, cx, cy, r, o = {}) {
  const base = o.base || PAL.mandarin, light = o.light || PAL.mandLight, dark = o.dark || PAL.mandDark, deep = o.deep || PAL.mandDeep;
  const R = Math.ceil(r + 1);
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
    if (dx * dx + dy * dy > r * r) continue;
    const s = -(dx * 0.55 + dy * 0.8) / (r * 0.95);
    let c;
    if (r < 5) c = s > 0.55 ? light : s < -0.6 ? dark : base;
    else if (s > 0.5) c = light;
    else if (s > 0.15) c = bayer(x, y, 4) < (s - 0.15) / 0.35 ? light : base;
    else if (s > -0.3) c = base;
    else if (s > -0.65) c = bayer(x, y, 4) < (-0.3 - s) / 0.35 ? dark : base;
    else c = deep;
    if (o.leaf !== false && r >= 4 && hash2(x, y, 11) < 0.06 && s < 0.3 && s > -0.5) c = dark;
    img.set(x, y, c);
  }
  if (o.leaf !== false && r >= 3) {
    const lx = Math.round(cx + r * 0.15), ly = Math.round(cy - r - 0.5);
    img.rect(lx, ly, 1, 2, dark);
    img.rect(lx + 1, ly - 1, Math.max(2, Math.round(r * 0.6)), Math.max(1, Math.round(r * 0.25)), PAL.leaf);
    if (r >= 7) img.rect(lx + 1, ly, Math.max(2, Math.round(r * 0.6)), 1, PAL.leafDark);
  }
}
// Пламя: x — левый край, baseY — нижний ряд (не включительно), w×h — габарит. Мигает само по t.
function flame(img, x, baseY, w, h, t, seed = 0) {
  x = Math.floor(x); baseY = Math.floor(baseY);
  for (let i = 0; i < w; i++) {
    const u = w === 1 ? 1 : i / (w - 1), shape = Math.sin(Math.PI * u);
    const n = pnoise(i * 0.8 + seed * 13.7, t, seed);
    const hi = Math.max(0, Math.round(h * (0.35 + 0.65 * shape) * (0.55 + 0.45 * n)));
    for (let j = 0; j < hi; j++) {
      const k = j / Math.max(1, hi), core = shape * (1 - k);
      let c;
      if (core > 0.55) c = PAL.fire0;
      else if (k < 0.3) c = PAL.fire1;
      else if (k < 0.6) c = bayer(x + i, baseY - 1 - j, 4) < (0.6 - k) / 0.3 ? PAL.fire1 : PAL.fire2;
      else if (k < 0.85) c = bayer(x + i, baseY - 1 - j, 4) < (0.85 - k) / 0.25 ? PAL.fire2 : PAL.fire3;
      else c = PAL.fire3;
      img.set(x + i, baseY - 1 - j, c);
    }
  }
}
// Искра: age 0..1 (0 — вспышка крестом, 1 — гаснет).
function spark(img, x, y, age, c1 = PAL.fire0, c2 = PAL.fire2) {
  if (age >= 1) return;
  if (age < 0.35) { img.rect(x - 1, y, 3, 1, c2); img.rect(x, y - 1, 1, 3, c2); img.set(x, y, c1); }
  else if (age < 0.7) img.set(x, y, c1);
  else img.set(x, y, c2);
}
// Лампочка: квадрат 2r+1, при on — свет с дизерным ореолом.
function lamp(img, cx, cy, r, color = PAL.lamp, glow = PAL.lampGlow, on = true, off = PAL.windowOff) {
  cx = Math.round(cx); cy = Math.round(cy);
  if (on) {
    img.fill(cx - r - 2, cy - r - 2, 2 * r + 5, 2 * r + 5, (x, y) => {
      const d = Math.max(Math.abs(x - cx), Math.abs(y - cy));
      return d > r && d <= r + 2 && bayer(x, y, 4) < 0.6 - (d - r) * 0.25 ? glow : null;
    });
    img.rect(cx - r, cy - r, 2 * r + 1, 2 * r + 1, color);
  } else img.rect(cx - r, cy - r, 2 * r + 1, 2 * r + 1, off);
}
// Дизерное круговое свечение (рисовать до спрайтов).
function glow(img, cx, cy, r, color, amount = 0.6, order = 4) {
  img.fill(cx - r, cy - r, 2 * r + 1, 2 * r + 1, (x, y) => {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
    return d <= 1 && bayer(x, y, order) < amount * (1 - d) ? color : null;
  });
}

// ---------- сборки ----------
// Полоса кадров: frames = [{img, label}].
function strip(frames, o = {}) {
  const scale = o.scale || 3, gap = o.gap == null ? 10 : o.gap, labelH = o.labelH == null ? 18 : o.labelH, bg = o.bg || '#1c2128';
  const fw = frames[0].img.w * scale, fh = frames[0].img.h * scale;
  const out = new Img(frames.length * fw + (frames.length + 1) * gap, fh + labelH + 2 * gap, bg);
  frames.forEach((f, i) => {
    const x = gap + i * (fw + gap);
    out.blit(f.img.scaled(scale), x, gap);
    if (f.label) out.text(x + Math.floor((fw - textWidth(f.label, 2)) / 2), gap + fh + 5, f.label, o.labelColor || PAL.ink, { scale: 2 });
  });
  return out;
}
// Контактный лист: items = [{img, label}], cols — число колонок.
function sheet(items, o = {}) {
  const scale = o.scale || 2, cols = o.cols || 4, gap = o.gap == null ? 12 : o.gap, labelH = o.labelH == null ? 18 : o.labelH, bg = o.bg || '#1c2128';
  const iw = items[0].img.w * scale, ih = items[0].img.h * scale, rows = Math.ceil(items.length / cols);
  const out = new Img(cols * iw + (cols + 1) * gap, rows * (ih + labelH) + (rows + 1) * gap, bg);
  items.forEach((it, i) => {
    const x = gap + (i % cols) * (iw + gap), y = gap + Math.floor(i / cols) * (ih + labelH + gap);
    out.blit(it.img.scaled(scale), x, y);
    if (it.label) out.text(x + 4, y + ih + 4, it.label, o.labelColor || PAL.ink, { scale: 2 });
  });
  return out;
}

module.exports = { PAL, Img, mix, rgb, hex, bayer, bayerMatrix, setGlyph, FONT, lerp, clamp, tw, ease, easeOut, easeIn, pingpong, blink, pnoise, hash2, textBitmap, textWidth, text: (img, x, y, s, c, o) => img.text(x, y, s, c, o), heatmap, gridText, shadow, lemon, mandarin, flame, spark, lamp, glow, strip, sheet, encodePNG, FONT };