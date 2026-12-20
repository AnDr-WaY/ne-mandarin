'use strict';
// node proto/tools/dash-ref.js — кандидаты буквы Д «как на кириллице» (той же высоты, что остальные буквы)
// в реальном размере внутри кадра B4 → proto/out/FONT_dash3.png
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const E = require('../engine');
const B4 = require('../scenes/B4');

const CANDS = [
  ['Д-0', 'так было в начале', ['.###.', '..#..', '..#..', '.#.#.', '#...#']],
  ['P1', 'классика: перекладина + ножки с лапами', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '##...##']],
  ['P5', 'широкая база в две строки', ['.#####.', '.#...#.', '.#...#.', '##...##', '##...##']],
  ['P6', 'сплошная база с выемкой', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '###.###']],
  ['P7', 'ноги с перехватом', ['.#####.', '.#...#.', '..#.#..', '.#...#.', '##...##']],
  ['P8', 'узкая, 6 px', ['.####.', '.#..#.', '.#..#.', '.#..#.', '##..##']],
  ['P9', 'лапы в две строки + база с выемкой - стоит сейчас', ['.#####.', '.#...#.', '.#...#.', '##...##', '###.###']],
  ['P10', 'P9 с перехватом ног', ['.#####.', '.#...#.', '..#.#..', '##...##', '###.###']],
];
const WORD = 'НЕ МАНДАРИН', T = 0.56, W = 252, GAP = 6, S = 10;
const REF = process.argv[2];
const CY0 = 44, CH = 44;   // вырезка кадра B4: слово с ниткой

function row([id, name, rows]) {
  E.setGlyph('Д', rows);
  const h = 14 + 5 * S + 6 + CH + 4;
  const img = new E.Img(W, h, '#161b22');
  img.text(6, 3, id + '  ' + name, E.PAL.ink, { scale: 1 });
  img.sprite(6, 14, rows, { '#': E.PAL.lemon }, S);
  img.text(92, 26, WORD, E.PAL.lemon, { scale: 3, outline: '#000000' });
  const frame = new E.Img(240, 135, E.PAL.bgDark);
  B4.draw(frame, T);
  img.blit(frame, 0, 14 + 5 * S + 6, undefined);
  return { img, h };
}
// blit целого кадра не подходит — нужна вырезка: рисуем вручную
function row2([id, name, rows]) {
  E.setGlyph('Д', rows);
  const h = 14 + 5 * S + 6 + CH + 4;
  const img = new E.Img(W, h, '#161b22');
  img.text(6, 3, id + '  ' + name, E.PAL.ink, { scale: 1 });
  img.sprite(6, 14, rows, { '#': E.PAL.lemon }, S);
  img.text(92, 26, WORD, E.PAL.lemon, { scale: 3, outline: '#000000' });
  const frame = new E.Img(240, 135, E.PAL.bgDark);
  B4.draw(frame, T);
  const y0 = 14 + 5 * S + 6;
  for (let y = 0; y < CH; y++) for (let x = 0; x < 240; x++) { const c = frame.get(x, CY0 + y); if (c) img.set(6 + x, y0 + y, c); }
  return { img, h };
}
function refThumb() {
  try {
    const dims = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', REF]).toString().trim().split(',').map(Number);
    const H = 54, Wd = Math.max(1, Math.round(dims[0] * H / dims[1]));
    const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', REF, '-vf', 'scale=' + Wd + ':' + H + ':flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    const im = new E.Img(Wd, H); im.data.set(buf.subarray(0, Wd * H * 3)); return im;
  } catch (e) { return null; }
}
const rowsImg = CANDS.map(row2);
const HEAD = 66;
const out = new E.Img(W + 2 * GAP, rowsImg.reduce((a, r) => a + r.h + GAP, 0) + HEAD + GAP, '#0d1117');
out.text(GAP, 4, 'БУКВА Д ТОЙ ЖЕ ВЫСОТЫ, ЧТО ОСТАЛЬНЫЕ. НИЖЕ - РЕАЛЬНЫЙ КАДР B4', E.PAL.inkDim, { scale: 1 });
const ref = REF ? refThumb() : null;
if (ref) out.blit(ref, GAP + 4, HEAD - ref.h - 2);
out.text(GAP + (ref ? ref.w + 10 : 4), HEAD - 24, 'СЛЕВА - ОБРАЗЕЦ ВЛАДЕЛЬЦА. Д-0 - ТАК БЫЛО В НАЧАЛЕ.', E.PAL.ink, { scale: 1 });
let y = HEAD;
for (const r of rowsImg) { out.blit(r.img, GAP, y); y += r.h + GAP; }
out.save(path.join(__dirname, '..', 'out', 'FONT_dash3.png'), 4);
console.log(JSON.stringify({ file: 'proto/out/FONT_dash3.png', size: out.w + 'x' + out.h, ref: !!ref, rows: rowsImg.length }));